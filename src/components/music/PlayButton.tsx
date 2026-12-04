import { Pressable } from 'react-native';
import { Icon } from '../../ui/Icon';
import { colors } from '../../ui/theme';

const SIZE = 56;

/** Big green circular play/pause button. */
export function PlayButton({ playing, onPress, label, size = SIZE }: { playing: boolean; onPress: () => void; label: string; size?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? colors.accentPressed : colors.accent,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <Icon name={playing ? 'pause' : 'play'} size={size * 0.5} color={colors.onAccent} />
    </Pressable>
  );
}
