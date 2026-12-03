import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type QueueItem, queueSections } from '../../player/queue';
import { player, usePlayer } from '../../player/store';
import { Icon } from '../../ui/Icon';
import { goBack } from '../../ui/navigation';
import { colors, MAX_CONTENT_WIDTH, space } from '../../ui/theme';
import { IconButton } from '../Button';
import { ScreenHeader } from '../library/ScreenHeader';
import { songCover } from '../music/media';
import { TrackRow } from '../music/TrackRow';
import { EmptyState } from '../StateView';

type Entry = { item: QueueItem; index: number };

function QueueRows({ entries, first, last }: { entries: Entry[]; first: number; last: number }) {
  return (
    <View>
      {entries.map(({ item, index }) => (
        <TrackRow
          key={item.key}
          title={item.song.title}
          subtitle={item.song.artist}
          coverUri={songCover(item.song, 120)}
          onPress={() => player.skipTo(index)}
          right={
            <>
              <IconButton label={`Move ${item.song.title} up`} size={36} disabled={index <= first} onPress={() => player.move(index, index - 1)}>
                <Icon name="arrow-up" size={16} color={colors.textDim} />
              </IconButton>
              <IconButton label={`Move ${item.song.title} down`} size={36} disabled={index >= last} onPress={() => player.move(index, index + 1)}>
                <Icon name="arrow-down" size={16} color={colors.textDim} />
              </IconButton>
              <IconButton label={`Remove ${item.song.title} from the queue`} size={36} onPress={() => player.remove(index)}>
                <Icon name="close" size={16} color={colors.textDim} />
              </IconButton>
            </>
          }
        />
      ))}
    </View>
  );
}

export function QueueScreen() {
  const insets = useSafeAreaInsets();
  const items = usePlayer((s) => s.items);
  const index = usePlayer((s) => s.index);
  const context = usePlayer((s) => s.context);
  const sections = useMemo(() => queueSections({ items, index }), [items, index]);
  const current = items[index];

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Queue" onBack={goBack} />
      {!current ? (
        <EmptyState icon="queue" title="Nothing queued" text="Play a song, or add some from the ⋯ menu." />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl, paddingHorizontal: space.md }}>
          <View style={styles.inner}>
            <Text accessibilityRole="header" style={styles.heading}>
              Now playing
            </Text>
            <TrackRow title={current.song.title} subtitle={current.song.artist} coverUri={songCover(current.song, 120)} active onPress={player.toggle} />
            {sections.nextInQueue.length > 0 && (
              <>
                <Text accessibilityRole="header" style={styles.heading}>
                  Next in queue
                </Text>
                <QueueRows entries={sections.nextInQueue} first={index + 1} last={items.length - 1} />
              </>
            )}
            {sections.nextFrom.length > 0 && (
              <>
                <Text accessibilityRole="header" style={styles.heading}>
                  {context ? `Next from: ${context.name}` : 'Next up'}
                </Text>
                <QueueRows entries={sections.nextFrom} first={index + 1} last={items.length - 1} />
              </>
            )}
            {index === items.length - 1 && <Text style={styles.hint}>Nothing after this song. Add some from the ⋯ menu.</Text>}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  inner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  hint: { color: colors.textMuted, fontSize: 13, marginTop: space.lg, paddingHorizontal: space.sm },
  heading: { color: colors.text, fontSize: 16, fontWeight: '800', marginTop: space.lg, marginBottom: space.xs, paddingHorizontal: space.sm },
});
