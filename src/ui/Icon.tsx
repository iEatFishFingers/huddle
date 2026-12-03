// Ionicons (bundled with Expo Go, bundled font loaded by @expo/vector-icons). Icons are
// decorative: the wrapping button/row carries the accessibility label.
import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from './theme';

type Glyph = keyof typeof Ionicons.glyphMap;

const GLYPHS = {
  play: 'play',
  pause: 'pause',
  next: 'play-skip-forward',
  previous: 'play-skip-back',
  up: 'chevron-up',
  down: 'chevron-down',
  close: 'close',
  plus: 'add',
  'chevron-down': 'chevron-down',
  'chevron-right': 'chevron-forward',
  'chevron-left': 'chevron-back',
  download: 'arrow-down-circle-outline',
  check: 'checkmark',
  home: 'home',
  'home-outline': 'home-outline',
  search: 'search',
  'search-outline': 'search-outline',
  library: 'library',
  'library-outline': 'library-outline',
  heart: 'heart',
  'heart-outline': 'heart-outline',
  shuffle: 'shuffle',
  repeat: 'repeat',
  'repeat-one': 'repeat',
  queue: 'list',
  more: 'ellipsis-horizontal',
  devices: 'phone-portrait-outline',
  settings: 'settings-sharp',
  person: 'person',
  trash: 'trash-outline',
  'add-to-playlist': 'add-circle-outline',
  'musical-notes': 'musical-notes',
  people: 'people',
  'arrow-up': 'arrow-up',
  'arrow-down': 'arrow-down',
  'cloud-offline': 'cloud-offline-outline',
  alert: 'alert-circle-outline',
} as const satisfies Record<string, Glyph>;

export type IconName = keyof typeof GLYPHS;

type Props = { name: IconName; size?: number; color?: string };

export function Icon({ name, size = 20, color = colors.text }: Props) {
  const glyph = <Ionicons name={GLYPHS[name]} size={size} color={color} accessibilityElementsHidden importantForAccessibility="no" />;
  if (name !== 'repeat-one') return glyph;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no">
      {glyph}
      <Text style={[styles.badge, { color, fontSize: Math.max(7, size * 0.4) }]}>1</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { position: 'absolute', fontWeight: '800', includeFontPadding: false },
});
