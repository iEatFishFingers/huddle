// Drives one native AudioPlaylist as a sliding window over the JS queue (queue.ts), which is the
// source of truth.
//
// Why a playlist and not an AudioPlayer: only AudioPlaylist gets native lock-screen / Bluetooth Next and
// Previous. Why a window and not a mirror of the whole queue: on iOS, insert() and remove() of anything at
// or before the current item rebuild the playlist and restart the current song; only add() and removing
// items after the current one are seamless. So the native list is
//   played history (never trimmed) + current + exactly ONE "next" item (the queue's next)
// and edits that change what's next only touch the native items after the current one.
import { createAudioPlaylist, setAudioModeAsync } from 'expo-audio';
import type { AudioMetadata, AudioPlaylist, AudioPlaylistStatus, AudioSource } from 'expo-audio';
import { Platform } from 'react-native';
import { devLog } from '../log';
import { library } from '../library/store';
import type { Song } from '../library/subsonic';
import { toast } from '../ui/toast';
import { createSaver, loadSaved } from './persistence';
import * as Q from './queue';
import { createScrobbler } from './scrobble';
import { getState, setState, subscribe } from './state';

const RESTART_IF_PLAYED_MS = 3_000;
/** No sign of life from a song we asked to play. */
const LOAD_TIMEOUT_MS = 12_000;
/** Loaded, but playback has been stuck this long. */
const BUFFER_TIMEOUT_MS = 20_000;
const MAX_FAILURES = 3;
/** After our own commands, native status ticks may still describe the old state. */
const SETTLE_MS = 800;

let pl: AudioPlaylist | null = null;
/** Mirrors the native list: the queue item key at each native index. */
let nativeKeys: string[] = [];
let nativeCurrent = 0;
/** True while we mutate the native list: it can emit status events synchronously, which we must not act on. */
let editing = false;
/** What the user wants (and what the UI shows as playing). Native status is adopted only outside SETTLE_MS. */
let wantPlay = false;
/** The last song ended with nothing after it, so play must rebuild the window instead of resuming. */
let finished = false;
let settleUntil = 0;
let lastProgressAt = 0;
let lastPos = -1;
let lastStatus: AudioPlaylistStatus | null = null;
let failures = 0;
let lockActive = false;
let watchdog: ReturnType<typeof setInterval> | null = null;
let audioMode: Promise<void> | null = null;
let audioModeDone = false;
let lastServer = library.get().server;

const warn = (what: string, e: unknown) => console.warn(`[player] ${what}: ${e instanceof Error ? e.message : String(e)}`);
const log = (e: unknown) => devLog('[player]', e);
const current = () => Q.currentItem(getState());
const durationOf = (song: Song) => Math.round((song.duration ?? 0) * 1000);
const built = () => pl !== null && nativeKeys.length > 0;
const settle = () => {
  settleUntil = Date.now() + SETTLE_MS;
  lastProgressAt = Date.now();
  lastPos = -1;
};

const scrobbler = createScrobbler((id, submission) => {
  library
    .client()
    ?.scrobble(id, submission)
    .catch((e) => devLog('[player] scrobble failed', e));
});

const saver = createSaver(() => {
  const s = getState();
  if (s.index < 0) return null;
  const { items, index, context, shuffle, repeat, unshuffled } = s;
  return { queue: { items, index, context, shuffle, repeat, unshuffled }, positionMs: s.positionMs };
});

function restore() {
  const saved = loadSaved();
  if (!saved) return;
  const song = saved.queue.items[saved.queue.index].song;
  setState({ ...saved.queue, positionMs: saved.positionMs, durationMs: durationOf(song) });
}
restore();

function sourceFor(song: Song): AudioSource | null {
  try {
    const downloaded = library.get().songs.find((s) => s.id === song.id);
    if (downloaded && library.has(song.id)) return { uri: library.toPickedFile(downloaded).uri };
  } catch (e) {
    warn('local file', e);
  }
  const url = library.client()?.playbackUrl(song);
  return url ? { uri: url } : null;
}

