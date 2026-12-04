# Navidrome Library

Back to [[Home]] · see also [[Uploads]], [[UI and Navigation]], [[Decisions#Offline library from Navidrome]]

Huddle is a player for a self-hosted **Navidrome** server. The same library feeds three things: browsing and streaming ([[Player]]), downloads for offline, and listen together with no internet, for example on a plane. Streaming services can't be shared (their downloads are locked inside their own apps), so Huddle brings its own music.

## Three uses
1. **Streaming:** sign in on the connect screen, then browse, search and play. Songs stream from the server ([[Navidrome Library#Playback and download URLs]]).
2. **Before you go, with internet:** download albums, playlists or single songs. They are saved on the phone and play offline. Not available on web.
3. **Offline, in a session:** **Add songs** opens a sheet that lists the downloaded songs ("works offline"). Pick some and they go through the normal `addFiles()` path ([[Uploads]]), exactly like files picked from the phone. Navidrome isn't involved at this point.

## Code
| File | What it does |
| --- | --- |
| `src/library/subsonic.ts` | Subsonic API client (Navidrome speaks Subsonic). Pure TypeScript, unit-tested. |
| `src/library/store.ts` | The library store: sign-in, download queue, the index of downloaded songs, covers. `useLibrary(selector)` for React. `downloadsSupported` is false on web. |
| `src/library/likes.ts` | Liked songs, albums and artists, with optimistic updates. |
| `src/library/md5.ts` | Pure-TypeScript MD5 for the auth token. |
| `src/library/persist.ts`, `persist.web.ts` | Small JSON files (phones) or `localStorage` (web). |
| `src/components/library/LibraryPicker.tsx` | The **Add songs** sheet in a session: multi-select from the library, or **From files**. |

The screens that browse the library are listed in [[UI and Navigation]].

## Talking to Navidrome
- **Auth:** token auth. On sign-in Huddle makes a random salt (`expo-crypto`) and sends `t = md5(password + salt)` with `s = salt`. The MD5 is `src/library/md5.ts`, because WebCrypto has none ([[Decisions#Pure-TS MD5]]). Only the token and salt are saved, never the password. Every call also sends `u`, `v=1.16.1`, `c=huddle`, `f=json`.
- **Calls:** every network method takes an optional `AbortSignal`, and `isAbort(e)` tells a cancelled call from a failure.
  - Sign-in and browsing: `ping`, `getAlbumList2` (also by genre), `getAlbum`, `getPlaylists`, `getPlaylist`, `getArtists`, `getArtist`, `getTopSongs`, `getGenres`, `getSongsByGenre`, `getRandomSongs`.
  - Search: `search3` (10 artists, 20 albums, 50 songs).
  - Likes: `getStarred2`, `star`, `unstar`.
  - Playlists: `createPlaylist`, `updatePlaylist` (rename, add, remove by index), `deletePlaylist`.
  - Listening: `scrobble`, `stream`, `getCoverArt`.
  - Repeated parameters (several `songId`s) are sent as repeated keys.
- **Addresses:** whatever the user types is normalised. `music.example.com` → `https://…`; a LAN IP, `localhost` or `*.local` → `http://…`. A pasted web-app link (`/app/#/album/…`) or `/rest` path is stripped.
- **Errors** are turned into plain sentences: wrong password (code 40), no token auth (41), not a Subsonic server, can't reach it, timed out after 15 s.

## Playback and download URLs
There are two stream URLs on purpose:
- **Playback** (`playbackUrl`): `mp3`, `m4a`, `aac` and `mp4` files are sent untouched (`format=raw`). Other formats become MP3 at up to 320 kbps. `estimateContentLength=true` gives transcoded streams a length. Used by the [[Player]].
- **Download** (`streamUrl`): always MP3 at up to 256 kbps, described below, to keep files small to share.

The player prefers a downloaded file over either URL.

## Likes
Liking uses Subsonic's star calls, so hearts are shared with other Navidrome clients. `likes.toggle(kind, item)` flips the heart at once and rolls it back with a toast if the server refuses. `likes.refresh()` loads everything from `getStarred2` after sign-in and on Home pull-to-refresh. Likes are cleared when you sign out or switch server. Hooks: `useIsLiked`, `useLikedSongs`, `useLikedAlbums`, `useLikedArtists`.

## Downloads
- Songs come from `stream?format=mp3&maxBitRate=256`. Navidrome converts anything else to MP3 (it needs ffmpeg on the server), so every song plays on iOS and Android, and stays small to share. If the original is already a small enough MP3, Navidrome sends it untouched.
- Converted streams have no `Content-Length`, so progress is estimated from duration × bitrate.
- Two downloads at a time. Each can be cancelled; failures show **Retry**.
- A "successful" download under 4 KB that looks like JSON or XML is treated as a server error, not a song.
- Album art is downloaded once per album (300 px) for offline display.

## Storage
On phones, in the app's documents folder, which the OS doesn't clear (unlike the cache):
```
huddle-library/server.json   address, username, token + salt
huddle-library/index.json    downloaded songs (id, title, artist, album, duration, size, file)
huddle-library/songs/<id>.mp3
huddle-library/covers/<coverArt>.jpg
huddle-library/player.json   the saved queue ([[Player#Persistence]])
```
File paths are stored relative to that folder, because iOS changes the app's container path on reinstalls and updates. Signing out keeps the downloaded songs.

**On web** there are no files. The same JSON documents (server, player queue) live in `localStorage` under `huddle:` keys, and downloads are switched off. See [[Expo Go and Web]].

## In a session
- A library song becomes a `PickedFile` named `Artist - Title.mp3`, so the queue shows "Artist - Title".
- Track ids are still `name-size` ([[Uploads#Rules]]). If two phones downloaded the same song, the host recognises the second upload as a duplicate and drops it, but the upload still happens. See [[Open Items]].

## Tests
`src/library/subsonic.test.ts`, run by `npm test`: address normalising, query encoding, error unwrapping, file names, and every client call against a fake `fetch`. `src/library/md5.test.ts` checks the MD5 against known vectors.
