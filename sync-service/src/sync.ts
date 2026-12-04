// The sync engine: a one-user-at-a-time queue, an hourly scheduler, and the per-user run that mirrors
// followed Spotify playlists into the user's own Navidrome account.
import { LIKED_SONGS_ID } from '../../src/sync/api';
import type { SyncStatus } from '../../src/sync/api';
import type { Playlist, Song } from '../../src/library/subsonic';
import { SubsonicError } from '../../src/library/subsonic';
import { buildIndex as defaultBuildIndex, matchAll as defaultMatchAll } from './match';
import { findOwnPlaylist, isBadCredentials, isUnreachable, loadLibrary, makeClient, sameIds, writePlaylist } from './navidrome';
import type { SubsonicFetch } from './navidrome';
import { SpotifyClient, SpotifyError } from './spotify';
import type { TokenSet } from './spotify';
import type { PlaylistRecord, Store, UserRecord } from './store';

/** What Navidrome calls the Liked Songs playlist. */
export const LIKED_PLAYLIST_NAME = 'Liked Songs (Spotify)';

const STAR_BATCH = 100;
const FIRST_RUN_DELAY_MS = 30_000;

export type SpotifyApi = Pick<SpotifyClient, 'me' | 'playlists' | 'playlistTracks' | 'likedTracks'>;
export type SpotifyFactory = (opts: {
  refreshToken: string;
  /** Persist a rotated refresh token. */
  onRefreshToken: (token: string) => Promise<void>;
  initialToken?: TokenSet;
}) => SpotifyApi;

export function realSpotifyFactory(clientId: string): SpotifyFactory {
  return (opts) => new SpotifyClient({ clientId, ...opts });
}

/** A Spotify client for this user that saves rotated refresh tokens into the store. */
export function spotifyFor(store: Store, factory: SpotifyFactory, user: UserRecord): SpotifyApi {
  return factory({
    refreshToken: user.spotify!.refreshToken,
    onRefreshToken: async (token) => {
      await store.update(user.username, (u) => {
        if (u.spotify) u.spotify.refreshToken = token;
      });
    },
  });
}

/** A stored 'queued'/'syncing' means nothing if the queue isn't actually working on the user (e.g. after a restart). */
export function displayStatus(status: SyncStatus | undefined, busy: boolean): SyncStatus {
  if (!status) return { state: 'never', matched: 0, total: 0 };
  if ((status.state === 'queued' || status.state === 'syncing') && !busy) {
    return { ...status, state: status.lastSyncedAt ? 'ok' : 'never' };
  }
  return status;
}

export type Logger = { info(msg: string): void; error(msg: string): void };
export const consoleLogger: Logger = { info: (m) => console.log(m), error: (m) => console.error(m) };

export type EngineDeps = {
  store: Store;
  navidromeUrl: string;
  syncIntervalMinutes: number;
  /** Absent when Spotify isn't configured: the engine then has nothing to do. */
  spotify?: SpotifyFactory;
  subsonicFetch?: SubsonicFetch;
  buildIndex?: typeof defaultBuildIndex;
  matchAll?: typeof defaultMatchAll;
  now?: () => Date;
  log?: Logger;
  firstRunDelayMs?: number;
};

type Job = { username: string; /** null = every followed playlist */ playlistIds: Set<string> | null };

const MSG = {
  notOwner: "Can't sync: not your playlist. In Spotify, copy it into a playlist of your own and it'll appear here.",
  notFound: "This playlist isn't on Spotify any more.",
  relink: 'Spotify needs you to link your account again.',
  slowDown: 'Spotify asked us to slow down. Huddle will try again at the next sync.',
  navidromeSignIn: 'Your music server sign-in changed. Open Spotify sync in Huddle to reconnect.',
  navidromeDown: "Huddle can't reach your music server right now. It will try again at the next sync.",
  emptyLibrary: "Couldn't read your music library from Navidrome.",
  spotifyFailed: "Spotify didn't answer properly. Huddle will try again at the next sync.",
  navidromeRejected: "Navidrome didn't accept this playlist. Huddle will try again at the next sync.",
  unknown: 'Something went wrong syncing this playlist. Huddle will try again at the next sync.',
};

/** Thrown inside a run to say "this problem affects every playlist, stop". */
class StopRun extends Error {}

export class SyncEngine {
  private readonly queue: Job[] = [];
  private current?: string;
  private worker?: Promise<void>;
  private timers: NodeJS.Timeout[] = [];
  private stopped = false;
  private readonly now: () => Date;
  private readonly log: Logger;
  private readonly buildIndex: typeof defaultBuildIndex;
  private readonly matchAll: typeof defaultMatchAll;

