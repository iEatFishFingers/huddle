# huddle-add

Saves one song from a link into the family music library, for **Settings → Add from link** in Huddle.
Only add audio you're allowed to download: your own uploads, Creative Commons or public domain tracks,
or free downloads offered by the artist. A site's terms may restrict downloading too.

## Set up on the NAS
1. `mkdir -p "/volume1/music/Huddle Added" && chown 1000:1000 "/volume1/music/Huddle Added"`
2. Save [`nas/Dockerfile`](nas/Dockerfile) as `Dockerfile` in the project folder (`/volume1/docker/huddle-add`), then create a UGOS Docker project there with [`compose.yaml`](compose.yaml). The first build takes a few minutes.
3. Open `http://<nas>:4535/api/health`. You should see `{"ok":true}`.

## Settings
| Name | Default | Meaning |
| --- | --- | --- |
| `NAVIDROME_URL` | required | Used to check each sign-in. |
| `ALLOWED_USERS` | empty (everyone) | Navidrome usernames who may add songs. |
| `ALLOWED_SITES` | youtube.com, youtu.be, soundcloud.com, bandcamp.com, archive.org, vimeo.com | Hosts links may point to. |
| `MAX_MINUTES` | 20 | Longest item accepted. |
| `MUSIC_DIR` | `/music` | Where songs are saved, as `Artist/Title.m4a`. |
| `PORT` | 4535 | |

## Behaviour
- One link, one song. Playlists, channels, albums and live streams are refused.
- Downloads run one at a time, up to 3 waiting per person. Job status is forgotten on restart.
- An existing file is never overwritten.
- New songs appear after Navidrome scans. An admin's add starts a scan; otherwise Navidrome's folder watcher or schedule picks it up.
- Meant for the home network or Tailscale. Don't expose it to the internet.

## Updating yt-dlp
Sites change often. If downloads start failing, raise the yt-dlp version in the `Dockerfile` on the NAS and rebuild without cache. Update `nas/Dockerfile` and `YTDLP_VERSION` in `Dockerfile` to match.

Full documentation: [docs/Add from Link.md](../docs/Add%20from%20Link.md).

## Develop
`npm ci && npm test` in this folder.
