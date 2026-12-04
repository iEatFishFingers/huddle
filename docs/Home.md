# Huddle docs

Huddle is a music player for your own [Navidrome](https://www.navidrome.org) server. Browse and search your library, build a queue, like songs, make playlists, download for offline, and keep listening with the screen off. It runs on iOS, Android and the web, and in Expo Go.

It also does something other players don't: **listen together**. Up to four phones in the same room play the same music in sync. One phone hosts a session, others find it nearby and join, and everyone shares one queue and the controls.

These notes are linked with `[[wikilinks]]`. Open the `docs/` folder as an [Obsidian](https://obsidian.md) vault to browse them and see the graph. They also read fine on GitHub, where wikilinks show as plain text.

## Start here
- [[Architecture]]: the big picture, and how the pieces talk to each other
- [[Development Setup]]: get it running on two phones
- [[Expo Go and Web]]: what works in Expo Go, the dev build and the browser
- [[Glossary]]: terms used throughout

## The music player
- [[Player]]: the queue, the playback engine, the lock screen, scrobbling
- [[Navidrome Library]]: the server client, likes, playlists, downloads
- [[UI and Navigation]]: tabs, mini player, Now Playing, the queue screen
- [[Spotify Sync]]: copy Spotify playlists into Navidrome, set up on the NAS
- [[Add from Link]]: save one song from a web link into the library

## Listen together: how it works
- [[Discovery]]: finding nearby sessions over Bluetooth LE
- [[Session Protocol]]: the messages sent between the host and peers
- [[HostCore]]: the host's single source of truth
  - [[Queue]]: up next, history, skipping, auto-advance
  - [[Readiness and Pending Play]]: why play waits for everyone
- [[SyncClient]]: each phone's copy of the session state
  - [[Clock Sync]]: agreeing on what time it is
  - [[Playback and Drift Correction]]: keeping every speaker on the same beat
- [[Host Server]]: the HTTP and WebSocket server running inside the host app
- [[Transports]]: loopback (host) vs WebSocket (joiner)
- [[Uploads]]: how anyone can add a song
- [[UI and Navigation]]: screens, components, and the session store

## Working on it
- [[Project History]]: everything built so far, in order, with the problems we hit
- [[Open Items]]: what's left to test, fix and decide
- [[Testing]]
- [[Troubleshooting]]
- [[Decisions]]: why things are the way they are