function lockMetadata(song: Song): AudioMetadata {
  let artworkUrl: string | undefined;
  if (song.coverArt) artworkUrl = library.coverUri(song) ?? library.client()?.coverUrl(song.coverArt, 600);
  return { title: song.title, artist: song.artist, albumTitle: song.album, artworkUrl };
}

function updateLock(song: Song) {
  if (!pl) return;
  try {
    if (lockActive) {
      pl.updateLockScreenMetadata(lockMetadata(song));
    } else {
      pl.setActiveForLockScreen(true, lockMetadata(song), { showNextTrack: true, showPreviousTrack: true });
      lockActive = true;
    }
  } catch (e) {
    warn('lock screen', e);
  }
}

function ensure(): AudioPlaylist | null {
  if (pl) return pl;
  try {
    audioMode = setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' })
      .catch((e) => warn('audio mode', e))
      .finally(() => {
        audioModeDone = true;
      });
    const created = createAudioPlaylist({ updateInterval: 500, loop: 'none' });
    created.addListener('playlistStatusUpdate', onStatus);
    created.addListener('trackChanged', reconcile);
    library.subscribe(() => {
      const server = library.get().server;
      if (lastServer && !server) engine.pause();
      lastServer = server;
    });
    pl = created;
    return created;
  } catch (e) {
    warn('create playlist', e);
    toast.show("Couldn't start the audio player.");
    return null;
  }
}

/** Calls play() once the audio session is configured (it must be set before the first play). */
function startPlayback() {
  const p = pl;
  if (!p) return;
  const go = () => {
    if (pl !== p || !wantPlay) return;
    try {
      p.play();
    } catch (e) {
      warn('play', e);
    }
  };
  if (audioModeDone || !audioMode) go();
  else void audioMode.then(go);
}

function startWatchdog() {
  if (!watchdog) watchdog = setInterval(tick, 1000);
}

function stopWatchdog() {
  if (watchdog) clearInterval(watchdog);
  watchdog = null;
}

function tick() {
  if (!wantPlay || !pl) return stopWatchdog();
  const now = Date.now();
  if (now < settleUntil) return;
  const s = lastStatus;
  // On web an <audio> error just looks like "not loaded, not playing, not buffering".
  const webError = Platform.OS === 'web' && s && !s.isLoaded && !s.playing && !s.isBuffering && now - lastProgressAt > 1500;
  const limit = s?.isLoaded ? BUFFER_TIMEOUT_MS : LOAD_TIMEOUT_MS;
  if (webError || now - lastProgressAt > limit) failCurrent();
}

/** The current song won't play: skip it, and after three in a row give up and pause. */
function failCurrent() {
  const item = current();
  if (!item) return;
  failures++;
  const next = Q.nextIndex(getState());
  if (failures >= MAX_FAILURES) {
    failures = 0;
    engine.pause();
    toast.show("Can't reach your music server. Check your connection.");
  } else if (next === null) {
    engine.pause();
    toast.show(`Couldn't play “${item.song.title}”.`);
  } else {
    toast.show(`Couldn't play “${item.song.title}”. Skipping.`);
    jump(Q.skipTo(getState(), next));
  }
}

/** Make the native list's tail exactly [the queue's next item]. */
function fixTail() {
  const p = pl;
  if (!p || !built()) return;
  const want = Q.nextItem(getState());
  const tail = nativeKeys.slice(nativeCurrent + 1);
  if (want ? tail.length === 1 && tail[0] === want.key : tail.length === 0) return;
  const was = editing;
  editing = true;
  try {
    for (let i = nativeKeys.length - 1; i > nativeCurrent; i--) {
      p.remove(i);
      nativeKeys.pop();
    }
    const src = want && sourceFor(want.song);
    if (want && src) {
      p.add(src);
      nativeKeys.push(want.key);
    }
  } catch (e) {
    warn('update next track', e);
  } finally {
    editing = was;
  }
}

/**
 * Bring JS in line with native after it moved on by itself (auto-advance, lock-screen / Bluetooth Next
 * or Previous), or just re-establish the one-next invariant after a queue edit. Idempotent, and reads
 * the live native index rather than the event payload so stale events after a window reset do nothing.
 */
