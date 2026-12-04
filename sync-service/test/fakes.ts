// Test doubles: an in-memory Navidrome (speaks just enough Subsonic) and a scriptable Spotify.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { md5 } from '../../src/library/md5';
import type { Playlist, Song } from '../../src/library/subsonic';
import { createCipher } from '../src/crypto';
import { Store } from '../src/store';
import { SpotifyError } from '../src/spotify';
import type { SpotifyPlaylistSummary } from '../src/spotify';
import type { SourceTrack } from '../src/types';
import type { SpotifyApi, SpotifyFactory } from '../src/sync';

export type Call = { endpoint: string; params: URLSearchParams };
type FakePlaylist = Playlist & { songIds: string[] };

/** A Subsonic server in memory. `fetch` is what the code under test is given. */
export class FakeNavidrome {
  users = new Map<string, string>(); // username -> password
  songs: Song[] = [];
  playlists: FakePlaylist[] = [];
  calls: Call[] = [];
  down = false;
  private nextId = 1;

  addUser(username: string, password: string): this {
    this.users.set(username, password);
    return this;
  }

  /** Credentials as the app would send them. */
  creds(username: string, password = this.users.get(username)!, salt = 'salty') {
    return { username, token: md5(password + salt), salt };
  }

  playlistsOf(owner: string): FakePlaylist[] {
    return this.playlists.filter((p) => p.owner === owner);
  }

  callsTo(endpoint: string): Call[] {
    return this.calls.filter((c) => c.endpoint === endpoint);
  }

  fetch = async (url: string) => {
    if (this.down) throw new Error('connect ECONNREFUSED');
    const u = new URL(url);
    const endpoint = u.pathname.replace('/rest/', '');
    const p = u.searchParams;
    this.calls.push({ endpoint, params: p });

    const user = p.get('u') ?? '';
    const password = this.users.get(user);
    if (password === undefined || p.get('t') !== md5(password + (p.get('s') ?? ''))) return reply({ status: 'failed', error: { code: 40, message: 'Wrong username or password' } });

    switch (endpoint) {
      case 'ping':
        return reply({ status: 'ok' });
      case 'search3': {
        const count = Number(p.get('songCount'));
        const offset = Number(p.get('songOffset'));
        return reply({ status: 'ok', searchResult3: { song: this.songs.slice(offset, offset + count) } });
      }
      case 'getPlaylists': {
        // Own playlists, plus everyone else's, as an admin (or a public listing) would see them.
        return reply({ status: 'ok', playlists: { playlist: this.playlists.map(({ songIds, ...pl }) => ({ ...pl, songCount: songIds.length })) } });
      }
      case 'createPlaylist': {
        const songIds = p.getAll('songId');
        const id = p.get('playlistId');
        if (id) {
          const existing = this.playlists.find((x) => x.id === id);
          if (!existing) return reply({ status: 'failed', error: { code: 70, message: 'not found' } });
          existing.songIds = songIds;
          return reply({ status: 'ok', playlist: { id } });
        }
        const created: FakePlaylist = { id: `pl-${this.nextId++}`, name: p.get('name') ?? '', owner: user, songIds };
        this.playlists.push(created);
        return reply({ status: 'ok', playlist: { id: created.id, name: created.name } });
      }
      case 'updatePlaylist': {
        const pl = this.playlists.find((x) => x.id === p.get('playlistId'));
        if (!pl) return reply({ status: 'failed', error: { code: 70, message: 'not found' } });
        if (p.has('name')) pl.name = p.get('name')!;
        if (p.has('comment')) pl.comment = p.get('comment')!;
        pl.songIds.push(...p.getAll('songIdToAdd'));
        return reply({ status: 'ok' });
      }
      case 'star':
        for (const id of p.getAll('id')) {
          const song = this.songs.find((s) => s.id === id);
          if (song) song.starred = '2026-01-01T00:00:00Z';
        }
        return reply({ status: 'ok' });
      default:
        return reply({ status: 'failed', error: { code: 0, message: `unhandled ${endpoint}` } });
    }
  };
}

const reply = (body: object) => ({ ok: true, status: 200, json: async () => ({ 'subsonic-response': body }) });

export const song = (id: string, title: string, artist: string, extra: Partial<Song> = {}): Song => ({ id, title, artist, ...extra });
export const track = (title: string, artist: string): SourceTrack => ({ title, artists: [artist] });

/** One Spotify account's worth of data. Set `failWith` to make a call throw. */
export class FakeSpotify implements SpotifyApi {
  account = { id: 'spot-1', displayName: 'Alex' };
  lists: SpotifyPlaylistSummary[] = [];
  tracks: Record<string, SourceTrack[]> = {};
  liked: SourceTrack[] = [];
  failWith: Partial<Record<'playlists' | 'playlistTracks' | 'likedTracks', SpotifyError>> = {};
  /** Calls made, in order, as "playlistTracks:<id>" etc. */
  log: string[] = [];
  /** When set, simulates Spotify rotating the refresh token on the first call. */
  rotateTo?: string;
  onRefreshToken?: (t: string) => Promise<void>;
  /** Called at the start of every playlistTracks, so tests can observe or delay the run. */
  hook?: (id: string) => Promise<void>;

  private async enter(name: 'playlists' | 'playlistTracks' | 'likedTracks', detail?: string) {
    this.log.push(detail ? `${name}:${detail}` : name);
    if (this.rotateTo) {
      const t = this.rotateTo;
      this.rotateTo = undefined;
      await this.onRefreshToken?.(t);
    }
    if (this.failWith[name]) throw this.failWith[name];
  }

  async me() {
    return this.account;
  }
  async playlists() {
    await this.enter('playlists');
    return this.lists;
  }
  async playlistTracks(id: string) {
    await this.enter('playlistTracks', id);
    await this.hook?.(id);
    return this.tracks[id] ?? [];
  }
  async likedTracks() {
    await this.enter('likedTracks');
    return this.liked;
  }

  /** A factory handing out this one fake (and wiring its token-rotation callback). */
  factory: SpotifyFactory = (opts) => {
    this.onRefreshToken = opts.onRefreshToken;
    return this;
  };
}

export const summary = (id: string, name: string, extra: Partial<SpotifyPlaylistSummary> = {}): SpotifyPlaylistSummary => ({
  id,
  name,
  ownerId: 'spot-1',
  ownerName: 'Alex',
  collaborative: false,
  trackCount: 0,
  ...extra,
});

/** A store in a throwaway folder. Call `cleanup()` when done. */
export async function tempStore(): Promise<{ store: Store; dir: string; cleanup: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), 'huddle-sync-test-'));
  const store = await Store.open(join(dir, 'huddle-sync.json'), createCipher('x'.repeat(40)));
  return { store, dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

export const NAVIDROME_URL = 'http://navidrome.test:4533';
