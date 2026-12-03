import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { LIKED_SONGS_ID } from '../../src/sync/api';
import { SpotifyError } from '../src/spotify';
import { LIKED_PLAYLIST_NAME, SyncEngine, displayStatus } from '../src/sync';
import { FakeNavidrome, FakeSpotify, NAVIDROME_URL, song, summary, tempStore, track } from './fakes';

const NOW = new Date('2026-03-01T10:00:00.000Z');
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

/** Alex has a Spotify account linked and follows the given playlists. */
async function setup(followed: string[] = ['p1']) {
  const { store, cleanup } = await tempStore();
  cleanups.push(cleanup);
  const nd = new FakeNavidrome().addUser('alex', 'pw').addUser('sam', 'pw2');
  nd.songs = [song('a', 'Alpha', 'Band'), song('b', 'Beta', 'Band'), song('c', 'Gamma', 'Band')];
  const spotify = new FakeSpotify();
  spotify.lists = [summary('p1', 'Road trip'), summary('p2', 'Chill')];
  spotify.tracks = { p1: [track('Alpha', 'Band'), track('Beta', 'Band'), track('Nowhere', 'Ghost')], p2: [track('Gamma', 'Band')] };

  const link = async (username: string, ids: string[]) => {
    const { token, salt } = nd.creds(username);
    await store.saveUser(username, { token, salt });
    await store.update(username, (u) => {
      u.spotify = { id: 'spot-1', displayName: 'Alex', refreshToken: 'refresh-1', ok: true };
      for (const id of ids) u.playlists[id] = { name: id, followed: true, status: { state: 'never', matched: 0, total: 0 }, missing: [] };
    });
  };
  await link('alex', followed);

  const engine = new SyncEngine({
    store,
    navidromeUrl: NAVIDROME_URL,
    syncIntervalMinutes: 60,
    spotify: spotify.factory,
    subsonicFetch: nd.fetch,
    now: () => NOW,
    log: { info() {}, error() {} },
  });
  const run = async (username = 'alex', playlistId?: string) => {
    await engine.enqueue(username, playlistId);
    await engine.whenIdle();
    return store.get(username)!;
  };
  return { store, nd, spotify, engine, run, link };
}

describe('a sync run', () => {
  it('matches songs, writes the playlist and records counts and missing tracks', async () => {
    const { nd, run } = await setup();
    const user = await run();
    const rec = user.playlists.p1;
    assert.deepEqual(rec.status, { state: 'ok', matched: 2, total: 3, lastSyncedAt: NOW.toISOString(), navidromePlaylistId: nd.playlistsOf('alex')[0].id });
    assert.deepEqual(rec.missing, [track('Nowhere', 'Ghost')]);
    assert.deepEqual(rec.writtenSongIds, ['a', 'b']);
    assert.equal(nd.playlistsOf('alex')[0].name, 'Road trip');
    assert.deepEqual(nd.playlistsOf('alex')[0].songIds, ['a', 'b']);
    assert.equal(user.lastSyncAt, NOW.toISOString());
  });

  it('updates the same playlist next time, and skips the write when nothing changed', async () => {
    const { nd, spotify, run } = await setup();
    await run();
    const created = nd.callsTo('createPlaylist').length;

    await run(); // unchanged
    assert.equal(nd.callsTo('createPlaylist').length, created, 'no write when unchanged');

    spotify.tracks.p1.push(track('Gamma', 'Band'));
    await run();
    assert.equal(nd.playlistsOf('alex').length, 1);
    assert.deepEqual(nd.playlistsOf('alex')[0].songIds, ['a', 'b', 'c']);
  });

  it('rewrites a playlist whose Navidrome copy was edited or deleted', async () => {
    const { nd, run } = await setup();
    await run();
    nd.playlistsOf('alex')[0].songIds = ['a'];
    await run();
    assert.deepEqual(nd.playlistsOf('alex')[0].songIds, ['a', 'b']);
    nd.playlists.length = 0;
    const user = await run();
    assert.equal(nd.playlistsOf('alex').length, 1);
    assert.equal(user.playlists.p1.status.navidromePlaylistId, nd.playlistsOf('alex')[0].id);
  });

  it('renames the Navidrome playlist when the Spotify name changes', async () => {
    const { nd, spotify, run } = await setup();
    await run();
    spotify.lists[0] = summary('p1', 'Summer 2026');
    await run();
    assert.deepEqual(nd.playlistsOf('alex').map((p) => p.name), ['Summer 2026']);
  });

  it('syncs only followed playlists, or only the one requested', async () => {
    const { spotify, run, store } = await setup(['p1', 'p2']);
    await run('alex', 'p2');
    assert.deepEqual(spotify.log.filter((l) => l.startsWith('playlistTracks')), ['playlistTracks:p2']);
    assert.equal(store.get('alex')!.lastSyncAt, undefined, 'a single-playlist run is not a full sync');
    await store.update('alex', (u) => void (u.playlists.p2.followed = false));
    spotify.log.length = 0;
    await run();
    assert.deepEqual(spotify.log.filter((l) => l.startsWith('playlistTracks')), ['playlistTracks:p1']);
  });

  it('names Liked Songs "Liked Songs (Spotify)"', async () => {
    const { nd, spotify, run } = await setup([LIKED_SONGS_ID]);
    spotify.liked = [track('Gamma', 'Band')];
    const user = await run();
    assert.equal(nd.playlistsOf('alex')[0].name, LIKED_PLAYLIST_NAME);
    assert.equal(user.playlists[LIKED_SONGS_ID].status.matched, 1);
    assert.ok(!spotify.log.includes('playlists'), 'Liked Songs alone needs no playlist listing');
  });

  it('stars matched Liked Songs only when opted in, never twice, never unstars', async () => {
    const { nd, spotify, store, run } = await setup([LIKED_SONGS_ID]);
    spotify.liked = [track('Alpha', 'Band'), track('Gamma', 'Band')];
    await run();
    assert.equal(nd.callsTo('star').length, 0);
    assert.ok(nd.songs.every((s) => !s.starred));

    await store.update('alex', (u) => void (u.settings.starLikedSongs = true));
    nd.songs[0].starred = '2025-01-01T00:00:00Z'; // already liked
    nd.songs[1].starred = '2025-01-01T00:00:00Z'; // liked in Navidrome but not on Spotify: must stay
    await run();
    assert.deepEqual(nd.callsTo('star').map((c) => c.params.getAll('id')), [['c']]);
    assert.ok(nd.songs.every((s) => s.starred));
    assert.equal(nd.callsTo('unstar').length, 0);
  });

  it('stars in batches of 100', async () => {
    const { nd, spotify, store, run } = await setup([LIKED_SONGS_ID]);
    nd.songs = Array.from({ length: 250 }, (_, i) => song(`x${i}`, `Song ${i}`, 'Band'));
    spotify.liked = nd.songs.map((s) => track(s.title, 'Band'));
    await store.update('alex', (u) => void (u.settings.starLikedSongs = true));
    await run();
    assert.deepEqual(nd.callsTo('star').map((c) => c.params.getAll('id').length), [100, 100, 50]);
  });

  it('persists a rotated refresh token', async () => {
    const { spotify, run } = await setup();
    spotify.rotateTo = 'refresh-2';
    const user = await run();
    assert.equal(user.spotify!.refreshToken, 'refresh-2');
  });

  it('stops with a clear message when the library comes back empty', async () => {
    const { nd, run } = await setup();
    nd.songs = [];
    const user = await run();
    assert.deepEqual([user.playlists.p1.status.state, user.playlists.p1.status.error], ['error', "Couldn't read your music library from Navidrome."]);
  });
});

