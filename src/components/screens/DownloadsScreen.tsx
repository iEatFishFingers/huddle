import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { downloadsSupported, filterSongs, formatBytes, library, useLibrary } from '../../library/store';
import { player, useCurrentSong } from '../../player/store';
import { confirmAction } from '../../ui/confirm';
import { Icon } from '../../ui/Icon';
import { goBack } from '../../ui/navigation';
import { colors, MAX_CONTENT_WIDTH, radius, space } from '../../ui/theme';
import { Button, IconButton } from '../Button';
import { ScreenHeader } from '../library/ScreenHeader';
import { fromLibrarySong } from '../music/media';
import { TrackRow } from '../music/TrackRow';
import { ProgressBar } from '../ProgressBar';
import { EmptyState } from '../StateView';
import { TextField } from '../TextField';

const FILTER_THRESHOLD = 8;

/** Overall progress of running downloads, and failures to retry. */
function DownloadsBar() {
  const downloads = useLibrary((s) => s.downloads);
  const jobs = Object.values(downloads);
  if (!jobs.length) return null;
  const failed = jobs.filter((j) => j.status === 'error');
  const pending = jobs.filter((j) => j.status !== 'error');
  const fraction = pending.length ? pending.reduce((a, j) => a + j.fraction, 0) / pending.length : 0;
  return (
    <View style={styles.card}>
      {pending.length > 0 && (
        <>
          <View style={styles.cardRow}>
            <Text style={styles.cardText}>
              Downloading {pending.length} song{pending.length === 1 ? '' : 's'}…
            </Text>
            <Button label="Cancel all" variant="ghost" onPress={() => pending.forEach((j) => library.cancel(j.song.id))} />
          </View>
          <ProgressBar fraction={fraction} />
        </>
      )}
      {failed.length > 0 && (
        <View style={styles.cardRow}>
          <Text style={[styles.cardText, { color: colors.warnText }]} numberOfLines={2}>
            {failed.length} download{failed.length === 1 ? '' : 's'} failed: {failed[0].error}
          </Text>
          <Button label="Retry" variant="secondary" onPress={() => library.download(failed.map((j) => j.song))} />
          <IconButton label="Dismiss failed downloads" onPress={() => failed.forEach((j) => library.cancel(j.song.id))} size={36}>
            <Icon name="close" size={14} color={colors.textDim} />
          </IconButton>
        </View>
      )}
    </View>
  );
}

export function DownloadsScreen() {
  const insets = useSafeAreaInsets();
  const songs = useLibrary((s) => s.songs);
  const currentId = useCurrentSong()?.id;
  const [filter, setFilter] = useState('');
  const total = useMemo(() => songs.reduce((a, s) => a + s.size, 0), [songs]);
  const shown = useMemo(() => filterSongs(songs, filter), [songs, filter]);
  // the player gets every downloaded song, in the order shown, so playback continues past the one tapped
  const queue = useMemo(() => shown.map(fromLibrarySong), [shown]);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Downloads" onBack={goBack} />
      {!downloadsSupported ? (
        <EmptyState icon="cloud-offline" title="Downloads are available in the iOS and Android app." />
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl }}
        >
          <View style={styles.inner}>
            <DownloadsBar />
            {songs.length === 0 ? (
              <EmptyState icon="download" title="No songs on this phone yet" text="Tap the download button on an album or song. Do it before you lose internet." />
            ) : (
              <>
                <Text style={styles.meta}>
                  {songs.length} song{songs.length === 1 ? '' : 's'} · {formatBytes(total)} · ready to play offline
                </Text>
                {songs.length > FILTER_THRESHOLD && (
                  <TextField value={filter} onChangeText={setFilter} placeholder="Filter songs" autoCorrect={false} returnKeyType="search" accessibilityLabel="Filter downloads" />
                )}
                {shown.length === 0 && <Text style={styles.meta}>No downloads match “{filter}”.</Text>}
                <View>
                  {shown.map((s, i) => (
                    <TrackRow
                      key={s.id}
                      title={s.title}
                      subtitle={[s.artist, s.album].filter(Boolean).join(' · ')}
                      coverUri={library.coverUri(s)}
                      active={s.id === currentId}
                      onPress={() => player.playList(queue, i, { kind: 'mix', name: 'Downloads' })}
                      right={
                        <IconButton
                          label={`Remove ${s.title} from this phone`}
                          size={36}
                          onPress={() => confirmAction('Remove from this phone?', s.title, 'Remove', () => library.remove(s.id))}
                        >
                          <Icon name="trash" size={16} color={colors.textDim} />
                        </IconButton>
                      }
                    />
                  ))}
                </View>
              </>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  inner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', gap: space.lg },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  cardText: { flex: 1, color: colors.textDim, fontSize: 13, fontWeight: '600' },
  meta: { color: colors.textMuted, fontSize: 13 },
});
