import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { library } from '../../library/store';
import type { Song } from '../../library/subsonic';
import { Icon } from '../../ui/Icon';
import { colors, space } from '../../ui/theme';
import { toast } from '../../ui/toast';
import { Button } from '../Button';
import { SongRow } from '../library/SongRow';
import { useRemote } from '../library/useRemote';
import { RemoteState } from '../StateView';
import { TextField } from '../TextField';
import { usePlaylistCover } from '../../sync/covers';

type Props = { song: Song; onDone: () => void };

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Body of the track menu's second page (rendered inside the same BottomSheet): pick a playlist or make a new one. */
export function AddToPlaylistSheet({ song, onDone }: Props) {
  const { data, error, loading, reload } = useRemote('playlists', () => {
    const client = library.client();
    if (!client) throw new Error('Sign in to your music server first.');
    return client.playlists();
  });
  const playlistCover = usePlaylistCover();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');

  const finish = (promise: Promise<unknown>, done: string) => {
    onDone();
    promise.then(() => toast.show(done), (e) => toast.show(`Couldn't add the song. ${errText(e)}`));
  };

  const addTo = (id: string, playlistName: string) => {
    const client = library.client();
    if (client) finish(client.updatePlaylist(id, { songIdsToAdd: [song.id] }), `Added to ${playlistName}`);
  };

  const create = () => {
    const client = library.client();
    const next = name.trim();
    if (client && next) finish(client.createPlaylist(next, [song.id]), `Added to ${next}`);
  };

  if (creating) {
    return (
      <View style={styles.form}>
        <TextField label="Playlist name" value={name} onChangeText={setName} autoFocus returnKeyType="done" onSubmitEditing={create} />
        <Button label="Create" onPress={create} disabled={!name.trim()} />
      </View>
    );
  }
  return (
    <View>
      <SongRow
        title="New playlist"
        coverUri={false}
        leading={
          <View style={styles.plus}>
            <Icon name="plus" size={22} color={colors.text} />
          </View>
        }
        onPress={() => setCreating(true)}
      />
      <RemoteState error={error} loading={loading && !data} onRetry={reload} />
      {data?.map((p) => (
        <SongRow
          key={p.id}
          title={p.name}
          subtitle={p.songCount !== undefined ? `${p.songCount} songs` : undefined}
          coverUri={playlistCover(p, 120)}
          onPress={() => addTo(p.id, p.name)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.md, padding: space.md },
  plus: { width: 44, height: 44, borderRadius: 8, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
});
