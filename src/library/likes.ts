// Liked (starred) songs, albums and artists. Toggling is optimistic: the heart flips at once and is
// put back, with a toast, if the server says no. Cleared when the signed-in server changes.
import { useSyncExternalStore } from 'react';
import { toast } from '../ui/toast';
import { library } from './store';
import type { Album, Artist, Song, StarTarget } from './subsonic';

export type LikeKind = 'song' | 'album' | 'artist';

type Item = Song | Album | Artist;
type LikedSongs = { songs: Song[]; loaded: boolean; error?: string };

type State = {
  songs: LikedSongs;
  albums: Album[];
  artists: Artist[];
  ids: Record<LikeKind, ReadonlySet<string>>;
};

const EMPTY: State = {
  songs: { songs: [], loaded: false },
  albums: [],
  artists: [],
  ids: { song: new Set(), album: new Set(), artist: new Set() },
};

let state = EMPTY;
const listeners = new Set<() => void>();

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function setLists(next: { songs?: LikedSongs; albums?: Album[]; artists?: Artist[] }) {
  const songs = next.songs ?? state.songs;
  const albums = next.albums ?? state.albums;
  const artists = next.artists ?? state.artists;
  state = {
    songs,
    albums,
    artists,
    ids: {
      song: new Set(songs.songs.map((s) => s.id)),
      album: new Set(albums.map((a) => a.id)),
      artist: new Set(artists.map((a) => a.id)),
    },
  };
  listeners.forEach((l) => l());
}

const target = (kind: LikeKind, id: string): StarTarget =>
  kind === 'song' ? { id } : kind === 'album' ? { albumId: id } : { artistId: id };

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Add or drop `item` in the right list. */
function apply(kind: LikeKind, item: Item, liked: boolean) {
  const without = <T extends { id: string }>(list: T[]) => list.filter((x) => x.id !== item.id);
  const withItem = <T extends { id: string }>(list: T[]) => (liked ? [{ ...item, starred: new Date().toISOString() } as unknown as T, ...without(list)] : without(list));
  if (kind === 'song') setLists({ songs: { ...state.songs, songs: withItem(state.songs.songs) } });
  else if (kind === 'album') setLists({ albums: withItem(state.albums) });
  else setLists({ artists: withItem(state.artists) });
}

export const likes = {
  /** Loads everything liked on the server. Safe to call repeatedly. */
  async refresh(): Promise<void> {
    const client = library.client();
    if (!client) return;
    try {
      const r = await client.starred();
      if (library.client() !== client) return; // signed out or switched server meanwhile
      setLists({ songs: { songs: r.songs, loaded: true }, albums: r.albums, artists: r.artists });
    } catch (e) {
      if (library.client() !== client) return;
      setLists({ songs: { ...state.songs, loaded: true, error: errText(e) } });
    }
  },

  toggle(kind: LikeKind, item: Item): void {
    const client = library.client();
    if (!client) {
      toast.show('Sign in to your music server to like songs.');
      return;
    }
    const wasLiked = state.ids[kind].has(item.id);
    apply(kind, item, !wasLiked);
    const call = wasLiked ? client.unstar(target(kind, item.id)) : client.star(target(kind, item.id));
    call.catch((e) => {
      if (library.client() !== client) return;
      apply(kind, item, wasLiked);
      toast.show(`Couldn't ${wasLiked ? 'unlike' : 'like'} that. ${errText(e)}`);
    });
  },
};

// Forget everything when the user signs out or points the app at another server.
let lastServer = library.get().server;
library.subscribe(() => {
  const server = library.get().server;
  if (server === lastServer) return;
  const changed = server?.url !== lastServer?.url || server?.username !== lastServer?.username;
  lastServer = server;
  if (changed) setLists(EMPTY);
});

export function useIsLiked(kind: LikeKind, id: string): boolean {
  const get = () => state.ids[kind].has(id);
  return useSyncExternalStore(subscribe, get, get);
}

export function useLikedSongs(): LikedSongs {
  return useSyncExternalStore(subscribe, () => state.songs, () => state.songs);
}

export function useLikedAlbums(): Album[] {
  return useSyncExternalStore(subscribe, () => state.albums, () => state.albums);
}

export function useLikedArtists(): Artist[] {
  return useSyncExternalStore(subscribe, () => state.artists, () => state.artists);
}