function reconcile() {
  const p = pl;
  if (!p || editing || !built()) return;
  const idx = p.currentIndex;
  if (idx === nativeCurrent) return fixTail();
  nativeCurrent = idx;
  const key = nativeKeys[idx];
  const index = key ? getState().items.findIndex((i) => i.key === key) : -1;
  if (index < 0) return resetWindow(wantPlay, 0); // native is on something we've since dropped
  const item = getState().items[index];
  setState({ index, positionMs: 0, durationMs: durationOf(item.song), buffering: wantPlay });
  settle();
  fixTail();
  updateLock(item.song);
  saver.soon();
}

/**
 * Rebuild the native list around the current item (a JS-initiated jump: new list, tapped queue item,
 * previous, error skip): clear, add current, add next, play.
 */
function resetWindow(play: boolean, seekMs: number) {
  const item = current();
  if (!item) return;
  const p = ensure();
  if (!p) return;
  wantPlay = play;
  finished = false;
  editing = true;
  try {
    p.clear();
    nativeKeys = [];
    nativeCurrent = 0;
    const src = sourceFor(item.song);
    if (!src) throw new Error('Sign in to your music server to play this song.');
    p.loop = getState().repeat === 'one' ? 'single' : 'none';
    p.add(src);
    nativeKeys.push(item.key);
  } catch (e) {
    editing = false;
    wantPlay = false;
    setState({ playing: false, buffering: false, positionMs: seekMs, durationMs: durationOf(item.song) });
    toast.show(e instanceof Error ? e.message : "Couldn't play that song.");
    return;
  }
  editing = false;
  fixTail();
  settle();
  setState({ playing: play, buffering: play, positionMs: seekMs, durationMs: durationOf(item.song) });
  if (seekMs > 0) p.seekTo(seekMs / 1000).catch(log);
  if (play) {
    startPlayback();
    startWatchdog();
  }
  if (play || lockActive) updateLock(item.song);
  saver.soon();
}

function jump(q: Q.QueueState, play = true) {
  setState({ ...q });
  resetWindow(play, 0);
}

function stopAll() {
  wantPlay = false;
  finished = false;
  stopWatchdog();
  try {
    pl?.clear();
    if (lockActive) pl?.clearLockScreenControls();
  } catch (e) {
    warn('stop', e);
  }
  lockActive = false;
  nativeKeys = [];
  nativeCurrent = 0;
  setState({ playing: false, buffering: false, positionMs: 0, durationMs: 0 });
  saver.now();
}

/** Apply a queue edit; if it changed the current item (it was removed), restart the window on the new one. */
function edit(q: Q.QueueState) {
  const before = current()?.key;
  const wasEmpty = before === undefined;
  setState({ ...q });
  const now = current();
  if (!now) return stopAll();
  if (wasEmpty) return resetWindow(true, 0);
  if (pl) {
    try {
      pl.loop = q.repeat === 'one' ? 'single' : 'none';
    } catch (e) {
      warn('loop', e);
    }
  }
  if (now.key !== before) resetWindow(wantPlay, 0);
  else reconcile();
  saver.soon();
}

function onStatus(s: AudioPlaylistStatus) {
  if (editing || !pl) return;
  lastStatus = s;
  reconcile();
  const item = current();
  if (!item || !built()) return;
  const now = Date.now();
  const positionMs = Math.round(s.currentTime * 1000);
  const durationMs = s.duration > 0 ? Math.round(s.duration * 1000) : durationOf(item.song);

  if (s.playing && positionMs !== lastPos) {
    lastProgressAt = now;
    if (positionMs > 1000) failures = 0;
  }
  lastPos = positionMs;
  if ((s as { error?: unknown }).error && wantPlay && now >= settleUntil) return failCurrent(); // Android reports errors in the status

  if (now >= settleUntil) {
    const lastSong = nativeCurrent === nativeKeys.length - 1;
    if (s.playing && !wantPlay) {
      // started from the lock screen / Bluetooth / after an interruption
      wantPlay = true;
      finished = false;
      lastProgressAt = now;
      startWatchdog();
    } else if (!s.playing && wantPlay && s.isLoaded && !s.isBuffering) {
      wantPlay = false;
      finished = s.didJustFinish || (lastSong && durationMs > 0 && positionMs >= durationMs - 1000);
      saver.now();
    }
  }
  setState({
    playing: wantPlay,
    buffering: wantPlay && (s.isBuffering || !s.isLoaded),
    positionMs: finished ? 0 : positionMs,
    durationMs,
  });
  scrobbler.update(item, wantPlay && s.playing, positionMs, durationMs);
  saver.tick();
}

