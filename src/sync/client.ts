// Client for huddle-sync (the Spotify playlist sync service), plus the pure helpers behind linking Spotify.
// The HTTP contract is in api.ts. Pure TypeScript with no React Native imports, so plain node can test it.
import { buildQuery, normalizeServerUrl, type ServerConfig } from '../library/subsonic';
import {
  AUTH_HEADERS,
  type ApiError,
  type ApiErrorCode,
  type ConfigResponse,
  type FollowRequest,
  type HealthResponse,
  type ImportRequest,
  type ImportResponse,
  type LinkRequest,
  type MeResponse,
  type MissingResponse,
  type PlaylistResponse,
  type PlaylistsResponse,
  type SpotifyPlaylist,
  SYNC_DEFAULT_PORT,
  type SyncRequest,
  type SyncResponse,
  type SyncSettings,
} from './api';

const TIMEOUT_MS = 20_000;
const IMPORT_TIMEOUT_MS = 120_000;

export const NETWORK_MESSAGE = "Can't reach the sync server. Check the address and that it's running.";
export const UNSYNCABLE_TEXT = "Can't sync: not your playlist. In Spotify, copy it into a playlist of your own and it'll appear here";
/** The route Spotify sends the browser back to. */
export const CALLBACK_PATH = 'spotify-callback';

export class SyncApiError extends Error {
  /** The service's error code, or 'network' / 'timeout' when it never answered. */
  code: ApiErrorCode | 'network' | 'timeout';
  /** HTTP status; 0 when there was none. */
  status: number;
  constructor(message: string, code: SyncApiError['code'], status = 0) {
    super(message);
    this.name = 'SyncApiError';
    this.code = code;
    this.status = status;
  }
}

/** The headers that say who is asking: the Navidrome sign-in (token and salt, never the password), URI-encoded. */
export function authHeaders(who: Pick<ServerConfig, 'username' | 'token' | 'salt'>): Record<string, string> {
  return {
    [AUTH_HEADERS.user]: encodeURIComponent(who.username),
    [AUTH_HEADERS.token]: encodeURIComponent(who.token),
    [AUTH_HEADERS.salt]: encodeURIComponent(who.salt),
  };
}

