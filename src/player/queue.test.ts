// Pure-logic checks for the play queue. Run with `npm test`.
import {
  addToQueue,
  currentItem,
  cycleRepeat,
  emptyQueue,
  move,
  nextIndex,
  nextItem,
  playList,
  playNext,
  previousIndex,
  queueSections,
  QueueState,
  remove,
  restoreQueue,
  skipTo,
  toggleShuffle,
} from './queue';
import type { Song } from '../library/subsonic';

let failures = 0;
let passes = 0;
function check(cond: unknown, label: string) {
  if (cond) passes++;
  else {
    failures++;
    console.log(`  FAIL: ${label}`);
  }
}
function eq<T>(actual: T, expected: T, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(a === e, `${label} (expected ${e}, got ${a})`);
}

const song = (id: string): Song => ({ id, title: `Song ${id}` });
const songs = (...ids: string[]) => ids.map(song);
const ctx = { kind: 'album', id: 'a1', name: 'Album' } as const;
const ids = (q: QueueState) => q.items.map((i) => i.song.id).join('');
const cur = (q: QueueState) => currentItem(q)?.song.id;
/** Deterministic "random": cycles through the given values. */
const seq = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

console.log('playList');
{
  const q = playList(emptyQueue(), songs('a', 'b', 'c', 'd'), 2, ctx);
  eq(ids(q), 'abcd', 'keeps order');
  eq(q.index, 2, 'start index');
  eq(q.context, ctx, 'context stored');
  check(new Set(q.items.map((i) => i.key)).size === 4, 'keys unique');
  check(q.items.every((i) => !i.fromUser), 'context items are not user-added');
  eq(playList(q, songs('x'), 5, ctx).index, 0, 'start index clamped');
  eq(playList(q, [], 0, ctx).index, -1, 'empty list = empty queue');
  const keysA = playList(emptyQueue(), songs('a'), 0, ctx).items[0].key;
  const keysB = playList(emptyQueue(), songs('a'), 0, ctx).items[0].key;
  check(keysA !== keysB, 'keys unique across calls');
}

console.log('playList with shuffle');
{
  const q = playList(emptyQueue(), songs('a', 'b', 'c', 'd', 'e'), 0, ctx, { shuffle: true }, seq(0.5, 0.0, 0.0, 0.0, 0.0));
  check(q.shuffle, 'shuffle on');
  eq(q.index, 0, 'current first');
  eq(cur(q), 'c', 'random start (0.5 * 5 = 2 -> c)');
  eq([...ids(q)].sort().join(''), 'abcde', 'all songs present');
  eq(q.unshuffled?.map((i) => i.song.id).join(''), 'abcde', 'original order kept');
  const off = toggleShuffle(q);
  eq(ids(off), 'cde', 'turning off continues after the current song in original order');
  const on = playList(emptyQueue(), songs('a', 'b', 'c'), 1, ctx, { shuffle: false });
  check(!on.shuffle, 'shuffle:false forces off');
  const keep = playList(q, songs('x', 'y', 'z'), 1, ctx);
  check(keep.shuffle && cur(keep) === 'y', 'unset keeps shuffle on and starts at the tapped song');
}

console.log('next / previous');
{
  let q = playList(emptyQueue(), songs('a', 'b', 'c'), 0, ctx);
  eq(nextIndex(q), 1, 'next');
  eq(previousIndex(q), null, 'no previous at start');
  q = skipTo(q, 2);
  eq(nextIndex(q), null, 'no next at end (repeat off)');
  eq(nextItem(q), null, 'no native next at end');
  eq(previousIndex(q), 1, 'previous');
  q = cycleRepeat(q);
  eq(q.repeat, 'all', 'repeat all');
  eq(nextIndex(q), 0, 'repeat all wraps');
  eq(nextItem(q)?.song.id, 'a', 'native next is the first item when wrapping');
  q = cycleRepeat(q);
  eq(q.repeat, 'one', 'repeat one');
  eq(nextIndex(q), null, 'repeat one does not wrap');
  eq(nextItem(skipTo(q, 0))?.song.id, 'b', 'repeat one still has a next for lock-screen Next');
  eq(cycleRepeat(q).repeat, 'off', 'repeat cycles back to off');
  eq(nextIndex(emptyQueue()), null, 'empty queue has no next');
  const one = cycleRepeat(playList(emptyQueue(), songs('a'), 0, ctx));
  eq(nextIndex(one), 0, 'single item + repeat all returns itself');
  eq(skipTo(q, 9), q, 'skipTo out of range is a no-op');
}

console.log('playNext / addToQueue (Spotify semantics)');
{
  let q = playList(emptyQueue(), songs('a', 'b', 'c'), 0, ctx);
  q = addToQueue(q, song('x'));
  eq(ids(q), 'axbc', 'add to queue goes right after current when nothing is queued');
  q = addToQueue(q, song('y'));
  eq(ids(q), 'axybc', 'add to queue appends after existing user-added items');
  q = playNext(q, song('z'));
  eq(ids(q), 'azxybc', 'play next goes right after current, ahead of queued items');
  check(q.items[1].fromUser && q.items[2].fromUser && q.items[3].fromUser, 'user-added are flagged');
  q = skipTo(q, 1);
  q = addToQueue(q, song('w'));
  eq(ids(q), 'azxywbc', 'queue position is relative to current');
  const empty = playNext(emptyQueue(), song('s'));
  eq([ids(empty), empty.index], ['s', 0], 'play next on an empty queue makes it current');
  eq(ids(addToQueue(emptyQueue(), song('s'))), 's', 'add to queue on an empty queue');
  const sec = queueSections(q);
  eq(sec.nextInQueue.map((e) => [e.item.song.id, e.index]), [['x', 2], ['y', 3], ['w', 4]], 'nextInQueue entries with indexes');
  eq(sec.nextFrom.map((e) => [e.item.song.id, e.index]), [['b', 5], ['c', 6]], 'nextFrom entries with indexes');
  eq(queueSections(emptyQueue()), { nextInQueue: [], nextFrom: [] }, 'empty sections');
}