describe('errors', () => {
  it("marks a playlist the user doesn't own, and carries on with the rest", async () => {
    const { spotify, run } = await setup(['p1', 'p2']);
    spotify.failWith.playlistTracks = new SpotifyError('forbidden', 'not-owner', 403);
    const user = await run();
    assert.equal(user.playlists.p1.status.state, 'error');
    assert.equal(user.playlists.p1.status.error, "Can't sync: not your playlist. In Spotify, copy it into a playlist of your own and it'll appear here.");
    assert.equal(user.playlists.p2.status.state, 'error', 'every playlist was tried');
    assert.equal(spotify.log.filter((l) => l.startsWith('playlistTracks')).length, 2);
  });

  it("reports a playlist that's gone from Spotify", async () => {
    const { spotify, run } = await setup();
    spotify.lists = [];
    const user = await run();
    assert.equal(user.playlists.p1.status.error, "This playlist isn't on Spotify any more.");
  });

  it('on relink: flags the account and fails every playlist without trying the rest', async () => {
    const { spotify, run } = await setup(['p1', 'p2']);
    spotify.failWith.playlistTracks = new SpotifyError('revoked', 'relink', 400);
    const user = await run();
    assert.equal(user.spotify!.ok, false);
    for (const id of ['p1', 'p2']) {
      assert.equal(user.playlists[id].status.error, 'Spotify needs you to link your account again.');
    }
    assert.equal(spotify.log.filter((l) => l.startsWith('playlistTracks')).length, 1);
    // A flagged account isn't synced again until it's re-linked.
    spotify.log.length = 0;
    await run();
    assert.equal(spotify.log.length, 0);
  });

  it('on rate limiting: stops the run and keeps the earlier counts', async () => {
    const { spotify, run } = await setup(['p1', 'p2']);
    const first = (await run()).playlists.p1.status;
    spotify.failWith.playlistTracks = new SpotifyError('slow down', 'rate-limited', 429);
    spotify.log.length = 0;
    const user = await run();
    assert.equal(user.spotify!.ok, true);
    assert.deepEqual(user.playlists.p1.status, { ...first, state: 'error', error: 'Spotify asked us to slow down. Huddle will try again at the next sync.' });
    assert.equal(user.playlists.p2.status.error, 'Spotify asked us to slow down. Huddle will try again at the next sync.');
    assert.equal(spotify.log.filter((l) => l.startsWith('playlistTracks')).length, 1);
  });

  it('on a Navidrome sign-in problem (code 40): stops and asks the user to reconnect', async () => {
    const { store, nd, run } = await setup(['p1', 'p2']);
    const first = (await run()).playlists.p1.status;
    await store.update('alex', (u) => void (u.navidrome.token = 'stale'));
    nd.calls.length = 0;
    const user = await run();
    const message = 'Your music server sign-in changed. Open Spotify sync in Huddle to reconnect.';
    assert.deepEqual(user.playlists.p1.status, { ...first, state: 'error', error: message });
    assert.equal(user.playlists.p2.status.error, message);
    assert.equal(nd.calls.length, 1, 'gave up after the first refused request');
  });

  it('says so when Navidrome is down, and keeps the earlier counts', async () => {
    const { nd, run } = await setup();
    const first = (await run()).playlists.p1.status;
    nd.down = true;
    const user = await run();
    assert.deepEqual(user.playlists.p1.status, { ...first, state: 'error', error: "Huddle can't reach your music server right now. It will try again at the next sync." });
  });

  it('clears the error after a good run', async () => {
    const { spotify, run } = await setup();
    spotify.failWith.playlistTracks = new SpotifyError('slow down', 'rate-limited', 429);
    await run();
    spotify.failWith = {};
    const status = (await run()).playlists.p1.status;
    assert.equal(status.state, 'ok');
    assert.equal(status.error, undefined);
  });
});

