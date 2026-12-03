import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { downloadsSupported, library, useLibrary } from '../../library/store';
import { Icon } from '../../ui/Icon';
import { colors, font, MAX_CONTENT_WIDTH, space } from '../../ui/theme';
import { Banner } from '../Banner';
import { Button } from '../Button';
import { TextField } from '../TextField';

/** Welcome / sign-in shown until a Navidrome server is connected. Signing in swaps this for the tabs. */
export function ConnectScreen() {
  const insets = useSafeAreaInsets();
  const hasDownloads = useLibrary((s) => s.songs.length > 0);
  const [address, setAddress] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      await library.signIn(address, username, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
    // On success this screen unmounts, so there is nothing to reset.
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={styles.flex}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.xxl }]}
      >
        <View style={styles.inner}>
          <View style={styles.brand}>
            <View style={styles.logo}>
              <Icon name="musical-notes" size={32} color={colors.onAccent} />
            </View>
            <Text accessibilityRole="header" style={styles.name}>
              Huddle
            </Text>
            <Text style={styles.pitch}>Stream your own music from your Navidrome server.</Text>
          </View>
          <TextField
            label="Server address"
            value={address}
            onChangeText={setAddress}
            placeholder="e.g. 192.168.1.126:4533 or your Tailscale 100.x address"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            textContentType="URL"
            returnKeyType="next"
          />
          <TextField
            label="Username"
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="username"
            autoComplete="username"
            returnKeyType="next"
          />
          <TextField
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            textContentType="password"
            autoComplete="password"
            returnKeyType="go"
            onSubmitEditing={() => !busy && address.trim() && username.trim() && connect()}
          />
          {error && <Banner text={error} tone="warn" />}
          <Button label="Connect" size="lg" onPress={connect} busy={busy} disabled={!address.trim() || !username.trim()} />
          <View style={styles.links}>
            {downloadsSupported && hasDownloads && <Button label="Downloads" variant="ghost" onPress={() => router.push('/downloads')} />}
            <Button label="Listen together" variant="ghost" onPress={() => router.push('/together')} />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.lg },
  inner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: space.lg },
  brand: { alignItems: 'center', gap: space.sm, marginBottom: space.md },
  logo: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  name: { ...font.title, fontSize: 32 },
  pitch: { color: colors.textDim, fontSize: 15, textAlign: 'center' },
  links: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: space.sm },
});
