# Expo Go and Web

Back to [[Home]] · see also [[Development Setup]], [[Player]], [[Decisions#Listen together behind a native-module check so Expo Go works]]

The music player and library need no custom native code, so they run in Expo Go and on the web. Only listen together needs the development build.

## What works where
| | Expo Go | Dev build | Web |
| --- | --- | --- | --- |
| Home, Search, Your Library | yes | yes | yes |
| Player, queue, lock screen | yes | yes | player and queue only |
| Likes, playlists, scrobbling | yes | yes | yes |
| Downloads (offline songs) | yes | yes | no |
| Listen together | no, shows a message | yes | no |
| Saved queue and sign-in | files in the documents folder | files in the documents folder | `localStorage` |

- **Expo Go:** everything except listen together. Starting one shows "Listen together needs the Huddle development build. Everything else works here in Expo Go."
- **Dev build:** everything, including [[Discovery]] and the [[Host Server]].
- **Web (`npx expo start --web`):** the player and the library. There are no downloads (`downloadsSupported` is false, and `library.has()` is always false), so every song streams. The server must allow requests from the page's origin (CORS) and be reachable over the same scheme: an `http://` server won't load from an `https://` page.

## How the app knows
`src/together/support.ts` exports `listenTogetherAvailable()` and the message `LISTEN_TOGETHER_UNAVAILABLE`. It returns true only when:
1. the platform isn't web,
2. the `ExpoBleKit` native module exists (`requireOptionalNativeModule`), and
3. the `TcpSockets` native module exists.

The result is cached. The listen-together entry points check it and show the message when it's false.

## Why `react-native-tcp-socket` is only reached through a dynamic import
`react-native-tcp-socket` looks for its native module as soon as it's imported, and throws if it's missing. In Expo Go and on web that would crash the whole app at startup, even for people who never open listen together. So nothing imports `src/server/PeerServer.ts` (the only file that imports the library) at the top level. `LoopbackTransport` does `await import('../server/PeerServer')` only when a host actually starts, inside a try/catch that turns a failure into a readable message. Keep it that way: a static import anywhere on the path from the root layout breaks Expo Go.

## Web storage and MD5
- **Storage:** `src/library/persist.ts` (files, via `expo-file-system`) has a web twin `persist.web.ts` with the same `readJson`, `writeJson` and `removeJson`, keeping each document in `localStorage` under a `huddle:` key. Metro picks the `.web.ts` file on web. The server sign-in and the saved player queue use it.
- **MD5:** Subsonic token auth needs `md5(password + salt)`, and WebCrypto has no MD5, so `expo-crypto` can't do it on web. `src/library/md5.ts` is a small pure-TypeScript MD5, tested against known vectors in `md5.test.ts`. See [[Decisions#Pure-TS MD5]]. The random salt still comes from `expo-crypto`.
- **Token:** as on phones, only the token and salt are stored, not the password. On web they sit in `localStorage`, which any script on the page can read.

## Running it
```bash
npx expo start            # press w for web, or scan the QR code with Expo Go
npx expo start --dev-client   # for the development build, including listen together
```
