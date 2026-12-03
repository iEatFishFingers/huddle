import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SubsonicClient } from '../../src/library/subsonic';
import { HUDDLE_COMMENT, NavidromeUnavailableError, loadLibrary, makeClient, verifyUser, writePlaylist } from '../src/navidrome';
import { FakeNavidrome, NAVIDROME_URL, song } from './fakes';

const setup = (username = 'alex') => {
  const nd = new FakeNavidrome().addUser(username, 'pw');
  const client = makeClient(NAVIDROME_URL, nd.creds(username), nd.fetch);
  return { nd, client };
};
const ids = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `s${from + i}`);

describe('verifyUser', () => {
  it('accepts good credentials and rejects bad ones', async () => {
    const { nd } = setup();
    assert.equal(await verifyUser(NAVIDROME_URL, nd.creds('alex'), nd.fetch), 'ok');
    assert.equal(await verifyUser(NAVIDROME_URL, nd.creds('alex', 'wrong'), nd.fetch), 'bad-credentials');
    assert.equal(await verifyUser(NAVIDROME_URL, nd.creds('nobody', 'x'), nd.fetch), 'bad-credentials');
  });

  it('explains when Navidrome is unreachable', async () => {
    const { nd } = setup();
    nd.down = true;
    await assert.rejects(
      verifyUser(NAVIDROME_URL, nd.creds('alex'), nd.fetch),
      (e: Error) => e instanceof NavidromeUnavailableError && e.message === `The sync server can't reach Navidrome at ${NAVIDROME_URL}.`,
    );
  });
});

describe('loadLibrary', () => {
  it('pages until a short page, pausing between pages', async () => {
    const { nd, client } = setup();
    nd.songs = ids(1200).map((id) => song(id, id, 'A'));
    const pauses: number[] = [];
    const library = await loadLibrary(client, { sleep: async (ms) => void pauses.push(ms) });
    assert.equal(library.length, 1200);
    const offsets = nd.callsTo('search3').map((c) => [c.params.get('query'), c.params.get('songOffset'), c.params.get('songCount')]);
    assert.deepEqual(offsets, [['', '0', '500'], ['', '500', '500'], ['', '1000', '500']]);
    assert.deepEqual(pauses, [50, 50]);
  });

  it('asks for one more page when the library is an exact multiple of the page size', async () => {
    const { nd, client } = setup();
    nd.songs = ids(500).map((id) => song(id, id, 'A'));
    assert.equal((await loadLibrary(client, { pauseMs: 0 })).length, 500);
    assert.equal(nd.callsTo('search3').length, 2);
  });

  it('returns an empty list for an empty library', async () => {
    const { client } = setup();
    assert.deepEqual(await loadLibrary(client), []);
  });
});

describe('writePlaylist', () => {
  it('creates a new playlist in chunks of 200 and sets the Huddle comment', async () => {
    const { nd, client } = setup();
    const id = await writePlaylist(client, 'alex', { name: 'Road trip', songIds: ids(450), knownPlaylists: [] });
    const pl = nd.playlists[0];
    assert.equal(pl.id, id);
    assert.equal(pl.owner, 'alex');
    assert.equal(pl.name, 'Road trip');
    assert.equal(pl.comment, HUDDLE_COMMENT);
    assert.deepEqual(pl.songIds, ids(450));
    const sizes = [...nd.callsTo('createPlaylist'), ...nd.callsTo('updatePlaylist')].map((c) => c.params.getAll('songId').length + c.params.getAll('songIdToAdd').length);
    assert.deepEqual(sizes.filter(Boolean), [200, 200, 50]);
  });

  it('replaces an existing playlist in order, in chunks', async () => {
    const { nd, client } = setup();
    nd.playlists.push({ id: 'pl-9', name: 'Mix', owner: 'alex', songIds: ['old1', 'old2'] });
    const known = await client.playlists();
    const id = await writePlaylist(client, 'alex', { existingId: 'pl-9', name: 'Mix', songIds: ids(205), knownPlaylists: known });
    assert.equal(id, 'pl-9');
    assert.equal(nd.playlists.length, 1);
    assert.deepEqual(nd.playlists[0].songIds, ids(205));
  });

  it('renames the playlist when the name changed', async () => {
    const { nd, client } = setup();
    nd.playlists.push({ id: 'pl-9', name: 'Old name', owner: 'alex', songIds: [] });
    await writePlaylist(client, 'alex', { existingId: 'pl-9', name: 'New name', songIds: ['s1'], knownPlaylists: await client.playlists() });
    assert.equal(nd.playlists[0].name, 'New name');
  });

  it('can empty a playlist', async () => {
    const { nd, client } = setup();
    nd.playlists.push({ id: 'pl-9', name: 'Mix', owner: 'alex', songIds: ['a'] });
    await writePlaylist(client, 'alex', { existingId: 'pl-9', name: 'Mix', songIds: [], knownPlaylists: await client.playlists() });
    assert.deepEqual(nd.playlists[0].songIds, []);
  });

  it('recreates a playlist the user deleted', async () => {
    const { nd, client } = setup();
    const id = await writePlaylist(client, 'alex', { existingId: 'pl-gone', name: 'Mix', songIds: ['s1'], knownPlaylists: [] });
    assert.notEqual(id, 'pl-gone');
    assert.deepEqual(nd.playlistsOf('alex').map((p) => p.songIds), [['s1']]);
  });

  it("never touches someone else's playlist, even for an admin who can see it (case-insensitive owner check)", async () => {
    const { nd, client } = setup('Alex');
    nd.playlists.push({ id: 'pl-7', name: 'Mix', owner: 'sam', songIds: ['keep'] });
    const known = await client.playlists();
    const id = await writePlaylist(client, 'Alex', { existingId: 'pl-7', name: 'Mix', songIds: ['s1'], knownPlaylists: known });
    assert.notEqual(id, 'pl-7');
    assert.deepEqual(nd.playlists.find((p) => p.id === 'pl-7')?.songIds, ['keep']);
    nd.playlists.find((p) => p.id === id)!.owner = 'ALEX';
    const again = await writePlaylist(client, 'alex', { existingId: id, name: 'Mix', songIds: ['s2'], knownPlaylists: await client.playlists() });
    assert.equal(again, id);
  });

  it('surfaces bad credentials as a Subsonic error with code 40', async () => {
    const { nd } = setup();
    const bad = new SubsonicClient({ url: NAVIDROME_URL, ...nd.creds('alex', 'wrong') }, nd.fetch);
    await assert.rejects(writePlaylist(bad, 'alex', { name: 'x', songIds: [], knownPlaylists: [] }), { code: 40 });
  });
});
