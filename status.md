# Status

Where Huddle stands and what to do next. Updated 2026-12-04.
The full backlog is in [docs/Open Items.md](docs/Open%20Items.md). This file is the short version: read it at the start of each session.

## Where we are

Huddle is a Spotify-style music app for a family's own music, streaming from a self-hosted Navidrome server. Listen together (synced playback across phones) is one feature inside it.

| Piece | State |
| --- | --- |
| **Navidrome** on the UGREEN NAS (Docker, UGOS Pro) | ✅ Running, v0.65.0. Music in `/volume1/music`, data in `/volume1/docker/navidrome`. LAN `http://192.168.1.126:4533` |
| **Tailscale** on the NAS (Docker) | ✅ Running. Phone reaches Navidrome from anywhere at the NAS's `100.x` address (see the Tailscale app) |
| **Spotify-style player** (`feature/spotify-player`) | ✅ Merged to `main` (PR #1). Typecheck, lint and tests clean. **Never run on a phone yet** |
| **Spotify playlist sync** (`feature/spotify-sync`) | ✅ Merged to `main`. Tested against fakes only (app suites + 157 service tests). Its Docker auto-build is parked, see below |
| **Add from link** (`huddle-add`) | ✅ Merged to `main`, running on the NAS (port 4535), tested working |
| **Web app** | Same codebase (`npx expo start`, press `w`). Not hosted anywhere yet |

## Blocker: switch on the sync service's Docker build

The GitHub Actions workflow that builds `ghcr.io/ieatfishfingers/huddle-sync` is parked at `sync-service/ci/huddle-sync.yml`, because the GitHub login then lacked the `workflow` scope. The laptop's login now has it, so these steps should work:

```
gh auth refresh -h github.com -s workflow        # once, if needed
git mv sync-service/ci/huddle-sync.yml .github/workflows/huddle-sync.yml
git commit -m "Enable the huddle-sync image build" && git push
```

The push starts the first build. Then make the package public in GitHub → Packages so the NAS can pull it.

## Next session, in order

1. **Test the player on a real phone.** `git checkout main && npm ci && npx expo start`, scan the QR (Expo Go or the dev build), sign in with the NAS address. Check especially:
   - Locked screen keeps playing; lock-screen and Bluetooth play/pause/next/previous work.
   - Songs auto-advance; editing the queue never restarts the current song.
   - Quit and reopen: the queue comes back where it was.
   - Listen together shows the "needs the development build" message in Expo Go.
2. **Switch on the sync service's Docker build** (see Blocker).
3. **Create the Spotify developer app** (owner needs Spotify Premium): redirect URIs `http://127.0.0.1:8081/spotify-callback` and `huddle://spotify-callback` (skip the second if refused), tick Web API, copy the Client ID, add family emails under User Management (5 users total).
4. **Deploy huddle-sync on the NAS.** Steps in [docs/Spotify Sync.md](docs/Spotify%20Sync.md#setup-step-by-step): data folder `/volume1/docker/huddle-sync` (owned by uid 1000), a `SYNC_SECRET` from `openssl rand -base64 32`, the UGOS Docker project, then `http://192.168.1.126:4534/api/health`.
5. **First real sync** with one account: link Spotify in Settings → Spotify sync, switch on one playlist, review what's matched and what's missing.

## After that

- **Add from link tech debt:** unchecked redirects, plain HTTP, and the NAS Dockerfile's branch. See [docs/Open Items.md](docs/Open%20Items.md#tech-debt-parked-to-do-another-time).

- **Cloudflare Tunnel + a domain** (about £8 a year): family access without Tailscale, HTTPS for Navidrome and huddle-sync, smoother Spotify linking (no copy-paste step), and hosting for the web app.
- **Onboard the family:** a Navidrome account each (not admin), their Spotify emails in the developer app, Huddle on their phones.
- **Player limitations** found in the build (lock-screen Previous after a jump, native history never trimmed, iOS stall reads as pause, Android end-of-queue detection). See [docs/Player.md](docs/Player.md#known-limitations).
- **Small UI gaps:** Android tab bar shows over the keyboard; toast height when the mini player is hidden; re-tapping a tab may not pop to the top; detail-page header tint stops under the status bar; long playlists aren't virtualised.

## Known limits (by design, not bugs)

- **Spotify only shares playlists you own or collaborate on.** Followed playlists (Discover Weekly, a friend's) can't be read; copy them into your own playlist in Spotify first.
- **5 Spotify users per developer app.** Anyone beyond that uses CSV import (export from Exportify) as a one-off.
- **Missing songs stay missing until the files are added** to `/volume1/music`. The sync never downloads music from anywhere. (Separately, **Add from link** saves one song at a time: see [link-service/README.md](link-service/README.md). Merged to `main`, deployed on the NAS and working: see [docs/Add from Link.md](docs/Add%20from%20Link.md).)
- **Edits to a synced playlist in Navidrome are overwritten** at the next sync.

## Branches

| Branch | State |
| --- | --- |
| `main` | Everything: player (PR #1), Spotify sync and Add from link |
| `feature/add-from-link` | Merged. Delete only after the NAS Dockerfile points at `main` |
| `feature/spotify-player`, `feature/spotify-sync`, `feature/navidrome-library` | Merged into `main`; kept on GitHub for reference, safe to delete |
