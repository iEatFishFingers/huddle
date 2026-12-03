import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Icon } from '../../ui/Icon';
import { colors } from '../../ui/theme';
import { IconButton } from '../Button';
import { SongRow } from '../library/SongRow';

type Props = {
  title: string;
  subtitle?: string;
  coverUri?: string | null;
  /** Track number shown instead of the cover (album pages). */
  leading?: number;
  /** Currently playing: title turns green. */
  active?: boolean;
  right?: ReactNode;
  onPress: () => void;
  onMore?: () => void;
};

export function TrackRow({ title, subtitle, coverUri, leading, active, right, onPress, onMore }: Props) {
  return (
    <SongRow
      title={title}
      subtitle={subtitle}
      coverUri={leading !== undefined ? false : coverUri}
      leading={leading !== undefined ? <Text style={[styles.number, active && styles.numberActive]}>{leading}</Text> : undefined}
      active={active}
      onPress={onPress}
      right={
        <>
          {right}
          {onMore && (
            <IconButton label={`More options for ${title}`} onPress={onMore}>
              <Icon name="more" size={20} color={colors.textDim} />
            </IconButton>
          )}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  number: { width: 44, textAlign: 'center', color: colors.textMuted, fontSize: 15, fontVariant: ['tabular-nums'] },
  numberActive: { color: colors.accent },
});
