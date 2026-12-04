import type { ReactElement } from 'react';
import { library, useLibrary } from '../../../library/store';
import { player } from '../../../player/store';
import { trackMenu } from '../../../ui/trackMenu';
import { IconButton } from '../../Button';
import { Icon } from '../../../ui/Icon';
import { colors } from '../../../ui/theme';
import { usePlaylistCover } from '../../../sync/covers';
import { useRemote } from '../../library/useRemote';
import { coverUrl, fromLibrarySong } from '../../music/media';
import { openAlbum, openArtist, openPlaylist } from '../nav';
import { CollectionRow } from './CollectionRow';

export type LibraryTab = 'playlists' | 'albums' | 'artists' | 'downloaded';
export type LibrarySort = 'recent' | 'alpha';

export const ALBUM_PAGE = 60;

const byName = <T,>(get: (x: T) => string) => (a: T, b: T) => get(a).localeCompare(get(b), undefined, { sensitivity: 'base' });

/**
 * Rows for the active Your Library tab. Only the active tab loads; switching back reloads it,
 * which also picks up playlists or albums changed elsewhere.
 */
export function useLibraryRows(tab: LibraryTab, sort: LibrarySort, albumCount: number) {
  const playlists = useRemote(tab === 'playlists' ? 'playlists' : null, () => library.client()!.playlists());
  const albums = useRemote(tab === 'albums' ? `albums:${sort}:${albumCount}` : null, () =>
    library.client()!.albums(sort === 'recent' ? 'newest' : 'alphabeticalByName', albumCount),
  );
  const artists = useRemote(tab === 'artists' ? 'artists' : null, () => library.client()!.artists());
  const downloaded = useLibrary((s) => s.songs);
  const playlistCover = usePlaylistCover();

  const remote = tab === 'playlists' ? playlists : tab === 'albums' ? albums : tab === 'artists' ? artists : null;
  let rows: ReactElement[] = [];

  if (tab === 'playlists' && playlists.data) {
    const list = [...playlists.data].sort(
      sort === 'alpha' ? byName((p) => p.name) : (a, b) => (b.changed ?? b.created ?? '').localeCompare(a.changed ?? a.created ?? ''),
    );
    rows = list.map((p) => (
      <CollectionRow
        key={p.id}
        title={p.name}
        subtitle={[p.songCount !== undefined ? `${p.songCount} songs` : '', p.owner ? `by ${p.owner}` : ''].filter(Boolean).join(' · ')}
        coverUri={playlistCover(p, 120)}
        onPress={() => openPlaylist(p.id, p.name)}
      />
    ));
  } else if (tab === 'albums' && albums.data) {
    rows = albums.data.map((a) => (
      <CollectionRow
        key={a.id}
        title={a.name}
        subtitle={[a.artist, a.year].filter(Boolean).join(' · ')}
        coverUri={coverUrl(a.coverArt, 120)}
        onPress={() => openAlbum(a.id, a.name)}
      />
    ));
  } else if (tab === 'artists' && artists.data) {
    rows = [...artists.data].sort(byName((a) => a.name)).map((a) => (
      <CollectionRow
        key={a.id}
        round
        title={a.name}
        subtitle={a.albumCount !== undefined ? `${a.albumCount} albums` : undefined}
        coverUri={coverUrl(a.coverArt, 120)}
        onPress={() => openArtist(a.id, a.name)}
      />
    ));
  } else if (tab === 'downloaded') {
    const list = sort === 'alpha' ? [...downloaded].sort(byName((s) => s.title)) : downloaded;
    const songs = list.map(fromLibrarySong);
    rows = list.map((s, i) => (
      <CollectionRow
        key={s.id}
        title={s.title}
        subtitle={[s.artist, s.album].filter(Boolean).join(' · ')}
        coverUri={library.coverUri(s)}
        onPress={() => player.playList(songs, i, { kind: 'mix', name: 'Downloaded' })}
        right={
          <IconButton label={`More options for ${s.title}`} onPress={() => trackMenu.open({ song: songs[i] })}>
            <Icon name="more" size={20} color={colors.textDim} />
          </IconButton>
        }
      />
    ));
  }

  return {
    rows,
    error: remote?.error,
    loading: !!remote?.loading,
    reload: remote?.reload ?? (() => {}),
    /** True when the data is there but empty. */
    empty: tab === 'downloaded' ? downloaded.length === 0 : !!remote?.data && rows.length === 0,
    hasMoreAlbums: tab === 'albums' && (albums.data?.length ?? 0) >= albumCount,
    reloadPlaylists: playlists.reload,
  };
}
