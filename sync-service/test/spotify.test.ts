import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SpotifyClient, SpotifyError, exchangeCode, type FetchFn } from '../src/spotify';

type Call = { url: string; init?: RequestInit };
type Reply = { status?: number; body?: unknown; headers?: Record<string, string> } | Error;

/** A fake fetch that answers from a queue (or a function) and records every call. */
function fake(replies: Reply[] | ((url: string) => Reply)) {
  const calls: Call[] = [];
  const fn = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const r = Array.isArray(replies) ? replies.shift() : replies(String(url));
    if (!r) throw new Error(`unexpected request to ${url}`);
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200, headers: r.headers });
  }) as unknown as FetchFn;
  return { fn, calls };
}

const tokenBody = (extra: object = {}) => ({ access_token: 'AT', expires_in: 3600, ...extra });
const form = (c: Call) => new URLSearchParams(String(c.init?.body));
const auth = (c: Call) => (c.init?.headers as Record<string, string>).Authorization;

function client(replies: Reply[] | ((url: string) => Reply), extra: Partial<ConstructorParameters<typeof SpotifyClient>[0]> = {}) {
  const f = fake(replies);
  const sleeps: number[] = [];
  const c = new SpotifyClient({
    clientId: 'cid',
    refreshToken: 'RT',
    fetchFn: f.fn,
    sleep: async (ms) => void sleeps.push(ms),
    ...extra,
  });
  return { c, calls: f.calls, sleeps };
}
const withToken = { initialToken: { accessToken: 'AT0', refreshToken: 'RT', expiresAt: Date.now() + 3_600_000 } };
const track = (name: string, extra: object = {}) => ({
  name, artists: [{ name: 'A' }, { name: 'B' }], album: { name: 'Alb' }, duration_ms: 1000, type: 'track', ...extra,
});

test('exchangeCode sends a PKCE form with no secret', async () => {
  const f = fake([{ body: tokenBody({ refresh_token: 'NEW' }) }]);
  const t = await exchangeCode({ clientId: 'cid', code: 'c', codeVerifier: 'v', redirectUri: 'huddle://cb', fetchFn: f.fn });
  assert.equal(t.refreshToken, 'NEW');
  assert.equal(t.accessToken, 'AT');
  assert.ok(t.expiresAt > Date.now());
  assert.equal(f.calls[0].url, 'https://accounts.spotify.com/api/token');
  assert.equal((f.calls[0].init?.headers as Record<string, string>)['Content-Type'], 'application/x-www-form-urlencoded');
  const p = form(f.calls[0]);
  assert.deepEqual(Object.fromEntries(p), {
    grant_type: 'authorization_code', code: 'c', redirect_uri: 'huddle://cb', client_id: 'cid', code_verifier: 'v',
  });
  assert.equal(f.calls[0].init?.headers && 'Authorization' in (f.calls[0].init.headers as object), false);
});

test('exchangeCode: a bad code asks to link again', async () => {
  const f = fake([{ status: 400, body: { error: 'invalid_grant' } }]);
  await assert.rejects(
    exchangeCode({ clientId: 'cid', code: 'c', codeVerifier: 'v', redirectUri: 'r', fetchFn: f.fn }),
    (e: SpotifyError) => e.code === 'relink',
  );
});

test('refresh with rotation calls onRefreshToken; the new token is used next time', async () => {
  const saved: string[] = [];
  const { c, calls } = client(
    [
      { body: tokenBody({ refresh_token: 'RT2', expires_in: 1 }) },
      { body: { id: 'u', display_name: 'U' } },
      { body: tokenBody() },
      { body: { id: 'u', display_name: 'U' } },
    ],
    { onRefreshToken: (t) => void saved.push(t) },
  );
  assert.deepEqual(await c.me(), { id: 'u', displayName: 'U' });
  assert.deepEqual(saved, ['RT2']);
  const p = form(calls[0]);
  assert.equal(p.get('grant_type'), 'refresh_token');
  assert.equal(p.get('refresh_token'), 'RT');
  assert.equal(p.get('client_id'), 'cid');
  assert.equal(auth(calls[1]), 'Bearer AT');
  await c.me(); // expires_in 1 s is inside the early-refresh window, so it refreshes again
  assert.equal(form(calls[2]).get('refresh_token'), 'RT2');
  assert.deepEqual(saved, ['RT2']); // no new rotation, no new callback
});

test('refresh without a new refresh token keeps the old one', async () => {
  const saved: string[] = [];
  const { c, calls } = client(
    [{ body: tokenBody({ expires_in: 1 }) }, { body: { id: 'u' } }, { body: tokenBody() }, { body: { id: 'u' } }],
    { onRefreshToken: (t) => void saved.push(t) },
  );
  await c.me();
  await c.me();
  assert.deepEqual(saved, []);
  assert.equal(form(calls[2]).get('refresh_token'), 'RT');
});

test('a valid initial token skips the refresh', async () => {
  const { c, calls } = client([{ body: { id: 'u', display_name: 'Una' } }], withToken);
  assert.equal((await c.me()).displayName, 'Una');
  assert.equal(calls.length, 1);
  assert.equal(auth(calls[0]), 'Bearer AT0');
});

test('invalid_grant on refresh means relink', async () => {
  const { c } = client([{ status: 400, body: { error: 'invalid_grant' } }]);
  await assert.rejects(c.me(), (e: SpotifyError) => e.code === 'relink' && /link your account again/.test(e.message));
});

test('401 refreshes once and retries; a second 401 means relink', async () => {
  const ok = client([{ status: 401 }, { body: tokenBody() }, { body: { id: 'u' } }], withToken);
  assert.equal((await ok.c.me()).id, 'u');
  assert.equal(auth(ok.calls[2]), 'Bearer AT');

  const bad = client([{ status: 401 }, { body: tokenBody() }, { status: 401 }], withToken);
  await assert.rejects(bad.c.me(), (e: SpotifyError) => e.code === 'relink');
});