/** Where the sync service usually is: the Navidrome host on the sync port, always http. */
export function defaultSyncServerUrl(navidromeUrl: string): string | null {
  const m = /^[a-z]+:\/\/([^/?#]+)/i.exec(navidromeUrl.trim());
  if (!m) return null;
  const hostPort = m[1].replace(/^[^@]*@/, '');
  const host = hostPort.startsWith('[') ? hostPort.slice(0, hostPort.indexOf(']') + 1) : hostPort.split(':')[0];
  return host.length > 2 ? `http://${host}:${SYNC_DEFAULT_PORT}` : null;
}

/** What the user typed into "Sync server address", as a base URL. Without a scheme it's http, like the default. */
export function normalizeSyncUrl(input: string): string | null {
  const s = input.trim();
  return normalizeServerUrl(/^https?:\/\//i.test(s) ? s : `http://${s}`);
}

// ---------------------------------------------------------------------------------------- linking

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Base64 with the URL-safe alphabet and no padding (RFC 4648 section 5), as PKCE needs. */
export function base64url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += B64[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += B64[n & 63];
  }
  return out;
}

export type Here = { kind: 'web'; origin: string } | { kind: 'native'; appUrl: string };
/** `auto`: the browser comes straight back to the app. `paste`: the user copies the address from the browser. */
export type RedirectChoice = { mode: 'auto' | 'paste'; redirectUri: string };

const LOOPBACK = /^http:\/\/(127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i;

/** Picks which registered redirect URI to use from where the app is running, or null when none is usable. */
export function chooseRedirect(redirectUris: string[], here: Here): RedirectChoice | null {
  const own = here.kind === 'web' ? `${here.origin}/${CALLBACK_PATH}` : here.appUrl;
  if (redirectUris.includes(own)) return { mode: 'auto', redirectUri: own };
  const uri = redirectUris.find((u) => LOOPBACK.test(u)) ?? redirectUris.find((u) => /^https:\/\//i.test(u));
  return uri ? { mode: 'paste', redirectUri: uri } : null;
}

export function buildAuthorizeUrl(p: { clientId: string; redirectUri: string; challenge: string; state: string; scopes: string[] }): string {
  const query = buildQuery({
    client_id: p.clientId,
    response_type: 'code',
    redirect_uri: p.redirectUri,
    code_challenge_method: 'S256',
    code_challenge: p.challenge,
    state: p.state,
    scope: p.scopes.join(' '),
  });
  return `https://accounts.spotify.com/authorize?${query}`;
}

/** What Spotify sent back: a code to swap for tokens, or the reason there isn't one. */
export type CallbackResult = { code: string; state: string } | { error: string; state?: string };

/** Reads the `code`/`state`/`error` parameters, however they arrived (route params, or a pasted address). */
export function parseCallbackParams(get: (key: string) => string | undefined): CallbackResult | null {
  const state = get('state') || undefined;
  const error = get('error');
  if (error) return { error, state };
  const code = get('code');
  return code && state ? { code, state } : null;
}

/** Reads a pasted address like `http://127.0.0.1:8081/spotify-callback?code=…&state=…`. Null when it has neither. */
export function parseCallbackUrl(input: string): CallbackResult | null {
  const noFragment = input.trim().split('#')[0];
  const q = noFragment.includes('?') ? noFragment.slice(noFragment.indexOf('?') + 1) : noFragment.includes('=') ? noFragment : '';
  const params: Record<string, string> = {};
  for (const pair of q.split('&')) {
    const eq = pair.indexOf('=');
    if (eq < 1) continue;
    try {
      params[decodeURIComponent(pair.slice(0, eq))] = decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, ' '));
    } catch {
      // a broken escape: skip that pair
    }
  }
  return parseCallbackParams((k) => params[k]);
}

// ------------------------------------------------------------------------------------- formatting

/** "just now", "5 min ago", "2 hours ago", "3 days ago". */
export function relativeTime(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const min = Math.max(0, Math.round((now - t) / 60_000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

/** The small line under a playlist's name. */
export function statusLine(p: SpotifyPlaylist, now = Date.now()): string {
  const s = p.status;
  switch (s.state) {
    case 'never':
      return 'Not synced';
    case 'queued':
      return 'Waiting to sync…';
    case 'syncing':
      return 'Syncing…';
    case 'error':
      return s.error || 'Something went wrong while syncing.';
    case 'ok': {
      const when = s.lastSyncedAt ? relativeTime(s.lastSyncedAt, now) : '';
      return `${s.matched} of ${s.total} matched${when ? ` · synced ${when}` : ''}`;
    }
  }
}

// ------------------------------------------------------------------------------------------- calls

type FetchFn = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class SyncApi {
  /** `who` is the Navidrome sign-in sent on authenticated calls; null for the open calls only (health, config). */
  constructor(
    readonly baseUrl: string,
    private who: Pick<ServerConfig, 'username' | 'token' | 'salt'> | null,
    private fetchFn: FetchFn = (url, init) => fetch(url, init),
  ) {}

  private async request<T>(method: string, path: string, body?: unknown, timeoutMs = TIMEOUT_MS): Promise<T> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const headers: Record<string, string> = { ...(this.who && authHeaders(this.who)) };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let res;
    try {
      res = await this.fetchFn(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch {
      throw timedOut
        ? new SyncApiError('The sync server took too long to answer. Try again in a moment.', 'timeout')
        : new SyncApiError(NETWORK_MESSAGE, 'network');
    } finally {
      clearTimeout(timer);
    }
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw res.ok
        ? new SyncApiError("That address answered, but it isn't the Huddle sync server.", 'server-error', res.status)
        : new SyncApiError(`The sync server returned an error (HTTP ${res.status}).`, 'server-error', res.status);
    }
    if (!res.ok) {
      const e = json as Partial<ApiError> | null;
      throw new SyncApiError(
        typeof e?.error === 'string' && e.error ? e.error : `The sync server returned an error (HTTP ${res.status}).`,
        e?.code ?? 'server-error',
        res.status,
      );
    }
    return json as T;
  }

  health = () => this.request<HealthResponse>('GET', '/api/health');
  config = () => this.request<ConfigResponse>('GET', '/api/config');
  me = () => this.request<MeResponse>('GET', '/api/me');
  updateSettings = (settings: Partial<SyncSettings>) => this.request<MeResponse>('PUT', '/api/settings', settings);
  link = (req: LinkRequest) => this.request<MeResponse>('POST', '/api/spotify/link', req);
  unlink = () => this.request<MeResponse>('DELETE', '/api/spotify/link');
  playlists = () => this.request<PlaylistsResponse>('GET', '/api/playlists');
  follow = (id: string, follow: boolean) =>
    this.request<PlaylistResponse>('PUT', `/api/playlists/${encodeURIComponent(id)}`, { follow } satisfies FollowRequest);
  sync = (playlistId?: string) => this.request<SyncResponse>('POST', '/api/sync', (playlistId ? { playlistId } : {}) satisfies SyncRequest);
  missing = (id: string) => this.request<MissingResponse>('GET', `/api/playlists/${encodeURIComponent(id)}/missing`);
  importCsv = (req: ImportRequest) => this.request<ImportResponse>('POST', '/api/import/csv', req, IMPORT_TIMEOUT_MS);
}

/** Spotify cover URLs for synced playlists, keyed by the Navidrome playlist each one was written to. */
export function spotifyCovers(playlists: SpotifyPlaylist[]): Record<string, string> {
  const covers: Record<string, string> = {};
  for (const p of playlists) {
    if (p.imageUrl && p.status.navidromePlaylistId) covers[p.status.navidromePlaylistId] = p.imageUrl;
  }
  return covers;
}
