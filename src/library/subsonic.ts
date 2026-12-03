// Client for the Subsonic API, which Navidrome (and other self-hosted music servers) speak.
// Spec: https://www.subsonic.org/pages/api.jsp and https://opensubsonic.netlify.app
//
// Pure TypeScript with no React Native imports, so it can be unit-tested with plain node.
// Hashing the password needs MD5, which lives in md5.ts.

/** Where the server is and who we are. `token` = md5(password + salt); the password itself is never kept. */
export type ServerConfig = {
  /** Base URL, e.g. "https://music.example.com" (no trailing slash, no "/rest"). */
  url: string;
  username: string;
  token: string;
  salt: string;
};

export type Song = {
  id: string;
  title: string;
  artist?: string;
  album?: string;
  albumId?: string;
  /** Seconds. */
  duration?: number;
  coverArt?: string;
  track?: number;
  suffix?: string;
  bitRate?: number;
  artistId?: string;
  year?: number;
  genre?: string;
  /** ISO date the song was liked (present only when it is). */
  starred?: string;
  playCount?: number;
  contentType?: string;
  /** OpenSubsonic: the recording's ISRC codes, when the file is tagged with them. */
  isrc?: string[];
  /** OpenSubsonic: every artist credited on the song (`artist` is one display string). */
  artists?: { id?: string; name: string }[];
};

export type Album = {
  id: string;
  name: string;
  artist?: string;
  coverArt?: string;
  songCount?: number;
  /** Seconds. */
  duration?: number;
  year?: number;
  artistId?: string;
  genre?: string;
  starred?: string;
  playCount?: number;
  created?: string;
};

export type Playlist = {
  id: string;
  name: string;
  songCount?: number;
  duration?: number;
  coverArt?: string;
  owner?: string;
  public?: boolean;
  created?: string;
  changed?: string;
  comment?: string;
};

export type Artist = {
  id: string;
  name: string;
  coverArt?: string;
  albumCount?: number;
  artistImageUrl?: string;
  starred?: string;
};

export type Genre = { value: string; songCount?: number; albumCount?: number };

/** Each field may list several ids to star or unstar them in one call. */
export type StarTarget = { id?: string | string[]; albumId?: string; artistId?: string };

export type SearchResult = { artists: Artist[]; albums: Album[]; songs: Song[] };

export type AlbumListType = 'newest' | 'recent' | 'frequent' | 'random' | 'alphabeticalByName' | 'starred';

export class SubsonicError extends Error {
  /** Subsonic error code (40 = wrong username or password, 70 = not found), or HTTP status for transport errors. */
  code?: number;
  constructor(message: string, code?: number) {
    super(message);
    this.name = 'SubsonicError';
    this.code = code;
  }
}

export const API_VERSION = '1.16.1';
export const CLIENT_NAME = 'huddle';
/** Songs are fetched as MP3 so they play on both iOS and Android, at a size that's quick to share. */
export const DOWNLOAD_FORMAT = 'mp3';
export const DOWNLOAD_MAX_BITRATE = 256;
const TIMEOUT_MS = 15_000;
/** Containers every phone's player can decode as-is; anything else is transcoded to MP3. */
const DIRECT_PLAY_SUFFIXES = new Set(['mp3', 'm4a', 'aac', 'mp4']);

type Param = string | number | boolean | undefined;
type Params = Record<string, Param | readonly Param[]>;

/** Rejection for a call the caller cancelled with its own AbortSignal. */
export function abortError(): Error {
  const e = new Error('Request cancelled.');
  e.name = 'AbortError';
  return e;
}

export function isAbort(e: unknown): boolean {
  return e instanceof Error && e.name === 'AbortError';
}

/**
 * Turn whatever the user typed into a base URL:
 * "music.example.com" → "https://music.example.com", "192.168.1.5:4533" → "http://192.168.1.5:4533".
 * Strips a trailing "/", "/rest" or Navidrome's web-app path ("/app/#/album/...").
 * Returns null if it isn't a usable address.
 */
