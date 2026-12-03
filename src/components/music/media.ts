// Small helpers shared by the music screens: cover URLs, queue-shaped songs, durations.
import { library, type LibrarySong } from '../../library/store';
import { DOWNLOAD_FORMAT, type Song } from '../../library/subsonic';

/** The signed-in server's client, or a readable error for useRemote to show. */
export function requireClient() {
  const client = library.client();
  if (!client) throw new Error('Sign in to your music server first.');
  return client;
}

/** Cover art URL for a server cover id (null when there is none or nobody is signed in). */
export function coverUrl(coverArt: string | null | undefined, size = 300): string | null {
  const client = library.client();
  return coverArt && client ? client.coverUrl(coverArt, size) : null;
}

/** A song's cover: the copy saved on the phone when there is one, else the server's. */
export function songCover(song: Pick<Song, 'coverArt'>, size = 300): string | null {
  return library.coverUri(song) ?? coverUrl(song.coverArt, size);
}

/** A downloaded song as the player's `Song`. */
export function fromLibrarySong(s: LibrarySong): Song {
  return { id: s.id, title: s.title, artist: s.artist, album: s.album, albumId: s.albumId, coverArt: s.coverArt, duration: s.durationMs / 1000, suffix: DOWNLOAD_FORMAT };
}

/** "45 min" / "1 hr 5 min". */
export function formatTotal(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} hr${min % 60 ? ` ${min % 60} min` : ''}`;
}

export function songCountLabel(n: number) {
  return `${n} song${n === 1 ? '' : 's'}`;
}

/** "2019 · 12 songs · 45 min" */
export function collectionMeta(songs: Song[], year?: number) {
  const total = songs.reduce((a, s) => a + (s.duration ?? 0), 0);
  return [year, songCountLabel(songs.length), total ? formatTotal(total) : undefined].filter(Boolean).join(' · ');
}
