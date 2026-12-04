import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { AUTH_HEADERS, LIKED_SONGS_ID } from '../../src/sync/api';
import type { Config } from '../src/config';
import { createServer } from '../src/http';
import { SpotifyError } from '../src/spotify';
import { SyncEngine } from '../src/sync';
import { FakeNavidrome, FakeSpotify, NAVIDROME_URL, song, summary, tempStore } from './fakes';

const REDIRECT = 'http://127.0.0.1:8081/spotify-callback';
const NOW = new Date('2026-03-01T10:00:00.000Z');
const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function setup(opts: { clientId?: string | null } = {}) {
  const { store, cleanup } = await tempStore();
  const nd = new FakeNavidrome().addUser('alex', 'pw').addUser('sam', 'pw2');
  nd.songs = [song('a', 'Alpha', 'Band'), song('b', 'Beta', 'Band')];
  const spotify = new FakeSpotify();
  spotify.lists = [
    summary('p1', 'Road trip', { trackCount: 3, imageUrl: 'http://img/1.jpg' }),
    summary('theirs', 'Their mix', { ownerId: 'someone-else', ownerName: 'Pat' }),
    summary('collab', 'Together', { ownerId: 'someone-else', ownerName: 'Pat', collaborative: true }),
  ];
  spotify.tracks = { p1: [{ title: 'Alpha', artists: ['Band'] }, { title: 'Nowhere', artists: ['Ghost'] }] };
  const config: Config = {
    port: 0, dataDir: '', navidromeUrl: NAVIDROME_URL, redirectUris: [REDIRECT, 'huddle://spotify-callback'],
    spotifyClientId: opts.clientId === undefined ? 'client-id' : opts.clientId, syncIntervalMinutes: 60, secret: 's'.repeat(40),
  };
  const engine = new SyncEngine({
    store, navidromeUrl: NAVIDROME_URL, syncIntervalMinutes: 60, spotify: spotify.factory,
    subsonicFetch: nd.fetch, now: () => NOW, log: { info() {}, error() {} },
  });
  const errors: string[] = [];
  const exchanged: unknown[] = [];
  let clock = Date.now();
  const server: Server = createServer({
    config, store, engine, spotify: spotify.factory, subsonicFetch: nd.fetch, version: '9.9.9', now: () => clock,
    log: { info() {}, error: (m) => errors.push(m) },
    exchangeCode: async (o) => {
      exchanged.push(o);
      if (o.code === 'bad') throw new SpotifyError('nope', 'failed', 400);
      return { accessToken: 'at', refreshToken: 'rt-new', expiresAt: Date.now() + 3600_000 };
    },
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  cleanups.push(async () => {
    await engine.stop();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    await cleanup();
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function call(method: string, path: string, o: { body?: unknown; raw?: string; as?: string | null; password?: string; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { ...o.headers };
    if (o.as !== null) {
      const c = nd.creds(o.as ?? 'alex', o.password);
      Object.assign(headers, { [AUTH_HEADERS.user]: encodeURIComponent(c.username), [AUTH_HEADERS.token]: c.token, [AUTH_HEADERS.salt]: c.salt });
    }
    if (o.body !== undefined || o.raw !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + path, { method, headers, body: o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body)) });
    const text = await res.text();
    return { status: res.status, headers: res.headers, json: text ? JSON.parse(text) : undefined };
  }
  const linkSpotify = (username = 'alex') => call('POST', '/api/spotify/link', { as: username, body: { code: 'c', codeVerifier: 'v', redirectUri: REDIRECT } });
  return { store, nd, spotify, engine, call, linkSpotify, errors, exchanged, advance: (ms: number) => (clock += ms) };
}

describe('open routes and CORS', () => {
  it('answers the preflight with 204 and the CORS headers', async () => {
    const { call } = await setup();
    const r = await call('OPTIONS', '/api/playlists', { as: null });
    assert.equal(r.status, 204);
    assert.equal(r.headers.get('access-control-allow-origin'), '*');
    assert.equal(r.headers.get('access-control-allow-methods'), 'GET, POST, PUT, DELETE, OPTIONS');
    assert.equal(r.headers.get('access-control-allow-headers'), 'Content-Type, X-Navidrome-User, X-Navidrome-Token, X-Navidrome-Salt');
    assert.equal(r.headers.get('set-cookie'), null);
  });

  it('serves health and config without signing in', async () => {
    const { call } = await setup();
    assert.deepEqual((await call('GET', '/api/health', { as: null })).json, { ok: true, version: '9.9.9' });
    const config = await call('GET', '/api/config', { as: null });
    assert.equal(config.headers.get('access-control-allow-origin'), '*');
    assert.deepEqual(config.json, {
      spotifyClientId: 'client-id',
      redirectUris: [REDIRECT, 'huddle://spotify-callback'],
      scopes: ['playlist-read-private', 'playlist-read-collaborative', 'user-library-read'],
      syncIntervalMinutes: 60,
    });
  });

  it('returns a JSON 404 for unknown routes', async () => {
    const { call } = await setup();
    const r = await call('GET', '/api/nothing-here');
    assert.equal(r.status, 404);
    assert.equal(r.json.code, 'not-found');
    assert.equal((await call('GET', '/elsewhere', { as: null })).status, 404);
  });
});

describe('sign-in', () => {
  const message = "Your music server sign-in didn't work. Sign out of Huddle and sign in again.";

  it('401s without headers, with a wrong token, and for unknown users', async () => {
    const { call } = await setup();
    for (const o of [{ as: null }, { password: 'wrong' }, { as: 'ghost', password: 'x' }]) {
      const r = await call('GET', '/api/me', o);
      assert.equal(r.status, 401);
      assert.deepEqual(r.json, { error: message, code: 'unauthorized' });
    }
  });

  it('401s on a malformed header value', async () => {
    const { call } = await setup();
    const r = await call('GET', '/api/me', { as: null, headers: { [AUTH_HEADERS.user]: '%E0%A4%A', [AUTH_HEADERS.token]: 't', [AUTH_HEADERS.salt]: 's' } });
    assert.equal(r.status, 401);
  });

  it('only ever asks the configured Navidrome, and caches good checks for about five minutes', async () => {
    const { call, nd, advance, store } = await setup();
    await call('GET', '/api/me');
    await call('GET', '/api/me');
    assert.equal(nd.callsTo('ping').length, 1);
    assert.ok(store.get('alex'), 'the user is remembered for scheduled syncs');
    advance(5 * 60_000 + 1);
    await call('GET', '/api/me');
    assert.equal(nd.callsTo('ping').length, 2);
  });

  it('does not cache failures', async () => {
    const { call, nd } = await setup();
    await call('GET', '/api/me', { password: 'wrong' });
    await call('GET', '/api/me', { password: 'wrong' });
    assert.equal(nd.callsTo('ping').length, 2);
  });

  it('says so (502) when Navidrome is unreachable', async () => {
    const { call, nd } = await setup();
    nd.down = true;
    const r = await call('GET', '/api/me');
    assert.equal(r.status, 502);
    assert.equal(r.json.error, `The sync server can't reach Navidrome at ${NAVIDROME_URL}.`);
  });
});

describe('linking Spotify', () => {
  it('starts unlinked, then links', async () => {
    const { call, linkSpotify, store, exchanged } = await setup();
    const me = await call('GET', '/api/me');
    assert.deepEqual(me.json, { username: 'alex', spotify: null, settings: { starLikedSongs: false }, syncing: false });
    const linked = await linkSpotify();
    assert.equal(linked.status, 200);
    assert.deepEqual(linked.json.spotify, { id: 'spot-1', displayName: 'Alex', ok: true });
    assert.equal(store.get('alex')!.spotify!.refreshToken, 'rt-new');
    assert.deepEqual(exchanged, [{ clientId: 'client-id', code: 'c', codeVerifier: 'v', redirectUri: REDIRECT }]);
    assert.ok(!JSON.stringify(linked.json).includes('rt-new'), 'tokens never leave the server');
  });

  it('rejects a redirect URI the server does not list, before talking to Spotify', async () => {
    const { call, exchanged } = await setup();
    const r = await call('POST', '/api/spotify/link', { body: { code: 'c', codeVerifier: 'v', redirectUri: 'https://evil.example/cb' } });
    assert.equal(r.status, 400);
    assert.equal(r.json.code, 'bad-request');
    assert.equal(exchanged.length, 0);
  });

  it('rejects incomplete bodies and codes Spotify refuses', async () => {
    const { call } = await setup();
    assert.equal((await call('POST', '/api/spotify/link', { body: { code: 'c' } })).status, 400);
    const r = await call('POST', '/api/spotify/link', { body: { code: 'bad', codeVerifier: 'v', redirectUri: REDIRECT } });
    assert.equal(r.status, 400);
    assert.equal(r.json.code, 'spotify-error');
  });

  it('says Spotify is not set up when there is no client id', async () => {
    const { call, linkSpotify } = await setup({ clientId: null });
    const r = await linkSpotify();
    assert.equal(r.status, 503);
    assert.deepEqual(r.json, { error: "Spotify isn't set up on the sync server yet. Ask whoever runs it to add SPOTIFY_CLIENT_ID.", code: 'not-configured' });
    assert.equal((await call('GET', '/api/playlists')).status, 503);
  });

  it('unlinking forgets tokens and followed playlists', async () => {
    const { call, linkSpotify, store } = await setup();
    await linkSpotify();
    await call('PUT', '/api/playlists/p1', { body: { follow: true } });
    const r = await call('DELETE', '/api/spotify/link');
    assert.equal(r.json.spotify, null);
    const user = store.get('alex')!;
    assert.equal(user.spotify, undefined);
    assert.deepEqual(user.playlists, {});
  });

  it('queues a sync after linking when something is already followed', async () => {
    const { linkSpotify, store, engine, spotify } = await setup();
    await linkSpotify();
    await store.update('alex', (u) => void (u.playlists.p1 = { name: 'Road trip', followed: true, status: { state: 'never', matched: 0, total: 0 }, missing: [] }));
    await linkSpotify();
    await engine.whenIdle();
    assert.ok(spotify.log.includes('playlistTracks:p1'));
  });
});

describe('settings', () => {
  it('updates and validates', async () => {
    const { call } = await setup();
    const r = await call('PUT', '/api/settings', { body: { starLikedSongs: true } });
    assert.deepEqual(r.json.settings, { starLikedSongs: true });
    assert.equal((await call('PUT', '/api/settings', { body: { starLikedSongs: 'yes' } })).status, 400);
    assert.equal((await call('PUT', '/api/settings', { raw: '{nope' })).status, 400);
    assert.equal((await call('GET', '/api/me')).json.settings.starLikedSongs, true);
  });
});

describe('playlists', () => {
  it('needs Spotify linked', async () => {
    const { call } = await setup();
    const r = await call('GET', '/api/playlists');
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'spotify-not-linked');
  });

  it('lists Liked Songs first, then live playlists merged with stored state', async () => {
    const { call, linkSpotify } = await setup();
    await linkSpotify();
    const r = await call('GET', '/api/playlists');
    const never = { state: 'never', matched: 0, total: 0 };
    assert.deepEqual(r.json.playlists, [
      { id: LIKED_SONGS_ID, name: 'Liked Songs', owner: 'Alex', trackCount: null, syncable: true, followed: false, status: never },
      { id: 'p1', name: 'Road trip', owner: 'Alex', trackCount: 3, imageUrl: 'http://img/1.jpg', syncable: true, followed: false, status: never },
      { id: 'theirs', name: 'Their mix', owner: 'Pat', trackCount: 0, syncable: false, followed: false, status: never },
      { id: 'collab', name: 'Together', owner: 'Pat', trackCount: 0, syncable: true, followed: false, status: never },
    ]);
  });

  it('follows (queuing a sync), reports progress, and unfollows', async () => {
    const { call, linkSpotify, engine, nd } = await setup();
    await linkSpotify();
    const followed = await call('PUT', '/api/playlists/p1', { body: { follow: true } });
    assert.equal(followed.status, 200);
    assert.equal(followed.json.playlist.followed, true);
    assert.ok(['queued', 'syncing'].includes(followed.json.playlist.status.state));
    await engine.whenIdle();
    const list = (await call('GET', '/api/playlists')).json.playlists;
    const p1 = list.find((p: { id: string }) => p.id === 'p1');
    assert.equal(p1.followed, true);
    assert.equal(p1.status.state, 'ok');
    assert.equal(p1.status.matched, 1);
    assert.equal(p1.status.total, 2);
    assert.equal(nd.playlistsOf('alex')[0].name, 'Road trip');

    const unfollowed = await call('PUT', '/api/playlists/p1', { body: { follow: false } });
    assert.equal(unfollowed.json.playlist.followed, false);
    assert.equal(unfollowed.json.playlist.status.state, 'ok', 'counts are kept');
  });

  it('refuses to follow a playlist the user does not own', async () => {
    const { call, linkSpotify, store } = await setup();
    await linkSpotify();
    const r = await call('PUT', '/api/playlists/theirs', { body: { follow: true } });
    assert.equal(r.status, 400);
    assert.equal(r.json.error, "Can't sync: not your playlist. In Spotify, copy it into a playlist of your own and it'll appear here.");
    assert.equal(store.get('alex')!.playlists.theirs, undefined);
    assert.equal((await call('PUT', '/api/playlists/collab', { body: { follow: true } })).status, 200);
  });

  it('404s for a playlist that is not in the account, and 400s for a bad body', async () => {
    const { call, linkSpotify } = await setup();
    await linkSpotify();
    assert.equal((await call('PUT', '/api/playlists/zzz', { body: { follow: true } })).status, 404);
    assert.equal((await call('PUT', '/api/playlists/p1', { body: {} })).status, 400);
  });

  it('asks to link again when Spotify has revoked access', async () => {
    const { call, linkSpotify, spotify, store } = await setup();
    await linkSpotify();
    spotify.failWith.playlists = new SpotifyError('revoked', 'relink', 400);
    const r = await call('GET', '/api/playlists');
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'spotify-relink');
    assert.equal(store.get('alex')!.spotify!.ok, false);
    assert.equal((await call('GET', '/api/playlists')).json.code, 'spotify-relink');
    assert.equal((await call('GET', '/api/me')).json.spotify.ok, false);
  });

  it('maps rate limiting and other Spotify trouble to 429 and 502', async () => {
    const { call, linkSpotify, spotify } = await setup();
    await linkSpotify();
    spotify.failWith.playlists = new SpotifyError('slow', 'rate-limited', 429);
    assert.equal((await call('GET', '/api/playlists')).status, 429);
    spotify.failWith.playlists = new SpotifyError('boom', 'failed', 500);
    const r = await call('GET', '/api/playlists');
    assert.equal(r.status, 502);
    assert.equal(r.json.code, 'spotify-error');
  });
});

describe('sync and missing songs', () => {
  it('POST /api/sync answers 202 and syncs', async () => {
    const { call, linkSpotify, store, engine, spotify } = await setup();
    await linkSpotify();
    await store.update('alex', (u) => void (u.playlists.p1 = { name: 'Road trip', followed: true, status: { state: 'never', matched: 0, total: 0 }, missing: [] }));
    const r = await call('POST', '/api/sync', { body: { playlistId: 'p1' } });
    assert.equal(r.status, 202);
    assert.deepEqual(r.json, { queued: true });
    await engine.whenIdle();
    assert.ok(spotify.log.includes('playlistTracks:p1'));
    assert.equal((await call('POST', '/api/sync')).status, 202, 'no body is fine');
    assert.equal((await call('POST', '/api/sync', { body: { playlistId: 5 } })).status, 400);
  });

  it('POST /api/sync needs Spotify linked', async () => {
    const { call } = await setup();
    assert.equal((await call('POST', '/api/sync')).json.code, 'spotify-not-linked');
  });

  it('lists the songs that are not in the library', async () => {
    const { call, linkSpotify, engine } = await setup();
    await linkSpotify();
    await call('PUT', '/api/playlists/p1', { body: { follow: true } });
    await engine.whenIdle();
    const r = await call('GET', '/api/playlists/p1/missing');
    assert.deepEqual(r.json, { playlistName: 'Road trip', total: 2, missing: [{ title: 'Nowhere', artists: ['Ghost'] }] });
    assert.equal((await call('GET', '/api/playlists/unknown/missing')).status, 404);
  });

  it("keeps each person's data apart", async () => {
    const { call, linkSpotify, engine } = await setup();
    await linkSpotify();
    await call('PUT', '/api/playlists/p1', { body: { follow: true } });
    await engine.whenIdle();
    assert.equal((await call('GET', '/api/playlists/p1/missing', { as: 'sam' })).status, 404);
    assert.equal((await call('GET', '/api/me', { as: 'sam' })).json.spotify, null);
  });
});

describe('CSV import', () => {
  const csv = (...rows: string[]) => ['Track Name,Artist Name(s),Album Name,Duration (ms)', ...rows].join('\n');

  it('creates the playlist, then updates the same one when the name comes back', async () => {
    const { call, nd } = await setup();
    const first = await call('POST', '/api/import/csv', { body: { name: 'Party', csv: csv('Alpha,Band,X,1000', 'Nowhere,Ghost,Y,2000') } });
    assert.equal(first.status, 200);
    assert.equal(first.json.playlistName, 'Party');
    assert.equal(first.json.matched, 1);
    assert.equal(first.json.total, 2);
    assert.equal(first.json.missing.length, 1);
    assert.equal(first.json.missing[0].title, 'Nowhere');
    assert.deepEqual(nd.playlistsOf('alex').map((p) => [p.name, p.songIds]), [['Party', ['a']]]);

    const second = await call('POST', '/api/import/csv', { body: { name: 'party', csv: csv('Alpha,Band,X,1000', 'Beta,Band,X,1000') } });
    assert.equal(second.json.navidromePlaylistId, first.json.navidromePlaylistId);
    assert.equal(nd.playlistsOf('alex').length, 1);
    assert.deepEqual(nd.playlistsOf('alex')[0].songIds, ['a', 'b']);
  });

  it('works without Spotify linked or configured', async () => {
    const { call } = await setup({ clientId: null });
    assert.equal((await call('POST', '/api/import/csv', { body: { name: 'P', csv: csv('Alpha,Band,X,1') } })).status, 200);
  });

  it('explains a bad file and a missing name in plain English', async () => {
    const { call } = await setup();
    const bad = await call('POST', '/api/import/csv', { body: { name: 'P', csv: 'just,some,words\n1,2,3' } });
    assert.equal(bad.status, 400);
    assert.match(bad.json.error, /Exportify/);
    assert.equal((await call('POST', '/api/import/csv', { body: { name: '  ', csv: csv('a,b,c,1') } })).status, 400);
  });

  it('says so when the library cannot be read', async () => {
    const { call, nd } = await setup();
    nd.songs = [];
    const r = await call('POST', '/api/import/csv', { body: { name: 'P', csv: csv('Alpha,Band,X,1') } });
    assert.equal(r.status, 502);
    assert.equal(r.json.error, "Couldn't read your music library from Navidrome.");
  });

  it('refuses a body over 6 MB with 413, and a CSV over 5 MB', async () => {
    const { call } = await setup();
    const huge = await call('POST', '/api/import/csv', { raw: JSON.stringify({ name: 'P', csv: 'x'.repeat(6 * 1024 * 1024 + 10) }) });
    assert.equal(huge.status, 413);
    assert.deepEqual(huge.json, { error: 'That file is too big. The limit is 5 MB.', code: 'too-large' });
    const big = await call('POST', '/api/import/csv', { body: { name: 'P', csv: 'x'.repeat(5 * 1024 * 1024 + 1) } });
    assert.equal(big.status, 413);
  });
});

describe('unexpected errors', () => {
  it('answers 500 with a generic message and logs the detail', async () => {
    const { call, linkSpotify, errors, store } = await setup();
    await linkSpotify();
    store.update = async () => {
      throw new Error('disk exploded');
    };
    const r = await call('PUT', '/api/settings', { body: { starLikedSongs: true } });
    assert.equal(r.status, 500);
    assert.equal(r.json.code, 'server-error');
    assert.ok(!r.json.error.includes('disk'));
    assert.ok(errors.some((e) => e.includes('disk exploded')));
    assert.ok(errors.every((e) => !e.includes('rt-new')), 'no tokens in logs');
  });
});