console.log('remove');
{
  const base = playList(emptyQueue(), songs('a', 'b', 'c', 'd'), 1, ctx);
  eq([ids(remove(base, 3)), remove(base, 3).index], ['abc', 1], 'remove after current');
  eq([ids(remove(base, 0)), remove(base, 0).index], ['bcd', 0], 'remove before current shifts index');
  const cr = remove(base, 1);
  eq([ids(cr), cur(cr)], ['acd', 'c'], 'removing current makes the next current');
  const last = remove(skipTo(base, 3), 3);
  eq([ids(last), last.index], ['abc', 2], 'removing the last current falls back to the new last');
  const only = remove(playList(emptyQueue(), songs('a'), 0, ctx), 0);
  eq([ids(only), only.index], ['', -1], 'removing the only item empties the queue');
  eq(remove(base, 9), base, 'out of range is a no-op');
  const sh = playList(emptyQueue(), songs('a', 'b', 'c'), 0, ctx, { shuffle: true }, seq(0, 0, 0));
  const gone = sh.items[1];
  const after = remove(sh, 1);
  check(!after.unshuffled?.some((i) => i.key === gone.key), 'removed item also leaves the original order');
}

console.log('move');
{
  const q = playList(emptyQueue(), songs('a', 'b', 'c', 'd'), 1, ctx);
  eq(ids(move(q, 3, 2)), 'abdc', 'move up');
  eq(cur(move(q, 3, 0)), 'b', 'current follows when something moves past it');
  eq(move(q, 3, 0).index, 2, 'index updated');
  eq(move(q, 1, 3).index, 3, 'moving the current item keeps it current');
  eq(move(q, 2, 2), q, 'same position is a no-op');
  eq(move(q, 2, 9), q, 'out of range is a no-op');
}

console.log('shuffle toggle');
{
  const big = songs(...'abcdefghij'.split(''));
  let q = playList(emptyQueue(), big, 2, ctx);
  q = addToQueue(q, song('X'));
  q = addToQueue(q, song('Y'));
  const shuffledQ = toggleShuffle(q, seq(0.9, 0.1, 0.5, 0.3, 0.7, 0.2, 0.6));
  check(shuffledQ.shuffle, 'shuffle on');
  eq(ids(shuffledQ).slice(0, 5), 'abcXY', 'history, current and user-added stay put');
  eq([...ids(shuffledQ).slice(5)].sort().join(''), 'defghij', 'the remaining context is the same set');
  check(ids(shuffledQ).slice(5) !== 'defghij', 'the remaining context was reordered');
  eq(cur(shuffledQ), 'c', 'current unchanged');
  const off = toggleShuffle(shuffledQ);
  check(!off.shuffle && off.unshuffled === null, 'shuffle off, private state cleared');
  eq(ids(off), 'abcXYdefghij', 'original order restored, user-added still first');
  eq(cur(off), 'c', 'current unchanged after un-shuffle');
  // advance in shuffled mode, then un-shuffle: continue after the current song's original position
  let s = toggleShuffle(q, seq(0.9, 0.1, 0.5));
  s = skipTo(s, s.items.findIndex((i) => i.song.id === 'g'));
  eq(ids(toggleShuffle(s)).slice(ids(toggleShuffle(s)).indexOf('g')), 'ghij', 'continues from g in original order');
  eq(ids(toggleShuffle(emptyQueue())), '', 'shuffle on an empty queue does not crash');
}

console.log('restoreQueue');
{
  let q = playList(emptyQueue(), songs('a', 'b', 'c'), 1, ctx);
  q = addToQueue(q, song('x'));
  q = toggleShuffle(q, seq(0.1));
  q = cycleRepeat(q);
  const back = restoreQueue(JSON.parse(JSON.stringify(q)));
  check(back !== null, 'round trips');
  if (back) {
    eq([ids(back), cur(back), back.repeat, back.shuffle], [ids(q), 'b', 'all', true], 'state preserved');
    eq(back.unshuffled?.map((i) => i.song.id).join(''), 'abc', 'unshuffled preserved');
    check(back.items.every((i) => back.unshuffled?.includes(i) || i.fromUser), 'unshuffled shares items with the queue');
    check(new Set(back.items.map((i) => i.key)).size === back.items.length, 'keys unique');
    check(!q.items.some((i) => back.items.some((j) => j.key === i.key)), 'keys are reissued, so they cannot clash with new ones');
    const more = addToQueue(back, song('n'));
    check(new Set(more.items.map((i) => i.key)).size === more.items.length, 'new items do not clash with restored ones');
  }
  eq(restoreQueue(null), null, 'null');
  eq(restoreQueue({ items: 'x', index: 0 }), null, 'garbage items');
  eq(restoreQueue({ items: [], index: -1 }), null, 'empty queue is not restored');
  eq(restoreQueue({ items: [{ key: 'k', song: { id: 1 } }], index: 0 }), null, 'malformed song dropped');
  const partial = restoreQueue({
    items: [
      { key: 'k1', song: { id: 'a' } },
      { key: 'k2', song: { id: 'b', title: 'B' }, fromUser: false },
    ],
    index: 1,
  });
  eq([partial && ids(partial), partial?.index], ['b', 0], 'index follows the current item when others are dropped');
}

console.log(`\n${passes} passed, ${failures} failed`);
if (failures > 0) throw new Error(`${failures} check(s) failed`);
