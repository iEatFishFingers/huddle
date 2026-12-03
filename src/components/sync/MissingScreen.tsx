import { FlatList, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MissingResponse } from '../../sync/api';
import { syncStore, useSyncStore } from '../../sync/store';
import { goBack } from '../../ui/navigation';
import { toast } from '../../ui/toast';
import { colors, MAX_CONTENT_WIDTH, space } from '../../ui/theme';
import { Button } from '../Button';
import { ScreenHeader } from '../library/ScreenHeader';
import { SongRow } from '../library/SongRow';
import { useRemote } from '../library/useRemote';
import { EmptyState, ErrorState, LoadingState } from '../StateView';

/** The songs of a Spotify playlist (or an imported file) that aren't in the library yet. */
export function MissingScreen({ playlistId, fromImport }: { playlistId?: string; fromImport: boolean }) {
  const insets = useSafeAreaInsets();
  const imported = useSyncStore((s) => s.lastImport);
  const remote = useRemote<MissingResponse>(fromImport || !playlistId ? null : `missing:${playlistId}`, () => syncStore.missing(playlistId!));
  const data = fromImport ? (imported ?? undefined) : remote.data;

  const share = () =>
    Share.share({ message: data!.missing.map((t) => [t.artists.join(', '), t.title].filter(Boolean).join(' - ')).join('\n') }).catch(() =>
      toast.show("Sharing isn't available here."),
    );

  return (
    <View style={styles.screen}>
      <ScreenHeader title={data?.playlistName ?? 'Missing songs'} onBack={goBack} />
      {!data ? (
        fromImport || !playlistId ? (
          <EmptyState icon="alert" title="That list isn't available any more" text="Import the file again to see what's missing." />
        ) : remote.error ? (
          <View style={styles.pad}>
            <ErrorState message={remote.error} onRetry={remote.reload} />
          </View>
        ) : (
          <LoadingState />
        )
      ) : data.missing.length === 0 ? (
        <EmptyState icon="check" title="Nothing missing — every song is in your library." />
      ) : (
        <View style={styles.inner}>
          <FlatList
            data={data.missing}
            keyExtractor={(t, i) => `${i}:${t.isrc ?? t.title}`}
            contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl }}
            ListHeaderComponent={
              <View style={styles.head}>
                <EmptyState
                  title={`${data.missing.length} of ${data.total} songs aren't in your library`}
                  text="Add these to your music server and they'll show up next time this playlist syncs."
                  action={<Button label="Share list" variant="secondary" onPress={() => void share()} />}
                />
              </View>
            }
            renderItem={({ item }) => (
              <SongRow title={item.title} subtitle={[item.artists.join(', '), item.album].filter(Boolean).join(' · ')} coverUri={null} />
            )}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  inner: { flex: 1, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  pad: { padding: space.lg },
  head: { paddingBottom: space.md },
});
