import { Pressable, StyleSheet, Text } from 'react-native';
import { library } from '../../../library/store';
import type { Genre } from '../../../library/subsonic';
import { avatarColor, colors, radius, space } from '../../../ui/theme';
import { useRemote } from '../../library/useRemote';
import { EmptyState, RemoteState } from '../../StateView';
import { Grid2 } from '../Grid2';
import { openGenre } from '../nav';

function GenreTile({ genre }: { genre: Genre }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${genre.value}, genre`}
      onPress={() => openGenre(genre.value)}
      style={({ pressed }) => [styles.tile, { backgroundColor: avatarColor(genre.value) }, pressed && styles.pressed]}
    >
      <Text style={styles.name} numberOfLines={2}>
        {genre.value}
      </Text>
    </Pressable>
  );
}

/** "Browse all": coloured genre tiles shown while the search box is empty. */
export function Genres() {
  const { data, error, loading, reload } = useRemote('genres', () => library.client()!.genres());
  return (
    <>
      <Text accessibilityRole="header" style={styles.title}>
        Browse all
      </Text>
      <RemoteState error={error} loading={loading && !data} onRetry={reload} />
      {data?.length === 0 && <EmptyState icon="musical-notes" title="No genres yet" text="Genres appear once your songs are tagged." />}
      {!!data?.length && <Grid2 items={data} keyExtractor={(g) => g.value} renderItem={(g) => <GenreTile genre={g} />} />}
    </>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 18, fontWeight: '800', marginBottom: space.xs },
  tile: { flex: 1, minHeight: 88, borderRadius: radius.md, padding: space.md },
  pressed: { opacity: 0.8 },
  name: { color: colors.text, fontSize: 16, fontWeight: '800' },
});
