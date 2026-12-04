import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Job, LookupResponse } from '../../add/api';
import { AddApi, defaultAddServerUrl } from '../../add/client';
import { readJson, writeJson } from '../../library/persist';
import { useLibrary } from '../../library/store';
import { normalizeSyncUrl } from '../../sync/client';
import { goBack } from '../../ui/navigation';
import { colors, MAX_CONTENT_WIDTH, space } from '../../ui/theme';
import { Banner } from '../Banner';
import { Button } from '../Button';
import { ScreenHeader } from '../library/ScreenHeader';
import { EmptyState } from '../StateView';
import { syncStyles } from '../sync/styles';
import { TextField } from '../TextField';

const FILE = 'add-link.json';
const POLL_MS = 2000;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const length = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export function AddFromLinkScreen() {
  const insets = useSafeAreaInsets();
  const server = useLibrary((s) => s.server);
  const [address, setAddress] = useState(
    () => readJson<{ serverUrl?: string }>(FILE)?.serverUrl ?? (server && defaultAddServerUrl(server.url)) ?? '',
  );
  const [url, setUrl] = useState('');
  const [found, setFound] = useState<(LookupResponse & { url: string }) | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const api = () => {
    const base = normalizeSyncUrl(address);
    if (!server || !base) throw new Error("Check the server address. It should look like http://192.168.1.20:4535");
    return new AddApi(base, server);
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const lookUp = () =>
    run(async () => {
      setFound(null);
      setJob(null);
      const link = url.trim();
      const result = await api().lookup(link);
      writeJson(FILE, { serverUrl: address.trim() });
      setFound({ ...result, url: link });
    });

  const add = () =>
    run(async () => {
      if (!found) return;
      const { title, artist, album } = found;
      setJob(await api().add({ url: found.url, title, artist, album }));
      setFound(null);
      setUrl('');
    });

  // Ask again every couple of seconds until the download finishes.
  useEffect(() => {
    const base = normalizeSyncUrl(address);
    if (!server || !base || !job || job.state === 'done' || job.state === 'error') return;
    const timer = setTimeout(() => {
      new AddApi(base, server).job(job.id).then(setJob, (e) => setJob({ ...job, state: 'error', error: message(e) }));
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [job, server, address]);

  const edit = (key: 'title' | 'artist' | 'album') => (value: string) => setFound((f) => f && { ...f, [key]: value });

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Add from link" onBack={goBack} />
      {!server ? (
        <EmptyState icon="person" title="Sign in to your music server first" text="Songs are added to the library there." />
      ) : (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            style={styles.flex}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl }}
          >
            <View style={styles.inner}>
              <View style={syncStyles.card}>
                <TextField label="Server address" value={address} onChangeText={setAddress} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
                <TextField label="Link to one song" value={url} onChangeText={setUrl} placeholder="https://…" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
                <Text style={syncStyles.hint}>
                  Only add audio you’re allowed to download, such as your own uploads or Creative Commons tracks.
                </Text>
                <Button label="Look up" onPress={lookUp} busy={busy && !found} disabled={!url.trim()} />
              </View>

              {!!error && <Banner text={error} tone="warn" />}

              {found && (
                <View style={syncStyles.card}>
                  <Text style={syncStyles.hint}>
                    {found.site} · {length(found.durationSec)} · {found.license ?? 'No licence stated'}
                  </Text>
                  <TextField label="Title" value={found.title} onChangeText={edit('title')} />
                  <TextField label="Artist" value={found.artist} onChangeText={edit('artist')} />
                  <TextField label="Album (optional)" value={found.album} onChangeText={edit('album')} />
                  <Button label="Add to library" onPress={add} busy={busy} disabled={!found.title.trim() || !found.artist.trim()} />
                </View>
              )}

              {job && (
                <View style={syncStyles.card}>
                  <Text style={syncStyles.label}>{job.title}</Text>
                  <Text style={syncStyles.hint}>
                    {job.state === 'queued' && 'Waiting its turn…'}
                    {job.state === 'downloading' && 'Downloading…'}
                    {job.state === 'done' && 'Added. It can take a minute to show up in your library.'}
                    {job.state === 'error' && job.error}
                  </Text>
                </View>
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
  inner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: space.lg },
});
