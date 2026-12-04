// App-wide toast queue: anything (the player engine, menus, screens) can call toast.show(),
// and <GlobalToast /> in the root layout renders one message at a time.
import { useSyncExternalStore } from 'react';

export type ToastMessage = { id: number; text: string };

let queue: ToastMessage[] = [];
let nextId = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export const toast = {
  show(text: string) {
    queue = [...queue.slice(-4), { id: nextId++, text }];
    emit();
  },
  /** Called by the renderer once the current message has faded out. */
  shift() {
    queue = queue.slice(1);
    emit();
  },
};

export function useCurrentToast(): ToastMessage | null {
  return useSyncExternalStore(subscribe, () => queue[0] ?? null, () => queue[0] ?? null);
}
