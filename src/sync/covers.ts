import { useCallback, useEffect } from 'react';
import { useLibrary } from '../library/store';
import { coverUrl } from '../components/music/media';
import type { Playlist } from '../library/subsonic';
import { syncStore, useSyncStore } from './store';

/** A playlist's cover: Spotify's for a synced playlist, else the music server's. */
export function usePlaylistCover() {
  const server = useLibrary((s) => s.server);
  const saved = useSyncStore((s) => s.covers);
  useEffect(() => {
    void syncStore.loadCovers();
  }, [server]);
  return useCallback(
    (playlist: Pick<Playlist, 'id' | 'coverArt'>, size?: number) =>
      (server && syncStore.coversNow(saved)?.[playlist.id]) || coverUrl(playlist.coverArt, size),
    [server, saved],
  );
}
