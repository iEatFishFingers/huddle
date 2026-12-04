import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, radius, space } from '../../ui/theme';
import { Cover } from '../library/Cover';

const HEIGHT = 56;

/** Compact two-column tile: small square cover flush left, bold title. */
export function QuickPick({ title, coverUri, onPress }: { title: string; coverUri?: string | null; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      <Cover uri={coverUri} label={title} size={HEIGHT} />
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    height: HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    overflow: 'hidden',
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceHigh,
  },
  pressed: { backgroundColor: colors.surfacePressed },
  title: { flex: 1, color: colors.text, fontSize: 13, fontWeight: '700', paddingRight: space.sm },
});
