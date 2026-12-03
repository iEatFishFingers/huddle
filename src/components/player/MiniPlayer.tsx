import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { player, useCurrentSong, usePlayer } from '../../player/store';
import { Icon } from '../../ui/Icon';
import { colors, MAX_CONTENT_WIDTH, radius, space } from '../../ui/theme';
import { IconButton } from '../Button';
import { Cover } from '../library/Cover';
import { HeartButton } from '../music/HeartButton';
import { songCover } from '../music/media';

const HEIGHT = 56;
const MARGIN = space.xs;
/** Vertical space the mini player takes when visible (used to lift the toast above it). */
export const MINI_PLAYER_SPACE = HEIGHT + MARGIN * 2;

/** Thin progress line; its own component so the 500 ms position ticks don't re-render the whole card. */
function Progress() {
  const fraction = usePlayer((s) => (s.durationMs > 0 ? Math.min(1, s.positionMs / s.durationMs) : 0));
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${fraction * 100}%` }]} />
    </View>
  );
}

export function MiniPlayer() {
  const loaded = usePlayer((s) => s.index >= 0);
  return loaded ? <Card /> : null;
}

function Card() {
  const song = useCurrentSong();
  const playing = usePlayer((s) => s.playing);
  const buffering = usePlayer((s) => s.buffering);
  if (!song) return null;
  const artist = song.artist ?? 'Unknown artist';
  return (
    <View style={styles.outer}>
      <View style={styles.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Now playing: ${song.title} by ${artist}. Opens player`}
          onPress={() => router.push('/now-playing')}
          style={({ pressed }) => [styles.body, pressed && styles.pressed]}
        >
          <Cover uri={songCover(song, 120)} label={song.title} size={40} />
          <View style={styles.text}>
            <Text style={styles.title} numberOfLines={1}>
              {song.title}
            </Text>
            <Text style={styles.artist} numberOfLines={1}>
              {artist}
            </Text>
          </View>
        </Pressable>
        <HeartButton kind="song" item={song} />
        <IconButton label={playing ? 'Pause' : 'Play'} onPress={() => player.toggle()}>
          {buffering && playing ? <ActivityIndicator color={colors.text} /> : <Icon name={playing ? 'pause' : 'play'} size={24} />}
        </IconButton>
        <Progress />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { paddingHorizontal: space.sm, paddingTop: MARGIN, paddingBottom: MARGIN },
  card: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    height: HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    borderRadius: radius.md,
    backgroundColor: colors.surfaceHigh,
    paddingRight: space.xs,
  },
  body: { flex: 1, minWidth: 0, height: HEIGHT, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.sm },
  pressed: { backgroundColor: colors.surfacePressed },
  text: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 14, fontWeight: '700' },
  artist: { color: colors.textDim, fontSize: 12, marginTop: 1 },
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, backgroundColor: colors.track },
  fill: { height: 2, backgroundColor: colors.text },
});
