# Architecture

Back to [[Home]].

Huddle is two things in one app: a **music player** for your own Navidrome server, and **listen together**, where phones play in sync. The player has no backend of its own, only your server. Listen together has no backend either: one phone becomes the host.

## Layers of the music player
```
src/app/         routes: tabs (Home, Search, Your Library) + shared stack, modals
src/components/  screens/, music/ (cards, rows, headers), menu/ (track sheet), BottomSheet, StateView
src/ui/          theme, Icon (Ionicons), toast, trackMenu, small hooks
src/player/      queue (pure) -> engine (native AudioPlaylist) -> store (React)
src/library/     Subsonic client, library store (sign-in, downloads), likes, persist
src/together/    support.ts: is listen together available here?
```
- **UI** screens read the player and library through hooks (`usePlayer`, `useLibrary`, `useIsLiked`) and call `player.*`. They never touch `expo-audio` or `fetch`.
- **[[Player]]** keeps a JS queue as the source of truth and drives one native `AudioPlaylist` as a sliding window.
- **[[Navidrome Library]]** is the only code that talks to the server, and the only place that knows what's downloaded.
- Route tree and screens: [[UI and Navigation]]. What runs where: [[Expo Go and Web]].

## Listen together
One phone becomes the **host**: it runs a small server inside the app ([[Host Server]]) and holds the authoritative session state ([[HostCore]]). Other phones are **joiners** ([[Glossary#Peer|peers]]): they find the host over Bluetooth ([[Discovery]]), then talk to it over Wi-Fi.

```
Host phone                                  Joining phone
──────────                                  ─────────────
BLE advertise + "session info"  <-- scan, read --   Discovery
PeerServer :8787
  /ws      session protocol     <-- WebSocket -->   SyncClient
  /audio   streams tracks        -- HTTP ------>    useSession (player)
  /upload  songs from joiners   <-- HTTP -------    "Add songs"
HostCore  queue · members · playback state
```

## The pieces

| Piece | File(s) | Role |
| --- | --- | --- |
| [[Discovery]] | `src/discovery/` | Bluetooth LE: the host advertises, joiners scan and read the host's address |
| [[Host Server]] | `src/server/` | HTTP + WebSocket server on the host (`react-native-tcp-socket`) |
| [[HostCore]] | `src/HostCore.ts` | Members, [[Queue]], playback state; validates every action |
| [[Session Protocol]] | `src/protocol.ts` | The JSON messages both sides speak |
| [[Transports]] | `src/transport/` | How a [[SyncClient]] reaches HostCore: loopback or WebSocket |
| [[SyncClient]] | `src/SyncClient.ts` | Mirror of the host's state + [[Clock Sync]] |
| [[Playback and Drift Correction]] | `src/useSession.ts` | The audio player, streaming, staying in sync |
| [[Uploads]] | `PeerServer` + `WebSocketTransport` | Joiners adding songs |
| [[UI and Navigation]] | `src/app/`, `src/components/` | Expo Router screens |
| [[Player]] | `src/player/` | Queue, playback engine, lock screen, scrobbling |
| [[Navidrome Library]] | `src/library/` | Server client, likes, playlists, downloads |
| [[Spotify Sync]] | `sync-service/`, `src/sync/` | A small service on the NAS that copies Spotify playlists into Navidrome |
| [[Add from Link]] | `link-service/`, `src/add/` | A small service on the NAS that saves one song from a link |
| [[Expo Go and Web]] | `src/together/support.ts`, `src/library/persist*.ts` | What works where |

## Spotify sync
Outside the app, a small Node service called `huddle-sync` runs on the NAS next to Navidrome. It copies each person's Spotify playlists into their own Navidrome account every hour. The app only configures it and shows the results. See [[Spotify Sync]].

## Add from link
A second small service, `huddle-add`, runs in its own container. It downloads one song with yt-dlp into the music folder, where Navidrome picks it up. It is separate from `huddle-sync`. See [[Add from Link]].

## Key ideas
1. **One source of truth.** Every change (play, seek, queue edits) goes to [[HostCore]], which validates it and broadcasts the new state. Phones never change shared state locally.
2. **Time-stamped state.** Playback state says "at host time T we were at position P, playing". With [[Clock Sync]], each phone can work out where it should be right now, so the host never has to stream timing ticks.
3. **The host is a peer too.** The host's own UI uses a [[SyncClient]] over a loopback [[Transports|transport]], so it follows exactly the same code path as a joiner.
4. **Bluetooth finds, Wi-Fi carries.** Bluetooth LE is too slow for audio between iPhone and Android, so it's only used for [[Discovery]]. See [[Decisions#Bluetooth for discovery only]].
5. **Stream, don't download.** Joiners stream from the host's `/audio` endpoint with a buffer. See [[Decisions#Stream with a buffer]].
6. **Your server is the library.** Everything in the music player comes from your Navidrome server, and the player works without listen together. See [[Decisions#Your Library shows the whole server library]].
7. **Bring your own music.** Streaming-service downloads can't be shared, so songs come from files or from the [[Navidrome Library]], downloaded ahead of time. A session never needs the internet. See [[Decisions#Offline library from Navidrome]].

## A song's journey in a listen-together session
1. Someone taps *Add songs* and picks from their offline [[Navidrome Library]] or their files. On the host that's a local file; on a joiner it's an [[Uploads|upload]] to the host.
2. [[HostCore]] adds it to the library and the end of the [[Queue]]. If nothing was selected, it becomes the current track, paused.
3. Every phone loads the track (the host from its own file, joiners streamed over HTTP) and reports `ready`.
4. Someone presses play. Once everyone is ready ([[Readiness and Pending Play]]), the host stamps `playing: true` at its current time.
5. Each phone seeks to the expected position and plays. [[Playback and Drift Correction]] keeps it locked.
6. When the track ends, a phone reports `ended` and the host advances the [[Queue]].
