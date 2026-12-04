import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GlobalToast } from '../components/GlobalToast';
import { TrackMenuHost } from '../components/menu/TrackMenu';
import { MINI_PLAYER_SPACE } from '../components/player/MiniPlayer';
import { TAB_BAR_HEIGHT } from '../components/TabBar';
import { likes } from '../library/likes';
import { useLibrary } from '../library/store';
import { colors } from '../ui/theme';

export default function RootLayout() {
  const signedIn = useLibrary((s) => s.server !== null);
  useEffect(() => {
    if (signedIn) likes.refresh().catch(() => {});
  }, [signedIn]);

  return (
    <SafeAreaProvider style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen
          name="now-playing"
          options={{ presentation: 'modal', animation: 'slide_from_bottom', gestureEnabled: true, gestureDirection: 'vertical' }}
        />
        <Stack.Screen name="queue" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="downloads" />
        <Stack.Screen name="add-from-link" />
        <Stack.Screen name="spotify-sync" />
        <Stack.Screen name="spotify-callback" />
        <Stack.Screen name="spotify-missing" />
        <Stack.Screen name="together" />
        {/* Leaving goes through a confirm, so no swipe-back out of a live session. */}
        <Stack.Screen name="session" options={{ gestureEnabled: false }} />
      </Stack>
      <TrackMenuHost />
      <GlobalToast bottomOffset={TAB_BAR_HEIGHT + MINI_PLAYER_SPACE} />
    </SafeAreaProvider>
  );
}
