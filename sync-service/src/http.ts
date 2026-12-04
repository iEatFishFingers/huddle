// The HTTP API the Huddle app talks to (contract: src/sync/api.ts). JSON in and out, no cookies.
import { createHash } from 'node:crypto';
import { createServer as createHttpServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { AUTH_HEADERS, LIKED_SONGS_ID } from '../../src/sync/api';
import type {
  ApiError,
  ApiErrorCode,
  ConfigResponse,
  ImportResponse,
  MeResponse,
  PlaylistResponse,
  PlaylistsResponse,
  SpotifyPlaylist,
} from '../../src/sync/api';
import { SubsonicError } from '../../src/library/subsonic';
import type { Config } from './config';
import { SPOTIFY_SCOPES } from './config';
import { CsvError, parseExportifyCsv } from './csv';
import { buildIndex as defaultBuildIndex, matchAll as defaultMatchAll } from './match';
import { loadLibrary, makeClient, NavidromeUnavailableError, verifyUser, writePlaylist } from './navidrome';
import type { SubsonicFetch } from './navidrome';
import { SpotifyError, exchangeCode as defaultExchangeCode } from './spotify';
import type { SyncEngine, Logger, SpotifyFactory } from './sync';
import { LIKED_PLAYLIST_NAME, consoleLogger, displayStatus, spotifyFor } from './sync';
import type { Store, UserRecord } from './store';

const BODY_LIMIT = 6 * 1024 * 1024;
const CSV_LIMIT = 5 * 1024 * 1024;
const AUTH_CACHE_MS = 5 * 60_000;
const AUTH_CACHE_MAX = 200;

const MSG = {
  unauthorized: "Your music server sign-in didn't work. Sign out of Huddle and sign in again.",
  tooLarge: 'That file is too big. The limit is 5 MB.',
  notConfigured: "Spotify isn't set up on the sync server yet. Ask whoever runs it to add SPOTIFY_CLIENT_ID.",
  notLinked: "Spotify isn't linked yet. Link your account in Huddle first.",
  relink: 'Spotify needs you to link your account again.',
  notOwner: "Can't sync: not your playlist. In Spotify, copy it into a playlist of your own and it'll appear here.",
  badRedirect: "That sign-in address isn't one this server allows. Ask whoever runs it to add it to SPOTIFY_REDIRECT_URIS.",
};

export type HttpDeps = {
  config: Config;
  store: Store;
  engine: SyncEngine;
  spotify: SpotifyFactory;
  version?: string;
  exchangeCode?: typeof defaultExchangeCode;
  subsonicFetch?: SubsonicFetch;
  buildIndex?: typeof defaultBuildIndex;
  matchAll?: typeof defaultMatchAll;
  now?: () => number;
  log?: Logger;
};

/** An error with a status and a message safe to show the family member. */
class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
  }
}

type Ctx = { user: UserRecord; params: string[]; body: () => Promise<Record<string, unknown>> };
type Handler = (ctx: Ctx) => Promise<{ status?: number; json: unknown }>;
type Route = { method: string; pattern: RegExp; handler: Handler };

