import { FlatList, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../../ui/theme';
import { CARD_WIDTH } from './MediaCard';
import type { ReactElement } from 'react';

type Props<T> = {
  title: string;
  data: readonly T[] | undefined;
  renderItem: (item: T) => ReactElement;
  keyExtractor: (item: T) => string;
  /** Show placeholder tiles instead of hiding while the first load is in flight. */
  loading?: boolean;
};

const SKELETONS = [0, 1, 2];

/** Titled horizontal row of cards; hides itself when there is nothing to show. */
export function Shelf<T>({ title, data, renderItem, keyExtractor, loading }: Props<T>) {
  if (!loading && !data?.length) return null;
  return (
    <View style={styles.shelf}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {loading && !data?.length ? (
        <View style={styles.list} accessibilityLabel="Loading" accessibilityRole="progressbar">
          {SKELETONS.map((i) => (
            <View key={i} style={styles.skeleton} />
          ))}
        </View>
      ) : (
        <FlatList
          horizontal
          data={data}
          renderItem={({ item }) => renderItem(item)}
          keyExtractor={keyExtractor}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.list}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  shelf: { gap: space.sm },
  title: { color: colors.text, fontSize: 20, fontWeight: '800', paddingHorizontal: space.lg },
  list: { paddingHorizontal: space.md, flexDirection: 'row' },
  skeleton: { width: CARD_WIDTH - space.md, height: CARD_WIDTH - space.md, marginHorizontal: space.sm, borderRadius: radius.sm, backgroundColor: colors.surface },
});
