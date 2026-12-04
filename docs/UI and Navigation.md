# UI and Navigation

Back to [[Home]] · see also [[Player]], [[Navidrome Library]], [[Queue]], [[Discovery]]

Navigation uses **Expo Router**. Route files in `src/app/` stay thin; screens and components live outside it, as the project's `AGENTS.md` asks. The look is dark, Spotify-style: green accent, cover art everywhere, and a mini player docked above the tab bar.

## Routes
```
src/app/
  _layout.tsx                      root Stack; mounts the global toast and the track menu
  (tabs)/
    _layout.tsx                    tabs: Home, Search, Your Library (or the connect screen if no server)
    (home)/index.tsx               Home
    (search)/search.tsx            Search
    (library)/your-library.tsx     Your Library
    (home,search,library)/         shared stack, available inside each tab
      album/[id].tsx  artist/[id].tsx  playlist/[id].tsx  genre/[name].tsx  liked.tsx
  now-playing.tsx                  modal, slides up from the bottom
  queue.tsx  settings.tsx  downloads.tsx
  together.tsx                     listen together: find or host (was the old home screen)
  session.tsx                      the live listen-together session
```
- **Tabs and a shared stack.** Home, Search and Your Library each own a stack. The detail routes in `(home,search,library)` are shared, so tapping an album from Search opens it inside Search and Back returns there. Each group has an `anchor` in `unstable_settings` so a direct link still has a screen to go back to.
- **Detail routes** take `?name=` so the title shows at once while the data loads. Navigation uses plain hrefs, such as `router.push({ pathname: '/album/[id]', params: { id, name } })`.
- **Opening a page from the player.** `useGoTo()` (`src/ui/navigation.ts`) dismisses Now Playing or the queue first, so the page opens in the tab stack underneath. `goBack()` falls back to home when a page was opened directly, for example after a web refresh.
- **No server yet:** the tabs layout shows `ConnectScreen` instead of the tabs. Signing out returns to it.

## Screens
All in `src/components/screens/`, wired up by the thin route files.
- **Home:** quick picks (two-column tiles: Liked Songs first, then recent albums and your playlists), then shelves: Recently played, Your playlists, Most played, Recently added, Discover, Liked Songs. Pull to refresh also reloads likes.
- **Search:** debounced `search3` results (artists, albums, songs), with genres to browse when the box is empty.
- **Your Library:** the whole server library: playlists, artists, albums, Liked Songs, and downloaded songs. See [[Decisions#Your Library shows the whole server library]].
- **Album, Artist, Playlist, Genre, Liked:** a gradient header with a tint derived from the title (a CSS `backgroundImage: linear-gradient(...)` style, which React Native 0.88 and the web both draw, so no native gradient module), action row (play, shuffle, like, download), and the track list. Each has loading, empty and error states.
- **Connect:** server address, username and password. The address is normalised ([[Navidrome Library#Talking to Navidrome]]).
- **Settings:** the signed-in server and sign out.
- **Downloads:** downloaded songs and active download jobs, with cancel, retry and remove. Downloads don't exist on web.
- **Together:** reached from Home, Now Playing, Settings and the connect screen. It is the old home screen: your name, nearby sessions, host, join by address. Where listen together isn't available it shows the "needs the development build" message instead ([[Expo Go and Web]]).

## Add from link
Settings → Add from link (`add-from-link` route) is described in [[Add from Link#Using it]].

## Player UI
- **Mini player** (`components/player/MiniPlayer.tsx`): docked above the tab bar through the tabs layout's custom `tabBar`. Shows the current song and play/pause, with a thin progress line. Tap it to open Now Playing. Hidden when the queue is empty.
- **Now Playing** (modal): big cover, title and artist (tap to go to the album or artist), seek bar, shuffle, previous, play/pause, next, repeat, like, and a link to the queue. "Playing from" shows the queue context. Swipe down to close.
- **Queue** (modal): the current song, **Next in queue** (songs you added), and **Next from <context>**. Tap to jump, reorder, remove. See [[Player#Queue model]].
- **Track menu** (`components/menu/TrackMenu.tsx`): a bottom sheet opened from the "..." on any track row with `trackMenu.open({ song, playlist? })`. Items: Play next, Add to queue, Add to playlist (a second sheet to pick or create one), Add to or Remove from Liked Songs, Go to album, Go to artist, Download or Remove download (phones only), and Remove from this playlist when opened from a playlist. It is mounted once in the root layout.
- **Toasts:** `toast.show(text)` from anywhere (`src/ui/toast.ts`), rendered by `GlobalToast`, which sits above the mini player.

## Together: "Find a session"
- Your display name.
- **Nearby sessions** from `useNearbySessions()` ([[Discovery]]): cards sorted by signal strength, with full sessions disabled. Pull to refresh rescans.
- **Host a session:** name it, which creates a loopback [[Transports|transport]].
- **Join with address instead:** the fallback when Bluetooth isn't available.
- Going to the session uses `router.replace`, so Home unmounts and the Bluetooth scan stops.

## Session
- **Header:** session name, member avatars (host and "you" marked), and **Leave**, which asks for confirmation. Back gestures are blocked; Android's back button opens the same confirmation.
- **Host only:** shows the join address and advertises over Bluetooth ([[Discovery]]), updating the member count as it changes.
- **Now playing:** title, who added it, a **seek bar** (pure JS `PanResponder`: drag to preview, one seek on release), and previous / play-pause / next.
- **Status line:** "Buffering…" or "Waiting for everyone (1/2 ready)". See [[Readiness and Pending Play]].
- **Up next:** the [[Queue]]. Tap to play now, use the arrows to reorder, × to remove. There's also a collapsible **Played** list with re-queue.
- **Add songs:** for everyone, with a progress bar. Opens a sheet with the offline library (multi-select) and **From files**. See [[Uploads]] and [[Navidrome Library]].
- **Toasts** for `notice` messages ([[SyncClient]]).

## Session store
`src/session/store.ts` holds things that can't travel through route params: the display name and the **active session** (`{ role: 'host' | 'joiner', transport, sessionName }`). Screens read it with `useSyncExternalStore`. Leaving unmounts the session screen; `useSession`'s cleanup disconnects, and the store is cleared.

## Components
- `src/components/`: SeekBar, QueueRow, SessionCard, NowPlaying, Toast, GlobalToast, Banner, Button, Avatar, ProgressBar, ScanningDot, TextField, BottomSheet (with `SheetItem` rows of at least 48 pt), StateView (`LoadingState`, `EmptyState`, `ErrorState`, `RemoteState`).
- `src/components/music/`: MediaCard, Shelf, QuickPick, TrackRow, CollectionHeader, PlayButton, HeartButton.
- Theme, colours and `formatTime` are in `src/ui/theme.ts`.
- **Icons** are Ionicons from `@expo/vector-icons`, wrapped by `src/ui/Icon.tsx` (`<Icon name size color />`). They are decorative, hidden from screen readers; the button around them carries the `accessibilityLabel`. See [[Decisions#Ionicons instead of hand-drawn icons]].
- Every screen has loading, empty and error states, every touch target is at least 44 pt, and icon-only buttons are labelled.

