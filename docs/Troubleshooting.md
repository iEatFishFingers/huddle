# Troubleshooting

Back to [[Home]] · see also [[Development Setup]], [[Testing]]

## Log prefixes (dev-server output)
Verbose logs are **dev-only** (`devLog` in `src/log.ts`). Release builds only print warnings.

| Prefix | Comes from | Healthy example |
| --- | --- | --- |
| `[host]` | [[Host Server]] / loopback [[Transports]] | `network type=WIFI ip=192.168.1.84` then `listening on 0.0.0.0:8787` |
| `[ble]` | [[Discovery]] | host: `GATT server open`, `advertising`; joiner: `found host …`, `read … "Name's Huddle" ip:port 1/4` |
| `[sync]` | [[Playback and Drift Correction]] | `start drift -40ms, start lead now 230ms` |

## Common problems
| Symptom | Cause / fix |
| --- | --- |
| `Cannot find native module 'ExpoLinking'` (or another module) | The phone has an **old build**. Install the latest development build. Reloading isn't enough ([[Development Setup#When to rebuild]]) |
| No nearby sessions | Is Bluetooth on (`adapter state: poweredOff`)? Is the permission granted? Is the host app in the **foreground**? Or use *Join with address instead* |
| Host shows a mobile-data warning | The host isn't on Wi-Fi, or is sharing a hotspot. Use Wi-Fi, or have joiners enter the hotspot address manually ([[Host Server#Startup]]) |
| Host on a port other than 8787 | An old native server from a JS reload still holds the port. Harmless: the real port is advertised ([[Host Server#Startup]]) |
| Joiner can't connect | Both phones must be on the same Wi-Fi network. Guest networks often isolate devices |
| "The session is full." | 4 members max ([[Session Protocol#Limits and constants]]) |
| "The host ended the session." | The host tapped End. Pick another session or host your own ([[Host Server#Ending and dead peers]]) |
| `[host] peer-N silent for 60 s; dropping it` | That phone lost Wi-Fi or froze. It can rejoin from Nearby sessions |
| Play does nothing for a few seconds | Someone is still buffering ([[Readiness and Pending Play]]) |
| Brief audio dropouts on iPhone | Frequent playback-rate changes. Look for repeated `[sync] nudging rate` lines ([[Playback and Drift Correction#The iOS dropout lesson]]) |
| Echo between phones | Watch `[sync]` drift. Persistent large drift means [[Clock Sync]] is struggling: check Wi-Fi quality |
| Android dev client QR scanner hangs | Use **Enter URL manually** with `http://<PC IP>:8081` |
| Dev server started on 8082 | An old Metro still holds 8081. Stop it and restart on 8081, or the phones will load stale code |

## Add from link
See [[Add from Link]].

| What you see | What to do |
| --- | --- |
| `unable to find 'git'` when deploying | The YAML is building from a GitHub address. Use the current `link-service/compose.yaml` with the NAS Dockerfile. |
| `lstat …/huddle-add/Dockerfile: no such file or directory` | Put `Dockerfile` (no `.txt`) in the project folder. |
| Path not found on the volume line | Create `/volume1/music/Huddle Added` first. |
| "Can't reach the server" | Home Wi-Fi or Tailscale? Does `:4535/api/health` open? |
| "Your music server sign-in didn't work" | Sign out of Huddle and in again. |
| "The server can't reach Navidrome" | Check `NAVIDROME_URL`. |
| "Couldn't get that link" | Read the container log. Often yt-dlp needs updating. |
| "Couldn't save the song on the server" | `sudo chown 1000:1000 "/volume1/music/Huddle Added"`, then check the log. |
| Added, but not in the library | Wait for Navidrome's scan, or start one in its web page. |