describe('queue', () => {
  it('runs one user at a time, and never queues a waiting user twice', async () => {
    const { spotify, engine, link, store } = await setup(['p1']);
    await link('sam', ['p2']);
    let active = 0;
    let maxActive = 0;
    const started: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    spotify.hook = async (id) => {
      started.push(id);
      active++;
      maxActive = Math.max(maxActive, active);
      if (id === 'p1') await gate; // alex's run stays open while the others queue up
      active--;
    };

    const first = engine.enqueue('alex');
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(engine.isBusy('alex'));
    assert.ok(!engine.isBusy('sam'));
    await engine.enqueue('sam');
    await engine.enqueue('SAM'); // same user, different case
    await engine.enqueue('sam', 'p2');
    assert.ok(engine.isBusy('sam'));
    assert.equal(store.get('sam')!.playlists.p2.status.state, 'queued');
    assert.deepEqual(started, ['p1'], 'sam waits for alex');

    release();
    await first;
    await engine.whenIdle();
    assert.deepEqual(started, ['p1', 'p2'], 'sam ran exactly once');
    assert.equal(maxActive, 1);
    assert.ok(!engine.isBusy('alex') && !engine.isBusy('sam'));
  });

  it('merges a whole-account request into a waiting single-playlist job', async () => {
    const { spotify, engine, link, store } = await setup(['p1', 'p2']);
    await link('sam', ['p3']);
    spotify.lists.push(summary('p3', 'Sam list'));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    spotify.hook = async (id) => {
      if (id === 'p3') await gate;
    };
    void engine.enqueue('sam'); // occupies the worker
    await new Promise((r) => setTimeout(r, 20));
    void engine.enqueue('alex', 'p1');
    void engine.enqueue('alex');
    release();
    await engine.whenIdle();
    assert.equal(store.get('alex')!.playlists.p2.status.state, 'ok', 'the whole-account request won');
  });

  it('marks followed playlists as queued, and displayStatus hides stale queued states', async () => {
    const { spotify, engine, store } = await setup(['p1']);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    spotify.hook = () => gate;
    await engine.enqueue('alex');
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(store.get('alex')!.playlists.p1.status.state, 'syncing');
    release();
    await engine.whenIdle();
    assert.deepEqual(displayStatus({ state: 'syncing', matched: 1, total: 2, lastSyncedAt: 'x' }, false).state, 'ok');
    assert.deepEqual(displayStatus({ state: 'queued', matched: 0, total: 0 }, false).state, 'never');
    assert.deepEqual(displayStatus({ state: 'queued', matched: 0, total: 0 }, true).state, 'queued');
  });

  it('start() syncs everyone with Spotify linked, and stop() waits for the job in progress', async () => {
    const { spotify, link, store, nd } = await setup(['p1']);
    await link('sam', ['p2']);
    await store.update('sam', (u) => void (u.spotify!.ok = false)); // needs relinking: skipped
    const engine = new SyncEngine({
      store, navidromeUrl: NAVIDROME_URL, syncIntervalMinutes: 60, spotify: spotify.factory, subsonicFetch: nd.fetch,
      now: () => NOW, log: { info() {}, error() {} }, firstRunDelayMs: 5,
    });
    engine.start();
    await new Promise((r) => setTimeout(r, 50));
    await engine.stop();
    assert.equal(store.get('alex')!.playlists.p1.status.state, 'ok');
    assert.equal(store.get('sam')!.playlists.p2.status.state, 'never');
    await engine.enqueue('alex'); // ignored after stop
    assert.ok(!engine.isBusy('alex'));
  });
});
