# Huddle

A music player for your own [Navidrome](https://www.navidrome.org) server, with **listen together** built in. Browse and search your library, queue songs, like them, build playlists, download for offline, and keep playing with the screen off. When friends are in the room, up to four phones can play the same music in sync: one phone hosts, the others find it over Bluetooth and join with a tap.

Built with Expo (SDK 58) and React Native. Runs on iOS, Android and the web, and in Expo Go.

## Features

### Music player
- **Home, Search and Your Library.** Quick picks and shelves on Home, search across artists, albums and songs, and your whole server library (playlists, artists, albums, liked songs) in one tab.
- **Mini player and Now Playing.** A mini player sits above the tab bar. Tap it for the full player with seek bar, shuffle, repeat and like.
- **A real queue.** Play next, add to queue, reorder, remove, shuffle and repeat, with Spotify-style rules: songs you add play before the rest of the album or playlist.
- **Likes and playlists.** Hearts are Navidrome stars, shared with your other clients. Create playlists, and add or remove songs from any track's menu.
- **Downloads.** Save songs, albums or playlists on the phone and play them offline. See [docs/Navidrome Library.md](docs/Navidrome%20Library.md).
- **Lock screen and background.** Keeps playing with the screen off, with lock-screen, Bluetooth and CarPlay controls. See [docs/Player.md](docs/Player.md).
- **Scrobbling.** Navidrome shows what you're playing and counts your plays.
- **Picks up where you left off.** The queue and position are saved and come back paused.
- **Web and Expo Go.** The player and library run in the browser and in Expo Go. Downloads are phone-only, and listen together needs the development build. See [docs/Expo Go and Web.md](docs/Expo%20Go%20and%20Web.md).

### Listen together
- **Nearby sessions.** The host advertises its session over Bluetooth LE. Joiners see it in a list and tap to join, with no IP addresses to type. Joining by address is still there as a fallback.
- **Shared queue.** Up next, played history, tap to play now, reorder, remove, and auto-advance at the end of a track. The queue shows who added each song.
- **Anyone can add songs.** Songs you pick are uploaded to the host, which streams them to everyone, or come from your downloaded library.
- **Anyone controls playback.** Play, pause, next, previous, and a draggable seek bar. Pressing play while someone is still buffering waits until they're ready, for up to 8 seconds.
- **Tight sync.** Every phone syncs its clock with the host and corrects drift continuously. Small drift is corrected by a slight, pitch-corrected speed change; large gaps by a single seek.
- **Streaming.** Playback starts once a few seconds are buffered, instead of after downloading the whole file.

### Add from link
Save one song you're allowed to download from a web link into your library, using a second small service on the NAS. See [docs/Add from Link.md](docs/Add%20from%20Link.md).

### Spotify playlist sync
A small service, `huddle-sync`, runs in Docker on your NAS and copies each person's Spotify playlists into their own Navidrome account, matching songs against the shared library and checking again every hour. Songs that aren't in the library are listed as missing. In the app it's under **Settings → Spotify sync**. Setup (Spotify developer app, NAS install, linking each person) is in [docs/Spotify Sync.md](docs/Spotify%20Sync.md); running and configuring the service is in [sync-service/README.md](sync-service/README.md).

## Documentation

Detailed docs live in [`docs/`](docs/Home.md): one note per topic, linked together with `[[wikilinks]]`. Open the folder as an [Obsidian](https://obsidian.md) vault to browse it as a linked graph, or start at [docs/Home.md](docs/Home.md) on GitHub. [Project History](docs/Project%20History.md) records how the app got here, and [Open Items](docs/Open%20Items.md) lists what's left. [status.md](status.md) is the short "where we are, what's next" for each session.

## How it works

```
Host phone                                  Joining phone
──────────                                  ─────────────
BLE advertise + "session info"  <-- scan, read --   finds the session (name, ip, port)
PeerServer :8787
  /ws      session protocol     <-- WebSocket -->   SyncClient (state + clock sync)
  /audio   streams tracks        -- HTTP ------>    useSession (player, drift correction)
  /upload  songs from joiners   <-- HTTP -------    "Add songs"
HostCore  queue · members · playback state (single source of truth)
```

- **Discovery** (`src/discovery/`). The host opens a GATT server with one readable characteristic holding the session's name, IP and port, and advertises its service UUID. Joiners scan for that UUID, read the characteristic, then connect over Wi-Fi. Bluetooth is only used to find the session; audio always goes over Wi-Fi or a phone hotspot.
- **Session protocol** (`src/protocol.ts`). JSON messages over WebSocket. The host is the single source of truth for the queue, members and playback state. Playback state is timestamped in the host's clock, so each phone can compute where it should be at any moment.
- **Host server** (`src/server/`). A small HTTP and WebSocket server built on `react-native-tcp-socket`. It runs inside the app on the host phone. The host's own UI talks to the core through a loopback transport.
- **Playback and sync** (`src/useSession.ts`, `src/SyncClient.ts`).
  - Clock offset comes from ping bursts, keeping the lowest-round-trip sample.
  - Each device learns its own start latency so it starts on time.
  - Drift is checked every second.

## Getting started

Requirements: Node 20+ and a [Navidrome](https://www.navidrome.org) server you can reach from your phone (on your Wi-Fi, or over something like Tailscale).

```bash
npm install
```

### Run it

```bash
npx expo start
```

Scan the QR code with Expo Go, or open the Huddle development build and connect to the dev server. Press `w` for the web version. Then enter your server address (for example `192.168.1.126:4533`, or a Tailscale `100.x` address), your username and your password. Huddle adds `http://` for local addresses and `https://` for domains.

Expo Go runs everything except listen together. For that you need a development build on each phone, below. Bluetooth and the embedded server don't work in simulators or in Expo Go.

### Listen together: install a development build on each phone (once)

Listen together uses native modules (Bluetooth, TCP sockets), so it needs a development build rather than Expo Go. You'll need an [Expo account](https://expo.dev) and physical phones. Builds run in the cloud with EAS, so no Xcode or Android Studio is required.

```bash
npx eas-cli@latest login
npx eas-cli@latest build --profile development --platform android   # installable APK
npx eas-cli@latest build --profile development --platform ios       # needs a paid Apple Developer account
```

For iOS, register the iPhone first with `npx eas-cli@latest device:create`, and turn on **Developer Mode** on the phone (Settings → Privacy & Security). When a build finishes, open its page on the phone and install it.

You only need to rebuild when native code changes: a new native library, or a change to `app.json`, permissions or icons. Everything else reloads live.

### Run the dev server for the build

```bash
npx expo start --dev-client
```

Open Huddle on each phone and connect to the dev server. If the in-app QR scanner gives you trouble, tap **Enter URL manually** and enter `http://<your computer's LAN IP>:8081`. The phones and the computer must be on the same Wi-Fi network.

### Try listen together

1. On one phone, enter your name, tap **Host a session**, and keep the app in the foreground. iOS stops Bluetooth advertising when the app is in the background.
2. On another phone, the session appears under **Nearby sessions**. Tap it to join. Allow Bluetooth ("Nearby devices" on Android) when asked.
3. Add songs from either phone and press play.

To use downloaded songs: download an album from its page, then in a session tap **Add songs** and pick from **your library**. Listen together is reached from Home, Now Playing and Settings.

## Project layout

```
src/
  app/            Expo Router routes: (tabs) Home, Search, Your Library + shared detail screens,
                  now-playing, queue, settings, downloads, together, session
  components/     UI pieces (SeekBar, BottomSheet, StateView, Toast, …)
    screens/      Screen components behind the routes
    music/        Cards, shelves, track rows, collection headers
    player/       Mini player
    menu/         Track menu and add-to-playlist sheets
    library/      Covers, song rows, the Add songs sheet
  ui/             Theme, Ionicons wrapper, toast, shared hooks
  player/         Queue (pure), playback engine (AudioPlaylist), scrobbling, persistence
  session/        Active-session store (name, transport)
  library/        Navidrome (Subsonic) client, library store, likes, persistence, MD5
  together/       Is listen together available here? (Expo Go and web: no)
  discovery/      Bluetooth LE advertise/scan (expo-ble-kit)
  server/         Embedded HTTP + WebSocket server on the host
  transport/      Loopback (host) and WebSocket (joiner) transports
  HostCore.ts     Authoritative session state: members, queue, playback
  SyncClient.ts   Client-side state mirror + clock sync
  useSession.ts   Audio player, streaming, drift correction
  protocol.ts     Wire protocol shared by host and peers
  core/           HostCore tests
```

## Development

```bash
npm run check           # typecheck + lint + unit tests (run before committing)
npm run typecheck       # tsc --noEmit
npm run lint            # ESLint (eslint-config-expo)
npm test                # unit tests: HostCore, the Subsonic client, MD5 and the player queue
npx expo-doctor         # dependency / config health check
```

Logs to watch in the dev server output:

- `[host]`: hosting, the network address, and server errors.
- `[ble]`: discovery, advertising, permissions and Bluetooth state.
- `[sync]`: drift corrections and the learned start lead.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Cannot find native module …` | The phone has an old build. Install the latest development build. |
| No nearby sessions | Turn Bluetooth on on both phones and allow the permission. Keep the host app open. Or use **Join with address instead**. |
| Host shows a mobile-data warning | The host must be on Wi-Fi, or be the hotspot others connect to. If it's the hotspot, joiners enter its address manually. |
| Joiner can't connect | Check that both phones are on the same Wi-Fi network. Guest networks often block devices from reaching each other. |
