// The contract between the Huddle app and huddle-sync (the Spotify playlist sync service in sync-service/).
// Types only, plus a few constants. Pure TypeScript: the app and the service both import this file.
//
// Every request is JSON. Errors come back as `ApiError` with an HTTP status:
//   400 bad input · 401 the Navidrome sign-in was refused · 404 unknown playlist
//   409 Spotify isn't linked (code 'spotify-not-linked') or needs linking again ('spotify-relink')
//   413 upload too big · 429/502 Spotify trouble · 503 Spotify isn't set up on the server ('not-configured')

/** Default port of the sync service. The app suggests `http://<navidrome host>:4534`. */
export const SYNC_DEFAULT_PORT = 4534;

/**
 * Who is asking. The app sends the signed-in user's existing Navidrome credentials, never the password:
 * the token is md5(password + salt). The service checks them with Navidrome's `ping` and then acts as that user.
 * Values are URI-encoded (header values must be ASCII).
 */
export const AUTH_HEADERS = {
  user: 'X-Navidrome-User',
  token: 'X-Navidrome-Token',
  salt: 'X-Navidrome-Salt',
} as const;

/** The pseudo-playlist id for Spotify's Liked Songs, synced as "Liked Songs (Spotify)". */
export const LIKED_SONGS_ID = 'liked';

export type ApiErrorCode =
  | 'bad-request'
  | 'unauthorized'
  | 'not-found'
  | 'spotify-not-linked'
  | 'spotify-relink'
  | 'too-large'
  | 'spotify-error'
  | 'not-configured'
  | 'server-error';

/** Body of every non-2xx response. `error` is plain English, safe to show as-is. */
export type ApiError = { error: string; code: ApiErrorCode };

/** GET /api/health (no auth) */
export type HealthResponse = { ok: true; version: string };

/** GET /api/config (no auth) */
export type ConfigResponse = {
  /** Null when the server has no SPOTIFY_CLIENT_ID yet. */
  spotifyClientId: string | null;
  /** Redirect URIs registered in the Spotify dashboard (SPOTIFY_REDIRECT_URIS). The app picks one it can use. */
  redirectUris: string[];
  /** Space-joined into the authorize URL's `scope`. */
  scopes: string[];
  syncIntervalMinutes: number;
};

/** GET /api/me */
export type MeResponse = {
  username: string;
  spotify: SpotifyAccount | null;
  settings: SyncSettings;
  /** True while this user's sync is queued or running. */
  syncing: boolean;
  /** ISO time the last full sync for this user finished. */
  lastSyncAt?: string;
};

export type SpotifyAccount = {
  id: string;
  displayName: string;
  /** False when the refresh token stopped working: the user must link again. */
  ok: boolean;
};

/** PUT /api/settings (partial body) → MeResponse */
export type SyncSettings = {
  /** Opt-in: also like (star) matched Liked Songs in Navidrome. Never unstars anything. */
  starLikedSongs: boolean;
};

/** POST /api/spotify/link → MeResponse. The service swaps the code for tokens (PKCE, no client secret). */
export type LinkRequest = { code: string; codeVerifier: string; redirectUri: string };

// DELETE /api/spotify/link → MeResponse. Forgets the Spotify tokens and what was followed.
// Playlists already made in Navidrome stay: they're normal playlists now.

export type SyncState = 'never' | 'queued' | 'syncing' | 'ok' | 'error';

export type SyncStatus = {
  state: SyncState;
  matched: number;
  total: number;
  /** ISO time of the last successful sync. */
  lastSyncedAt?: string;
  /** Plain English, when state is 'error'. */
  error?: string;
  navidromePlaylistId?: string;
};

export type SpotifyPlaylist = {
  /** Spotify playlist id, or LIKED_SONGS_ID. */
  id: string;
  name: string;
  /** Owner's display name ("you" is not substituted; the app decides how to show it). */
  owner: string;
  trackCount: number | null;
  imageUrl?: string;
  /** False for playlists the user neither owns nor collaborates on: Spotify won't share their songs. */
  syncable: boolean;
  followed: boolean;
  status: SyncStatus;
};

/** GET /api/playlists */
export type PlaylistsResponse = { playlists: SpotifyPlaylist[] };

/** PUT /api/playlists/:id → { playlist }. Following queues a sync straight away. */
export type FollowRequest = { follow: boolean };
export type PlaylistResponse = { playlist: SpotifyPlaylist };

/** POST /api/sync, optional body { playlistId } → 202 */
export type SyncRequest = { playlistId?: string };
export type SyncResponse = { queued: true };

export type MissingTrack = {
  title: string;
  artists: string[];
  album?: string;
  durationMs?: number;
  isrc?: string;
};

/** GET /api/playlists/:id/missing */
export type MissingResponse = { playlistName: string; total: number; missing: MissingTrack[] };

/** POST /api/import/csv (Exportify CSV, up to 5 MB) → ImportResponse. Same name again updates the same playlist. */
export type ImportRequest = { name: string; csv: string };
export type ImportResponse = {
  playlistName: string;
  navidromePlaylistId: string;
  matched: number;
  total: number;
  missing: MissingTrack[];
};
