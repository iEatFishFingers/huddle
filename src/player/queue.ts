// The play queue as plain immutable data, so it can be unit-tested with plain node (no React Native).
// `items` is the play order including what has already played (items before `index`), like Spotify's
// queue: user-added items ("Play next" / "Add to queue") sit right after the current song, then the
// rest of the context (album, playlist, ...).
import type { Song } from '../library/subsonic';

export type QueueContext = {
  kind: 'album' | 'playlist' | 'artist' | 'liked' | 'search' | 'genre' | 'mix';
  id?: string;
  name: string;
};
export type QueueItem = { key: string; song: Song; fromUser: boolean };
export type RepeatMode = 'off' | 'all' | 'one';
export type QueueState = {
  items: QueueItem[];
  /** -1 = empty. */
  index: number;
  context: QueueContext | null;
  shuffle: boolean;
  repeat: RepeatMode;
  /** While shuffled: the context items in their original order, to restore when shuffle is turned off. */
  unshuffled: QueueItem[] | null;
};
export type Random = () => number;

let counter = 0;
const newItem = (song: Song, fromUser: boolean): QueueItem => ({ key: `q${++counter}`, song, fromUser });

export const emptyQueue = (): QueueState => ({
  items: [],
  index: -1,
  context: null,
  shuffle: false,
  repeat: 'off',
  unshuffled: null,
});

export const currentItem = (q: QueueState): QueueItem | null => q.items[q.index] ?? null;