export function createServer(deps: HttpDeps): Server {
  const { config, store, engine } = deps;
  const log = deps.log ?? consoleLogger;
  const now = deps.now ?? Date.now;
  const exchangeCode = deps.exchangeCode ?? defaultExchangeCode;
  const buildIndex = deps.buildIndex ?? defaultBuildIndex;
  const matchAll = deps.matchAll ?? defaultMatchAll;
  const authCache = new Map<string, number>();

  // ---- helpers -------------------------------------------------------------------------------

  const meOf = (u: UserRecord): MeResponse => ({
    username: u.username,
    spotify: u.spotify ? { id: u.spotify.id, displayName: u.spotify.displayName, ok: u.spotify.ok } : null,
    settings: u.settings,
    syncing: engine.isBusy(u.username),
    lastSyncAt: u.lastSyncAt,
  });

  /** Checks the three auth headers against Navidrome (the configured one only) and returns the stored user. */
  async function authenticate(req: IncomingMessage): Promise<UserRecord> {
    const read = (name: string) => {
      const raw = req.headers[name.toLowerCase()];
      if (typeof raw !== 'string' || raw === '') return undefined;
      try {
        return decodeURIComponent(raw);
      } catch {
        return undefined;
      }
    };
    const username = read(AUTH_HEADERS.user);
    const token = read(AUTH_HEADERS.token);
    const salt = read(AUTH_HEADERS.salt);
    if (!username || !token || !salt) throw new HttpError(401, 'unauthorized', MSG.unauthorized);

    const key = createHash('sha256').update(`${username}|${token}|${salt}`).digest('hex');
    const fresh = (authCache.get(key) ?? 0) > now();
    if (fresh) {
      const known = store.get(username);
      if (known) return known;
    }
    if ((await verifyUser(config.navidromeUrl, { username, token, salt }, deps.subsonicFetch)) !== 'ok') {
      throw new HttpError(401, 'unauthorized', MSG.unauthorized);
    }
    if (authCache.size >= AUTH_CACHE_MAX) {
      for (const [k, expires] of authCache) if (expires <= now()) authCache.delete(k);
    }
    authCache.set(key, now() + AUTH_CACHE_MS);
    // Keeps the stored token fresh, so scheduled syncs keep working after a password change.
    return store.saveUser(username, { token, salt });
  }

  /** The user, once we know Spotify is set up, linked and still working. */
  function requireSpotify(user: UserRecord) {
    if (!config.spotifyClientId) throw new HttpError(503, 'not-configured', MSG.notConfigured);
    if (!user.spotify) throw new HttpError(409, 'spotify-not-linked', MSG.notLinked);
    if (!user.spotify.ok) throw new HttpError(409, 'spotify-relink', MSG.relink);
    return spotifyFor(store, deps.spotify, user);
  }

  /** Turns a Spotify failure into an HTTP error, remembering when the account needs linking again. */
  async function spotifyFailure(e: unknown, user: UserRecord): Promise<never> {
    if (!(e instanceof SpotifyError)) throw e;
    if (e.code === 'relink') {
      await store.update(user.username, (u) => {
        if (u.spotify) u.spotify.ok = false;
      });
      throw new HttpError(409, 'spotify-relink', MSG.relink);
    }
    if (e.code === 'rate-limited') throw new HttpError(429, 'spotify-error', 'Spotify asked us to slow down. Try again in a minute.');
    throw new HttpError(502, 'spotify-error', "Spotify didn't answer properly. Try again in a moment.");
  }

  /** What the app shows for each playlist: live Spotify details merged with what Huddle has stored. */
  async function playlistEntries(user: UserRecord): Promise<SpotifyPlaylist[]> {
    const spotify = requireSpotify(user);
    const live = await spotify.playlists().catch((e) => spotifyFailure(e, user));
    const spotifyId = user.spotify!.id;
    const busy = engine.isBusy(user.username);
    const stored = (id: string) => ({
      followed: user.playlists[id]?.followed ?? false,
      status: displayStatus(user.playlists[id]?.status, busy),
    });
    const entries: SpotifyPlaylist[] = [
      { id: LIKED_SONGS_ID, name: 'Liked Songs', owner: user.spotify!.displayName, trackCount: null, syncable: true, ...stored(LIKED_SONGS_ID) },
      ...live.map((p) => ({
        id: p.id,
        name: p.name,
        owner: p.ownerName,
        trackCount: p.trackCount,
        ...(p.imageUrl ? { imageUrl: p.imageUrl } : {}),
        syncable: p.ownerId === spotifyId || p.collaborative,
        ...stored(p.id),
      })),
    ];
    // Followed playlists that vanished from Spotify stay listed, so they can still be unfollowed.
    for (const [id, rec] of Object.entries(user.playlists)) {
      if (rec.followed && !entries.some((e) => e.id === id)) {
        entries.push({ id, name: rec.name, owner: '', trackCount: null, syncable: false, ...stored(id) });
      }
    }
    return entries;
  }

  // ---- routes --------------------------------------------------------------------------------

  const routes: Route[] = [
    {
      method: 'GET',
      pattern: /^\/api\/me$/,
      handler: async ({ user }) => ({ json: meOf(user) }),
    },
    {
      method: 'PUT',
      pattern: /^\/api\/settings$/,
      handler: async ({ user, body }) => {
        const { starLikedSongs } = await body();
        if (starLikedSongs !== undefined && typeof starLikedSongs !== 'boolean') {
          throw new HttpError(400, 'bad-request', 'starLikedSongs must be true or false.');
        }
        const updated = await store.update(user.username, (u) => {
          if (typeof starLikedSongs === 'boolean') u.settings.starLikedSongs = starLikedSongs;
        });
        return { json: meOf(updated) };
      },
    },
    {
      method: 'POST',
      pattern: /^\/api\/spotify\/link$/,
      handler: async ({ user, body }) => {
        if (!config.spotifyClientId) throw new HttpError(503, 'not-configured', MSG.notConfigured);
        const { code, codeVerifier, redirectUri } = await body();
        if (typeof code !== 'string' || typeof codeVerifier !== 'string' || typeof redirectUri !== 'string' || !code || !codeVerifier) {
          throw new HttpError(400, 'bad-request', 'The Spotify sign-in was incomplete. Try linking again.');
        }
        if (!config.redirectUris.includes(redirectUri)) throw new HttpError(400, 'bad-request', MSG.badRedirect);

        let profile;
        let tokens;
        try {
          tokens = await exchangeCode({ clientId: config.spotifyClientId, code, codeVerifier, redirectUri });
          profile = await deps
            .spotify({ refreshToken: tokens.refreshToken, initialToken: tokens, onRefreshToken: async () => {} })
            .me();
        } catch (e) {
          if (e instanceof SpotifyError && e.code !== 'rate-limited') {
            throw new HttpError(400, 'spotify-error', "Spotify didn't accept that sign-in. Try linking again.");
          }
          return spotifyFailure(e, user);
        }
        const updated = await store.update(user.username, (u) => {
          // A different Spotify account has different playlists: start clean.
          if (u.spotify && u.spotify.id !== profile.id) u.playlists = {};
          u.spotify = { id: profile.id, displayName: profile.displayName, refreshToken: tokens.refreshToken, ok: true };
        });
        if (Object.values(updated.playlists).some((p) => p.followed)) await engine.enqueue(user.username);
        return { json: meOf(store.get(user.username) ?? updated) };
      },
    },
    {
      method: 'DELETE',
      pattern: /^\/api\/spotify\/link$/,
      handler: async ({ user }) => {
        const updated = await store.update(user.username, (u) => {
          delete u.spotify;
          u.playlists = {};
        });
        return { json: meOf(updated) };
      },
    },
    {
      method: 'GET',
      pattern: /^\/api\/playlists$/,
      handler: async ({ user }) => ({ json: { playlists: await playlistEntries(user) } satisfies PlaylistsResponse }),
    },
    {
      method: 'PUT',
      pattern: /^\/api\/playlists\/([^/]+)$/,
      handler: async ({ user, params, body }) => {
        const id = params[0];
        const { follow } = await body();
        if (typeof follow !== 'boolean') throw new HttpError(400, 'bad-request', 'follow must be true or false.');
        const entry = (await playlistEntries(user)).find((p) => p.id === id);
        if (!entry) throw new HttpError(404, 'not-found', "That playlist isn't in your Spotify account.");
        if (follow && !entry.syncable) throw new HttpError(400, 'bad-request', MSG.notOwner);

        await store.update(user.username, (u) => {
          const rec = u.playlists[id];
          if (rec) rec.followed = follow;
          else if (follow) {
            u.playlists[id] = {
              name: id === LIKED_SONGS_ID ? LIKED_PLAYLIST_NAME : entry.name,
              followed: true,
              status: { state: 'never', matched: 0, total: 0 },
              missing: [],
            };
          }
        });
        if (follow) await engine.enqueue(user.username, id);
        const fresh = store.get(user.username)!;
        const updated = { ...entry, followed: follow, status: displayStatus(fresh.playlists[id]?.status, engine.isBusy(user.username)) };
        return { json: { playlist: updated } satisfies PlaylistResponse };
      },
    },
    {
      method: 'POST',
      pattern: /^\/api\/sync$/,
      handler: async ({ user, body }) => {
        requireSpotify(user);
        const { playlistId } = await body();
        if (playlistId !== undefined && typeof playlistId !== 'string') throw new HttpError(400, 'bad-request', 'playlistId must be text.');
        await engine.enqueue(user.username, playlistId);
        return { status: 202, json: { queued: true } };
      },
    },
    {
      method: 'GET',
      pattern: /^\/api\/playlists\/([^/]+)\/missing$/,
      handler: async ({ user, params }) => {
        const rec = user.playlists[params[0]];
        if (!rec) throw new HttpError(404, 'not-found', "That playlist isn't being synced.");
        return { json: { playlistName: rec.name, total: rec.status.total, missing: rec.missing } };
      },
    },
    {
      method: 'POST',
      pattern: /^\/api\/import\/csv$/,
      handler: async ({ user, body }) => {
        const { name, csv } = await body();
        const playlistName = typeof name === 'string' ? name.trim() : '';
        if (!playlistName || playlistName.length > 200) throw new HttpError(400, 'bad-request', 'Give the playlist a name (up to 200 characters).');
        if (typeof csv !== 'string' || !csv) throw new HttpError(400, 'bad-request', 'The CSV file was empty.');
        if (csv.length > CSV_LIMIT) throw new HttpError(413, 'too-large', MSG.tooLarge);

        let tracks;
        try {
          tracks = parseExportifyCsv(csv);
        } catch (e) {
          if (e instanceof CsvError) throw new HttpError(400, 'bad-request', e.message);
          throw e;
        }
        const client = makeClient(config.navidromeUrl, { username: user.username, ...user.navidrome }, deps.subsonicFetch);
        const library = await loadLibrary(client);
        if (library.length === 0) throw new HttpError(502, 'server-error', "Couldn't read your music library from Navidrome.");
        const { matched, missing, songIds } = matchAll(buildIndex(library), tracks);

        const key = playlistName.toLowerCase();
        const navidromePlaylistId = await writePlaylist(client, user.username, {
          existingId: user.imports[key]?.navidromePlaylistId,
          name: playlistName,
          songIds,
          knownPlaylists: await client.playlists(),
        });
        await store.update(user.username, (u) => {
          u.imports[key] = { name: playlistName, navidromePlaylistId };
        });
        const result: ImportResponse = { playlistName, navidromePlaylistId, matched: matched.length, total: tracks.length, missing };
        return { json: result };
      },
    },
  ];

  // ---- request plumbing ----------------------------------------------------------------------

  function send(res: ServerResponse, status: number, json?: unknown): void {
    res.statusCode = status;
    if (status === 204) return void res.end();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(json));
  }

  const sendError = (res: ServerResponse, status: number, code: ApiErrorCode, error: string) =>
    send(res, status, { error, code } satisfies ApiError);

  /** Reads the body up to the limit. Past it, the rest is drained unread so the 413 can still reach the client. */
  function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
      const parts: Buffer[] = [];
      let size = 0;
      req.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size <= BODY_LIMIT) parts.push(chunk);
      });
      req.on('error', reject);
      req.on('end', () => {
        if (size > BODY_LIMIT) return reject(new HttpError(413, 'too-large', MSG.tooLarge));
        const text = Buffer.concat(parts).toString('utf8');
        if (!text.trim()) return resolve({});
        try {
          const parsed: unknown = JSON.parse(text);
          if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('not an object');
          resolve(parsed as Record<string, unknown>);
        } catch {
          reject(new HttpError(400, 'bad-request', "That request wasn't valid JSON."));
        }
      });
    });
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', ['Content-Type', ...Object.values(AUTH_HEADERS)].join(', '));
    if (req.method === 'OPTIONS') return send(res, 204);

    const path = new URL(req.url ?? '/', 'http://localhost').pathname.replace(/\/+$/, '') || '/';
    if (req.method === 'GET' && path === '/api/health') {
      return send(res, 200, { ok: true, version: deps.version ?? 'dev' });
    }
    if (req.method === 'GET' && path === '/api/config') {
      const body: ConfigResponse = {
        spotifyClientId: config.spotifyClientId,
        redirectUris: config.redirectUris,
        scopes: SPOTIFY_SCOPES,
        syncIntervalMinutes: config.syncIntervalMinutes,
      };
      return send(res, 200, body);
    }

    for (const route of routes) {
      const match = route.method === req.method ? route.pattern.exec(path) : null;
      if (!match) continue;
      const user = await authenticate(req);
      let parsed: Promise<Record<string, unknown>> | undefined;
      const body = () => (parsed ??= readBody(req));
      const params = match.slice(1).map((p) => decodeURIComponent(p));
      const result = await route.handler({ user, params, body });
      return send(res, result.status ?? 200, result.json);
    }
    sendError(res, 404, 'not-found', "That address doesn't exist on the sync server.");
  }

  return createHttpServer((req, res) => {
    handle(req, res).catch((e: unknown) => {
      if (res.headersSent) return void res.end();
      if (e instanceof HttpError) return sendError(res, e.status, e.code, e.message);
      if (e instanceof NavidromeUnavailableError) return sendError(res, 502, 'server-error', e.message);
      if (e instanceof SubsonicError && e.code === 40) return sendError(res, 401, 'unauthorized', MSG.unauthorized);
      log.error(`Unexpected error on ${req.method} ${req.url?.split('?')[0]}: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
      sendError(res, 500, 'server-error', 'Something went wrong on the sync server. Please try again in a moment.');
    });
  });
}