export function normalizeServerUrl(input: string): string | null {
  let s = input.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) {
    const hostPart = s.split(/[/:]/)[0];
    // Plain IPs, localhost and *.local names are almost always home servers without HTTPS.
    const local = /^(\d{1,3}\.){3}\d{1,3}$/.test(hostPart) || hostPart === 'localhost' || hostPart.endsWith('.local');
    s = `${local ? 'http' : 'https'}://${s}`;
  }
  const m = /^(https?):\/\/([^/?#\s]+)([^?#\s]*)([?#]\S*)?$/i.exec(s);
  if (!m) return null;
  const [, scheme, host] = m;
  let path = m[3];
  path = path.replace(/\/app(\/.*)?$/i, '').replace(/\/rest(\/.*)?$/i, '').replace(/\/+$/, '');
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host) && !/^\[[0-9a-f:]+\](:\d{1,5})?$/i.test(host)) return null;
  return `${scheme.toLowerCase()}://${host}${path}`;
}

/** "a=1&b=x%20y"; an array repeats its key ("id=1&id=2"). (React Native's URLSearchParams is incomplete, so build it by hand.) */
export function buildQuery(params: Params): string {
  return Object.entries(params)
    .flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).map((item) => [k, item] as const))
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
}

/** Unwrap `{"subsonic-response": {...}}`, throwing a readable error for `status: "failed"`. */
export function unwrapResponse(json: unknown): Record<string, unknown> {
  const r = (json as { 'subsonic-response'?: Record<string, unknown> } | null)?.['subsonic-response'];
  if (!r || typeof r !== 'object') throw new SubsonicError("That address answered, but it isn't a Navidrome (Subsonic) server.");
  if (r.status !== 'ok') {
    const err = (r.error ?? {}) as { code?: number; message?: string };
    throw new SubsonicError(friendlyError(err.code, err.message), err.code);
  }
  return r;
}

function friendlyError(code: number | undefined, message: string | undefined): string {
  switch (code) {
    case 40:
      return 'Wrong username or password.';
    case 41:
      return "This server doesn't allow token sign-in. Ask the server owner to check its settings.";
    case 50:
      return "Your account isn't allowed to do that on this server.";
    case 70:
      return "That item isn't on the server any more.";
    default:
      return message || `The server returned an error${code !== undefined ? ` (code ${code})` : ''}.`;
  }
}

type IndexGroup = { artist?: Artist | Artist[] };

const asArray = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

/** Safe, readable file name for a song: "Artist - Title.mp3". Used as the session title too. */
export function songFileName(song: Pick<Song, 'title' | 'artist'>, ext = DOWNLOAD_FORMAT): string {
  const base = [song.artist, song.title].filter(Boolean).join(' - ') || 'Untitled';
  const clean = base
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return `${clean || 'Untitled'}.${ext}`;
}

