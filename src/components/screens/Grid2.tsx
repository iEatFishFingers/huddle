import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { space } from '../../ui/theme';

/** Two-column grid of equal-width tiles (an odd last tile keeps its half width). */
export function Grid2<T>({ items, keyExtractor, renderItem }: { items: readonly T[]; keyExtractor: (item: T) => string; renderItem: (item: T) => ReactElement }) {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return (
    <View style={styles.grid}>
      {rows.map((row) => (
        <View key={keyExtractor(row[0])} style={styles.row}>
          {row.map((item) => (
            <View key={keyExtractor(item)} style={styles.cell}>
              {renderItem(item)}
            </View>
          ))}
          {row.length === 1 && <View style={styles.cell} />}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  cell: { flex: 1, flexDirection: 'row' },
});
