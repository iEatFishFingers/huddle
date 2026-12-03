// Tells the server what's playing: "now playing" when a song starts, and one submission per
// playthrough once half of it (or 4 minutes) has really been listened to.
import type { QueueItem } from './queue';

const MAX_SUBMIT_MS = 4 * 60_000;
/** Position jumps bigger than this between two ticks are seeks, not listening. */
const MAX_TICK_MS = 3_000;

export function createScrobbler(send: (songId: string, submission: boolean) => void) {
  let key: string | null = null;
  let listened = 0;
  let lastPos = 0;
  let submitted = false;

  return {
    /** Call on every status tick. */
    update(item: QueueItem, playing: boolean, positionMs: number, durationMs: number) {
      if (!playing) return;
      // a new song, or the same one starting over (repeat one) = a new playthrough
      const looped = key === item.key && durationMs > 0 && lastPos > durationMs - MAX_TICK_MS && positionMs < MAX_TICK_MS;
      if (key !== item.key || looped) {
        key = item.key;
        listened = 0;
        submitted = false;
        send(item.song.id, false);
      } else {
        const delta = positionMs - lastPos;
        if (delta > 0 && delta <= MAX_TICK_MS) listened += delta;
      }
      lastPos = positionMs;
      if (!submitted && durationMs > 0 && listened >= Math.min(durationMs / 2, MAX_SUBMIT_MS)) {
        submitted = true;
        send(item.song.id, true);
      }
    },
  };
}
