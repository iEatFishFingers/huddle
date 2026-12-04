# Decisions

Back to [[Home]] · see also [[Architecture]]

A log of the significant design choices and their reasons.

## Bluetooth for discovery only
**Decision:** Bluetooth LE finds the host. Audio and control go over Wi-Fi (or a phone hotspot).
**Why:**
- Between iPhone and Android, apps can only use **BLE**; iOS restricts Classic Bluetooth data to certified accessories.
- Real-world BLE throughput is about 20–100 KB/s, shared by everyone. One stream needs about 16–40 KB/s per listener, so four listeners wouldn't fit.
- Typing IP addresses was the real pain point, and discovery solves it.

**Consequences:** the host needs the peripheral role (advertise plus a GATT server). Most React Native BLE libraries are central-only (`react-native-ble-plx`, `react-native-ble-nitro`), so we chose `expo-ble-kit`. It was new and untested phone-to-phone at the time, but has since been verified iPhone↔Android in both directions. See [[Discovery]].

## Stream with a buffer
**Decision:** joiners stream from the host's `/audio` endpoint with about 10 s of forward buffer, instead of downloading whole files first.
**Why:** a faster start, and it's what users expect. The risk of mid-song stalls is handled by [[Readiness and Pending Play]] and hard seeks after a stall ([[Playback and Drift Correction]]).

## Single source of truth on the host
**Decision:** all shared state lives in [[HostCore]]. Phones send intents, and the host validates them and broadcasts the results.
**Why:** with no conflicting edits, everyone sees the same queue and timeline. The host's own UI uses the same path through a loopback [[Transports|transport]], so there's no special-cased host logic.

## Anyone can control everything
**Decision:** there are no host-only permissions for playback or the [[Queue]].
**Why:** it's a small group of friends in one room, and the product goal is shared control.

## Rate nudges instead of seeks
**Decision:** small drift is corrected with a **fixed ±3% pitch-corrected speed change**. Only gaps over 1 s seek. Each phone also learns its start latency.
**Why:**
- Seeking mid-song is an audible gap, and the seek's own latency leaves the phone behind again, which triggers another seek.
- Proportional rate changes every second caused **iPhone dropouts**, because iOS resets its pitch algorithm on every rate change.

