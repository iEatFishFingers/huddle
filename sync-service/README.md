# huddle-sync

A small service that runs next to your Navidrome server and keeps each family member's Spotify playlists in sync with **their own** Navidrome account.

- It matches Spotify songs against the songs already in your shared library (ISRC first, then artist and title) and builds the playlist in the right order.
- It checks again every hour (by default), so playlists stay up to date.
- Songs that aren't in the library are listed as "missing", so you know what to add.
- Nobody sees anyone else's playlists, and it never touches a Navidrome playlist it didn't create.
- Navidrome users sign in as they always do. Huddle sends the sign-in token it already has (never the password), and the service checks it with Navidrome. The service keeps that token, encrypted, so it can sync while the app is closed.

The full setup guide (Spotify developer app, NAS install, linking each person) is in [`docs/Spotify Sync.md`](../docs/Spotify%20Sync.md). This page covers running, configuring and developing the service.

## Settings

All settings are environment variables.

| Variable | Required | Default | What it does |
| --- | --- | --- | --- |
| `SYNC_SECRET` | yes | none | Random string, 32+ characters (`openssl rand -base64 32`). Encrypts saved logins. The service won't start without it. |
| `NAVIDROME_URL` | yes | none | Where Navidrome is, as seen from this service, e.g. `http://192.168.1.126:4533`. |
| `SPOTIFY_CLIENT_ID` | no | none | Client ID of your Spotify developer app. Without it the service runs, but only CSV import works. |
| `SPOTIFY_REDIRECT_URIS` | no | `http://127.0.0.1:8081/spotify-callback,huddle://spotify-callback` | Comma-separated sign-in return addresses. Each must be registered in the Spotify dashboard. |
| `SYNC_INTERVAL` | no | `60` | Minutes between automatic syncs (15 or more). |
| `PORT` | no | `4534` | Port to listen on. |
| `DATA_DIR` | no | `/data` | Folder for the data file (`huddle-sync.json`). |

`.env.example` has the same list with placeholders.

## Run it locally

Needs Node 22.

```sh
cd sync-service
npm ci
npm test
npm run build
SYNC_SECRET=$(openssl rand -base64 32) NAVIDROME_URL=http://192.168.1.126:4533 DATA_DIR=./data npm start
```

The tests use in-memory fakes for Navidrome and Spotify, so they never contact either.

## How it works

- **One user at a time.** Syncs wait in a single queue, which keeps memory and load small on a NAS. Asking for a sync that is already waiting does nothing extra.
- **Per-playlist results.** Each playlist records how many songs matched, when it last synced and, if something went wrong, a plain-English reason. A later failure never wipes the numbers from the last good sync.
- **Writing playlists.** Songs go to Navidrome in batches of 200. The playlist is only rewritten when the Spotify list, the name or the Navidrome copy changed. If someone deletes the Navidrome playlist, the next sync recreates it. Playlists Huddle creates carry the note "Synced from Spotify by Huddle" (CSV imports too).
- **Library.** It reads the whole library with an empty `search3`, in pages of 500. If Navidrome returns no songs at all, the sync stops with "Couldn't read your music library from Navidrome."
- **Liked Songs** become a playlist called "Liked Songs (Spotify)". If a user turns on the "like synced songs" setting, matched songs are also liked in Navidrome. Nothing is ever un-liked.
- **Sign-in checks** are remembered for about five minutes, so the app isn't slowed by a Navidrome round trip on every request.

## HTTP API

The contract lives in [`src/sync/api.ts`](../src/sync/api.ts) and is shared with the app. JSON everywhere. Errors look like `{ "error": "plain English", "code": "..." }`.

Everything except the first two routes needs the headers `X-Navidrome-User`, `X-Navidrome-Token` and `X-Navidrome-Salt` (URI-encoded).

| Route | What it does |
| --- | --- |
| `GET /api/health` | `{ ok, version }`. No sign-in. |
| `GET /api/config` | Spotify client ID, redirect URIs, scopes, interval. No sign-in. |
| `GET /api/me` | Who you are, Spotify link state, settings, whether a sync is running. |
| `PUT /api/settings` | Change settings (`starLikedSongs`). |
| `POST /api/spotify/link` | Finish linking Spotify (`code`, `codeVerifier`, `redirectUri`). |
| `DELETE /api/spotify/link` | Forget the Spotify link and followed playlists. Navidrome playlists stay. |
| `GET /api/playlists` | Liked Songs plus Spotify playlists, with follow state and sync status. |
| `PUT /api/playlists/:id` | Follow or unfollow (`{ follow }`). Following syncs right away. |
| `POST /api/sync` | Queue a sync (optional `{ playlistId }`). Answers 202. |
| `GET /api/playlists/:id/missing` | Songs that weren't found in the library. |
| `POST /api/import/csv` | Import an Exportify CSV (`{ name, csv }`, up to 5 MB). Same name again updates the same playlist. |

## Data and backups

Everything is in one file, `huddle-sync.json`, inside `DATA_DIR`. Navidrome and Spotify tokens in it are encrypted with `SYNC_SECRET`.

- **Back up the data folder and keep `SYNC_SECRET` somewhere safe.** If the secret is lost or changed, the saved logins can't be read and everyone has to link Spotify again.
- Playlists already written to Navidrome are ordinary Navidrome playlists and are not affected.
- If the file is damaged the service refuses to start (it never overwrites it). Restore a backup, or move the file aside to start fresh.

## Docker and the NAS

The image is built from the **repo root** (the service shares a few files with the app):

```sh
docker build -f sync-service/Dockerfile -t huddle-sync .
```

GitHub Actions tests it and publishes `ghcr.io/ieatfishfingers/huddle-sync` for amd64 and arm64. The workflow is parked at `ci/huddle-sync.yml` until it's enabled: from a machine whose GitHub login has the `workflow` scope (`gh auth refresh -h github.com -s workflow`), run `git mv sync-service/ci/huddle-sync.yml .github/workflows/huddle-sync.yml`, commit and push to `main`.

`compose.yaml` is an example for UGOS Pro (Docker, Projects). It explains how Navidrome's address works from inside the container, and how to make the data folder writable (the container runs as uid 1000). The step-by-step guide is in [`docs/Spotify Sync.md`](../docs/Spotify%20Sync.md).
