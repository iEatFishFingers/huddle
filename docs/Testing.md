# Testing

Back to [[Home]] · see also [[Development Setup]]

## Static checks
```bash
npm run check         # all of the below; run before every commit
npm run typecheck     # tsc --noEmit
npm run lint          # ESLint with eslint-config-expo, including the React hooks/Compiler rules
npm test              # HostCore, Subsonic client, MD5 and player queue unit tests
npx expo-doctor       # dependency/config health
```
`expo-doctor` warns that `react-native-tcp-socket` is untested on the New Architecture. That's known and fine: it works on both test phones.

The lint rules include React's compiler-readiness checks: no ref reads or writes during render, no `setState` directly in an effect body, no mutating `useState` values. The one deliberate exception is the `PanResponder` in `SeekBar.tsx`, which is commented in place.

## Unit tests
These have no test framework or extra dependencies. Each is a script you compile and run with Node.

- **[[HostCore]]** (`src/core/HostCore.test.ts`, 60 checks): join, hello and full; add with dedupe and auto-select; every [[Queue]] action; `ended` handling; pending play and its 8 s fallback ([[Readiness and Pending Play]]); seek clamping. Run it with `npm test`, which compiles to `.test-build/` (git-ignored) and runs it with Node.
- **[[Navidrome Library]]** (`src/library/subsonic.test.ts`, 75 checks): address normalising, query encoding (including repeated keys), error messages, file names, each API call against a fake `fetch`, `playbackUrl`, and aborting. Also run by `npm test`.
- **MD5** (`src/library/md5.test.ts`): known vectors, non-ASCII input and the padding edge cases (55, 56 and 64 bytes). Also run by `npm test`.
- **[[Player]] queue** (`src/player/queue.test.ts`, 76 checks): play list and shuffle, next and previous, play next and add to queue with Spotify semantics, remove, move, shuffle on and off, and restoring a saved queue. It tests the pure queue only. The engine needs a real native player, so it is tested on phones.
- **[[Host Server]] helpers (`src/server/http.ts`): request parsing, Range and upload checks. Tested during development with a scratch script that isn't committed yet.
- **[[Discovery]]**: tested against `expo-ble-kit/testing`, the library's simulated Bluetooth stack. That script isn't committed yet either.

## On real phones
The [[Player]] engine in particular: queue edits while playing, lock-screen Next and Previous, background playback and a dropped connection. See [[Open Items]].

For listen together:
The behaviour that matters (sync, Bluetooth, streaming) only shows up on hardware. Run through:
1. Host on the iPhone and join from Android via **Nearby sessions**. Then swap roles.
2. Add songs from the **joiner** ([[Uploads]]).
3. Play, pause, seek, next, previous, reorder and remove, from both phones.
4. Listen for echo or cut-outs, and watch the `[sync]` logs ([[Playback and Drift Correction#Logs]]).

See [[Troubleshooting]] for what the logs mean.

## Add from link
`cd link-service && npm test`. See [[Add from Link#Testing]].
