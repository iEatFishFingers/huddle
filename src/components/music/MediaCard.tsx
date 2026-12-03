import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../../ui/theme';
import { Cover } from '../library/Cover';

export const CARD_WIDTH = 140;

type Props = {
  title: string;
  subtitle?: string;
  coverUri?: string | null;
  /** Circular art, for artists. */
  round?: boolean;
  onPress: () => void;
  width?: number;
};

/** Cover + title + subtitle tile for horizontal shelves. */
export function MediaCard({ title, subtitle, coverUri, round, onPress, width = CARD_WIDTH }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.card, { width }, pressed && styles.pressed]}
    >
      <View style={[styles.art, { width: width - space.md, height: width - space.md }, round && styles.round]}>
        <Cover uri={coverUri} label={title} size={width - space.md} />
      </View>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      {!!subtitle && (
        <Text style={styles.subtitle} numberOfLines={2}>
          {subtitle}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.sm, borderRadius: radius.md, gap: 2 },
  pressed: { backgroundColor: colors.surfacePressed },
  art: { overflow: 'hidden', borderRadius: radius.sm, marginBottom: space.sm },
  round: { borderRadius: 999 },
  title: { color: colors.text, fontSize: 14, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 12, lineHeight: 16 },
});
