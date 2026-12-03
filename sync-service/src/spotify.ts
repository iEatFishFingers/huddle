// Spotify Web API client: PKCE token handling, retries and paging. No client secret anywhere.
import type { SourceTrack } from './types';

export type SpotifyErrorCode = 'relink' | 'rate-limited' | 'not-owner' | 'not-found' | 'failed';

export class SpotifyError extends Error {
  constructor(
    message: string,
    public code: SpotifyErrorCode,
    public status?: number,
  ) {
    super(message);
  }
}

export type TokenSet = { accessToken: string; refreshToken: string; expiresAt: number };
export type FetchFn = typeof fetch;

export type SpotifyPlaylistSummary = {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  collaborative: boolean;
  trackCount: number | null;
  imageUrl?: string;
  snapshotId?: string;
};

const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API = 'https://api.spotify.com/v1';
const REQUEST_TIMEOUT_MS = 20_000;
const EARLY_REFRESH_MS = 60_000;
const MAX_SERVER_RETRIES = 2;
const MAX_RATE_LIMIT_WAITS = 5;
const MAX_PAGES = 200;

const MSG = {
  relink: 'Spotify needs you to link your account again.',
  rateLimited: 'Spotify asked us to slow down. Huddle will try again later.',
  notFound: "That playlist isn't on Spotify any more.",
  unreachable: "Couldn't reach Spotify.",
  failed: 'Spotify had a problem. Huddle will try again later.',
  notOwner: "Spotify only shares the songs of playlists you own or share with others, so this one can't be synced.",
};

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** fetch with a hard timeout covering the body too; returns the status and parsed JSON (null if not JSON). */
async function fetchJson(
  fetchFn: FetchFn,
  url: string,
  init: RequestInit,
): Promise<{ status: number; headers: Headers; body: any }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetchFn(url, { ...init, signal: controller.signal });
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      // Not JSON (e.g. a proxy error page): callers go by status.
    }
    return { status: res.status, headers: res.headers, body };
  } catch {
    throw new SpotifyError(MSG.unreachable, 'failed');
  } finally {
    clearTimeout(timer);
  }
}

async function tokenRequest(
  fetchFn: FetchFn,
  form: Record<string, string>,
  fallbackRefreshToken?: string,
): Promise<TokenSet> {
  const { status, body } = await fetchJson(fetchFn, TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  });
  if (status >= 200 && status < 300 && body?.access_token) {
    const refreshToken: string | undefined = body.refresh_token || fallbackRefreshToken;
    if (!refreshToken) throw new SpotifyError(MSG.failed, 'failed', status);
    return {
      accessToken: body.access_token,
      refreshToken,
      expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000,
    };
  }
  if (body?.error === 'invalid_grant') throw new SpotifyError(MSG.relink, 'relink', status);
  throw new SpotifyError(MSG.failed, 'failed', status);
}

/** Swaps the authorization code from the app's Spotify login for tokens (PKCE: the verifier replaces a secret). */
export function exchangeCode(opts: {
  clientId: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
  fetchFn?: FetchFn;
}): Promise<TokenSet> {
  return tokenRequest(opts.fetchFn ?? fetch, {
    grant_type: 'authorization_code',
    code: opts.code,
    redirect_uri: opts.redirectUri,
    client_id: opts.clientId,
    code_verifier: opts.codeVerifier,
  });
}

export class SpotifyClient {
  private token?: TokenSet;
  private refreshToken: string;
  private refreshing?: Promise<TokenSet>;
  private readonly fetchFn: FetchFn;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly maxRetryAfterSeconds: number;

  constructor(
    private readonly opts: {
      clientId: string;
      refreshToken: string;
      /** Called whenever Spotify rotates the refresh token, so it can be saved. */
      onRefreshToken?: (token: string) => void | Promise<void>;
      initialToken?: TokenSet;
      fetchFn?: FetchFn;
      sleep?: (ms: number) => Promise<void>;
      maxRetryAfterSeconds?: number;
    },
  ) {
    this.refreshToken = opts.refreshToken;
    this.token = opts.initialToken;
    this.fetchFn = opts.fetchFn ?? fetch;
    this.sleep = opts.sleep ?? realSleep;
    this.maxRetryAfterSeconds = opts.maxRetryAfterSeconds ?? 120;
  }

  async me(): Promise<{ id: string; displayName: string }> {
    const body = await this.get(`${API}/me`);
    return { id: body.id, displayName: body.display_name || body.id };
  }