  constructor(private readonly deps: EngineDeps) {
    this.now = deps.now ?? (() => new Date());
    this.log = deps.log ?? consoleLogger;
    this.buildIndex = deps.buildIndex ?? defaultBuildIndex;
    this.matchAll = deps.matchAll ?? defaultMatchAll;
  }

  /** True while the user is waiting in the queue or being synced. */
  isBusy(username: string): boolean {
    const key = username.toLowerCase();
    return this.current === key || this.queue.some((j) => j.username.toLowerCase() === key);
  }

  /**
   * Queue a sync for one playlist, or (without `playlistId`) every followed one.
   * A user already waiting isn't queued twice: the request is merged into the waiting job.
   * Resolves once the playlists are marked 'queued' in the store.
   */
  enqueue(username: string, playlistId?: string): Promise<void> {
    if (this.stopped) return Promise.resolve();
    const key = username.toLowerCase();
    const waiting = this.queue.find((j) => j.username.toLowerCase() === key);
    if (waiting) {
      if (playlistId === undefined) waiting.playlistIds = null;
      else waiting.playlistIds?.add(playlistId);
    } else {
      this.queue.push({ username, playlistIds: playlistId === undefined ? null : new Set([playlistId]) });
    }
    // Submitted before the worker starts, so the store applies 'queued' before the worker's 'syncing'.
    const marked = this.markQueued(username, playlistId);
    this.kick();
    return marked;
  }

  /** Starts the hourly timer, plus one pass shortly after start so a restart doesn't wait a whole interval. */
  start(): void {
    const every = () => this.enqueueAll();
    this.timers.push(setInterval(every, this.deps.syncIntervalMinutes * 60_000));
    this.timers.push(setTimeout(every, this.deps.firstRunDelayMs ?? FIRST_RUN_DELAY_MS));
    for (const t of this.timers) t.unref();
  }

  /** Clears the timers and waits for the job in progress. Nothing new is queued afterwards. */
  async stop(): Promise<void> {
    this.stopped = true;
    this.timers.forEach(clearTimeout); // clearTimeout also clears intervals
    this.timers = [];
    this.queue.length = 0;
    await this.worker;
  }

  /** Resolves when the queue is empty and nothing is running. */
  async whenIdle(): Promise<void> {
    while (this.worker) await this.worker;
  }

  private enqueueAll(): void {
    for (const user of this.deps.store.list()) {
      if (user.spotify?.ok && !this.isBusy(user.username)) void this.enqueue(user.username);
    }
  }

  private async markQueued(username: string, playlistId?: string): Promise<void> {
    try {
      await this.deps.store.update(username, (u) => {
        for (const [id, rec] of Object.entries(u.playlists)) {
          if (rec.followed && (playlistId === undefined || id === playlistId)) rec.status = { ...rec.status, state: 'queued', error: undefined };
        }
      });
    } catch (e) {
      this.log.error(`Couldn't mark playlists as queued: ${message(e)}`);
    }
  }

  private kick(): void {
    if (this.worker) return;
    this.worker = this.drain().finally(() => {
      this.worker = undefined;
    });
  }

  private async drain(): Promise<void> {
    for (let job = this.queue.shift(); job; job = this.queue.shift()) {
      this.current = job.username.toLowerCase();
      try {
        await this.runUser(job);
      } catch (e) {
        this.log.error(`Sync for ${job.username} failed: ${message(e)}`);
      }
      this.current = undefined;
    }
  }

  /** Writes a status for each target, keeping the counts of an earlier good sync. */
  private async setStatus(username: string, ids: string[], change: (prev: SyncStatus) => SyncStatus): Promise<void> {
    await this.deps.store.update(username, (u) => {
      for (const id of ids) {
        const rec = u.playlists[id];
        if (rec) rec.status = change(rec.status);
      }
    });
  }

  private fail(username: string, ids: string[], error: string): Promise<void> {
    return this.setStatus(username, ids, (prev) => ({ ...prev, state: 'error', error }));
  }

