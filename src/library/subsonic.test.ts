// Pure-logic checks for the Navidrome (Subsonic) client. Run with `npm test`.
import {
  buildQuery,
  isAbort,
  normalizeServerUrl,
  songFileName,
  SubsonicClient,
  SubsonicError,
  unwrapResponse,
} from './subsonic';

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
async function rejects(p: Promise<unknown>, match: RegExp, label: string) {
  try {
    await p;
    check(false, `${label} (expected an error)`);
  } catch (e) {
    check(e instanceof SubsonicError && match.test(e.message), `${label} (got ${e instanceof Error ? e.message : String(e)})`);
  }
}

const ok = (body: Record<string, unknown>) => ({ 'subsonic-response': { status: 'ok', version: '1.16.1', ...body } });

type Call = { url: string };
function fakeFetch(responses: Record<string, unknown>, calls: Call[] = [], status = 200) {
  return async (url: string) => {
    calls.push({ url });
    const endpoint = /\/rest\/([a-zA-Z0-9]+)\?/.exec(url)?.[1] ?? '';
    return { ok: status >= 200 && status < 300, status, json: async () => responses[endpoint] ?? ok({}) };
  };
}

async function main() {
  console.log('normalizeServerUrl');
  eq(normalizeServerUrl('music.example.com'), 'https://music.example.com', 'bare domain gets https');
  eq(normalizeServerUrl('  192.168.1.5:4533 '), 'http://192.168.1.5:4533', 'LAN IP gets http');
  eq(normalizeServerUrl('nas.local:4533'), 'http://nas.local:4533', '.local gets http');
  eq(normalizeServerUrl('http://host:4533/app/#/album/123'), 'http://host:4533', 'strips the web app path');
  eq(normalizeServerUrl('https://example.com/navidrome/'), 'https://example.com/navidrome', 'keeps a sub-path, drops trailing slash');
  eq(normalizeServerUrl('https://example.com/rest/ping.view'), 'https://example.com', 'strips /rest');
  eq(normalizeServerUrl('HTTPS://Example.com'), 'https://Example.com', 'lower-cases the scheme');
  eq(normalizeServerUrl(''), null, 'empty');
  eq(normalizeServerUrl('not a server'), null, 'spaces');

  console.log('buildQuery / unwrapResponse / songFileName');
  eq(buildQuery({ a: 1, b: 'x y&z', c: undefined, d: true }), 'a=1&b=x%20y%26z&d=true', 'encodes and skips undefined');
  eq(buildQuery({ id: 'p', songIdToAdd: ['1', '2'], none: [], n: [0] }), 'id=p&songIdToAdd=1&songIdToAdd=2&n=0', 'arrays repeat the key, empty arrays vanish');
  eq(unwrapResponse(ok({ ping: 1 })).ping, 1, 'ok response');
  try {
    unwrapResponse({ 'subsonic-response': { status: 'failed', error: { code: 40, message: 'Wrong username or password' } } });
    check(false, 'failed response throws');
  } catch (e) {
    check(e instanceof SubsonicError && e.code === 40 && /Wrong username/.test(e.message), 'code 40 → readable message');
  }
  try {
    unwrapResponse({ hello: 'world' });
    check(false, 'non-Subsonic JSON throws');
  } catch (e) {
    check(e instanceof SubsonicError && /isn't a Navidrome/.test(e.message), 'non-Subsonic JSON → readable message');
  }
  eq(songFileName({ title: 'Song/Name?', artist: 'AC:DC' }), 'AC DC - Song Name.mp3', 'unsafe characters removed');
  eq(songFileName({ title: 'Solo' }), 'Solo.mp3', 'no artist');
  eq(songFileName({ title: '' }), 'Untitled.mp3', 'no title');

  console.log('SubsonicClient');
  const config = { url: 'https://music.example.com', username: 'yo han', token: 'abc', salt: 'def' };
  const calls: Call[] = [];
  const client = new SubsonicClient(
    config,
    fakeFetch(
      {
        getAlbumList2: ok({ albumList2: { album: { id: 'a1', name: 'Only One' } } }),
        getAlbum: ok({ album: { id: 'a1', name: 'Album', artist: 'Band', song: [{ id: 's1', title: 'One' }, { id: 's2', title: 'Two' }] } }),
        getPlaylists: ok({ playlists: {} }),
        getPlaylist: ok({ playlist: { id: 'p1', name: 'Plane', entry: { id: 's9', title: 'Nine' } } }),
        search3: ok({ searchResult3: { album: [{ id: 'a2', name: 'Found' }], song: [{ id: 's3', title: 'Hit' }] } }),
      },
      calls,
    ),
  );
  await client.ping();
  const u = calls[0].url;
  check(u.startsWith('https://music.example.com/rest/ping?'), 'ping URL');
  for (const part of ['u=yo%20han', 't=abc', 's=def', 'v=1.16.1', 'c=huddle', 'f=json']) check(u.includes(part), `ping URL has ${part}`);
  eq((await client.albums('newest', 10)).map((a) => a.id), ['a1'], 'single album object becomes an array');
  check(calls[1].url.includes('type=newest') && calls[1].url.includes('size=10'), 'album list params');
  const album = await client.album('a1');
  eq([album.album.name, album.songs.length], ['Album', 2], 'album with songs');
  check(!('song' in album.album), 'songs split out of the album');
  eq(await client.playlists(), [], 'no playlists');
  eq((await client.playlist('p1')).songs.map((s) => s.id), ['s9'], 'playlist entries');
  const found = await client.search('hit');
  eq([found.albums.length, found.songs.length], [1, 1], 'search results');
  eq((await client.searchSongs('', 500, 1000)).map((s) => s.id), ['s3'], 'searchSongs returns songs');
  check(/query=&/.test(calls[calls.length - 1].url) && calls[calls.length - 1].url.includes('songOffset=1000') && calls[calls.length - 1].url.includes('albumCount=0'), 'searchSongs pages songs only');
  await client.replacePlaylistSongs('p1', ['s1', 's2']);
  check(/createPlaylist\?.*playlistId=p1.*songId=s1&songId=s2/.test(calls[calls.length - 1].url), 'replacePlaylistSongs uses createPlaylist with playlistId');
  await client.updatePlaylist('p1', { comment: 'Hi there' });
  check(calls[calls.length - 1].url.includes('comment=Hi%20there'), 'updatePlaylist sets a comment');
  await client.star({ id: ['s1', 's2'] });
  check(calls[calls.length - 1].url.includes('id=s1&id=s2'), 'star several songs at once');
  const stream = client.streamUrl('s1');
  check(stream.includes('/rest/stream?') && stream.includes('id=s1') && stream.includes('format=mp3') && stream.includes('maxBitRate=256'), 'stream URL asks for MP3');

  await rejects(new SubsonicClient(config, fakeFetch({}, [], 404)).ping(), /no music server/, 'HTTP 404');
  await rejects(
    new SubsonicClient(config, async () => {
      throw new Error('Network request failed');
    }).ping(),
    /Couldn't reach the server/,
    'network failure',
  );
  await rejects(
    new SubsonicClient(config, fakeFetch({ ping: { 'subsonic-response': { status: 'failed', error: { code: 40 } } } })).ping(),
    /Wrong username or password/,
    'bad password',
  );

  console.log('SubsonicClient: new methods');
  const c2: Call[] = [];
  const client2 = new SubsonicClient(
    config,
    fakeFetch(
      {
        search3: ok({ searchResult3: { artist: { id: 'r1', name: 'Band' }, album: [], song: [{ id: 's3', title: 'Hit' }] } }),
        getArtists: ok({ artists: { index: [{ name: 'A', artist: [{ id: 'r1', name: 'Abba' }] }, { name: 'B', artist: { id: 'r2', name: 'Bjork' } }, { name: 'C' }] } }),
        getArtist: ok({ artist: { id: 'r1', name: 'Abba', album: { id: 'a1', name: 'Arrival' } } }),
        getStarred2: ok({ starred2: { song: { id: 's1', title: 'One', starred: '2026-01-01T00:00:00Z' }, album: [{ id: 'a1', name: 'A' }] } }),
        getGenres: ok({ genres: { genre: [{ value: 'Rock', songCount: 5 }, { value: 'Jazz', songCount: 50 }, { value: 'Folk' }] } }),
        getSongsByGenre: ok({ songsByGenre: { song: [{ id: 's5', title: 'Five' }] } }),
        getRandomSongs: ok({ randomSongs: { song: { id: 's6', title: 'Six' } } }),
        getAlbumList2: ok({ albumList2: { album: [{ id: 'a9', name: 'Nine' }] } }),
        createPlaylist: ok({ playlist: { id: 'p7', name: 'New', songCount: 2 } }),
      },
      c2,
    ),
  );
  const sr = await client2.search('hit');
  const sp = new URL(c2[0].url).searchParams;
  eq([sp.get('query'), sp.get('artistCount'), sp.get('albumCount'), sp.get('songCount')], ['hit', '10', '20', '50'], 'search3 counts');
  eq([sr.artists.map((a) => a.id), sr.albums, sr.songs.map((x) => x.id)], [['r1'], [], ['s3']], 'search: single artist object, empty albums');
  eq((await client2.artists()).map((a) => a.id), ['r1', 'r2'], 'artists flattened across index letters (object and array, empty group)');
  const art = await client2.artist('r1');
  eq([art.artist.name, art.albums.map((a) => a.id), 'album' in art.artist], ['Abba', ['a1'], false], 'artist with albums split out');
  eq(new URL(c2[2].url).searchParams.get('id'), 'r1', 'getArtist id');
  eq(await client2.topSongs('Abba'), [], 'topSongs with no entry → []');
  const ts = new URL(c2[3].url).searchParams;
  eq([ts.get('artist'), ts.get('count')], ['Abba', '10'], 'getTopSongs params (default count 10)');
  await client2.topSongs('Abba', 3);
  eq(new URL(c2[4].url).searchParams.get('count'), '3', 'topSongs custom count');
  const st = await client2.starred();
  eq([st.artists, st.albums.length, st.songs.map((x) => x.id)], [[], 1, ['s1']], 'starred2 parsing');
  await client2.star({ id: 's1' });
  await client2.unstar({ albumId: 'a1' });
  await client2.star({ artistId: 'r1' });
  eq([new URL(c2[6].url).pathname.split('/').pop(), new URL(c2[6].url).searchParams.get('id')], ['star', 's1'], 'star song');
  eq([new URL(c2[7].url).pathname.split('/').pop(), new URL(c2[7].url).searchParams.get('albumId')], ['unstar', 'a1'], 'unstar album');
  eq(new URL(c2[8].url).searchParams.get('artistId'), 'r1', 'star artist');
  eq(new URL(c2[8].url).searchParams.has('id'), false, 'star artist sends no id');
  await client2.scrobble('s1', false);
  const sc = new URL(c2[9].url).searchParams;
  eq([sc.get('id'), sc.get('submission')], ['s1', 'false'], 'scrobble now-playing');
  await client2.scrobble('s1', true);
  eq(new URL(c2[10].url).searchParams.get('submission'), 'true', 'scrobble submission');
  eq((await client2.genres()).map((g) => g.value), ['Jazz', 'Rock', 'Folk'], 'genres sorted by songCount desc');
  eq((await client2.songsByGenre('Rock & Roll')).map((x) => x.id), ['s5'], 'songsByGenre');
  const gp = new URL(c2[12].url).searchParams;
  eq([gp.get('genre'), gp.get('count'), gp.get('offset')], ['Rock & Roll', '50', '0'], 'songsByGenre params');
  eq((await client2.randomSongs(5)).map((x) => x.id), ['s6'], 'randomSongs single object → array');
  eq(new URL(c2[13].url).searchParams.get('size'), '5', 'randomSongs size');
  await client2.albumsByGenre('Rock');
  const ag = new URL(c2[14].url).searchParams;
  eq([ag.get('type'), ag.get('genre'), ag.get('size')], ['byGenre', 'Rock', '60'], 'albumsByGenre params');
  const pl = await client2.createPlaylist('New', ['1', '2']);
  eq([pl.id, new URL(c2[15].url).searchParams.getAll('songId'), new URL(c2[15].url).searchParams.get('name')], ['p7', ['1', '2'], 'New'], 'createPlaylist');
  await client2.createPlaylist('Empty');
  eq(new URL(c2[16].url).searchParams.has('songId'), false, 'createPlaylist without songs');
  await rejects(new SubsonicClient(config, fakeFetch({})).createPlaylist('x'), /confirm the new playlist/, 'createPlaylist without a playlist in the reply');
  await client2.updatePlaylist('p7', { name: 'Renamed', songIdsToAdd: ['3', '4'], songIndexesToRemove: [0, 2] });
  const up = new URL(c2[17].url).searchParams;
  eq(
    [up.get('playlistId'), up.get('name'), up.getAll('songIdToAdd'), up.getAll('songIndexToRemove')],
    ['p7', 'Renamed', ['3', '4'], ['0', '2']],
    'updatePlaylist params',
  );
  await client2.deletePlaylist('p7');
  eq([new URL(c2[18].url).pathname.split('/').pop(), new URL(c2[18].url).searchParams.get('id')], ['deletePlaylist', 'p7'], 'deletePlaylist');

  console.log('playbackUrl');
  const pb = (suffix?: string) => new URL(client2.playbackUrl({ id: 'x 1', suffix })).searchParams;
  for (const suffix of ['mp3', 'M4A', 'aac', 'mp4']) {
    const p = pb(suffix);
    eq([p.get('format'), p.has('maxBitRate'), p.get('estimateContentLength'), p.get('id')], ['raw', false, 'true', 'x 1'], `raw for ${suffix}`);
  }
  for (const suffix of ['flac', 'ogg', 'opus', undefined]) {
    const p = pb(suffix);
    eq([p.get('format'), p.get('maxBitRate'), p.get('estimateContentLength')], ['mp3', '320', 'true'], `mp3/320 for ${suffix}`);
  }
  check(client2.playbackUrl({ id: 'a' }).includes('/rest/stream?'), 'playbackUrl uses stream');

  console.log('abort / signal');
  const hanging = (calls2: Call[]) => (url: string, init?: { signal?: AbortSignal }) => {
    calls2.push({ url });
    return new Promise<never>((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('The operation was aborted')));
    });
  };
  const c3: Call[] = [];
  const ctl = new AbortController();
  const pending = new SubsonicClient(config, hanging(c3)).search('x', ctl.signal);
  ctl.abort();
  try {
    await pending;
    check(false, 'external abort rejects');
  } catch (e) {
    check(isAbort(e), 'external abort is recognised by isAbort');
    check(!(e instanceof SubsonicError) && !/didn't answer in time/.test((e as Error).message), 'external abort does not show the timeout message');
  }
  const done = new AbortController();
  done.abort();
  const c4: Call[] = [];
  try {
    await new SubsonicClient(config, hanging(c4)).artists(done.signal);
    check(false, 'pre-aborted signal rejects');
  } catch (e) {
    check(isAbort(e) && c4.length === 0, 'pre-aborted signal rejects without fetching');
  }
  check(!isAbort(new SubsonicError('x')) && !isAbort('AbortError') && !isAbort(null), 'isAbort is false for other values');
  eq((await client2.albums('newest', 10, 0, new AbortController().signal)).map((a) => a.id), ['a9'], 'live signal does not disturb a normal call');

  console.log(`\n${passes} passed, ${failures} failed`);
  if (failures > 0) throw new Error(`${failures} check(s) failed`);
}

// an unhandled rejection makes node exit non-zero, which fails `npm test`
void main();
