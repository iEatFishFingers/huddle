// What the UI imports: React bindings over the player state, and the `player` controls.
import { useSyncExternalStore } from 'react';
import type { Song } from '../library/subsonic';
import { engine } from './engine';
import { currentItem } from './queue';
import { getState, subscribe } from './state';
import type { PlayerState } from './state';

export type { PlayerState };

/** `select` should return a primitive or a stable reference (e.g. `s.items`), never a fresh object. */
export function usePlayer<T>(select: (s: PlayerState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => select(getState()),
    () => select(getState()),
  );
}

export function useCurrentSong(): Song | null {
  return usePlayer((s) => currentItem(s)?.song ?? null);
}

export const player = engine;