  private async runUser(job: Job): Promise<void> {
    const { store } = this.deps;
    const user = store.get(job.username);
    if (!user?.spotify || !this.deps.spotify) return;
    const targets = Object.entries(user.playlists)
      .filter(([id, rec]) => rec.followed && (job.playlistIds === null || job.playlistIds.has(id)))
      .map(([id]) => id);
    if (!user.spotify.ok) return void (await this.fail(user.username, targets, MSG.relink));

    await this.setStatus(user.username, targets, (prev) => ({ ...prev, state: 'syncing', error: undefined }));
    let done = 0;
    try {
      const spotify = spotifyFor(store, this.deps.spotify, user);
      const client = makeClient(this.deps.navidromeUrl, { username: user.username, ...user.navidrome }, this.deps.subsonicFetch);
      let index;
      let known: Playlist[] = [];
      if (targets.length > 0) {
        const library = await loadLibrary(client);
        if (library.length === 0) throw new StopRun(MSG.emptyLibrary);
        index = this.buildIndex(library);
        known = await client.playlists();
      }
      const spotifyPlaylists = targets.some((id) => id !== LIKED_SONGS_ID) ? await spotify.playlists() : [];

      for (const id of targets) {
        try {
          await this.syncPlaylist({ user, id, spotify, client, index: index!, known, spotifyPlaylists });
        } catch (e) {
          if (this.stopMessage(e)) throw e;
          await this.fail(user.username, [id], this.describe(e, user.username));
        }
        done++;
      }
      await store.update(user.username, (u) => {
        if (job.playlistIds === null) u.lastSyncAt = this.now().toISOString();
      });
    } catch (e) {
      // A problem for the whole run: the playlists not reached yet all get the same message.
      const rest = targets.slice(done);
      if (e instanceof SpotifyError && e.code === 'relink') {
        await store.update(user.username, (u) => {
          if (u.spotify) u.spotify.ok = false;
        });
      }
      await this.fail(user.username, rest, this.stopMessage(e) ?? this.describe(e, user.username));
    }
  }

  /** The message for a problem that makes every remaining playlist fail too (so the run stops), else undefined. */
  private stopMessage(e: unknown): string | undefined {
    if (e instanceof StopRun) return e.message;
    if (e instanceof SpotifyError && e.code === 'relink') return MSG.relink;
    if (e instanceof SpotifyError && e.code === 'rate-limited') return MSG.slowDown;
    if (isBadCredentials(e)) return MSG.navidromeSignIn;
    if (isUnreachable(e)) return MSG.navidromeDown;
    return undefined;
  }

  /** Plain-English message for a failure of one playlist (or an unexpected one). */
  private describe(e: unknown, username: string): string {
    if (e instanceof SpotifyError) {
      if (e.code === 'not-owner') return MSG.notOwner;
      if (e.code === 'not-found') return MSG.notFound;
      return MSG.spotifyFailed;
    }
    this.log.error(`Sync for ${username}: ${message(e)}`);
    return e instanceof SubsonicError ? MSG.navidromeRejected : MSG.unknown;
  }

  private async syncPlaylist(ctx: {
    user: UserRecord;
    id: string;
    spotify: SpotifyApi;
    client: ReturnType<typeof makeClient>;
    index: ReturnType<typeof defaultBuildIndex>;
    known: Playlist[];
    spotifyPlaylists: Awaited<ReturnType<SpotifyApi['playlists']>>;
  }): Promise<void> {
    const { user, id, spotify, client, index, known } = ctx;
    const liked = id === LIKED_SONGS_ID;
    const summary = ctx.spotifyPlaylists.find((p) => p.id === id);
    if (!liked && !summary) throw new SpotifyError(MSG.notFound, 'not-found');
    const name = liked ? LIKED_PLAYLIST_NAME : summary!.name;

    const tracks = liked ? await spotify.likedTracks() : await spotify.playlistTracks(id);
    const { matched, missing, songIds } = this.matchAll(index, tracks);

    const record = user.playlists[id];
    const existing = findOwnPlaylist(known, user.username, record.status.navidromePlaylistId);
    const unchanged =
      existing !== undefined &&
      existing.name === name &&
      existing.songCount === songIds.length &&
      sameIds(record.writtenSongIds, songIds);
    const navidromeId = unchanged
      ? existing.id
      : await writePlaylist(client, user.username, {
          existingId: record.status.navidromePlaylistId,
          name,
          songIds,
          knownPlaylists: known,
        });

    if (liked && user.settings.starLikedSongs) await this.starNew(client, matched.map((m) => m.match.song));

    await this.deps.store.update(user.username, (u) => {
      const rec: PlaylistRecord | undefined = u.playlists[id];
      if (!rec) return; // unlinked while we were working
      rec.name = name;
      rec.missing = missing;
      rec.writtenSongIds = songIds;
      rec.status = { state: 'ok', matched: matched.length, total: tracks.length, lastSyncedAt: this.now().toISOString(), navidromePlaylistId: navidromeId };
    });
  }

  /** Likes songs that aren't liked yet. Never unlikes anything. */
  private async starNew(client: ReturnType<typeof makeClient>, songs: Song[]): Promise<void> {
    const ids = [...new Set(songs.filter((s) => !s.starred).map((s) => s.id))];
    for (let i = 0; i < ids.length; i += STAR_BATCH) await client.star({ id: ids.slice(i, i + STAR_BATCH) });
  }
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
