import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type { SpotifyPlaylist } from '../../sync/api';
import { statusLine, UNSYNCABLE_TEXT } from '../../sync/client';
import { colors, HIT, radius, space } from '../../ui/theme';
import { Cover } from '../library/Cover';

type Props = {
  playlist: SpotifyPlaylist;
  onToggle: (follow: boolean) => void;
  /** Open the list of songs that aren't in the library yet. */
  onShowMissing: () => void;
};

export function PlaylistRow({ playlist: p, onToggle, onShowMissing }: Props) {
  const missing = p.status.state === 'ok' ? p.status.total - p.status.matched : 0;
  const showMissing = p.followed && missing > 0;
  const body = (
    <>
      <Cover uri={p.imageUrl} label={p.name} size={48} />
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {p.name}
        </Text>
        {p.syncable ? (
          <Text style={[styles.status, p.status.state === 'error' && styles.statusError]}>{statusLine(p)}</Text>
        ) : (
          <Text style={styles.status}>{UNSYNCABLE_TEXT}</Text>
        )}
        {showMissing && <Text style={styles.more}>{missing === 1 ? 'See the 1 missing song' : `See the ${missing} missing songs`}</Text>}
      </View>
    </>
  );
  return (
    <View style={styles.row}>
      {showMissing ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${p.name}, ${statusLine(p)}. Show missing songs`}
          onPress={onShowMissing}
          style={({ pressed }) => [styles.main, pressed && styles.pressed]}
        >
          {body}
        </Pressable>
      ) : (
        <View accessible accessibilityLabel={`${p.name}, ${p.syncable ? statusLine(p) : UNSYNCABLE_TEXT}`} style={styles.main}>
          {body}
        </View>
      )}
      {p.syncable && (
        <Switch
          accessibilityLabel={`Sync ${p.name}`}
          value={p.followed}
          onValueChange={onToggle}
          trackColor={{ false: colors.track, true: colors.accent }}
          thumbColor={colors.text}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingRight: space.sm },
  main: {
    flex: 1,
    minWidth: 0,
    minHeight: HIT + 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.sm,
    borderRadius: radius.md,
  },
  pressed: { backgroundColor: colors.surfacePressed },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: colors.text, fontSize: 15, fontWeight: '600' },
  status: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  statusError: { color: colors.warnText },
  more: { color: colors.accent, fontSize: 13, fontWeight: '600' },
});
