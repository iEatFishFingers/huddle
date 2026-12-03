import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { SearchResult } from '../../../library/subsonic';
import { colors, radius, space } from '../../../ui/theme';
import { Cover } from '../../library/Cover';
import { coverUrl } from '../../music/media';
import { openAlbum, openArtist } from '../nav';

export type Top = { key: string; type: 'Artist' | 'Album' | 'Song'; title: string; subtitle?: string; coverArt?: string; open: () => void };

const score = (name: string, q: string) => {
  const n = name.toLowerCase();
  return n === q ? 3 : n.startsWith(q) ? 2 : n.includes(q) ? 1 : 0;
};

/** Best match across artists, albums and songs (ties go artist, album, song). `playSong` plays a song result. */
export function pickTop(q: string, r: SearchResult, playSong: (index: number) => void): Top | null {
  const query = q.toLowerCase();
  const candidates: (Top & { score: number })[] = [];
  const artist = r.artists[0];
  const album = r.albums[0];
  const song = r.songs[0];
  if (artist) candidates.push({ key: `artist:${artist.id}`, type: 'Artist', title: artist.name, coverArt: artist.coverArt, open: () => openArtist(artist.id, artist.name), score: score(artist.name, query) });
  if (album) candidates.push({ key: `album:${album.id}`, type: 'Album', title: album.name, subtitle: album.artist, coverArt: album.coverArt, open: () => openAlbum(album.id, album.name), score: score(album.name, query) });
  if (song) candidates.push({ key: `song:${song.id}`, type: 'Song', title: song.title, subtitle: song.artist, coverArt: song.coverArt, open: () => playSong(0), score: score(song.title, query) });
  return candidates.reduce<(Top & { score: number }) | null>((best, c) => (!best || c.score > best.score ? c : best), null);
}

export function TopResultCard({ top }: { top: Top }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Top result: ${top.title}, ${top.type}${top.subtitle ? ` by ${top.subtitle}` : ''}`}
      onPress={top.open}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={top.type === 'Artist' ? styles.round : undefined}>
        <Cover uri={coverUrl(top.coverArt, 240)} label={top.title} size={96} />
      </View>
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={2}>
          {top.title}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {top.type}
          {top.subtitle ? ` · ${top.subtitle}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.lg, borderRadius: radius.md, backgroundColor: colors.surface },
  pressed: { backgroundColor: colors.surfacePressed },
  round: { overflow: 'hidden', borderRadius: 48 },
  text: { flex: 1, minWidth: 0, gap: space.xs },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  sub: { color: colors.textDim, fontSize: 13, fontWeight: '600' },
});