See [[Playback and Drift Correction#The iOS dropout lesson]].

## Uploads go to the host
**Decision:** a joiner's song is uploaded to the host, which serves it to everyone.
**Why:** joiners don't need to run servers, there's one streaming path, and the host's library is the session's library. See [[Uploads]].

## Expo Router and development builds
**Decision:** use Expo Router for screens, and EAS development builds for listen together.
**Why:** the project's `AGENTS.md` requires Expo Router, and the native modules (BLE, TCP) rule out Expo Go for listen together. EAS cloud builds make it work from Windows. See [[Development Setup]].

**Consequences:** the rest of the app, the music player, does run in Expo Go ([[Decisions#Listen together behind a native-module check so Expo Go works]]).

## Offline library from Navidrome
**Decision:** songs come from a self-hosted Navidrome server, streamed or downloaded to the phone ahead of time for offline sessions. See [[Navidrome Library]].
**Why:**
- The mission is listening together with no internet. Spotify and Apple Music downloads are encrypted and locked to their apps, so they can't be shared, and working around that would break their terms.
- Navidrome speaks the open Subsonic API, so other Subsonic servers should work too.
- Downloaded songs enter a session through the existing `addFiles()` path, so sync, the queue and uploads didn't change.

**Details:**
- **MP3 at up to 256 kbps.** Plays everywhere, and keeps uploads to the host small.
- **Token, not password.** Only `md5(password + salt)` and the salt are stored, in a plain JSON file. The token still works as a password for this server, so it should move to `expo-secure-store` at the next native build.
- **No new native modules.** Everything uses `expo-file-system`, `expo-crypto` and React Native's `Image`, all already in the build, so it reloads live.

## Sliding-window AudioPlaylist for playback
**Decision:** the player drives one global `AudioPlaylist` as a sliding window over a JS queue: played history, the current song, and exactly one "next" item. The JS queue is the source of truth. See [[Player]].
**Why:**
- Only `AudioPlaylist` gets native lock-screen, Bluetooth and CarPlay Next and Previous. A plain `AudioPlayer` can't.
- Mirroring the whole queue into the native playlist breaks queue edits: on iOS, `insert()` and `remove()` at or before the current item rebuild the playlist and **restart the current song**. Only appending, and removing items after the current one, are seamless on both platforms.
- With one item after the current, "next" is always preloaded (gapless), and every edit only touches the tail.

**Consequences:** native-initiated changes (auto-advance, lock-screen Next and Previous) must be mapped back to queue items by key. Native history is never trimmed, and lock-screen Previous has no history right after a jump. See [[Player#Known limitations]].

## Ionicons instead of hand-drawn icons
**Decision:** icons come from Ionicons through `@expo/vector-icons`, wrapped by `src/ui/Icon.tsx`.
**Why:** the old icons were drawn with plain Views, which was fine for six glyphs. A music player needs dozens (home, search, heart, shuffle, repeat, queue, and more), and hand-drawing them looks rough. `@expo/vector-icons` is bundled with Expo Go, so it adds no native build.

**Consequences:** the `Icon({ name, size, color })` API and old names stayed, so existing screens didn't change. Icons are decorative and hidden from screen readers; the button carries the label. `expo-font` is listed directly because `@expo/vector-icons` needs it as a peer (it was already part of `expo`, so the existing dev build has it).

## CSS gradients, not expo-linear-gradient
**Decision:** header tints use the `backgroundImage: 'linear-gradient(...)'` style.
**Why:** React Native 0.88 draws CSS gradients itself, and so does the web. `expo-linear-gradient` is in Expo Go but not in the existing development build, so using it would have meant a new build.

## Listen together behind a native-module check so Expo Go works
**Decision:** `src/together/support.ts` checks that the `ExpoBleKit` and `TcpSockets` native modules exist before anything touches them, and `react-native-tcp-socket` is only reached through a dynamic import. See [[Expo Go and Web]].
**Why:**
- Importing `react-native-tcp-socket` where its native module is missing throws at startup, which would crash the whole app in Expo Go and on web.
- The music player needs no custom native code. Gating only listen together lets people try Huddle in Expo Go in seconds, and keeps the web version possible.

**Consequences:** a static import of `PeerServer` anywhere on the startup path breaks Expo Go. Where the modules are missing, listen together shows a friendly "needs the development build" message.

## Pure-TS MD5
**Decision:** Subsonic's token (`md5(password + salt)`) is computed by `src/library/md5.ts`, a small pure-TypeScript MD5.
**Why:** `expo-crypto` on web uses WebCrypto, which has no MD5, so sign-in would fail in the browser. A pure implementation works the same everywhere and is checked against known vectors in `md5.test.ts`.

**Consequences:** about 80 lines to maintain. MD5 is weak, but it is what the Subsonic API requires, and only the token is stored. `expo-crypto` still makes the random salt.

## Your Library shows the whole server library
**Decision:** the **Your Library** tab lists everything on the Navidrome server (playlists, artists, albums, liked songs), not only what you've saved or downloaded.
**Why:** the server is self-hosted, so the library already is yours. Spotify's "save to library" step exists because its catalogue is everyone's; here it would just be a chore.

**Consequences:** downloads are a separate, optional layer for offline listening, shown in Downloads and marked on songs. Likes are stars on the server, shared with other Navidrome clients.

## A small sync service on the NAS
**Decision:** Spotify playlist sync is done by `huddle-sync` (`sync-service/`), a small Node service in Docker on the NAS, not inside the app. See [[Spotify Sync]].
**Why:**
- Syncing has to run every hour while phones are asleep. An app can't.
- One place holds the Spotify tokens, instead of one copy per phone.
- It reuses the app's pure-TypeScript Subsonic client and the shared API contract (`src/library/subsonic.ts`, `src/sync/api.ts`), so there is one definition of both.

**Consequences:** the family NAS now runs one more container, and the app needs the sync server address. The app still works fully without it.

## Navidrome is the identity
**Decision:** the app sends the signed-in user's existing Navidrome token and salt, and the service checks them with Navidrome's `ping` and acts as that user. There are no separate accounts.
**Why:** everyone already has a Navidrome login, and a second set of accounts would be one more thing to forget. The password is never sent.

**Consequences:** the token works like a password for Navidrome, so the service stores it encrypted. Changing a Navidrome password means signing in to Huddle again.

## PKCE in the app, token swap in the service
**Decision:** linking uses PKCE: the app makes a one-time code and opens Spotify with `Linking.openURL`; the return lands on an Expo Router route (`spotify-callback`), or the user pastes the address ("paste the link" mode). The service swaps the code for tokens. No client secret exists anywhere.
**Why:**
- `expo-auth-session` and `expo-web-browser` aren't in the existing development build, so using them would need a new build. `Linking.openURL` and a route need nothing new.
- Spotify only accepts HTTPS return addresses or `http://127.0.0.1:PORT`. Custom schemes like `huddle://` aren't documented and the dashboard may reject them, so relying on one alone is risky.
- Pasting the link works on every device with no extra setup, so it is the fallback that always works.

**Consequences:** the app picks automatically between coming straight back and paste mode. When HTTPS arrives (a Cloudflare Tunnel is planned), add that address to the dashboard and `SPOTIFY_REDIRECT_URIS`. See [[Spotify Sync#Linking on each platform]].

## A JSON file with encrypted secrets, not SQLite
**Decision:** the service keeps everything in one JSON file, with the tokens encrypted by AES-256-GCM using `SYNC_SECRET`.
**Why:** at most five users, so a database is overkill. `node:sqlite` isn't stable on Node 22, and a file needs zero dependencies.

**Consequences:** back up the data folder and keep the secret. Losing the secret means everyone links Spotify again. A damaged file stops the service from starting rather than being overwritten.

## Strict matching
**Decision:** a Spotify song only matches a library song when it is sure (80% confidence or more); otherwise it is reported as missing.
**Why:** a wrong song in a playlist is worse than a missing one. A missing song is a clear to-do; a wrong one is a quiet surprise.

**Consequences:** some real matches show as missing, usually because of tags or a different version. See [[Spotify Sync#How songs are matched]].

## Re-match everything every run
**Decision:** every sync matches the whole playlist again, instead of remembering earlier matches.
**Why:** it is simple, and it fills gaps by itself when songs are added to the library.

**Consequences:** each sync reads the whole library, in pages of 500. Fine at family scale.

## Add from link is its own container
**Decision:** downloading runs in `huddle-add`, apart from `huddle-sync`. It takes one link at a time, from listed sites only, and is not connected to Spotify's missing songs.
**Why:** yt-dlp needs frequent updates and write access to music, and a fault in it shouldn't stop playlist sync. Fetching missing commercial songs in bulk would be copying without permission, so there is no bulk mode.

**Consequences:** a second port (4535) and project on the NAS. Missing songs still come from files you add yourself. See [[Add from Link]].

## The NAS builds from a source archive
**Decision:** the NAS has a plain Dockerfile that downloads `main` as a `.tar.gz` and builds it.
**Why:** the NAS's Docker had no `git`, so it couldn't build from a GitHub address, and it didn't read `dockerfile_inline`.

**Consequences:** two Dockerfiles to keep in step, and a rebuild is needed to update. A published image would be simpler if the GHCR workflow is switched on.
