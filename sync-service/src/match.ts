// Matches Spotify tracks against the shared Navidrome library. The rule is "never a weak guess": a wrong match puts
// the wrong song in someone's playlist, a missing one is simply reported, so anything below MIN_CONFIDENCE is a miss.
import type { Song } from '../../src/library/subsonic';
import type { LibraryIndex, Match, SourceTrack } from './types';
import { normalizeArtist, splitArtists, titleKey } from './normalize';

export const MIN_CONFIDENCE = 0.8;

/** ISRC match is distrusted when both durations are known and differ by more than this (seconds). */
const ISRC_MAX_DURATION_GAP = 30;
const EXACT_GAP = 3;
const NEAR_GAP = 10;

type Entry = {
  song: Song;
  /** Variant set as a string, so equality is a string compare. */
  variants: string;
  /** Every normalised name this song's artist could be known by. */
  artists: Set<string>;
};

const isrcKey = (s: string): string => s.trim().toUpperCase();

function songArtists(song: Song): Set<string> {
  const names = new Set<string>();
  if (song.artist) {
    names.add(normalizeArtist(song.artist));
    splitArtists(song.artist).forEach((a) => names.add(a));
  }
  for (const a of song.artists ?? []) names.add(normalizeArtist(a.name));
  names.delete('');
  return names;
}

/** Seconds between the track and the song, or Infinity when either duration is unknown. */
function gap(track: SourceTrack, song: Song): number {
  return track.durationMs === undefined || song.duration === undefined ? Infinity : Math.abs(track.durationMs / 1000 - song.duration);
}

/** The closest-duration song; ties go to the earliest, so results are deterministic. */
function closest<T>(items: T[], distance: (item: T) => number): T | undefined {
  let best: T | undefined;
  let bestDistance = Infinity;
  for (const item of items) {
    const d = distance(item);
    if (best === undefined || d < bestDistance) {
      best = item;
      bestDistance = d;
    }
  }
  return best;
}

/** Whether any of the track's artists is compatible with the library song's artists. */
function artistCompatible(trackArtists: Set<string>, joined: string, entry: Entry): boolean {
  for (const a of trackArtists) if (entry.artists.has(a)) return true;
  return joined !== '' && entry.artists.has(joined);
}

/** Built once per sync run; lookups are Map hits, so 50,000 songs is fine. */
export function buildIndex(songs: Song[]): LibraryIndex {
  const byIsrc = new Map<string, Song[]>();
  const byTitle = new Map<string, Entry[]>();
  const push = <T>(map: Map<string, T[]>, key: string, value: T): void => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };

  for (const song of songs) {
    for (const code of new Set((song.isrc ?? []).map(isrcKey))) if (code !== '') push(byIsrc, code, song);
    const { key, variants } = titleKey(song.title);
    if (key !== '') push(byTitle, key, { song, variants: variants.join('|'), artists: songArtists(song) });
  }

  function matchIsrc(track: SourceTrack): Match | null {
    if (!track.isrc || track.isrc.trim() === '') return null;
    // An unknown duration (Infinity) cannot contradict the ISRC, so it is trusted.
    const trusted = (byIsrc.get(isrcKey(track.isrc)) ?? []).filter((s) => {
      const g = gap(track, s);
      return !Number.isFinite(g) || g <= ISRC_MAX_DURATION_GAP;
    });
    const song = closest(trusted, (s) => gap(track, s));
    return song ? { song, method: 'isrc', confidence: 1 } : null;
  }

  function matchArtistTitle(track: SourceTrack): Match | null {
    const { key, variants } = titleKey(track.title);
    const variantKey = variants.join('|');
    const trackArtists = new Set<string>();
    for (const name of track.artists) {
      trackArtists.add(normalizeArtist(name));
      splitArtists(name).forEach((a) => trackArtists.add(a));
    }
    trackArtists.delete('');
    const joined = track.artists.map(normalizeArtist).filter((a) => a !== '').join(' ');

    const candidates = (byTitle.get(key) ?? []).filter((e) => e.variants === variantKey && artistCompatible(trackArtists, joined, e));
    // A 3-10 s gap is only believable when nothing else in the library is that close.
    const nearCount = candidates.filter((e) => gap(track, e.song) <= NEAR_GAP).length;

    const scored: { song: Song; confidence: number; gap: number }[] = [];
    for (const { song } of candidates) {
      const g = gap(track, song);
      if (g === Infinity) scored.push({ song, confidence: 0.85, gap: g });
      else if (g <= EXACT_GAP) scored.push({ song, confidence: 0.95, gap: g });
      else if (g <= NEAR_GAP && nearCount === 1) scored.push({ song, confidence: 0.8, gap: g });
    }
    const best = closest(scored, (s) => s.gap);
    return best && best.confidence >= MIN_CONFIDENCE ? { song: best.song, method: 'artist-title', confidence: best.confidence } : null;
  }

  return {
    size: songs.length,
    match: (track) => matchIsrc(track) ?? matchArtistTitle(track),
  };
}

/**
 * Matches a whole playlist. `songIds` follows Spotify's order and skips missing tracks. Duplicates are kept on purpose:
 * if Spotify lists a track twice the Navidrome playlist mirrors that exactly.
 */
export function matchAll(
  index: LibraryIndex,
  tracks: SourceTrack[],
): { matched: { track: SourceTrack; match: Match }[]; missing: SourceTrack[]; songIds: string[] } {
  const matched: { track: SourceTrack; match: Match }[] = [];
  const missing: SourceTrack[] = [];
  for (const track of tracks) {
    const match = index.match(track);
    if (match) matched.push({ track, match });
    else missing.push(track);
  }
  return { matched, missing, songIds: matched.map((m) => m.match.song.id) };
}