test('429 waits for Retry-After then succeeds', async () => {
  const { c, sleeps } = client([{ status: 429, headers: { 'Retry-After': '3' } }, { body: { id: 'u' } }], withToken);
  await c.me();
  assert.deepEqual(sleeps, [3000]);
});

test('Retry-After above the cap is rate-limited, without waiting', async () => {
  const { c, sleeps } = client([{ status: 429, headers: { 'Retry-After': '500' } }], withToken);
  await assert.rejects(c.me(), (e: SpotifyError) => e.code === 'rate-limited' && /slow down/.test(e.message));
  assert.deepEqual(sleeps, []);
});

test('5xx retries twice then gives up', async () => {
  const ok = client([{ status: 503 }, { status: 502 }, { body: { id: 'u' } }], withToken);
  await ok.c.me();
  assert.deepEqual(ok.sleeps, [500, 1000]);

  const bad = client([{ status: 500 }, { status: 500 }, { status: 500 }], withToken);
  await assert.rejects(bad.c.me(), (e: SpotifyError) => e.code === 'failed' && e.status === 500);
});

test('network errors are friendly failures', async () => {
  const { c } = client([new TypeError('fetch failed')], withToken);
  await assert.rejects(c.me(), (e: SpotifyError) => e.code === 'failed' && e.message === "Couldn't reach Spotify.");
});

test('playlists pages through next links, new and old field names', async () => {
  const pl = (id: string, extra: object) => ({
    id, name: `P${id}`, owner: { id: 'o', display_name: 'Owner' }, collaborative: false,
    images: [{ url: `img${id}` }], snapshot_id: `s${id}`, ...extra,
  });
  const { c, calls } = client(
    [
      { body: { items: [pl('1', { items: { total: 5 } })], next: 'https://api.spotify.com/v1/me/playlists?offset=1&limit=50' } },
      { body: { items: [pl('2', { tracks: { total: 7 } }), null], next: 'https://api.spotify.com/v1/me/playlists?offset=2&limit=50' } },
      { body: { items: [pl('3', { collaborative: true })], next: null } },
    ],
    withToken,
  );
  const all = await c.playlists();
  assert.equal(calls.length, 3);
  assert.equal(calls[0].url, 'https://api.spotify.com/v1/me/playlists?limit=50&offset=0');
  assert.deepEqual(all.map((p) => p.trackCount), [5, 7, null]);
  assert.deepEqual(all[0], {
    id: '1', name: 'P1', ownerId: 'o', ownerName: 'Owner', collaborative: false, trackCount: 5, imageUrl: 'img1', snapshotId: 's1',
  });
  assert.equal(all[2].collaborative, true);
});

test('playlistTracks reads item and track, skips episodes, local files and nulls, ISRC optional', async () => {
  const { c, calls } = client(
    [
      {
        body: {
          items: [
            { item: track('New', { external_ids: { isrc: 'ISRC1' } }) },
            { track: track('Old') },
            { item: track('Ep', { type: 'episode' }) },
            { item: track('Local', { is_local: true }) },
            { item: null },
            { track: null },
            { item: track('Empty ISRC', { external_ids: { isrc: '' } }) },
          ],
          next: 'https://api.spotify.com/v1/playlists/abc/items?offset=50',
        },
      },
      { body: { items: [{ item: track('Page2') }], next: null } },
    ],
    withToken,
  );
  const tracks = await c.playlistTracks('abc');
  assert.equal(calls[0].url, 'https://api.spotify.com/v1/playlists/abc/items?limit=50&offset=0');
  assert.deepEqual(tracks.map((t) => t.title), ['New', 'Old', 'Empty ISRC', 'Page2']);
  assert.deepEqual(tracks[0], { title: 'New', artists: ['A', 'B'], album: 'Alb', durationMs: 1000, isrc: 'ISRC1' });
  assert.equal(tracks[1].isrc, undefined);
  assert.equal(tracks[2].isrc, undefined);
});

test("playlistTracks: someone else's playlist is not-owner (403, or no items)", async () => {
  const forbidden = client([{ status: 403 }], withToken);
  await assert.rejects(forbidden.c.playlistTracks('x'), (e: SpotifyError) => e.code === 'not-owner');
  const noItems = client([{ body: { total: 10 } }], withToken);
  await assert.rejects(noItems.c.playlistTracks('x'), (e: SpotifyError) => e.code === 'not-owner');
});

test('a deleted playlist is not-found', async () => {
  const { c } = client([{ status: 404 }], withToken);
  await assert.rejects(c.playlistTracks('x'), (e: SpotifyError) => e.code === 'not-found' && /isn't on Spotify/.test(e.message));
});

test('likedTracks pages and reads track (and item defensively)', async () => {
  const { c, calls } = client(
    [
      { body: { items: [{ added_at: 'x', track: track('One') }], next: 'https://api.spotify.com/v1/me/tracks?offset=50' } },
      { body: { items: [{ item: track('Two') }], next: null } },
    ],
    withToken,
  );
  assert.deepEqual((await c.likedTracks()).map((t) => t.title), ['One', 'Two']);
  assert.equal(calls[0].url, 'https://api.spotify.com/v1/me/tracks?limit=50&offset=0');
});

test('runaway paging is cut off', async () => {
  const { c } = client(() => ({ body: { items: [], next: 'https://api.spotify.com/v1/me/tracks?offset=1' } }), withToken);
  await assert.rejects(c.likedTracks(), (e: SpotifyError) => e.code === 'failed');
});
