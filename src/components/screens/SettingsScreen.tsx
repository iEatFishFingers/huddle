import { type ReactNode, useMemo } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { downloadsSupported, formatBytes, library, useLibrary } from '../../library/store';
import { player } from '../../player/store';
import { sessionStore, useSessionStore } from '../../session/store';
import { confirmAction } from '../../ui/confirm';
import { Icon, type IconName } from '../../ui/Icon';
import { goBack } from '../../ui/navigation';
import { colors, MAX_CONTENT_WIDTH, radius, space } from '../../ui/theme';
import { Button } from '../Button';
import { ScreenHeader } from '../library/ScreenHeader';
import { TextField } from '../TextField';

function NavRow({ icon, label, detail, onPress }: { icon: IconName; label: string; detail?: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <Icon name={icon} size={22} color={colors.textDim} />
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        {!!detail && (
          <Text style={styles.rowDetail} numberOfLines={1}>
            {detail}
          </Text>
        )}
      </View>
      <Icon name="chevron-right" size={16} color={colors.textMuted} />
    </Pressable>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function signOut() {
  confirmAction('Sign out?', 'Songs downloaded to this phone stay here.', 'Sign out', () => {
    player.pause();
    library.signOut();
  });
}

export function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const server = useLibrary((s) => s.server);
  const songs = useLibrary((s) => s.songs);
  const displayName = useSessionStore((s) => s.displayName);
  const bytes = useMemo(() => songs.reduce((a, s) => a + s.size, 0), [songs]);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Settings" onBack={goBack} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.flex}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl }}
        >
          <View style={styles.inner}>
            <Section title="Account">
              <View style={styles.card}>
                {server ? (
                  <>
                    <Text style={styles.hint}>
                      Connected to <Text style={styles.strong}>{server.url.replace(/^https?:\/\//, '')}</Text> as{' '}
                      <Text style={styles.strong}>{server.username}</Text>
                    </Text>
                    <Button label="Sign out" variant="danger" onPress={signOut} />
                  </>
                ) : (
                  <Text style={styles.hint}>Not signed in to a music server.</Text>
                )}
              </View>
            </Section>

            <Section title="Listen together">
              <TextField
                label="Your name"
                value={displayName}
                onChangeText={(t) => sessionStore.setDisplayName(t)}
                placeholder="Guest"
                autoCapitalize="words"
                autoCorrect={false}
                maxLength={24}
                returnKeyType="done"
              />
              <NavRow icon="people" label="Listen together" onPress={() => router.push('/together')} />
            </Section>

            <Section title="Library">
              {downloadsSupported && (
                <NavRow
                  icon="download"
                  label="Downloads"
                  detail={songs.length ? `${songs.length} song${songs.length === 1 ? '' : 's'} · ${formatBytes(bytes)}` : 'Nothing downloaded yet'}
                  onPress={() => router.push('/downloads')}
                />
              )}
              <NavRow
                icon="download"
                label="Add from link"
                detail="Save one song into the family library"
                onPress={() => router.push('/add-from-link')}
              />
              <NavRow
                icon="musical-notes"
                label="Spotify sync"
                detail="Copy your Spotify playlists into Huddle"
                onPress={() => router.push('/spotify-sync')}
              />
            </Section>

            <Section title="About">
              <Text style={styles.hint}>Huddle {Constants.expoConfig?.version ?? ''}</Text>
            </Section>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  inner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: space.xl },
  section: { gap: space.sm },
  sectionTitle: { color: colors.textMuted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  hint: { color: colors.textDim, fontSize: 14, lineHeight: 20 },
  strong: { color: colors.text, fontWeight: '700' },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  rowPressed: { backgroundColor: colors.surfacePressed },
  rowText: { flex: 1, minWidth: 0 },
  rowLabel: { color: colors.text, fontSize: 16, fontWeight: '600' },
  rowDetail: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
});