  async playlists(): Promise<SpotifyPlaylistSummary[]> {
    const out: SpotifyPlaylistSummary[] = [];
    await this.eachPage(`${API}/me/playlists?limit=50&offset=0`, (page) => {
      for (const p of page.items ?? []) {
        if (!p?.id) continue;
        out.push({
          id: p.id,
          name: p.name ?? '',
          ownerId: p.owner?.id ?? '',
          ownerName: p.owner?.display_name || p.owner?.id || '',
          collaborative: !!p.collaborative,
          trackCount: p.items?.total ?? p.tracks?.total ?? null,
          imageUrl: p.images?.[0]?.url,
          snapshotId: p.snapshot_id,
        });
      }
    });
    return out;
  }

  async playlistTracks(id: string): Promise<SourceTrack[]> {
    const out: SourceTrack[] = [];
    try {
      await this.eachPage(`${API}/playlists/${encodeURIComponent(id)}/items?limit=50&offset=0`, (page) => {
        // For playlists the user neither owns nor collaborates on, Spotify leaves the contents out.
        if (!Array.isArray(page.items)) throw new SpotifyError(MSG.notOwner, 'not-owner');
        collectTracks(page.items, out);
      });
    } catch (e) {
      if (e instanceof SpotifyError && e.status === 403) throw new SpotifyError(MSG.notOwner, 'not-owner', 403);
      throw e;
    }
    return out;
  }

  async likedTracks(): Promise<SourceTrack[]> {
    const out: SourceTrack[] = [];
    await this.eachPage(`${API}/me/tracks?limit=50&offset=0`, (page) => collectTracks(page.items ?? [], out));
    return out;
  }

  /** Walks `next` links until they run out. */
  private async eachPage(firstUrl: string, onPage: (page: any) => void): Promise<void> {
    let url: string | null = firstUrl;
    for (let pages = 0; url; pages++) {
      if (pages >= MAX_PAGES) throw new SpotifyError(MSG.failed, 'failed');
      const page = await this.get(url);
      onPage(page);
      url = typeof page.next === 'string' ? page.next : null;
    }
  }

  /** GET with auth, one token refresh on 401, Retry-After waits on 429 and short backoff on 5xx. */
  private async get(url: string): Promise<any> {
    let refreshedOn401 = false;
    let serverRetries = 0;
    let rateLimitWaits = 0;
    for (;;) {
      const token = await this.accessToken();
      const { status, headers, body } = await fetchJson(this.fetchFn, url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (status >= 200 && status < 300) return body ?? {};

      if (status === 401 && !refreshedOn401) {
        refreshedOn401 = true;
        await this.refresh();
        continue;
      }
      if (status === 429) {
        const seconds = Number(headers.get('retry-after')) || 1;
        if (seconds > this.maxRetryAfterSeconds || ++rateLimitWaits > MAX_RATE_LIMIT_WAITS) {
          throw new SpotifyError(MSG.rateLimited, 'rate-limited', 429);
        }
        await this.sleep(seconds * 1000);
        continue;
      }
      if (status >= 500 && serverRetries < MAX_SERVER_RETRIES) {
        await this.sleep(500 * 2 ** serverRetries++);
        continue;
      }
      if (status === 401) throw new SpotifyError(MSG.relink, 'relink', 401);
      if (status === 404) throw new SpotifyError(MSG.notFound, 'not-found', 404);
      throw new SpotifyError(MSG.failed, 'failed', status);
    }
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt - EARLY_REFRESH_MS > Date.now()) return this.token.accessToken;
    return (await this.refresh()).accessToken;
  }

  /** One refresh at a time, even if several requests notice the expiry together. */
  private refresh(): Promise<TokenSet> {
    this.refreshing ??= this.doRefresh().finally(() => {
      this.refreshing = undefined;
    });
    return this.refreshing;
  }

  private async doRefresh(): Promise<TokenSet> {
    const next = await tokenRequest(
      this.fetchFn,
      { grant_type: 'refresh_token', refresh_token: this.refreshToken, client_id: this.opts.clientId },
      this.refreshToken,
    );
    this.token = next;
    if (next.refreshToken !== this.refreshToken) {
      this.refreshToken = next.refreshToken;
      await this.opts.onRefreshToken?.(next.refreshToken);
    }
    return next;
  }
}

/** Playlist entries carry the track under `item` (new) or `track` (old); /me/tracks the other way round. */
function collectTracks(entries: any[], out: SourceTrack[]): void {
  for (const entry of entries) {
    const t = entry?.item ?? entry?.track;
    if (!t || t.is_local || (t.type && t.type !== 'track') || !t.name) continue;
    out.push({
      title: t.name,
      artists: (t.artists ?? []).map((a: { name: string }) => a.name),
      album: t.album?.name,
      durationMs: t.duration_ms,
      isrc: t.external_ids?.isrc || undefined,
    });
  }
}
