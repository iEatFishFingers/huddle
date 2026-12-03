import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { library } from '../../../library/store';
import type { Playlist } from '../../../library/subsonic';
import { colors, space } from '../../../ui/theme';
import { BottomSheet } from '../../BottomSheet';
import { Banner } from '../../Banner';
import { Button } from '../../Button';
import { TextField } from '../../TextField';

type Props = { visible: boolean; onClose: () => void; onCreated: (playlist: Playlist) => void };

/** Works on web too, unlike Alert.prompt. */
export function CreatePlaylistSheet({ visible, onClose, onCreated }: Props) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = name.trim();

  const create = async () => {
    const client = library.client();
    if (!client || !trimmed) return;
    setBusy(true);
    setError(null);
    try {
      const playlist = await client.createPlaylist(trimmed);
      setName('');
      onCreated(playlist);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View style={styles.form}>
        <Text accessibilityRole="header" style={styles.title}>
          New playlist
        </Text>
        <TextField
          label="Playlist name"
          value={name}
          onChangeText={setName}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => !busy && create()}
        />
        {error && <Banner text={error} tone="warn" />}
        <Button label="Create" onPress={create} busy={busy} disabled={!trimmed} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.md, padding: space.md },
  title: { color: colors.text, fontSize: 18, fontWeight: '800' },
});
