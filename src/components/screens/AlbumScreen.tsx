import type { QueueContext } from '../../player/queue';
import { useRemote } from '../library/useRemote';
import { CollectionActions } from '../music/CollectionActions';
import { CollectionHeader } from '../music/CollectionHeader';
import { CollectionPage } from '../music/CollectionPage';
import { coverUrl, collectionMeta, requireClient } from '../music/media';
import { HeartButton } from '../music/HeartButton';
import { TrackList } from '../music/TrackList';
import { EmptyState } from '../StateView';

export function AlbumScreen({ id, name }: { id: string; name?: string }) {
  const { data, error, loading, reload } = useRemote(`album:${id}`, () => requireClient().album(id));
  const album = data?.album;
  const songs = data?.songs ?? [];
  const context: QueueContext = { kind: 'album', id, name: album?.name ?? name ?? 'Album' };

  return (
    <CollectionPage title={name ?? ''} ready={!!data} loading={loading} error={error} onRetry={reload}>
      {album && (
        <>
          <CollectionHeader
            title={album.name}
            coverUri={coverUrl(album.coverArt, 500)}
            byline={album.artist}
            meta={collectionMeta(songs, album.year)}
          >
            <CollectionActions songs={songs} context={context}>
              <HeartButton kind="album" item={album} />
            </CollectionActions>
          </CollectionHeader>
          {songs.length === 0 ? <EmptyState title="This album is empty" /> : <TrackList songs={songs} context={context} numbered />}
        </>
      )}
    </CollectionPage>
  );
}
