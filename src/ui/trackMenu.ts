// Which song's "⋯" menu is open. Any row calls trackMenu.open(); <TrackMenuHost /> in the root
// layout renders the sheet, so screens don't each mount their own.
import { useSyncExternalStore } from 'react';
import type { Song } from '../library/subsonic';

export type TrackMenuTarget = {
  song: Song;
  /** Set when the row is in one of the user's playlists, to offer "Remove from this playlist". */
  playlist?: { id: string; index: number; onRemoved: () => void };
};

let target: TrackMenuTarget | null = null;
const listeners = new Set<() => void>();

function set(next: TrackMenuTarget | null) {
  target = next;
  listeners.forEach((l) => l());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export const trackMenu = {
  open: (t: TrackMenuTarget) => set(t),
  close: () => set(null),
};

export function useTrackMenu(): TrackMenuTarget | null {
  return useSyncExternalStore(subscribe, () => target, () => target);
}