type FetchFn = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class SubsonicClient {
  constructor(
    readonly config: ServerConfig,
    private fetchFn: FetchFn = (url, init) => fetch(url, init),
  ) {}

  /** Query string with the auth parameters every call needs. */
  private auth(extra: Params = {}) {
    return buildQuery({
      u: this.config.username,
      t: this.config.token,
      s: this.config.salt,
      v: API_VERSION,
      c: CLIENT_NAME,
      f: 'json',
      ...extra,
    });
  }

  url(endpoint: string, extra: Params = {}) {
    return `${this.config.url}/rest/${endpoint}?${this.auth(extra)}`;
  }

  private async call(endpoint: string, extra: Params = {}, signal?: AbortSignal) {
    if (signal?.aborted) throw abortError();
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, TIMEOUT_MS);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort);
    let res;
    try {
      res = await this.fetchFn(this.url(endpoint, extra), { signal: controller.signal });
    } catch (e) {
      if (signal?.aborted) throw abortError();
      throw new SubsonicError(
        timedOut
          ? "The server didn't answer in time. Check the address, and that you're online."
          : `Couldn't reach the server. Check the address, and that you're online. (${e instanceof Error ? e.message : String(e)})`,
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
    if (!res.ok) {
      throw new SubsonicError(
        res.status === 404
          ? "Found a website at that address, but no music server. Check the address."
          : `The server returned HTTP ${res.status}.`,
        res.status,
      );
    }
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new SubsonicError("That address answered, but it isn't a Navidrome (Subsonic) server.");
    }
    return unwrapResponse(json);
  }

  /** Checks the address and the credentials. */
  async ping(): Promise<void> {
    await this.call('ping');
  }

  async albums(type: AlbumListType = 'newest', size = 60, offset = 0, signal?: AbortSignal): Promise<Album[]> {
    const r = await this.call('getAlbumList2', { type, size, offset }, signal);
    return asArray((r.albumList2 as { album?: Album | Album[] } | undefined)?.album);
  }

  async albumsByGenre(genre: string, size = 60, signal?: AbortSignal): Promise<Album[]> {
    const r = await this.call('getAlbumList2', { type: 'byGenre', genre, size }, signal);
    return asArray((r.albumList2 as { album?: Album | Album[] } | undefined)?.album);
  }

  async album(id: string, signal?: AbortSignal): Promise<{ album: Album; songs: Song[] }> {
    const r = await this.call('getAlbum', { id }, signal);
    const a = (r.album ?? {}) as Album & { song?: Song | Song[] };
    const { song, ...album } = a;
    return { album, songs: asArray(song) };
  }

  async playlists(signal?: AbortSignal): Promise<Playlist[]> {
    const r = await this.call('getPlaylists', {}, signal);
    return asArray((r.playlists as { playlist?: Playlist | Playlist[] } | undefined)?.playlist);
  }

  async playlist(id: string, signal?: AbortSignal): Promise<{ playlist: Playlist; songs: Song[] }> {
    const r = await this.call('getPlaylist', { id }, signal);
    const p = (r.playlist ?? {}) as Playlist & { entry?: Song | Song[] };
    const { entry, ...playlist } = p;
    return { playlist, songs: asArray(entry) };
  }

  async search(query: string, signal?: AbortSignal): Promise<SearchResult> {
    const r = await this.call('search3', { query, artistCount: 10, albumCount: 20, songCount: 50 }, signal);
    const res = (r.searchResult3 ?? {}) as { artist?: Artist | Artist[]; album?: Album | Album[]; song?: Song | Song[] };
    return { artists: asArray(res.artist), albums: asArray(res.album), songs: asArray(res.song) };
  }

  /** Songs only, paged with `offset`. An empty query lists the whole library (OpenSubsonic requires servers to support it). */
  async searchSongs(query: string, count = 500, offset = 0, signal?: AbortSignal): Promise<Song[]> {
    const r = await this.call('search3', { query, artistCount: 0, albumCount: 0, songCount: count, songOffset: offset }, signal);
    return asArray((r.searchResult3 as { song?: Song | Song[] } | undefined)?.song);
  }

  /** All artists, flattened across the A-Z index groups. */
  async artists(signal?: AbortSignal): Promise<Artist[]> {
    const r = await this.call('getArtists', {}, signal);
    const groups = asArray((r.artists as { index?: IndexGroup | IndexGroup[] } | undefined)?.index);
    return groups.flatMap((g) => asArray(g.artist));
  }

  async artist(id: string, signal?: AbortSignal): Promise<{ artist: Artist; albums: Album[] }> {
    const r = await this.call('getArtist', { id }, signal);
    const a = (r.artist ?? {}) as Artist & { album?: Album | Album[] };
    const { album, ...artist } = a;
    return { artist, albums: asArray(album) };
  }

  /** The artist's most-played songs (Last.fm-backed on Navidrome); empty when the server has none. */
  async topSongs(artistName: string, count = 10, signal?: AbortSignal): Promise<Song[]> {
    const r = await this.call('getTopSongs', { artist: artistName, count }, signal);
    return asArray((r.topSongs as { song?: Song | Song[] } | undefined)?.song);
  }

  async starred(signal?: AbortSignal): Promise<{ artists: Artist[]; albums: Album[]; songs: Song[] }> {
    const r = await this.call('getStarred2', {}, signal);
    const s = (r.starred2 ?? {}) as { artist?: Artist | Artist[]; album?: Album | Album[]; song?: Song | Song[] };
    return { artists: asArray(s.artist), albums: asArray(s.album), songs: asArray(s.song) };
  }

  async star(target: StarTarget): Promise<void> {
    await this.call('star', { ...target });
  }

  async unstar(target: StarTarget): Promise<void> {
    await this.call('unstar', { ...target });
  }

  /** `submission: false` reports "now playing"; `true` records a finished listen. */
  async scrobble(id: string, submission: boolean): Promise<void> {
    await this.call('scrobble', { id, submission });
  }

  /** Genres, biggest first. */
  async genres(signal?: AbortSignal): Promise<Genre[]> {
    const r = await this.call('getGenres', {}, signal);
    const list = asArray((r.genres as { genre?: Genre | Genre[] } | undefined)?.genre);
    return [...list].sort((a, b) => (b.songCount ?? 0) - (a.songCount ?? 0));
  }

  async songsByGenre(genre: string, count = 50, offset = 0, signal?: AbortSignal): Promise<Song[]> {
    const r = await this.call('getSongsByGenre', { genre, count, offset }, signal);
    return asArray((r.songsByGenre as { song?: Song | Song[] } | undefined)?.song);
  }

  async randomSongs(size = 50, signal?: AbortSignal): Promise<Song[]> {
    const r = await this.call('getRandomSongs', { size }, signal);
    return asArray((r.randomSongs as { song?: Song | Song[] } | undefined)?.song);
  }

  async createPlaylist(name: string, songIds: string[] = []): Promise<Playlist> {
    const r = await this.call('createPlaylist', { name, songId: songIds });
    const playlist = (r.playlist ?? {}) as Playlist;
    if (!playlist.id) throw new SubsonicError("The server didn't confirm the new playlist.");
    return playlist;
  }

  /** Replaces every song in the playlist, in this order (createPlaylist with a playlistId). */
  async replacePlaylistSongs(id: string, songIds: string[]): Promise<void> {
    await this.call('createPlaylist', { playlistId: id, songId: songIds });
  }

  async updatePlaylist(
    id: string,
    change: { name?: string; comment?: string; songIdsToAdd?: string[]; songIndexesToRemove?: number[] },
  ): Promise<void> {
    await this.call('updatePlaylist', {
      playlistId: id,
      name: change.name,
      comment: change.comment,
      songIdToAdd: change.songIdsToAdd,
      songIndexToRemove: change.songIndexesToRemove,
    });
  }

  async deletePlaylist(id: string): Promise<void> {
    await this.call('deletePlaylist', { id });
  }

  /** Download URL: transcoded to MP3 (Navidrome sends the original if it's already a small enough MP3). */
  streamUrl(songId: string) {
    return this.url('stream', { id: songId, format: DOWNLOAD_FORMAT, maxBitRate: DOWNLOAD_MAX_BITRATE });
  }

  /** Streaming URL for playback: the original file when every phone can decode it, else a 320 kbps MP3. */
  playbackUrl(song: Pick<Song, 'id' | 'suffix'>) {
    const direct = DIRECT_PLAY_SUFFIXES.has((song.suffix ?? '').toLowerCase());
    return this.url('stream', {
      id: song.id,
      estimateContentLength: true,
      ...(direct ? { format: 'raw' } : { format: 'mp3', maxBitRate: 320 }),
    });
  }

  coverUrl(coverArtId: string, size = 300) {
    return this.url('getCoverArt', { id: coverArtId, size });
  }
}
