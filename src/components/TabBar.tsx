import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '../ui/Icon';
import { colors, MAX_CONTENT_WIDTH } from '../ui/theme';
import { MiniPlayer } from './player/MiniPlayer';

/** Height of the tab bar without the bottom safe-area inset. */
export const TAB_BAR_HEIGHT = 56;

const TABS: Record<string, { label: string; on: IconName; off: IconName }> = {
  '(home)': { label: 'Home', on: 'home', off: 'home-outline' },
  '(search)': { label: 'Search', on: 'search', off: 'search-outline' },
  '(library)': { label: 'Your Library', on: 'library', off: 'library-outline' },
};

/** Mini player docked above a Spotify-style bar; both sit in the layout flow, so screens never run underneath. */
export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View style={styles.dock}>
      <MiniPlayer />
      <View style={[styles.bar, { paddingBottom: insets.bottom }]} accessibilityRole="tablist">
        <View style={styles.inner}>
          {state.routes.map((route, i) => {
            const tab = TABS[route.name];
            if (!tab) return null;
            const selected = state.index === i;
            const color = selected ? colors.text : colors.textMuted;
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityLabel={tab.label}
                accessibilityState={{ selected }}
                onPress={() => {
                  // Emitting lets the tab's stack pop to its root when its own tab is pressed again.
                  const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                  if (!selected && !event.defaultPrevented) navigateToTab(route.key);
                }}
                style={styles.item}
              >
                <Icon name={selected ? tab.on : tab.off} size={24} color={color} />
                <Text style={[styles.label, { color }]} numberOfLines={1}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { backgroundColor: colors.bg },
  bar: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: 'rgba(18,18,18,0.97)' },
  inner: { height: TAB_BAR_HEIGHT, flexDirection: 'row', width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  item: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontSize: 11, fontWeight: '600' },
});
