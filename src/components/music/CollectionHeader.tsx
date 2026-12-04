import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { avatarColor, colors, font, MAX_CONTENT_WIDTH, radius, space } from '../../ui/theme';
import { Cover } from '../library/Cover';

const COVER = 220;

type Props = {
  title: string;
  coverUri?: string | null;
  byline?: string;
  meta?: string;
  /** Circular cover, for artists. */
  round?: boolean;
  /** Gradient tint; defaults to a colour derived from the title. */
  tint?: string;
  /** Action row (play, shuffle, like, …). */
  children?: ReactNode;
};

export function CollectionHeader({ title, coverUri, byline, meta, round, tint, children }: Props) {
  return (
    // a CSS gradient (built into React Native and the web), so no native gradient module is needed
    <View style={[styles.gradient, { backgroundImage: `linear-gradient(to bottom, ${tint ?? avatarColor(title)}, ${colors.bg})` }]}>
      <View style={styles.inner}>
        <View style={[styles.cover, round && styles.round]}>
          <Cover uri={coverUri} label={title} size={COVER} />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {!!byline && <Text style={styles.byline}>{byline}</Text>}
        {!!meta && <Text style={styles.meta}>{meta}</Text>}
        {children && <View style={styles.actions}>{children}</View>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  gradient: { paddingTop: space.xl, paddingHorizontal: space.lg, paddingBottom: space.lg },
  inner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: space.xs },
  cover: {
    alignSelf: 'center',
    marginBottom: space.md,
    overflow: 'hidden',
    borderRadius: radius.md,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  round: { borderRadius: COVER / 2 },
  title: { ...font.title, fontSize: 24 },
  byline: { color: colors.text, fontSize: 14, fontWeight: '700' },
  meta: font.small,
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.md },
});
