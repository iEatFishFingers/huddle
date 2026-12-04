# Add from Link

Back to [[Home]] · see also [[Architecture]], [[Navidrome Library]], [[Decisions#Add from link is its own container]], [[Troubleshooting#Add from link]]

**Settings → Add from link** saves one song from a web link into the family's music library. You paste a link, check what was found, fix the tags and press **Add to library**. A small service called **huddle-add** on the NAS does the downloading with [yt-dlp](https://github.com/yt-dlp/yt-dlp). Navidrome then picks the file up, and it appears for everyone.

Only add audio you're allowed to download: your own uploads, Creative Commons or public domain tracks, or free downloads offered by the artist. A site's terms may restrict downloading too. It deliberately has no bulk mode and isn't connected to the "missing songs" list of [[Spotify Sync]].

## The whole path
```
Phone / browser           NAS
───────────────           ───
Huddle app  ── HTTP :4535 ──>  huddle-add ── ping ──────>  Navidrome  (is this sign-in real?)
                                   │
                                   ├── yt-dlp ──> the site   (look up, then download)
                                   ├── ffmpeg                (write the tags)
                                   └── /volume1/music/Huddle Added/Artist/Title.m4a
                                                  │
                                    Navidrome scans it ──>  everyone's library
```
yt-dlp is a Python program, so it can't run inside the app. That's why a server does this part.

## Using it
1. Open **Settings → Add from link**.
2. **Server address** is filled in from your Navidrome address with port 4535. Change it if yours differs. It's remembered after the first successful look-up (`add-link.json`).
3. Paste a link to one song and press **Look up**.
4. Check the site, length and licence ("No licence stated" means the site said nothing, not that it's free to use). Edit **Title**, **Artist** and **Album**: web metadata is often messy, and Navidrome sorts by these.
5. Press **Add to library**. The card shows *Waiting its turn…*, *Downloading…*, then *Added*.
6. The song shows up after Navidrome's next scan (see [[Add from Link#Showing up in the library]]).

## Step by step, inside
### 1. Sign-in
Every call except health carries the Navidrome username, token and salt in the same headers [[Spotify Sync]] uses (`AUTH_HEADERS` in `src/sync/api.ts`). The password is never sent. huddle-add checks them with Navidrome's `ping` on every request and stores nothing. If `ALLOWED_USERS` is set, other accounts get a 403.

### 2. Checking the link
`checkUrl` (`link-service/src/links.ts`) accepts only `http`/`https` links to a host in `ALLOWED_SITES` or its subdomains, with no username, password or port in the address.

### 3. Looking it up
yt-dlp is asked for the item's details as JSON, without downloading. `describe` refuses:
- playlists, channels and albums (including archive.org items with several files),
- live and upcoming streams,
- anything with no known length, or longer than `MAX_MINUTES`.

Title comes from the site's track name or title; artist from its artist, creator or uploader.

### 4. Queueing
`POST /api/add` repeats steps 2 and 3, so they can't be skipped, then makes a **job**. Downloads run one at a time. Each person can have 3 waiting or running. Jobs live in memory only (the last 200), so a restart forgets them. The app asks for the job's state every 2 seconds.

### 5. Downloading and tagging
`link-service/src/download.ts`:
1. If `Artist/Title.m4a` already exists, stop. Nothing is overwritten.
2. yt-dlp downloads into a temporary folder, preferring stereo AAC (`m4a`) and converting only if needed. Files over 200 MB are skipped, and it gives up after 10 minutes.
3. ffmpeg copies the audio without re-encoding, removes all old metadata and writes title, artist and album. Cover art is not kept.
4. The file is copied to `Title.m4a.part` in the music folder, then renamed, so Navidrome never scans half a song.
5. The temporary folder is deleted.

File and folder names are cleaned (`fileName`): no slashes or reserved characters, no leading dots, at most 80 characters. The album is a tag only, not a folder.

### Showing up in the library
huddle-add asks Navidrome to `startScan`. Only admins may, so for anyone else Navidrome finds the file through its folder watcher or scheduled scan.

## The API
Contract: `src/add/api.ts`, shared by the app and the service. Errors are `{ "error": "plain English" }`.

| Call | Body | Reply |
| --- | --- | --- |
| `GET /api/health` (no sign-in) | | `{ "ok": true }` |
| `POST /api/lookup` | `{ url }` | title, artist, album, durationSec, site, license |
| `POST /api/add` | `{ url, title, artist, album }` | `202` and a job |
| `GET /api/jobs/:id` (your own only) | | `{ id, title, state, error? }` |

States: `queued` → `downloading` → `done` or `error`. Statuses: `400` refused link or bad request, `401` sign-in, `403` not allowed, `404` unknown job, `429` too many waiting, `502` Navidrome unreachable.

## Setting up the NAS (UGOS Pro)
1. Make the folder it writes to:
   ```
   sudo mkdir -p "/volume1/music/Huddle Added"
   sudo chown 1000:1000 "/volume1/music/Huddle Added"
   ```
2. Save [`link-service/nas/Dockerfile`](../link-service/nas/Dockerfile) as `Dockerfile` (no extension) in `/volume1/docker/huddle-add`.
3. In **Docker → Projects**, create the project in that folder with [`link-service/compose.yaml`](../link-service/compose.yaml).
4. Deploy. The first build takes a few minutes.
5. Open `http://<nas>:4535/api/health`, then add one song from the app.

The Dockerfile downloads the code from the `main` branch on GitHub as an archive, builds it, and installs Python, ffmpeg and yt-dlp. Node is also yt-dlp's JavaScript runtime, which YouTube needs.

### Why there are two Dockerfiles
| File | For |
| --- | --- |
| `link-service/nas/Dockerfile` | The NAS. Needs no copy of the repo and no `git`. |
| `link-service/Dockerfile` | Building from a checkout: `docker build -f link-service/Dockerfile -t huddle-add .` from the repo root. |

A change to packages or versions usually belongs in both. How we got here: [[Project History#11. Add from link]].

## Settings
| Name | Default | Meaning |
| --- | --- | --- |
| `NAVIDROME_URL` | required | Where to check sign-ins. Use the NAS's LAN address, not `localhost`. |
| `ALLOWED_USERS` | empty (everyone) | Navidrome usernames who may add songs, comma-separated. |
| `ALLOWED_SITES` | youtube.com, youtu.be, soundcloud.com, bandcamp.com, archive.org, vimeo.com | Hosts links may point to. |
| `MAX_MINUTES` | 20 | Longest item accepted. |
| `MUSIC_DIR` | `/music` | Save folder inside the container. |
| `PORT` | 4535 | |

## Updating
- **yt-dlp** (do this first when downloads start failing): edit the version in the `Dockerfile` on the NAS, then rebuild without cache. Update both repo Dockerfiles too.
- **The service code:** push to `main`, then rebuild on the NAS without cache.

## Security and limits
- **No shell** is used to run yt-dlp or ffmpeg, so a link or tag can't become a command.
- **yt-dlp's generic extractor is off**, and only listed sites are accepted. The list is checked on the link you paste, not on addresses a site then redirects to.
- **The container sees one folder** (`Huddle Added`), not the rest of the library, and runs as uid 1000.
- **Plain HTTP.** The sign-in token travels unencrypted. Keep port 4535 on the home network or Tailscale, and don't put it on the internet or the planned Cloudflare Tunnel without more protection.
- No way to delete or retag a song from the app. Do that on the NAS.

## Code map
| File | What it does |
| --- | --- |
| `link-service/src/index.ts`, `config.ts` | Starts the service and reads settings. |
| `link-service/src/http.ts` | Routes, sign-in, the job queue, the scan request. |
| `link-service/src/links.ts` | What's allowed, and file names. |
| `link-service/src/download.ts` | Runs yt-dlp and ffmpeg. |
| `link-service/test/add.test.ts` | Tests, with a fake downloader and Navidrome. |
| `src/add/api.ts`, `client.ts` | The contract and the app's calls. |
| `src/components/screens/AddFromLinkScreen.tsx`, `src/app/add-from-link.tsx` | The screen and its route. |

## Testing
`cd link-service && npm ci && npm test` runs 4 tests against fakes. yt-dlp and ffmpeg aren't covered by them: after changing `download.ts` or the yt-dlp version, add one Creative Commons song for real. See [[Testing]].
