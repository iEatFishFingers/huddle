import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Playlist } from '../../library/subsonic';
import { confirmAction } from '../../ui/confirm';
import { goBack } from '../../ui/navigation';
import { space } from '../../ui/theme';
import { toast } from '../../ui/toast';
import { BottomSheet, SheetItem } from '../BottomSheet';
import { Button } from '../Button';
import { TextField } from '../TextField';
import { requireClient } from './media';

type Props = { playlist: Playlist; visible: boolean; onClose: () => void; onRenamed: () => void };

/** Rename / delete a playlist. */
export function PlaylistOptionsSheet({ playlist, visible, onClose, onRenamed }: Props) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(playlist.name);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setRenaming(false);
    onClose();
  };

  const save = () => {
    const next = name.trim();
    if (!next || next === playlist.name) return close();
    setBusy(true);
    requireClient()
      .updatePlaylist(playlist.id, { name: next })
      .then(() => {
        toast.show('Playlist renamed');
        onRenamed();
        close();
      })
      .catch((e) => toast.show(`Couldn't rename. ${e instanceof Error ? e.message : String(e)}`))
      .finally(() => setBusy(false));
  };

  const remove = () => {
    close();
    confirmAction(`Delete “${playlist.name}”?`, 'This removes the playlist, not the songs.', 'Delete', () => {
      requireClient()
        .deletePlaylist(playlist.id)
        .then(() => {
          toast.show('Playlist deleted');
          goBack();
        })
        .catch((e) => toast.show(`Couldn't delete. ${e instanceof Error ? e.message : String(e)}`));
    });
  };

  return (
    <BottomSheet visible={visible} onClose={close} header={{ title: playlist.name, subtitle: 'Playlist' }}>
      {renaming ? (
        <View style={styles.form}>
          <TextField label="Playlist name" value={name} onChangeText={setName} autoFocus returnKeyType="done" onSubmitEditing={save} />
          <Button label="Save" onPress={save} busy={busy} disabled={!name.trim()} />
        </View>
      ) : (
        <>
          <SheetItem icon="settings" label="Rename playlist" onPress={() => setRenaming(true)} />
          <SheetItem icon="trash" label="Delete playlist" destructive onPress={remove} />
        </>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({ form: { gap: space.md, padding: space.md } });
