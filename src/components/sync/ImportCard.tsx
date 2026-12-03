import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File as NativeFile } from 'expo-file-system';
import { router } from 'expo-router';
import { syncStore, useSyncStore } from '../../sync/store';
import { space } from '../../ui/theme';
import { Banner } from '../Banner';
import { Button } from '../Button';
import { TextField } from '../TextField';
import { syncStyles } from './styles';

const MAX_BYTES = 5 * 1024 * 1024;

type Chosen = { fileName: string; csv: string };

/** The picked file's text: the browser hands over a `File`; on a phone the copy in the cache folder is read. */
function readText(asset: DocumentPicker.DocumentPickerAsset): Promise<string> {
  return asset.file ? asset.file.text() : new NativeFile(asset.uri).text();
}

/** Import an Exportify CSV: for people who can't link their own Spotify. */
export function ImportCard() {
  const result = useSyncStore((s) => s.lastImport);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async () => {
    setError(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      if (!/\.csv$/i.test(asset.name)) return setError("That doesn't look like a CSV file. Exportify files end in .csv.");
      if ((asset.size ?? 0) > MAX_BYTES) return setError('That file is too big (over 5 MB). A playlist from Exportify is normally much smaller.');
      setChosen({ fileName: asset.name, csv: await readText(asset) });
      setName(asset.name.replace(/\.csv$/i, ''));
    } catch (e) {
      setError(`Couldn't open that file. ${e instanceof Error ? e.message : ''}`.trim());
    }
  };

  const upload = async () => {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    try {
      await syncStore.importCsv(name.trim(), chosen.csv);
      setChosen(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={syncStyles.card}>
      <Text style={syncStyles.hint}>
        Spotify only lets a few people link their account. Everyone else can export a playlist from exportify.app, then pick the
        file here.
      </Text>
      {!!error && <Banner text={error} tone="warn" />}
      {chosen ? (
        <>
          <TextField label="Playlist name" value={name} onChangeText={setName} maxLength={100} returnKeyType="done" />
          <View style={styles.buttons}>
            <Button label="Import" onPress={upload} busy={busy} disabled={!name.trim()} accessibilityHint={`Imports ${chosen.fileName}`} />
            <Button label="Cancel" variant="ghost" onPress={() => setChosen(null)} disabled={busy} />
          </View>
        </>
      ) : (
        <Button label="Choose a playlist file" variant="secondary" onPress={pick} />
      )}
      {!chosen && !!result && (
        <>
          <Text style={syncStyles.hint}>
            Imported <Text style={syncStyles.strong}>&quot;{result.playlistName}&quot;</Text>: {result.matched} of {result.total} songs
            found
          </Text>
          {result.missing.length > 0 && (
            <Button
              label="See the missing songs"
              variant="ghost"
              onPress={() => router.push({ pathname: '/spotify-missing', params: { import: '1' } })}
            />
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  buttons: { flexDirection: 'row', gap: space.sm },
});
