# Spotify Sync

Back to [[Home]] · see also [[Architecture]], [[Navidrome Library]], [[Decisions#A small sync service on the NAS]], [[Open Items#Spotify sync]]

Huddle can copy your Spotify playlists into your own Navidrome account and keep them up to date. A small program called **huddle-sync** does the work. It runs on the family NAS, next to Navidrome.

## What it does
- Copies the Spotify playlists you pick into **your own** Navidrome account, in Spotify's order.
- Checks again every hour, so new songs in Spotify show up on their own.
- Matches songs against the music already in the shared library. Songs it can't find are listed as **missing**, like a shopping list.
- Nobody sees anyone else's playlists, and Huddle never touches a playlist it didn't make.

## How it works
```
Phone / browser            NAS
───────────────            ───
Huddle app  <-- HTTP :4534 -->  huddle-sync  -- Subsonic API -->  Navidrome
 (Settings →                      │  (matches songs, writes
  Spotify sync)                   │   playlists, runs hourly)
                                  └-- HTTPS -->  Spotify (reads your playlists)
```
- The app talks only to huddle-sync. huddle-sync talks to Spotify and to Navidrome.
- The app proves who you are with the sign-in token it already has for Navidrome (never your password). huddle-sync checks it with Navidrome's `ping` and then acts as you. There are no separate accounts.
- It keeps your token and your Spotify link (both encrypted) so it can sync while the app is closed.
- The phone must be on the home Wi-Fi, or otherwise able to reach the NAS. If you use Tailscale, the same port works on the NAS's Tailscale address.

## Setup, step by step
You do steps 1 and 2 once. Step 3 is for each family member.

### 1. Make a Spotify developer app
1. Go to [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) and log in. Spotify currently requires the **app owner to have Spotify Premium**.
2. Press **Create app**. Give it a name and a short description.
3. Under **Redirect URIs**, add both of these (see [[Spotify Sync#Why linking is fiddly]]):
   - `http://127.0.0.1:8081/spotify-callback`
   - `huddle://spotify-callback` (the dashboard may refuse this one. That's fine, skip it.)
4. Tick **Web API** and save.
5. Open **Settings** and copy the **Client ID**. You don't need the client secret. Nothing in Huddle uses one.
6. Open **User Management** and add each family member by **name and Spotify email**. In Spotify's "Development Mode" an app can have **5 users in total, including you**. Anyone not on the list gets an error when they try to link.

### 2. Run huddle-sync on the NAS
These steps are for UGOS Pro (Docker → Projects).

1. Make the data folder and let the container write to it. In the NAS terminal (SSH):
   ```
   mkdir -p /volume1/docker/huddle-sync
   chown 1000:1000 /volume1/docker/huddle-sync
   ```
2. Make a secret. It locks the saved logins. Run `openssl rand -base64 32`. On Windows without `openssl`, a 40+ character random password from a password manager works too. **Keep it safe**: if you lose it, everyone has to link Spotify again.
3. In **Docker → Projects**, create a project and paste this in. Fill in the two values marked CHANGE ME:
   ```yaml
   services:
     huddle-sync:
       image: ghcr.io/ieatfishfingers/huddle-sync:latest
       container_name: huddle-sync
       restart: unless-stopped
       ports:
         - "4534:4534"
       volumes:
         - /volume1/docker/huddle-sync:/data
       environment:
         SYNC_SECRET: "CHANGE ME (the long random string)"
         SPOTIFY_CLIENT_ID: "CHANGE ME (the Client ID from step 1)"
         NAVIDROME_URL: "http://192.168.1.126:4533"
         SYNC_INTERVAL: "60"
   ```
   `NAVIDROME_URL` must be the NAS's address on your home network. From inside Docker, `localhost` means the container itself, so it won't work. (`host.docker.internal` only works on Linux if you also add `extra_hosts: ["host.docker.internal:host-gateway"]`.) The same example, with comments, is `sync-service/compose.yaml`.
4. Start it. The first time, the NAS downloads the image `ghcr.io/ieatfishfingers/huddle-sync`. It is built by a GitHub Actions workflow once that's enabled: the workflow is parked at `sync-service/ci/huddle-sync.yml`. Move it to `.github/workflows/huddle-sync.yml` and push to `main` from a machine whose GitHub login has the `workflow` scope (`gh auth refresh -h github.com -s workflow`); the first build starts straight away. If the NAS can't download it, the package is probably private: in GitHub → Packages, make it **public**, or log the NAS in to `ghcr.io`.
5. Check it: open `http://192.168.1.126:4534/api/health` in a browser. You should see `{"ok":true,...}`.

Settings reference: [`sync-service/README.md`](../sync-service/README.md).

### 3. Link in the app (everyone, once)
1. In Huddle, open **Settings → Spotify sync**.
2. The **Sync server** address is filled in for you: your Navidrome address with port 4534 (for example `http://192.168.1.126:4534`). Change it if yours differs.
3. Press **Link Spotify**. Spotify opens. Log in and press **Agree**.
4. Either Huddle opens by itself, or you see a page that won't load. If so, copy the **whole address** from the address bar and paste it into Huddle, then press **Finish linking**. See [[Spotify Sync#Linking on each platform]].
5. Switch on the playlists you want. Each one syncs straight away.

If you aren't on the **User Management** list yet, ask the owner to add you first.

## Using it
- **The switch next to a playlist** turns syncing on or off for it. Turning it on syncs it now. Turning it off stops updates. The Navidrome playlist stays.
- **Status line** under each playlist:
  - "Not synced" means it hasn't run yet.
  - "Waiting to sync…" and "Syncing…" mean it's in progress.
  - "42 of 50 matched · synced 5 min ago" means 42 songs were found in the library.
  - A red line means something went wrong, in plain words. The next sync tries again.
- **Missing songs.** Tap "See the 8 missing songs" under a playlist to see what isn't in the library. **Share list** sends the list as text. Add the songs to the library, and they appear in the playlist at the next sync.
- **Sync now** (Spotify account section) runs everything straight away.
- **Liked Songs** appears as a playlist, and is synced as **"Liked Songs (Spotify)"**. Switch on **Also like matched songs** to also give those songs a heart in Huddle. It never removes a like.
- **Unlink** forgets your Spotify link. Playlists already in Navidrome stay as normal playlists, they just stop updating.
- **Import a playlist file** is for family beyond Spotify's 5-person limit: see [[Spotify Sync#Family beyond the 5-user limit]].

Synced playlists are made in **your own** Navidrome account with the comment "Synced from Spotify by Huddle". Every sync rewrites them in Spotify's order. **If you edit a synced playlist in Navidrome, the next sync overwrites your changes.** Make a copy if you want to change one. If you delete one, the next sync makes it again.

### How songs are matched
- First by ISRC, a code that identifies one recording. If there is none, by artist and title.
- Differences that don't matter are ignored: capital letters, accents, punctuation, "feat.", "(Remastered)", "(Radio Edit)", "Single Version", and a leading "The" on artist names.
- If both sides know the length, it must be within about 3 seconds to be a sure match. Live, acoustic, remix and instrumental versions only match their own kind.
- If it isn't sure (below 80% confidence), it says **missing** rather than guess. A wrong song in a playlist is worse than a missing one.
- Everything is matched again at every sync, so songs added to the library later fill the gaps by themselves.

## Playlist covers
A synced playlist shows its Spotify cover in Your Library, Home, Search, the playlist page and **Add to playlist**. The app matches them by the Navidrome playlist id (`src/sync/covers.ts`) and saves the image links, so they show before the sync server answers. The images load from Spotify, so they need internet. Other Navidrome clients don't see them. Where Spotify sends no image (such as Liked Songs), the server's own art is used.

## Linking on each platform
Spotify only accepts a sign-in return address that is **HTTPS**, or `http://127.0.0.1:PORT`. It refuses `localhost`, and a home-network address like `http://192.168.1.126:...`. Custom ones like `huddle://` aren't documented, and the dashboard may reject them.

| Where you use Huddle | What happens |
| --- | --- |
| Web app opened at `http://127.0.0.1:8081` | Comes straight back. Automatic. |
| The Huddle development build, if `huddle://spotify-callback` was accepted in the dashboard | Comes straight back. Automatic. |
| Expo Go, or a phone when `huddle://` was refused | **Paste the link** mode. |
| Web app opened at `http://localhost:8081` | **Paste the link** mode. (Opening it at `127.0.0.1` instead skips this.) |

**Paste the link mode:** after you agree on Spotify, the browser shows a page that won't load. That is expected. Copy the whole address from the address bar and paste it into Huddle. It works on any device with no extra setup.

Later, when Huddle has an HTTPS address (a Cloudflare Tunnel is planned), add that https callback address to the Spotify dashboard and to `SPOTIFY_REDIRECT_URIS`.

### Why linking is fiddly
Huddle uses **PKCE**, a sign-in method designed for apps that can't keep a secret. The app makes a one-time code, and the service swaps it for Spotify's tokens. No client secret exists anywhere. See [[Decisions#PKCE in the app, token swap in the service]].

## Family beyond the 5-user limit
1. On [exportify.app](https://exportify.app), log in and export a playlist. You get a `.csv` file.
2. In Huddle, **Settings → Spotify sync → Import a playlist file**, choose the file and give the playlist a name.
3. It uses the same matcher and creates the playlist in your Navidrome account. Importing the same name again updates that playlist.

It's a one-off copy, not automatic. Files can be up to 5 MB.

## Limits
- **5 people** can link Spotify (Spotify's Development Mode), added by hand under User Management.
- **The owner needs Spotify Premium** for the developer app. Whether family members need Premium themselves is **not confirmed**.
- **Only playlists you own or collaborate on.** Spotify doesn't share the songs of playlists you only follow, whether a friend's or Spotify's own (like Discover Weekly). Huddle shows "Can't sync: not your playlist. In Spotify, copy it into a playlist of your own and it'll appear here."
- **Missing songs stay missing** until they're in the library.
- **Edits to synced playlists are overwritten** at the next sync.
- **About once an hour** (`SYNC_INTERVAL`, in minutes, at least 15). Use **Sync now** for sooner.

## Troubleshooting
| What you see | What to do |
| --- | --- |
| "Can't reach the sync server" | Is the phone on the home Wi-Fi? Does `http://192.168.1.126:4534/api/health` open in a browser? Is the project running on the NAS? Check the address under **Sync server**. |
| "Spotify isn't set up on the sync server yet" | `SPOTIFY_CLIENT_ID` is empty in the project settings. Add it and restart. |
| Spotify page says **INVALID_CLIENT: Invalid redirect URI** or **insecure redirect URI** | The return address isn't in the dashboard exactly as written, or Spotify refuses it. Add `http://127.0.0.1:8081/spotify-callback` and open the web app at `127.0.0.1`, or use paste mode. |
| **User not registered in the Developer Dashboard**, or a 403 | Add that person's name and Spotify email under **User Management**. |
| A playlist says "not your playlist" | It's someone else's. Copy it into a playlist of your own in Spotify. |
| "Spotify stopped letting Huddle in" | Press **Link again**. |
| "Spotify asked us to slow down" | Spotify is rate limiting. Huddle tries again later. Nothing to do. |
| Songs show as missing but you have them | Check the tags (artist and title) in the file match Spotify's. Live and studio versions don't match each other. The song may be under a different artist. |
| Everyone has to link again | `SYNC_SECRET` was changed or lost. |

## Code map
| File | What it does |
| --- | --- |
| `sync-service/src/index.ts`, `config.ts` | Starts the service and reads settings. |
| `sync-service/src/http.ts` | The HTTP routes. |
| `sync-service/src/spotify.ts` | Talks to Spotify (token swap, playlists, retries). |
| `sync-service/src/navidrome.ts` | Checks sign-ins and writes playlists through the Subsonic client. |
| `sync-service/src/sync.ts` | The hourly sync queue and per-playlist results. |
| `sync-service/src/match.ts`, `normalize.ts` | The song matcher and the name clean-up. |
| `sync-service/src/csv.ts` | Reads Exportify files. |
| `sync-service/src/store.ts`, `crypto.ts` | The data file and the encryption. |
| `src/sync/api.ts` | The contract shared by the app and the service. |
| `src/sync/client.ts`, `store.ts`, `pkce.ts` | The app's calls, state and PKCE. |
| `src/components/screens/SpotifySyncScreen.tsx`, `src/components/sync/` | The screen and its cards. |
| `src/app/spotify-*.tsx` | Routes: the screen, the return page, the missing songs. |

## Privacy and security
- **Your Navidrome password is never sent or stored** by Huddle sync. The app sends the token it already has (`md5(password + salt)`) and the salt.
- That token works like a password for Navidrome, so the service stores it **encrypted** (AES-256-GCM, with `SYNC_SECRET`). Your Spotify refresh token (what lets it read your playlists later) is stored the same way.
- Everything is in one file, `huddle-sync.json`, in the data folder. Back that folder up and keep `SYNC_SECRET` somewhere safe.
- Spotify access is read-only: private playlists, shared playlists and Liked Songs.
- Unlink removes the Spotify link and followed playlists from that file.
