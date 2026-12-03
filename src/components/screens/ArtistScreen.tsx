import { StyleSheet, Text, View } from 'react-native';
import type { QueueContext } from '../../player/queue';
import { colors, space } from '../../ui/theme';
import { useGoTo } from '../../ui/navigation';
import { useRemote } from '../library/useRemote';
import { CollectionActions } from '../music/CollectionActions';
import { CollectionHeader } from '../music/CollectionHeader';
import { CollectionPage } from '../music/CollectionPage';
import { HeartButton } from '../music/HeartButton';
import { MediaCard } from '../music/MediaCard';
import { Shelf } from '../music/Shelf';
import { coverUrl, requireClient } from '../music/media';
import { TrackList } from '../music/TrackList';

export function ArtistScreen({ id, name }: { id: string; name?: string }) {
  const goTo = useGoTo();
  const { data, error, loading, reload } = useRemote(`artist:${id}`, async () => {
    const client = requireClient();
    const { artist, albums } = await client.artist(id);
    // popular songs are a bonus: the page works without them
    const popular = await client.topSongs(artist.name).catch(() => []);
    return { artist, albums, popular };
  });
  const artist = data?.artist;
  const context: QueueContext = { kind: 'artist', id, name: artist?.name ?? name ?? 'Artist' };

  return (
    <CollectionPage title={name ?? ''} ready={!!data} loading={loading} error={error} onRetry={reload}>
      {artist && data && (
        <>
          <CollectionHeader
            title={artist.name}
            round
            coverUri={coverUrl(artist.coverArt, 500) ?? artist.artistImageUrl}
            meta={data.albums.length ? `${data.albums.length} album${data.albums.length === 1 ? '' : 's'}` : undefined}
          >
            <CollectionActions songs={data.popular} context={context} noDownload>
              <HeartButton kind="artist" item={artist} />
            </CollectionActions>
          </CollectionHeader>
          {data.popular.length > 0 && (
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.heading}>
                Popular
              </Text>
              <TrackList songs={data.popular} context={context} />
            </View>
          )}
          <Shelf
            title="Albums"
            data={data.albums}
            keyExtractor={(a) => a.id}
            renderItem={(a) => (
              <MediaCard
                title={a.name}
                subtitle={[a.year, a.artist].filter(Boolean).join(' · ')}
                coverUri={coverUrl(a.coverArt, 300)}
                onPress={() => goTo({ pathname: '/album/[id]', params: { id: a.id, name: a.name } })}
              />
            )}
          />
        </>
      )}
    </CollectionPage>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: space.sm, marginBottom: space.lg },
  heading: { color: colors.text, fontSize: 20, fontWeight: '800', paddingHorizontal: space.sm, marginBottom: space.xs },
});
