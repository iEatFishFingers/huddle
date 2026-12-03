// Environment configuration. Fails fast with messages an admin can act on.
import { SYNC_DEFAULT_PORT } from '../../src/sync/api';

export type Config = {
  port: number;
  dataDir: string;
  navidromeUrl: string;
  spotifyClientId: string | null;
  redirectUris: string[];
  syncIntervalMinutes: number;
  secret: string;
};

export class ConfigError extends Error {}

export const SPOTIFY_SCOPES = ['playlist-read-private', 'playlist-read-collaborative', 'user-library-read'];

const DEFAULT_REDIRECTS = 'http://127.0.0.1:8081/spotify-callback,huddle://spotify-callback';
const MIN_INTERVAL_MINUTES = 15;
const MIN_SECRET_LENGTH = 32;

/** Spotify's redirect rules: https, loopback http by IP (never "localhost"), or a custom app scheme. */
function checkRedirectUri(uri: string): void {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    throw new ConfigError(`SPOTIFY_REDIRECT_URIS contains "${uri}", which isn't a valid address.`);
  }
  if (url.protocol === 'http:' || url.protocol === 'https:') {
    if (url.hostname === 'localhost') {
      throw new ConfigError(`Redirect URI "${uri}" uses localhost, which Spotify doesn't allow. Use 127.0.0.1 instead.`);
    }
    const loopback = url.hostname === '127.0.0.1' || url.hostname === '[::1]';
    if (url.protocol === 'http:' && !loopback) {
      throw new ConfigError(`Redirect URI "${uri}" uses plain http. Spotify only allows https, or http on 127.0.0.1.`);
    }
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const text = (name: string) => env[name]?.trim() || undefined;

  const portText = text('PORT');
  const port = portText === undefined ? SYNC_DEFAULT_PORT : Number(portText);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError(`PORT must be a number between 1 and 65535 (got "${portText}").`);
  }

  const rawUrl = text('NAVIDROME_URL');
  if (!rawUrl) {
    throw new ConfigError('NAVIDROME_URL is not set. Set it to the address of your Navidrome server, e.g. http://navidrome:4533.');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new ConfigError(`NAVIDROME_URL "${rawUrl}" isn't a valid address. It should look like http://navidrome:4533.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ConfigError(`NAVIDROME_URL must start with http:// or https:// (got "${rawUrl}").`);
  }
  const navidromeUrl = rawUrl.replace(/\/+$/, '');

  const redirectUris = (text('SPOTIFY_REDIRECT_URIS') ?? DEFAULT_REDIRECTS)
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  if (redirectUris.length === 0) {
    throw new ConfigError('SPOTIFY_REDIRECT_URIS is empty. Leave it unset to use the defaults.');
  }
  redirectUris.forEach(checkRedirectUri);

  const intervalText = text('SYNC_INTERVAL');
  const syncIntervalMinutes = intervalText === undefined ? 60 : Number(intervalText);
  if (!Number.isFinite(syncIntervalMinutes)) {
    throw new ConfigError(`SYNC_INTERVAL must be a number of minutes (got "${intervalText}").`);
  }
  if (syncIntervalMinutes < MIN_INTERVAL_MINUTES) {
    throw new ConfigError(`SYNC_INTERVAL must be at least ${MIN_INTERVAL_MINUTES} minutes, so Spotify isn't asked too often.`);
  }

  const secret = env.SYNC_SECRET ?? '';
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new ConfigError(
      `SYNC_SECRET must be set to a random string of at least ${MIN_SECRET_LENGTH} characters. ` +
        'Generate one with: openssl rand -base64 32',
    );
  }

  return {
    port,
    dataDir: text('DATA_DIR') ?? '/data',
    navidromeUrl,
    spotifyClientId: text('SPOTIFY_CLIENT_ID') ?? null,
    redirectUris,
    syncIntervalMinutes,
    secret,
  };
}
