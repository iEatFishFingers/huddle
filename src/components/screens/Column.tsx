import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { MAX_CONTENT_WIDTH } from '../../ui/theme';

/** Grids and shelves may use more width than text screens, but still must not stretch across a desktop browser. */
export const WIDE_CONTENT_WIDTH = 960;

export function Column({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return <View style={[styles.column, wide && { maxWidth: WIDE_CONTENT_WIDTH }]}>{children}</View>;
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
});
