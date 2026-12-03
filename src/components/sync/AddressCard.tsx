import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLibrary } from '../../library/store';
import { addressFor, syncStore, useSyncStore } from '../../sync/store';
import { colors, space } from '../../ui/theme';
import { Banner } from '../Banner';
import { Button } from '../Button';
import { TextField } from '../TextField';
import { syncStyles } from './styles';

/** Where the sync server is. Collapses to one line once the server has answered. */
export function AddressCard() {
  const navidrome = useLibrary((s) => s.server?.url);
  const override = useSyncStore((s) => s.override);
  const works = useSyncStore((s) => s.config !== null);
  const address = addressFor(override, navidrome) ?? '';
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(address);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    const problem = await syncStore.setAddress(text);
    setBusy(false);
    if (problem) setError(problem);
    else setEditing(false);
  };

  if (works && !editing) {
    return (
      <View style={[syncStyles.card, styles.line]}>
        <Text style={[syncStyles.hint, styles.address]} numberOfLines={1}>
          Sync server: <Text style={syncStyles.strong}>{address.replace(/^https?:\/\//, '')}</Text>
        </Text>
        <Button
          label="Change"
          variant="ghost"
          accessibilityHint="Change the sync server address"
          onPress={() => {
            setText(address);
            setEditing(true);
          }}
        />
      </View>
    );
  }
  return (
    <View style={syncStyles.card}>
      <TextField
        label="Sync server address"
        value={text}
        onChangeText={setText}
        placeholder="http://192.168.1.20:4534"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <Text style={syncStyles.hint}>This is the little program running on the NAS next to your music server.</Text>
      {!!error && <Banner text={error} tone="warn" />}
      <View style={styles.buttons}>
        <Button label="Check and save" onPress={save} busy={busy} disabled={!text.trim()} />
        {works && <Button label="Cancel" variant="ghost" onPress={() => setEditing(false)} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  address: { flex: 1, color: colors.textDim },
  buttons: { flexDirection: 'row', gap: space.sm },
});
