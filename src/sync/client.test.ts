// Pure-logic checks for the sync service client and the Spotify linking helpers. Run with `npm test`.
import type { SpotifyPlaylist } from './api';
import {
  authHeaders,
  base64url,
  buildAuthorizeUrl,
  chooseRedirect,
  defaultSyncServerUrl,
  NETWORK_MESSAGE,
  normalizeSyncUrl,
  parseCallbackUrl,
  relativeTime,
  statusLine,
  SyncApi,
  SyncApiError,
  spotifyCovers,
} from './client';

let failures = 0;
let passes = 0;
function check(cond: unknown, label: string) {
  if (cond) passes++;
  else {
    failures++;
    console.log(`  FAIL: ${label}`);
  }
}
function eq<T>(actual: T, expected: T, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(a === e, `${label} (expected ${e}, got ${a})`);
}
async function rejects(p: Promise<unknown>, expected: { message?: string; code: string; status: number }, label: string) {
  try {
    await p;
    check(false, `${label} (expected an error)`);
  } catch (e) {
    check(
      e instanceof SyncApiError && (expected.message === undefined || e.message === expected.message) && e.code === expected.code && e.status === expected.status,
      `${label} (got ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}${e instanceof SyncApiError ? ` ${e.code} ${e.status}` : ''})`,
    );
  }
}

type Sent = { url: string; method?: string; headers?: Record<string, string>; body?: string };
function fakeFetch(status: number, body: () => Promise<unknown>, sent: Sent[] = []) {
  return async (url: string, init?: Omit<Sent, 'url'>) => {
    sent.push({ url, ...init });
    return { ok: status >= 200 && status < 300, status, json: body };
  };
}

const who = { username: 'zoë & co', token: 'abc/+=', salt: 'sa lt' };
const URIS = ['http://127.0.0.1:8081/spotify-callback', 'huddle://spotify-callback'];