/** Fisher-Yates on a copy. */
function shuffled<T>(list: T[], rand: Random): T[] {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Replace the queue with `songs`. `opts.shuffle` true = start at a random song with shuffle on; unset keeps the current shuffle setting. */
export function playList(
  q: QueueState,
  songs: Song[],
  startIndex: number,
  context: QueueContext | null,
  opts: { shuffle?: boolean } = {},
  rand: Random = Math.random,
): QueueState {
  if (!songs.length) return { ...emptyQueue(), repeat: q.repeat, shuffle: q.shuffle, context };
  const all = songs.map((s) => newItem(s, false));
  const shuffle = opts.shuffle ?? q.shuffle;
  if (!shuffle) {
    const index = Math.min(Math.max(startIndex, 0), all.length - 1);
    return { ...q, items: all, index, context, shuffle: false, unshuffled: null };
  }
  const start = opts.shuffle ? Math.floor(rand() * all.length) : Math.min(Math.max(startIndex, 0), all.length - 1);
  const rest = shuffled(
    all.filter((_, i) => i !== start),
    rand,
  );
  return { ...q, items: [all[start], ...rest], index: 0, context, shuffle: true, unshuffled: all };
}

/** Index of the item "Next" should go to, or null at the end of the queue. Repeat all wraps; repeat one counts as off here. */
export function nextIndex(q: QueueState): number | null {
  if (q.index < 0) return null;
  if (q.index + 1 < q.items.length) return q.index + 1;
  return q.repeat === 'all' ? 0 : null;
}

/** Index "Previous" goes to (ignoring the restart-if-played-3s rule, which depends on position), or null at the start. */
export const previousIndex = (q: QueueState): number | null => (q.index > 0 ? q.index - 1 : null);

/**
 * The item the native player should hold as its single preloaded "next". Repeat one does not loop in the
 * queue (the native player loops the current song), but a next item is still kept so lock-screen Next works.
 */
export function nextItem(q: QueueState): QueueItem | null {
  const i = nextIndex(q);
  return i === null ? null : q.items[i];
}

export function skipTo(q: QueueState, index: number): QueueState {
  if (index < 0 || index >= q.items.length) return q;
  return { ...q, index };
}

/** Insert `song` right after the current one, ahead of other user-added items. */
export function playNext(q: QueueState, song: Song): QueueState {
  const item = newItem(song, true);
  if (q.index < 0) return { ...q, items: [item], index: 0 };
  const items = q.items.slice();
  items.splice(q.index + 1, 0, item);
  return { ...q, items };
}

/** Append after the user-added items that already follow the current one (before the rest of the context). */
export function addToQueue(q: QueueState, song: Song): QueueState {
  const item = newItem(song, true);
  if (q.index < 0) return { ...q, items: [item], index: 0 };
  let at = q.index + 1;
  while (at < q.items.length && q.items[at].fromUser) at++;
  const items = q.items.slice();
  items.splice(at, 0, item);
  return { ...q, items };
}

/** Removing the current item makes the one after it current (the last one, if there was none). */
export function remove(q: QueueState, index: number): QueueState {
  const gone = q.items[index];
  if (!gone) return q;
  const items = q.items.filter((_, i) => i !== index);
  const unshuffled = q.unshuffled ? q.unshuffled.filter((i) => i.key !== gone.key) : null;
  let next = q.index;
  if (index < q.index) next--;
  next = Math.min(next, items.length - 1);
  return { ...q, items, index: next, unshuffled };
}

export function move(q: QueueState, from: number, to: number): QueueState {
  if (from === to || !q.items[from] || to < 0 || to >= q.items.length) return q;
  const items = q.items.slice();
  const [item] = items.splice(from, 1);
  items.splice(to, 0, item);
  const current = q.items[q.index];
  return { ...q, items, index: current ? items.indexOf(current) : q.index };
}

/**
 * On: shuffle the context items that come after the current one; user-added items stay first.
 * Off: put the context back in its original order, continuing after the current song's original position.
 */
export function toggleShuffle(q: QueueState, rand: Random = Math.random): QueueState {
  if (!q.shuffle) {
    const after = q.items.slice(q.index + 1);
    const items = [
      ...q.items.slice(0, q.index + 1),
      ...after.filter((i) => i.fromUser),
      ...shuffled(
        after.filter((i) => !i.fromUser),
        rand,
      ),
    ];
    return { ...q, items, shuffle: true, unshuffled: q.items.filter((i) => !i.fromUser) };
  }
  const original = q.unshuffled ?? [];
  const played = q.items.slice(0, q.index + 1);
  let position = -1;
  for (let i = played.length - 1; i >= 0 && position < 0; i--) {
    position = original.findIndex((o) => o.key === played[i].key);
  }
  const items = [
    ...played,
    ...q.items.slice(q.index + 1).filter((i) => i.fromUser),
    ...original.slice(position + 1),
  ];
  return { ...q, items, shuffle: false, unshuffled: null };
}

export function cycleRepeat(q: QueueState): QueueState {
  const repeat: RepeatMode = q.repeat === 'off' ? 'all' : q.repeat === 'all' ? 'one' : 'off';
  return { ...q, repeat };
}

type Entry = { item: QueueItem; index: number };

/** What the queue screen shows: "Next in queue" (user-added) and "Next from <context>". */
export function queueSections(q: Pick<QueueState, 'items' | 'index'>): { nextInQueue: Entry[]; nextFrom: Entry[] } {
  const nextInQueue: Entry[] = [];
  const nextFrom: Entry[] = [];
  for (let index = q.index + 1; index < q.items.length; index++) {
    const item = q.items[index];
    (item.fromUser ? nextInQueue : nextFrom).push({ item, index });
  }
  return { nextInQueue, nextFrom };
}

/** Rebuild a queue read back from disk, dropping anything malformed and issuing fresh keys. */
export function restoreQueue(raw: unknown): QueueState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Record<keyof QueueState, unknown>>;
  if (!Array.isArray(r.items) || typeof r.index !== 'number') return null;
  const fresh = new Map<string, QueueItem>();
  const revive = (x: unknown): QueueItem | null => {
    const it = x as Partial<QueueItem> | null;
    if (!it || typeof it.key !== 'string' || !it.song || typeof it.song.id !== 'string' || typeof it.song.title !== 'string') {
      return null;
    }
    const known = fresh.get(it.key);
    if (known) return known;
    const made = newItem(it.song, it.fromUser === true);
    fresh.set(it.key, made);
    return made;
  };
  // Only the current index matters: keep it pointing at the same item if some entries were dropped.
  const rawCurrent = r.items[r.index];
  const items = r.items.map(revive).filter((i): i is QueueItem => i !== null);
  const current = rawCurrent ? revive(rawCurrent) : null;
  const index = current ? items.indexOf(current) : -1;
  if (index < 0) return null;
  const shuffle = r.shuffle === true;
  const unshuffled =
    shuffle && Array.isArray(r.unshuffled) ? r.unshuffled.map(revive).filter((i): i is QueueItem => i !== null) : null;
  const ctx = r.context as Partial<QueueContext> | null;
  return {
    items,
    index,
    context: ctx && typeof ctx.name === 'string' && typeof ctx.kind === 'string' ? (ctx as QueueContext) : null,
    shuffle: shuffle && unshuffled !== null,
    repeat: r.repeat === 'all' || r.repeat === 'one' ? r.repeat : 'off',
    unshuffled,
  };
}
