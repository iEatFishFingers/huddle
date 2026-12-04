import { useState } from 'react';
import type { QueueContext } from '../../player/queue';
import { Icon } from '../../ui/Icon';
import { colors } from '../../ui/theme';
import { IconButton } from '../Button';
import { useRemote } from '../library/useRemote';
import { CollectionActions } from '../music/CollectionActions';
import { CollectionHeader } from '../music/CollectionHeader';
import { CollectionPage } from '../music/CollectionPage';
import { collectionMeta, requireClient } from '../music/media';
import { PlaylistOptionsSheet } from '../music/PlaylistOptionsSheet';
import { TrackList } from '../music/TrackList';
import { EmptyState } from '../StateView';
import { usePlaylistCover } from '../../sync/covers';

export function PlaylistScreen({ id, name }: { id: string; name?: string }) {
  const { data, error, loading, reload } = useRemote(`playlist:${id}`, () => requireClient().playlist(id));
  const [options, setOptions] = useState(false);
  const playlistCover = usePlaylistCover();
  const playlist = data?.playlist;
  const songs = data?.songs ?? [];
  const context: QueueContext = { kind: 'playlist', id, name: playlist?.name ?? name ?? 'Playlist' };

  return (
    <CollectionPage title={name ?? ''} ready={!!data} loading={loading} error={error} onRetry={reload}>
      {playlist && (
        <>
          <CollectionHeader
            title={playlist.name}
            coverUri={playlistCover(playlist, 500)}
            byline={playlist.owner ? `Playlist by ${playlist.owner}` : 'Playlist'}
            meta={collectionMeta(songs)}
          >
            <CollectionActions songs={songs} context={context}>
              <IconButton label="Playlist options" onPress={() => setOptions(true)}>
                <Icon name="more" size={24} color={colors.textDim} />
              </IconButton>
            </CollectionActions>
          </CollectionHeader>
          {songs.length === 0 ? (
            <EmptyState title="This playlist is empty" text="Add songs from the ⋯ menu on any song." />
          ) : (
            <TrackList songs={songs} context={context} playlist={{ id, onRemoved: reload }} />
          )}
          <PlaylistOptionsSheet playlist={playlist} visible={options} onClose={() => setOptions(false)} onRenamed={reload} />
        </>
      )}
    </CollectionPage>
  );
}
