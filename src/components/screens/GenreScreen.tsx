import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { library } from '../../library/store';
import { player } from '../../player/store';
import { Icon } from '../../ui/Icon';
import { toast } from '../../ui/toast';
import { colors, space } from '../../ui/theme';
import { Button } from '../Button';
import { ScreenHeader } from '../library/ScreenHeader';
import { useRemote } from '../library/useRemote';
import { MediaCard } from '../music/MediaCard';
import { EmptyState, RemoteState } from '../StateView';
import { Column } from './Column';
import { coverUrl } from '../music/media';
import { openAlbum } from './nav';

const SONGS = 100;

export function GenreScreen() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const genre = String(name ?? '');
  const [starting, setStarting] = useState(false);
  const { data, error, loading, reload } = useRemote(`genre:${genre}`, () => library.client()!.albumsByGenre(genre));

  const play = async () => {
    const client = library.client();
    if (!client) return;
    setStarting(true);
    try {
      const songs = await client.songsByGenre(genre, SONGS);
      if (songs.length === 0) toast.show(`No songs found in ${genre}.`);
      else player.playList(songs, 0, { kind: 'genre', name: genre });
    } catch (e) {
      toast.show(`Couldn't load ${genre}. ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setStarting(false);
    }
  };

  return (
    <View style={styles.screen}>
      <ScreenHeader title={genre} onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={styles.content}>
        <Column wide>
          <View style={styles.actions}>
            <Button label="Play" icon={<Icon name="play" size={18} color={colors.onAccent} />} busy={starting} onPress={play} />
          </View>
          <RemoteState error={error} loading={loading && !data} onRetry={reload} />
          {data?.length === 0 && <EmptyState icon="musical-notes" title="No albums in this genre" />}
          <View style={styles.grid}>
            {data?.map((a) => (
              <MediaCard key={a.id} title={a.name} subtitle={a.artist} coverUri={coverUrl(a.coverArt)} onPress={() => openAlbum(a.id, a.name)} />
            ))}
          </View>
        </Column>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingVertical: space.lg, paddingHorizontal: space.md },
  actions: { flexDirection: 'row', paddingHorizontal: space.sm, paddingBottom: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
});
