import { useCallback, useEffect } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLibrary } from '../../library/store';
import { syncStore, useSyncStore } from '../../sync/store';
import { goBack } from '../../ui/navigation';
import { colors, MAX_CONTENT_WIDTH, radius, space } from '../../ui/theme';
import { Button } from '../Button';
import { ScreenHeader } from '../library/ScreenHeader';
import { EmptyState, ErrorState, LoadingState } from '../StateView';
import { AccountCard } from '../sync/AccountCard';
import { AddressCard } from '../sync/AddressCard';
import { ImportCard } from '../sync/ImportCard';
import { PlaylistRow } from '../sync/PlaylistRow';
import { syncStyles } from '../sync/styles';
import { Section } from './SettingsScreen';

const POLL_MS = 3000;

export function SpotifySyncScreen() {
  const insets = useSafeAreaInsets();
  const signedIn = useLibrary((s) => s.server !== null);
  const { config, me, playlists, loading, error } = useSyncStore((s) => s);

  useEffect(() => {
    if (signedIn) void syncStore.load();
    return () => syncStore.clearLinkError();
  }, [signedIn]);

  // while anything is waiting or running, ask again every few seconds (and stop when the screen isn't showing)
  const busy = !!me?.syncing || !!playlists?.some((p) => p.status.state === 'queued' || p.status.state === 'syncing');
  useFocusEffect(
    useCallback(() => {
      if (!busy) return;
      const id = setInterval(() => void syncStore.refresh(), POLL_MS);
      return () => clearInterval(id);
    }, [busy]),
  );

  const linked = !!me?.spotify?.ok;
  return (
    <View style={styles.screen}>
      <ScreenHeader title="Spotify sync" onBack={goBack} />
      {!signedIn ? (
        <EmptyState icon="person" title="Sign in to your music server first" text="Spotify sync copies playlists into your account there. Sign in, then come back." />
      ) : (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            style={styles.flex}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl }}
          >
            <View style={styles.inner}>
              <Section title="Sync server">
                <AddressCard />
              </Section>
              {loading && <LoadingState />}
              {!!error && !loading && <ErrorState message={error} onRetry={() => void syncStore.load()} />}
              {!!config && !!me && (
                <>
                  <Section title="Spotify account">
                    <AccountCard />
                  </Section>
                  {linked && (
                    <>
                      <Section title="Playlists">
                        {playlists === null ? (
                          <LoadingState />
                        ) : playlists.length === 0 ? (
                          <EmptyState
                            icon="musical-notes"
                            title="No playlists found"
                            text="Make or follow a playlist in Spotify, then refresh."
                            action={<Button label="Refresh" variant="secondary" onPress={() => void syncStore.load()} />}
                          />
                        ) : (
                          <View style={styles.list}>
                            {playlists.map((p) => (
                              <PlaylistRow
                                key={p.id}
                                playlist={p}
                                onToggle={(follow) => void syncStore.follow(p.id, follow)}
                                onShowMissing={() => router.push({ pathname: '/spotify-missing', params: { id: p.id } })}
                              />
                            ))}
                          </View>
                        )}
                      </Section>
                      <View style={[syncStyles.card, syncStyles.switchRow]}>
                        <View style={syncStyles.switchText}>
                          <Text style={syncStyles.label}>Also like matched songs</Text>
                          <Text style={syncStyles.hint}>
                            Only for Liked Songs: songs found in Huddle get a heart here too. It never removes a like.
                          </Text>
                        </View>
                        <Switch
                          accessibilityLabel="Also like matched songs"
                          value={me.settings.starLikedSongs}
                          onValueChange={(v) => void syncStore.setStarLikedSongs(v)}
                          trackColor={{ false: colors.track, true: colors.accent }}
                          thumbColor={colors.text}
                        />
                      </View>
                    </>
                  )}
                  <Section title="Import a playlist file">
                    <ImportCard />
                  </Section>
                </>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  inner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: space.xl },
  list: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.sm },
});
