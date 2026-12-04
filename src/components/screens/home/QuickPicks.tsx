import { useMemo } from 'react';
import type { Album, Playlist } from '../../../library/subsonic';
import { QuickPick } from '../../music/QuickPick';
import { coverUrl } from '../../music/media';
import { Grid2 } from '../Grid2';
import { openAlbum, openLiked, openPlaylist } from '../nav';
import { usePlaylistCover } from '../../../sync/covers';

type Tile = { key: string; title: string; coverUri: string | null; open: () => void };

const MAX_TILES = 8;

/** Liked Songs first, then recent albums and the user's playlists alternating. */
export function QuickPicks({ albums, playlists }: { albums: Album[]; playlists: Playlist[] }) {
  const playlistCover = usePlaylistCover();
  const tiles = useMemo(() => {
    const out: Tile[] = [{ key: 'liked', title: 'Liked Songs', coverUri: null, open: openLiked }];
    for (let i = 0; out.length < MAX_TILES && (i < albums.length || i < playlists.length); i++) {
      const a = albums[i];
      const p = playlists[i];
      if (p && out.length < MAX_TILES) out.push({ key: `p:${p.id}`, title: p.name, coverUri: playlistCover(p, 120), open: () => openPlaylist(p.id, p.name) });
      if (a && out.length < MAX_TILES) out.push({ key: `a:${a.id}`, title: a.name, coverUri: coverUrl(a.coverArt, 120), open: () => openAlbum(a.id, a.name) });
    }
    return out;
  }, [albums, playlists, playlistCover]);
  return <Grid2 items={tiles} keyExtractor={(t) => t.key} renderItem={(t) => <QuickPick title={t.title} coverUri={t.coverUri} onPress={t.open} />} />;
}
