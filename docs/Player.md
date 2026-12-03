# Player

Back to [[Home]] · see also [[Navidrome Library]], [[UI and Navigation]], [[Decisions#Sliding-window AudioPlaylist for playback]], [[Open Items]]

The player plays songs from your Navidrome server (or from the phone, if they're downloaded) with a Spotify-style queue. It is separate from the listen-together player in [[Playback and Drift Correction]]: that one follows a host, this one is yours alone. When a session starts, this player steps aside ([[Player#Yielding to a session]]).

## Code
| File | What it does |
| --- | --- |
| `src/player/queue.ts` | The queue model. Pure TypeScript, no React Native imports, unit-tested in `queue.test.ts`. |
| `src/player/engine.ts` | Drives one native `AudioPlaylist` from the queue. Lock screen, watchdog, scrobbling. |
| `src/player/state.ts` | The observable player state: queue plus `playing`, `buffering`, `positionMs`, `durationMs`. |
| `src/player/store.ts` | What the UI imports: `player` (commands), `usePlayer(selector)`, `useCurrentSong()`. |
| `src/player/scrobble.ts` | The scrobble rules, as a pure function of status ticks. |
| `src/player/persistence.ts` | Saving and restoring the queue. |

Screens only ever call `player.*` and read `usePlayer`. They never touch `expo-audio`. The engine is created lazily on the first play, so opening the app grabs no audio session.

## Queue model
`QueueState` holds `items`, `index` (-1 when empty), `context`, `shuffle` and `repeat`.
- **Context:** where the queue came from (album, playlist, artist, liked, search, genre, mix) and its name. The Now Playing screen shows "Playing from ...".
- **Items:** each is a song plus a unique `key` and `fromUser`. The key lets the same song sit in the queue twice.
- **User-added items** (`fromUser: true`) come from **Play next** and **Add to queue**, as in Spotify:
  - *Play next* inserts right after the current song, ahead of other user-added items.
  - *Add to queue* goes after the user-added items that already follow the current song, and before the rest of the context.
  - `queueSections()` splits what's after the current song into **Next in queue** (user-added) and **Next from <context>**, which is what the queue screen shows.
- **Shuffle** shuffles the context items after the current song. User-added items stay first. Turning it off restores the original order, continuing after the current song's original position. `playList(..., { shuffle: true })` starts at a random song.
- **Repeat** cycles off, all, one. Repeat all wraps to the first item. Repeat one is handled by the native player (`loop: 'single'`), and a next item is still kept so lock-screen Next works.
- The queue is the source of truth. The native player only follows it.

## The sliding-window AudioPlaylist
One global `AudioPlaylist` is created on first use and never released. The native list is always:

```
played history (never trimmed) + current + exactly one "next" item
```

**Why a playlist and not an `AudioPlayer`:** only `AudioPlaylist` gets native lock-screen, Bluetooth and CarPlay Next and Previous.

**Why a window and not a mirror of the whole queue:** on iOS, `insert()` and `remove()` of anything at or before the current item rebuild the playlist, which recreates the current item and **restarts the current song**. Only `add()` (append) and removing items after the current one are seamless on both platforms. With one item after the current, every queue edit that changes "next" only touches the tail. See [[Decisions#Sliding-window AudioPlaylist for playback]].

The engine keeps `nativeKeys`, the queue key at each native index, to map native positions back to queue items.

## JS-initiated vs native-initiated changes
- **JS-initiated jumps** (play a new list, tap a queue item, in-app Previous, skipping a broken song): *reset the window*. `clear()`, `add(current)`, `add(next)`, `play()`.
- **In-app Next** calls `playlist.next()`. By the invariant, the native next is the queue's next, so it is gapless and already preloaded.
- **Native-initiated changes** (auto-advance, lock-screen or Bluetooth Next and Previous) arrive as `trackChanged`. `reconcile()` reads the live native index, finds the queue item by key, moves the queue index there, and restores the invariant by removing native items after the current one and adding the queue's next. It reads the live index, not the event payload, so stale events after a reset do nothing.
- **Queue edits** (play next, add, remove, move, shuffle) change the queue first, then call `reconcile()`, which only fixes the tail. If the current item itself was removed, the window is reset on its replacement.
- While the engine edits the native list, an `editing` flag stops it reacting to status events the list emits. After its own commands, status ticks are ignored for 800 ms (`settle`), because they may still describe the old state.

## Previous
If the song has played for more than 3 seconds, Previous seeks to the start. Otherwise it goes to the previous queue item (or seeks to the start at the first item).

## Sources
For each song the engine uses, in order:
1. **Downloaded:** `library.has(id)` is true, so it plays the local file. Works offline.
2. **Stream:** `client.playbackUrl(song)`:
   - `mp3`, `m4a`, `aac` or `mp4` files use `format=raw`: the original bytes, which every phone can decode.
   - Anything else (flac, ogg, opus, ...) is transcoded with `format=mp3&maxBitRate=320`.
   - Both add `estimateContentLength=true`, so transcoded streams get a length and can show progress and seek.

This is separate from the download URL, which is always MP3 at up to 256 kbps ([[Navidrome Library]]). If there is no source (signed out and not downloaded), a toast says "Sign in to your music server to play this song." Signing out pauses playback.

## Lock screen
- Before the first play: `setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' })`. The engine waits for this before the first `play()`.
- On play: `setActiveForLockScreen(true, metadata, { showNextTrack: true, showPreviousTrack: true })`. On each track change: `updateLockScreenMetadata`. Artwork is the downloaded cover file if there is one, else the server cover URL at 600 px.
- Playback in the background, with lock-screen, Bluetooth and CarPlay controls, is free. It is core listening ([[Decisions#Sliding-window AudioPlaylist for playback]]).
- If playback starts from the lock screen or after an interruption, the engine adopts that as "the user wants to play".

## Scrobbling
`scrobble.ts` follows Navidrome's rules and fails silently (a dev log only):
- When a song starts: **now playing** (`submission=false`).
- Once the song has been *listened to* for half its length, or 4 minutes, whichever is less: **submission** (`submission=true`).
- At most one submission per playthrough. Repeat one starting the song again is a new playthrough.
- Only steady progress counts as listening. A jump of more than 3 seconds between two ticks is a seek and adds nothing.

## Errors: the watchdog
`expo-audio` has no error event for a bad stream, so a watchdog runs every second while the user wants to play:
- No sign of life for 12 s from a song that isn't loaded, or stuck for 20 s after loading: the song failed.
- On web, an `<audio>` error looks like "not loaded, not playing, not buffering", and counts as a failure after 1.5 s.
- Android also reports an error in the status object, which counts at once.
- A failure shows "Couldn't play “Title”. Skipping." and jumps to the next song. At the end of the queue it just pauses.
- **Three failures in a row** pause with "Can't reach your music server. Check your connection." The count resets once a song plays past one second. The player never gets stuck retrying.

## Persistence
The queue (items, index, context, shuffle, repeat, and the unshuffled order) and the position are saved to `player.json` through `src/library/persist.ts` (a file on phones, `localStorage` on web):
- Position ticks write at most every 10 s. Queue and track changes write within 1 s, coalesced. Pause writes immediately.
- On startup the queue is restored **paused** at the saved position, with no native playlist yet. The first press of play builds it and seeks to the position, so no audio session is taken until then.
- A malformed file is ignored (`restoreQueue` validates it).

## Yielding to a session
`player.yieldToSession()` pauses and releases the lock-screen controls, so a listen-together session can own them. The queue stays, so you can come back and press play. See [[Expo Go and Web]] for where listen together is available.

## Known limitations
These are on [[Open Items]] until tested on devices.
- **Lock-screen Previous is native.** It has no history right after a jump, because a window reset clears the native list. At the window start, Previous restarts the song or does nothing.
- **Native history is never trimmed.** Played songs stay in the native list for the life of the queue. Fine for normal sessions; a very long queue holds more entries.
- **iOS mid-song stalls can read as a pause.** A stalled stream may report `playing: false` without buffering. The engine then treats it as the user pausing, and the watchdog doesn't run.
- **Android end detection uses position.** At the last song, the engine decides the queue ended when the position is within 1 s of the duration, where iOS sends `didJustFinish`.
- The engine has not yet been tested on a real iPhone or Android phone.
