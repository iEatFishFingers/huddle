import type { Album, Playlist } from '../../../library/subsonic';
import { library } from '../../../library/store';
import { useRemote } from '../../library/useRemote';

export type HomeData = {
  recent: Album[];
  playlists: Playlist[];
  frequent: Album[];
  newest: Album[];
  random: Album[];
};

const SHELF = 20;

const empty = <T,>(): T[] => [];

/** Loads every Home section at once. A section that fails is just empty; only if all fail is it an error. */
export function useHomeData() {
  return useRemote<HomeData>('home', async () => {
    const c = library.client();
    if (!c) throw new Error('Not connected to a server.');
    const results = await Promise.allSettled([
      c.albums('recent', SHELF),
      c.playlists(),
      c.albums('frequent', SHELF),
      c.albums('newest', SHELF),
      c.albums('random', SHELF),
    ]);
    const failure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failure && results.every((r) => r.status === 'rejected')) throw failure.reason;
    const [recent, playlists, frequent, newest, random] = results.map((r) => (r.status === 'fulfilled' ? r.value : empty()));
    return { recent, playlists, frequent, newest, random } as HomeData;
  });
}