async function main() {
  console.log('authHeaders');
  eq(
    authHeaders(who),
    { 'X-Navidrome-User': 'zo%C3%AB%20%26%20co', 'X-Navidrome-Token': 'abc%2F%2B%3D', 'X-Navidrome-Salt': 'sa%20lt' },
    'values are URI-encoded',
  );

  console.log('SyncApi');
  const sent: Sent[] = [];
  const api = new SyncApi('http://nas:4534', who, fakeFetch(200, async () => ({ playlists: [] }), sent));
  eq(await api.playlists(), { playlists: [] }, 'returns the parsed body');
  eq(sent[0].url, 'http://nas:4534/api/playlists', 'url');
  check(sent[0].headers?.['X-Navidrome-User'] === 'zo%C3%AB%20%26%20co', 'sends the sign-in');
  await api.follow('a/b', true);
  eq([sent[1].method, sent[1].url, sent[1].body], ['PUT', 'http://nas:4534/api/playlists/a%2Fb', '{"follow":true}'], 'follow request');
  check(sent[1].headers?.['Content-Type'] === 'application/json', 'JSON body has a content type');
  await api.sync();
  eq(sent[2].body, '{}', 'sync with no playlist sends an empty object');
  await new SyncApi('http://nas:4534', null, fakeFetch(200, async () => ({ ok: true, version: '1' }), sent)).health();
  check(!sent[3].headers?.['X-Navidrome-User'], 'open calls send no sign-in');

  await rejects(
    new SyncApi('http://x', who, async () => {
      throw new TypeError('Failed to fetch');
    }).me(),
    { message: NETWORK_MESSAGE, code: 'network', status: 0 },
    'network failure',
  );
  await rejects(
    new SyncApi('http://x', who, fakeFetch(409, async () => ({ error: 'Link Spotify again.', code: 'spotify-relink' }))).me(),
    { message: 'Link Spotify again.', code: 'spotify-relink', status: 409 },
    'ApiError body',
  );
  await rejects(
    new SyncApi('http://x', who, fakeFetch(502, async () => { throw new SyntaxError('Unexpected token <'); })).me(),
    { message: 'The sync server returned an error (HTTP 502).', code: 'server-error', status: 502 },
    'non-JSON error page',
  );
  await rejects(
    new SyncApi('http://x', who, fakeFetch(400, async () => ({ nope: 1 }))).me(),
    { message: 'The sync server returned an error (HTTP 400).', code: 'server-error', status: 400 },
    'JSON without an error field',
  );
  await rejects(
    new SyncApi('http://x', who, fakeFetch(200, async () => { throw new SyntaxError('Unexpected token <'); })).health(),
    { code: 'server-error', status: 200 },
    'a website instead of the sync server',
  );

  console.log('chooseRedirect');
  eq(chooseRedirect(URIS, { kind: 'web', origin: 'http://127.0.0.1:8081' }), { mode: 'auto', redirectUri: URIS[0] }, 'web at the registered origin is auto');
  eq(chooseRedirect(URIS, { kind: 'web', origin: 'http://localhost:8081' }), { mode: 'paste', redirectUri: URIS[0] }, 'web on localhost falls back to paste');
  eq(chooseRedirect(URIS, { kind: 'native', appUrl: 'huddle://spotify-callback' }), { mode: 'auto', redirectUri: URIS[1] }, 'dev build matches huddle://');
  eq(chooseRedirect(URIS, { kind: 'native', appUrl: 'exp://192.168.1.4:8081/--/spotify-callback' }), { mode: 'paste', redirectUri: URIS[0] }, 'Expo Go pastes with the loopback URI');
  eq(chooseRedirect(['huddle://spotify-callback', 'https://a.example/cb', 'https://b.example/cb'], { kind: 'native', appUrl: 'exp://x/--/spotify-callback' }), { mode: 'paste', redirectUri: 'https://a.example/cb' }, 'https-only list pastes with the first https');
  eq(chooseRedirect(['https://a.example/cb', 'http://[::1]:9/cb'], { kind: 'web', origin: 'https://huddle.example' }), { mode: 'paste', redirectUri: 'http://[::1]:9/cb' }, 'loopback beats https');
  eq(chooseRedirect(['https://huddle.example/spotify-callback'], { kind: 'web', origin: 'https://huddle.example' }), { mode: 'auto', redirectUri: 'https://huddle.example/spotify-callback' }, 'https web origin can match too');
  eq(chooseRedirect(['http://localhost:8081/cb', 'http://192.168.1.2/cb'], { kind: 'web', origin: 'http://x' }), null, 'localhost and plain http are not usable');
  eq(chooseRedirect(['huddle://spotify-callback'], { kind: 'native', appUrl: 'exp://x/--/spotify-callback' }), null, 'only a custom scheme, in Expo Go');
  eq(chooseRedirect([], { kind: 'web', origin: 'http://127.0.0.1:8081' }), null, 'empty list');

  console.log('buildAuthorizeUrl');
  const url = buildAuthorizeUrl({ clientId: 'cid', redirectUri: URIS[0], challenge: 'chal-_', state: 'st', scopes: ['playlist-read-private', 'user-library-read'] });
  check(url.startsWith('https://accounts.spotify.com/authorize?'), 'host and path');
  const q = new URLSearchParams(url.split('?')[1]);
  eq(Object.fromEntries(q), {
    client_id: 'cid',
    response_type: 'code',
    redirect_uri: URIS[0],
    code_challenge_method: 'S256',
    code_challenge: 'chal-_',
    state: 'st',
    scope: 'playlist-read-private user-library-read',
  }, 'every parameter, scopes space-joined');
  check(url.includes('redirect_uri=http%3A%2F%2F127.0.0.1%3A8081%2Fspotify-callback'), 'redirect uri is percent-encoded');

  console.log('parseCallbackUrl');
  eq(parseCallbackUrl('http://127.0.0.1:8081/spotify-callback?code=AQB%2Fx&state=s1'), { code: 'AQB/x', state: 's1' }, 'code and state');
  eq(parseCallbackUrl('  huddle://spotify-callback?state=s1&code=c1  '), { code: 'c1', state: 's1' }, 'custom scheme, any order, whitespace');
  eq(parseCallbackUrl('http://127.0.0.1:8081/spotify-callback?code=c1&state=s1#_=_'), { code: 'c1', state: 's1' }, 'ignores a fragment');
  eq(parseCallbackUrl('http://127.0.0.1:8081/spotify-callback?error=access_denied&state=s1'), { error: 'access_denied', state: 's1' }, 'access_denied');
  eq(parseCallbackUrl('code=c1&state=s1'), { code: 'c1', state: 's1' }, 'just the query part');
  eq(parseCallbackUrl('http://127.0.0.1:8081/spotify-callback?code=c1'), null, 'no state');
  eq(parseCallbackUrl('http://127.0.0.1:8081/spotify-callback'), null, 'nothing to read');
  eq(parseCallbackUrl('hello there'), null, 'garbage');
  eq(parseCallbackUrl(''), null, 'empty');
  eq(parseCallbackUrl('x?code=%E0%A4%A&state=s1'), null, 'a broken escape is skipped, not thrown');

  console.log('base64url / PKCE');
  // RFC 7636 appendix B: the SHA-256 octets of the verifier `dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk`
  const rfcDigest = [19, 211, 30, 150, 26, 26, 216, 236, 47, 22, 177, 12, 76, 152, 46, 8, 118, 168, 120, 173, 109, 241, 68, 86, 110, 225, 137, 74, 203, 112, 249, 195];
  eq(base64url(new Uint8Array(rfcDigest)), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM', 'RFC 7636 appendix B challenge');
  // RFC 4648 section 10 vectors, without padding
  const text = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));
  eq(['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar'].map((s) => base64url(text(s))), ['', 'Zg', 'Zm8', 'Zm9v', 'Zm9vYg', 'Zm9vYmE', 'Zm9vYmFy'], 'RFC 4648 vectors');
  eq(base64url(new Uint8Array([0xfb, 0xff, 0xbf])), '-_-_', 'uses - and _, not + and /');

  console.log('server addresses');
  eq(defaultSyncServerUrl('http://192.168.1.20:4533'), 'http://192.168.1.20:4534', 'LAN address with a port');
  eq(defaultSyncServerUrl('https://music.example.com'), 'http://music.example.com:4534', 'https becomes http');
  eq(defaultSyncServerUrl('https://example.com/navidrome'), 'http://example.com:4534', 'sub-path dropped');
  eq(defaultSyncServerUrl('http://[fd00::5]:4533'), 'http://[fd00::5]:4534', 'IPv6');
  eq(defaultSyncServerUrl('http://nas.local'), 'http://nas.local:4534', 'no port');
  eq(defaultSyncServerUrl('nonsense'), null, 'not a URL');
  eq(normalizeSyncUrl('192.168.1.20:4534'), 'http://192.168.1.20:4534', 'bare address gets http');
  eq(normalizeSyncUrl('music.example.com:4534/'), 'http://music.example.com:4534', 'bare domain stays http');
  eq(normalizeSyncUrl('https://sync.example.com'), 'https://sync.example.com', 'explicit https kept');
  eq(normalizeSyncUrl('   '), null, 'blank');

  console.log('status lines');
  const now = Date.parse('2026-01-01T12:00:00Z');
  const pl = (status: SpotifyPlaylist['status']): SpotifyPlaylist => ({ id: 'p', name: 'P', owner: 'o', trackCount: 80, syncable: true, followed: true, status });
  eq(statusLine(pl({ state: 'never', matched: 0, total: 0 }), now), 'Not synced', 'never');
  eq(statusLine(pl({ state: 'queued', matched: 0, total: 0 }), now), 'Waiting to sync…', 'queued');
  eq(statusLine(pl({ state: 'syncing', matched: 0, total: 0 }), now), 'Syncing…', 'syncing');
  eq(statusLine(pl({ state: 'ok', matched: 68, total: 80, lastSyncedAt: '2026-01-01T11:55:00Z' }), now), '68 of 80 matched · synced 5 min ago', 'ok');
  eq(statusLine(pl({ state: 'ok', matched: 1, total: 1 }), now), '1 of 1 matched', 'ok without a time');
  eq(statusLine(pl({ state: 'error', matched: 0, total: 0, error: 'Spotify said no.' }), now), 'Spotify said no.', 'error text');
  eq(relativeTime('2026-01-01T11:59:50Z', now), 'just now', 'just now');
  eq(relativeTime('2026-01-01T10:00:00Z', now), '2 hours ago', 'hours');
  eq(relativeTime('2025-12-29T12:00:00Z', now), '3 days ago', 'days');
  eq(relativeTime('2026-01-01T13:00:00Z', now), 'just now', 'a clock a little ahead is not negative');
  eq(relativeTime('garbage', now), '', 'garbage');

  console.log('spotify covers');
  const synced = pl({ state: 'ok', matched: 0, total: 8, navidromePlaylistId: 'nd1' });
  eq(spotifyCovers([{ ...synced, imageUrl: 'https://img/1' }]).nd1, 'https://img/1', 'keyed by the Navidrome playlist');
  eq(Object.keys(spotifyCovers([synced])).length, 0, 'no image, no entry');
  eq(Object.keys(spotifyCovers([{ ...pl({ state: 'never', matched: 0, total: 0 }), imageUrl: 'https://img/2' }])).length, 0, 'never synced, no entry');

  console.log(`\n${passes} passed, ${failures} failed`);
  if (failures > 0) throw new Error(`${failures} check(s) failed`);
}

// an unhandled rejection makes node exit non-zero, which fails `npm test`
void main();
