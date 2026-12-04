import type { Album } from '../../../library/subsonic';
import { useLikedSongs } from '../../../library/likes';
import { player } from '../../../player/store';
import { MediaCard } from '../../music/MediaCard';
import { Shelf } from '../../music/Shelf';
import { coverUrl } from '../../music/media';
import { openAlbum, openPlaylist } from '../nav';
import type { HomeData } from './useHomeData';
import { usePlaylistCover } from '../../../sync/covers';

const LIKED_SHELF = 20;

function AlbumShelf({ title, albums, loading }: { title: string; albums: Album[] | undefined; loading: boolean }) {
  return (
    <Shelf
      title={title}
      data={albums}
      loading={loading}
      keyExtractor={(a) => a.id}
      renderItem={(a) => (
        <MediaCard title={a.name} subtitle={a.artist} coverUri={coverUrl(a.coverArt)} onPress={() => openAlbum(a.id, a.name)} />
      )}
    />
  );
}

/** All the horizontal shelves under the quick picks. `data` is undefined during the first load. */
export function Shelves({ data }: { data: HomeData | undefined }) {
  const loading = !data;
  const liked = useLikedSongs();
  const playlistCover = usePlaylistCover();
  return (
    <>
      <AlbumShelf title="Recently played" albums={data?.recent} loading={loading} />
      <Shelf
        title="Your playlists"
        data={data?.playlists}
        loading={loading}
        keyExtractor={(p) => p.id}
        renderItem={(p) => (
          <MediaCard
            title={p.name}
            subtitle={p.songCount !== undefined ? `${p.songCount} songs` : undefined}
            coverUri={playlistCover(p)}
            onPress={() => openPlaylist(p.id, p.name)}
          />
        )}
      />
      <AlbumShelf title="Most played" albums={data?.frequent} loading={loading} />
      <AlbumShelf title="Recently added" albums={data?.newest} loading={loading} />
      <AlbumShelf title="Discover" albums={data?.random} loading={loading} />
      <Shelf
        title="Liked Songs"
        data={liked.songs.slice(0, LIKED_SHELF)}
        keyExtractor={(s) => s.id}
        renderItem={(s) => (
          <MediaCard
            title={s.title}
            subtitle={s.artist}
            coverUri={coverUrl(s.coverArt)}
            onPress={() => {
              const i = liked.songs.indexOf(s);
              player.playList(liked.songs, i, { kind: 'liked', name: 'Liked Songs' });
            }}
          />
        )}
      />
    </>
  );
}
