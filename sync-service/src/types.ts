// Seams between the service's modules. Each module owns its implementation; these shapes are the contract.
import type { Song } from '../../src/library/subsonic';
import type { MissingTrack } from '../../src/sync/api';

/** A track as Spotify (or an Exportify CSV) describes it. Same shape as the app's MissingTrack. */
export type SourceTrack = MissingTrack;

export type MatchMethod = 'isrc' | 'artist-title';

/** confidence is 0..1. The matcher never returns a match below MIN_CONFIDENCE (match.ts). */
export type Match = { song: Song; method: MatchMethod; confidence: number };

/** Built once per sync run from the user's whole library (match.ts). */
export interface LibraryIndex {
  readonly size: number;
  match(track: SourceTrack): Match | null;
}

/** One playlist's tracks, in order, ready for the matcher. Unplayable items (podcast episodes, local files) are left out. */
export type SourcePlaylist = { name: string; tracks: SourceTrack[] };
