// Remembers the queue and position across app restarts (restored paused; see engine.ts).
import { readJson, writeJson } from '../library/persist';
import { restoreQueue } from './queue';
import type { QueueState } from './queue';

const FILE = 'player.json';
const POSITION_EVERY_MS = 10_000;
const QUEUE_DEBOUNCE_MS = 1_000;

type Saved = { v: 1; queue: QueueState | null; positionMs: number };

export function loadSaved(): { queue: QueueState; positionMs: number } | null {
  const raw = readJson<Partial<Saved>>(FILE);
  const queue = restoreQueue(raw?.queue);
  if (!queue) return null;
  const pos = raw?.positionMs;
  return { queue, positionMs: typeof pos === 'number' && pos > 0 ? pos : 0 };
}

/** `snapshot` returns null for an empty queue. */
export function createSaver(snapshot: () => { queue: QueueState; positionMs: number } | null) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const write = () => {
    timer = null;
    const s = snapshot();
    writeJson(FILE, { v: 1, queue: s?.queue ?? null, positionMs: s?.positionMs ?? 0 } satisfies Saved);
  };
  return {
    /** Position ticks: at most one write per 10 s. */
    tick() {
      if (!timer) timer = setTimeout(write, POSITION_EVERY_MS);
    },
    /** Queue or track changes: soon, but coalesced. */
    soon() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(write, QUEUE_DEBOUNCE_MS);
    },
    /** Pause: right now. */
    now() {
      if (timer) clearTimeout(timer);
      write();
    },
  };
}