/** The queue is restored paused with no native playlist; the first play builds it and seeks to the saved position. */
export const engine = {
  get: getState,

  playList(songs: Song[], startIndex: number, context: Q.QueueContext, opts?: { shuffle?: boolean }) {
    const q = Q.playList(getState(), songs, startIndex, context, opts);
    failures = 0;
    if (!q.items.length) return stopAll();
    jump(q);
  },

  play() {
    const item = current();
    if (!item) return;
    if (!built() || finished) return resetWindow(true, finished ? 0 : getState().positionMs);
    wantPlay = true;
    settle();
    setState({ playing: true });
    startPlayback();
    startWatchdog();
    if (!lockActive) updateLock(item.song);
  },

  pause() {
    wantPlay = false;
    settle();
    try {
      pl?.pause();
    } catch (e) {
      warn('pause', e);
    }
    stopWatchdog();
    setState({ playing: false, buffering: false });
    saver.now();
  },

  toggle() {
    if (getState().playing) engine.pause();
    else engine.play();
  },

  next() {
    reconcile();
    const q = getState();
    const i = Q.nextIndex(q);
    if (i === null) return resetWindow(false, 0); // end of the queue: back to the start of this song, paused
    const next = q.items[i];
    const tail = nativeKeys.slice(nativeCurrent + 1);
    if (!pl || finished || tail.length !== 1 || tail[0] !== next.key) return jump(Q.skipTo(q, i));
    // native next == queue next by invariant, so this is gapless and already preloaded
    try {
      pl.next();
    } catch (e) {
      warn('next', e);
      return jump(Q.skipTo(q, i));
    }
    nativeCurrent++;
    wantPlay = true;
    settle();
    setState({ index: i, positionMs: 0, durationMs: durationOf(next.song), playing: true, buffering: true });
    fixTail();
    startPlayback();
    startWatchdog();
    updateLock(next.song);
    saver.soon();
  },

  previous() {
    const q = getState();
    const prev = Q.previousIndex(q);
    if (prev === null || q.positionMs > RESTART_IF_PLAYED_MS) return engine.seek(0);
    jump(Q.skipTo(q, prev));
  },

  seek(ms: number) {
    const { durationMs } = getState();
    const to = Math.max(0, durationMs > 0 ? Math.min(ms, durationMs) : ms);
    if (finished) return resetWindow(false, to);
    setState({ positionMs: to });
    if (pl && built()) {
      settle();
      pl.seekTo(to / 1000).catch(log);
    }
    saver.tick();
  },

  skipTo(index: number) {
    const q = getState();
    if (index === q.index) return resetWindow(true, 0);
    if (index >= 0 && index < q.items.length) jump(Q.skipTo(q, index));
  },

  playNext: (song: Song) => edit(Q.playNext(getState(), song)),
  addToQueue: (song: Song) => edit(Q.addToQueue(getState(), song)),
  remove: (index: number) => edit(Q.remove(getState(), index)),
  move: (from: number, to: number) => edit(Q.move(getState(), from, to)),
  toggleShuffle: () => edit(Q.toggleShuffle(getState())),
  cycleRepeat: () => edit(Q.cycleRepeat(getState())),

  /** A listen-together session takes over audio: pause and release the lock screen; the queue stays for later. */
  yieldToSession() {
    engine.pause();
    try {
      pl?.clearLockScreenControls();
    } catch (e) {
      warn('release lock screen', e);
    }
    lockActive = false;
  },

  subscribe,
};
