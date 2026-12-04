import { StyleSheet } from 'react-native';
import { colors, radius, space } from '../../ui/theme';

/** Shared look for the cards on the Spotify sync screen (same as the cards on Settings). */
export const syncStyles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  hint: { color: colors.textDim, fontSize: 14, lineHeight: 20 },
  strong: { color: colors.text, fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  switchText: { flex: 1, minWidth: 0, gap: 2 },
  label: { color: colors.text, fontSize: 16, fontWeight: '600' },
});
