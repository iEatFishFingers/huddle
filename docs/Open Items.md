# Open Items

Back to [[Home]] · see also [[Project History]], [[Decisions]]

Things that are known but not done yet, roughly in priority order.

## Needs testing on the phones
- [ ] **The music player engine** ([[Player]]) on a real iPhone and a real Android phone. It has only been type-checked and unit-tested for the queue:
  - Play an album, let it auto-advance, then use lock-screen and Bluetooth Next and Previous.
  - Edit the queue while playing (play next, add, remove, shuffle) and check the current song never restarts.
  - Background playback with the screen off, and after a phone call or another app takes audio.
  - A streamed flac (transcoded) and an mp3 (raw): both start, seek and show a duration.
  - Turn the server off mid-song: one "Couldn't play" skip, then the pause after three failures.
  - Quit and reopen: the queue comes back paused at the right position.
  - Scrobbles show up in Navidrome (now playing, then the play count after half a song).
- [ ] **Expo Go and web** ([[Expo Go and Web]]): the player and library work in Expo Go, listen together shows the "needs the development build" message, and the web build signs in (check the server's CORS).
- [ ] **The Navidrome library** ([[Navidrome Library]]):
  - Sign in with a real Navidrome account (a domain over HTTPS, and a LAN IP over HTTP).
  - Download an album, check progress, cancel one song, retry a failure.
  - Turn on airplane mode, reopen the app, and check the songs are still listed and play in a session.
  - Add library songs from a joiner: the upload, and the "Artist - Title" names in the queue.
- [ ] **The codebase-review fixes** ([[Project History#8. Codebase review]]):
  - Tap **End** on the host and check that the joiner shows "The host ended the session." and returns to the list.
  - Play a few songs to confirm the switch to `useAudioPlayer` behaves the same as before.
- [ ] **The iPhone dropout fix** ([[Playback and Drift Correction#The iOS dropout lesson]]):
  - Confirm there are no more cut-outs.
  - Watch `[sync] start drift …, start lead now …` settle after a few plays.
- [ ] **The host name fix:** a custom name shows in the member list on both phones.

## Spotify sync
Described in [[Spotify Sync]]. The code is done and unit-tested; nothing has run against the real services yet.

- [ ] **Test linking for real** against the Spotify dashboard: is `huddle://spotify-callback` accepted? Try web at `127.0.0.1`, the development build, and Expo Go (paste mode).
- [ ] **First real sync** against the NAS's Navidrome: check that `search3` with an empty query pages through the whole library, and that `isrc` is present in the Navidrome 0.65 responses.
- [ ] **`docker build` and the first GHCR publish.** Docker isn't on the dev laptop. Check the image runs on the NAS (uid 1000 can write the data folder), then make the package public.
- [ ] **Confirm whether family members need Spotify Premium** (the owner does).
- [ ] **HTTPS through a Cloudflare Tunnel**, then add the https redirect address to the Spotify dashboard and `SPOTIFY_REDIRECT_URIS`.
- [ ] **Review matching quality** on the real libraries: look at what shows as missing and why.
- [ ] Move the app's stored Navidrome token into `expo-secure-store` (see Ideas). The sync service now relies on that token too.

## Player limitations
Described in [[Player#Known limitations]].

- [ ] **Lock-screen Previous at the start of the window.** After a jump the native list has no history, so Previous restarts the song or does nothing. Fix idea: rebuild with the previous song in front when it matters.
- [ ] **Native history is never trimmed.** Long queues keep every played song in the native list. Trim when it's safe to remove items before the current one (check iOS first).
- [ ] **iOS mid-song stall can read as a pause.** The engine can't tell a stalled stream from a user pause. Check what the status reports on a real stall.
- [ ] **Android end detection by position.** The last song is judged finished when it's within 1 s of the end. Check it on devices and with transcoded streams, whose duration can be off.

## Next native build
These are already committed, but only take effect in a new EAS build. See [[Development Setup#When to rebuild]].
- [ ] No microphone permission, and `RECORD_AUDIO` removed.
- [ ] Optionally, replace the deprecated core `SafeAreaView` usage, if any warnings remain.

## Before an App Store / Play Store release
- [ ] **ATS:** iOS currently allows all plain-HTTP connections (`NSAllowsArbitraryLoads`). Test whether `NSAllowsLocalNetworking` alone covers `http://<LAN IP>`; if it does, drop the broad exception.
- [ ] **LICENSE** still names the Expo template's copyright holder (650 Industries). Replace it with the project owner's details or another licence.
- [ ] **Background:** an iPhone host stops Bluetooth advertising in the background ([[Discovery#Gotchas]]). Decide whether that's acceptable, or whether hosts should be told to keep the app open.
- [ ] **Release builds:** EAS `production` profile, app icons and store listing.

## Code health
- [ ] A test for the playback engine. It needs a fake `expo-audio`, so the sliding-window rules are only covered by device testing for now.
- [ ] Commit the HTTP-helper tests and the Bluetooth tests (they currently live outside the repo) and wire them into `npm test`. See [[Testing]].
- [ ] Enable the React Compiler (`experiments.reactCompiler`). The code now passes its lint rules, so this should be low risk.
- [ ] 11 "moderate" `npm audit` warnings in Expo's build tooling (`glob`, `minimatch`). They don't ship in the app; update with the next Expo SDK.
- [ ] `react-native-tcp-socket` is flagged by `expo-doctor` as untested on the New Architecture, although it works on both test phones. Keep an eye on it when upgrading.

## Ideas
- [ ] Remember downloads per server (switching server clears likes but keeps the downloaded songs).
- [ ] Offer the player's queue to a listen-together session, so you can start one from what you're playing.
- [ ] **Offline mission: phone-made network.** On a plane there's no Wi-Fi router. An Android host could start a local-only hotspot and pass its name and password to joiners over Bluetooth; the iPhone joins with one tap. Needs a native module and a new build.
- [ ] **Skip duplicate uploads.** When the host already has a library song (same Navidrome id), the joiner shouldn't upload it again.
- [ ] Send artist, album and cover with each [[Session Protocol]] track, so the queue and now-playing look like a music app.
- [ ] Move the Navidrome token into `expo-secure-store` (next native build).
- [ ] Remember the display name between launches (e.g. with `expo-secure-store` or AsyncStorage).
- [ ] Drag-to-reorder in the [[Queue]] instead of up/down arrows.
- [ ] Show each listener's sync status (in sync, buffering, behind) next to their avatar.
- [ ] Host hand-off when the host leaves, instead of ending the session for everyone.

## Add from link
Deployed on the NAS and working. See [[Add from Link]].

- [ ] Run one real download after the stereo-preference and tagging steps on each site you use.
- [ ] Keep the two Dockerfiles in step, or publish an image instead.
- [ ] HTTPS before any access from outside the home network or Tailscale.

### Tech debt (parked, to do another time)
- [ ] **Redirects aren't checked.** `ALLOWED_SITES` is only applied to the pasted link, not to addresses that site redirects to (`link-service/src/links.ts`, `download.ts`).
- [ ] **Plain HTTP.** The Navidrome sign-in token travels unencrypted to port 4535. Until fixed, keep it on the home network or Tailscale.
- [ ] **The NAS Dockerfile may still download the feature branch.** Change its `ADD` line to `heads/main.tar.gz` before the next rebuild, then delete `feature/add-from-link`.
