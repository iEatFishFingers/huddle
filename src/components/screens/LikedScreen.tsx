import { likes, useLikedSongs } from '../../library/likes';
import type { QueueContext } from '../../player/queue';
import { CollectionActions } from '../music/CollectionActions';
import { CollectionHeader } from '../music/CollectionHeader';
import { CollectionPage } from '../music/CollectionPage';
import { collectionMeta, songCover } from '../music/media';
import { TrackList } from '../music/TrackList';
import { EmptyState } from '../StateView';

const CONTEXT: QueueContext = { kind: 'liked', name: 'Liked Songs' };

export function LikedScreen() {
  const { songs, loaded, error } = useLikedSongs();
  return (
    <CollectionPage title="Liked Songs" ready={loaded && (!error || songs.length > 0)} loading={!loaded} error={error} onRetry={() => likes.refresh().catch(() => {})}>
      <CollectionHeader title="Liked Songs" tint="#4b2bd6" coverUri={songs[0] ? songCover(songs[0], 500) : null} meta={collectionMeta(songs)}>
        <CollectionActions songs={songs} context={CONTEXT} />
      </CollectionHeader>
      {songs.length === 0 ? (
        <EmptyState icon="heart-outline" title="No liked songs yet" text="Songs you like appear here. Tap the heart on any song." />
      ) : (
        <TrackList songs={songs} context={CONTEXT} />
      )}
    </CollectionPage>
  );
}
