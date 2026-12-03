import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../../../ui/theme';
import { Cover } from '../../library/Cover';

const SIZE = 56;

type Props = {
  title: string;
  subtitle?: string;
  coverUri?: string | null;
  /** Replaces the cover (e.g. the Liked Songs tile). */
  leading?: ReactNode;
  /** Circular cover, for artists. */
  round?: boolean;
  right?: ReactNode;
  onPress: () => void;
};

/** Library list row: 56pt cover, title, subtitle. */
export function CollectionRow({ title, subtitle, coverUri, leading, round, right, onPress }: Props) {
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[title, subtitle].filter(Boolean).join(', ')}
        onPress={onPress}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}
      >
        {leading ?? (
          <View style={round && styles.round}>
            <Cover uri={coverUri} label={title} size={SIZE} />
          </View>
        )}
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          {!!subtitle && (
            <Text style={styles.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          )}
        </View>
      </Pressable>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: SIZE + space.md },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.xs, borderRadius: radius.md },
  pressed: { backgroundColor: colors.surfacePressed },
  round: { overflow: 'hidden', borderRadius: SIZE / 2 },
  text: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 16, fontWeight: '600' },
  subtitle: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
});
