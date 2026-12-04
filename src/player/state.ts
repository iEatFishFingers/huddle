// The observable player state. The engine writes it; store.ts reads it for React.
import { emptyQueue, QueueState } from './queue';

export type PlayerState = QueueState & { playing: boolean; buffering: boolean; positionMs: number; durationMs: number };

let state: PlayerState = { ...emptyQueue(), playing: false, buffering: false, positionMs: 0, durationMs: 0 };
const listeners = new Set<() => void>();

export const getState = () => state;

/** Notifies only if something actually changed, so the 500 ms status ticks don't re-render idle screens. */
export function setState(patch: Partial<PlayerState>) {
  const keys = Object.keys(patch) as (keyof PlayerState)[];
  if (keys.every((k) => Object.is(state[k], patch[k]))) return;
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
