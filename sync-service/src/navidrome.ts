// Everything the service does to Navidrome, on top of the app's shared Subsonic client.
import { SubsonicClient, SubsonicError } from '../../src/library/subsonic';
import type { Playlist, Song } from '../../src/library/subsonic';

/** The fetch the Subsonic client takes. Global `fetch` fits; tests pass a fake. */
export type SubsonicFetch = NonNullable<ConstructorParameters<typeof SubsonicClient>[1]>;

export type NavidromeCreds = { username: string; token: string; salt: string };

/** Set on every playlist Huddle creates, for both Spotify syncs and CSV imports. */
export const HUDDLE_COMMENT = 'Synced from Spotify by Huddle';

/** Songs per request: keeps GET URLs short and stays under any per-request cap on the server. */
export const WRITE_CHUNK = 200;
const LIBRARY_PAGE = 500;
const PAGE_PAUSE_MS = 50;

/** Navidrome couldn't be reached, or answered with something other than a Subsonic response. Message is safe to show. */
export class NavidromeUnavailableError extends Error {}

export function makeClient(navidromeUrl: string, creds: NavidromeCreds, fetchFn?: SubsonicFetch): SubsonicClient {
  return new SubsonicClient({ url: navidromeUrl, ...creds }, fetchFn);
}

export const isBadCredentials = (e: unknown): boolean => e instanceof SubsonicError && e.code === 40;

/** Navidrome itself being down or unreachable (no Subsonic error code, or an HTTP-level failure). */
export const isUnreachable = (e: unknown): boolean =>
  e instanceof SubsonicError && (e.code === undefined || e.code >= 100);

/** Asks Navidrome whether these credentials work. */
export async function verifyUser(
  navidromeUrl: string,
  creds: NavidromeCreds,
  fetchFn?: SubsonicFetch,
): Promise<'ok' | 'bad-credentials'> {
  try {
    await makeClient(navidromeUrl, creds, fetchFn).ping();
    return 'ok';
  } catch (e) {
    if (isBadCredentials(e)) return 'bad-credentials';
    if (e instanceof SubsonicError) throw new NavidromeUnavailableError(`The sync server can't reach Navidrome at ${navidromeUrl}.`);
    throw e;
  }
}

/**
 * The whole library, read with an empty search (which Navidrome treats as "everything").
 * An empty result means the server didn't list anything; callers treat that as a problem.
 */
export async function loadLibrary(
  client: SubsonicClient,
  opts: { pageSize?: number; pauseMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<Song[]> {
  const { pageSize = LIBRARY_PAGE, pauseMs = PAGE_PAUSE_MS, sleep = (ms) => new Promise<void>((r) => setTimeout(r, ms)) } = opts;
  const songs: Song[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await client.searchSongs('', pageSize, offset);
    songs.push(...page);
    if (page.length < pageSize) return songs;
    await sleep(pauseMs); // stay gentle on a small NAS
  }
}

/** The playlist with this id, only if it belongs to the user (admins can see everyone's). */
export function findOwnPlaylist(known: Playlist[], username: string, id: string | undefined): Playlist | undefined {
  if (!id) return undefined;
  return known.find((p) => p.id === id && (p.owner === undefined || p.owner.toLowerCase() === username.toLowerCase()));
}

export const sameIds = (a: readonly string[] | undefined, b: readonly string[]): boolean =>
  a !== undefined && a.length === b.length && a.every((id, i) => id === b[i]);

const chunks = <T>(items: T[]): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += WRITE_CHUNK) out.push(items.slice(i, i + WRITE_CHUNK));
  return out;
};

/**
 * Writes the song list into the user's playlist and returns its id.
 * `existingId` is a playlist Huddle made earlier: if it's still the user's, its songs are replaced in order
 * (and it's renamed if `name` changed); if it was deleted, a new one is made. Any other playlist is never touched.
 */
export async function writePlaylist(
  client: SubsonicClient,
  username: string,
  opts: { existingId?: string; name: string; songIds: string[]; comment?: string; knownPlaylists: Playlist[] },
): Promise<string> {
  const [first = [], ...rest] = chunks(opts.songIds);
  const existing = findOwnPlaylist(opts.knownPlaylists, username, opts.existingId);

  let id: string;
  if (existing) {
    id = existing.id;
    await client.replacePlaylistSongs(id, first);
    if (existing.name !== opts.name) await client.updatePlaylist(id, { name: opts.name });
  } else {
    id = (await client.createPlaylist(opts.name, first)).id;
    await client.updatePlaylist(id, { comment: opts.comment ?? HUDDLE_COMMENT });
  }
  for (const songIdsToAdd of rest) await client.updatePlaylist(id, { songIdsToAdd });
  return id;
}
