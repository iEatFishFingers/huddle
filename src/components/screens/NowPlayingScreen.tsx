import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { QueueContext } from '../../player/queue';
import { player, useCurrentSong, usePlayer } from '../../player/store';
import { Icon } from '../../ui/Icon';
import { goBack, useGoTo } from '../../ui/navigation';
import { colors, MAX_CONTENT_WIDTH, space } from '../../ui/theme';
import { trackMenu } from '../../ui/trackMenu';
import { Button, IconButton } from '../Button';
import { Cover } from '../library/Cover';
import { HeartButton } from '../music/HeartButton';
import { songCover } from '../music/media';
import { PlayButton } from '../music/PlayButton';
import { SeekBar } from '../SeekBar';
import { EmptyState } from '../StateView';

const MAX_ART = 420;

function contextLabel(c: QueueContext | null): string {
  if (!c) return 'Now playing';
  return c.kind === 'mix' || c.kind === 'liked' ? `Playing from ${c.name}` : `Playing from ${c.kind} ${c.name}`;
}

/** Re-renders on every position tick, so it lives apart from the rest of the screen. */
function PlayerSeekBar() {
  const positionMs = usePlayer((s) => s.positionMs);
  const durationMs = usePlayer((s) => s.durationMs);
  return <SeekBar positionMs={positionMs} durationMs={durationMs} onSeek={player.seek} />;
}

function Transport() {
  const playing = usePlayer((s) => s.playing);
  const buffering = usePlayer((s) => s.buffering);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  return (
    <View style={styles.transport}>
      <IconButton label={shuffle ? 'Shuffle on' : 'Shuffle off'} onPress={player.toggleShuffle}>
        <Icon name="shuffle" size={24} color={shuffle ? colors.accent : colors.textDim} />
      </IconButton>
      <IconButton label="Previous" onPress={player.previous} size={52}>
        <Icon name="previous" size={28} />
      </IconButton>
      <View style={buffering && styles.buffering}>
        <PlayButton playing={playing} label={playing ? 'Pause' : 'Play'} onPress={player.toggle} size={68} />
        {buffering && <ActivityIndicator color={colors.onAccent} style={StyleSheet.absoluteFill} accessibilityLabel="Buffering" />}
      </View>
      <IconButton label="Next" onPress={player.next} size={52}>
        <Icon name="next" size={28} />
      </IconButton>
      <IconButton label={repeat === 'off' ? 'Repeat off' : repeat === 'all' ? 'Repeat all' : 'Repeat one'} onPress={player.cycleRepeat}>
        <Icon name={repeat === 'one' ? 'repeat-one' : 'repeat'} size={24} color={repeat === 'off' ? colors.textDim : colors.accent} />
      </IconButton>
    </View>
  );
}

export function NowPlayingScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const goTo = useGoTo();
  const song = useCurrentSong();
  const context = usePlayer((s) => s.context);
  const art = Math.max(160, Math.min(MAX_ART, width - space.xl * 2, height * 0.4));

  const close = (
    <IconButton label="Close player" onPress={goBack}>
      <Icon name="chevron-down" size={26} />
    </IconButton>
  );

  if (!song) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
        <View style={styles.top}>{close}</View>
        <EmptyState icon="musical-notes" title="Nothing playing" text="Pick something to listen to and it shows up here." action={<Button label="Close" variant="secondary" onPress={goBack} />} />
      </View>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + space.lg }]}>
      <View style={styles.inner}>
        <View style={styles.top}>
          {close}
          <Text style={styles.context} numberOfLines={1}>
            {contextLabel(context)}
          </Text>
          <IconButton label={`More options for ${song.title}`} onPress={() => trackMenu.open({ song })}>
            <Icon name="more" size={22} />
          </IconButton>
        </View>

        <View style={styles.artWrap}>
          <View style={styles.art}>
            <Cover uri={songCover(song, 800)} label={song.title} size={art} />
          </View>
        </View>

        <View style={styles.titleRow}>
          <View style={styles.titles}>
            <Text style={styles.title} numberOfLines={2}>
              {song.title}
            </Text>
            {!!song.artist && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={song.artistId ? `Go to artist ${song.artist}` : song.artist}
                disabled={!song.artistId}
                onPress={() => song.artistId && goTo({ pathname: '/artist/[id]', params: { id: song.artistId, name: song.artist ?? '' } })}
                style={styles.artistPress}
              >
                <Text style={styles.artist} numberOfLines={1}>
                  {song.artist}
                </Text>
              </Pressable>
            )}
            {!!song.album && song.albumId && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Go to album ${song.album}`}
                onPress={() => goTo({ pathname: '/album/[id]', params: { id: song.albumId!, name: song.album ?? '' } })}
                style={styles.artistPress}
              >
                <Text style={styles.album} numberOfLines={1}>
                  {song.album}
                </Text>
              </Pressable>
            )}
          </View>
          <HeartButton kind="song" item={song} size={26} />
        </View>

        <PlayerSeekBar />
        <Transport />

        <View style={styles.bottom}>
          <Button label="Listen together" variant="secondary" icon={<Icon name="people" size={18} />} onPress={() => router.push('/together')} />
          <IconButton label="Queue" onPress={() => router.push('/queue')}>
            <Icon name="queue" size={24} />
          </IconButton>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space.lg },
  inner: { flex: 1, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  context: { flex: 1, textAlign: 'center', color: colors.textDim, fontSize: 13, fontWeight: '700' },
  artWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 0 },
  art: {
    borderRadius: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  titles: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  artistPress: { minHeight: 28, justifyContent: 'center', alignSelf: 'flex-start' },
  artist: { color: colors.textDim, fontSize: 16, fontWeight: '600' },
  album: { color: colors.textMuted, fontSize: 13 },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.sm },
  buffering: { opacity: 0.7 },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.lg },
});
