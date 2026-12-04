import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { library } from '../../../library/store';
import type { Playlist, SearchResult } from '../../../library/subsonic';
import { player, useCurrentSong } from '../../../player/store';
import { trackMenu } from '../../../ui/trackMenu';
import { colors, space } from '../../../ui/theme';
import { Button } from '../../Button';
import { MediaCard } from '../../music/MediaCard';
import { Shelf } from '../../music/Shelf';
import { TrackRow } from '../../music/TrackRow';
import { EmptyState } from '../../StateView';
import { coverUrl } from '../../music/media';
import { openAlbum, openArtist, openPlaylist } from '../nav';
import { pickTop, TopResultCard } from './TopResult';
import { usePlaylistCover } from '../../../sync/covers';

const SONGS_SHOWN = 6;

type Props = { query: string; data: SearchResult; playlists: Playlist[] };

export function SearchResults({ query, data, playlists }: Props) {
  const current = useCurrentSong();
  const playlistCover = usePlaylistCover();
  const [showAll, setShowAll] = useState(false);
  const matchingPlaylists = playlists.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));
  const context = { kind: 'search', name: `“${query}”` } as const;
  const playSong = (i: number) => player.playList(data.songs, i, context);
  const top = pickTop(query, data, playSong);
  if (!top && !matchingPlaylists.length) {
    return <EmptyState icon="search" title={`No results for “${query}”`} text="Check the spelling, or try something shorter." />;
  }
  const songs = showAll ? data.songs : data.songs.slice(0, SONGS_SHOWN);
  return (
    <View style={styles.gap}>
      {top && (
        <View style={styles.padded}>
          <Text accessibilityRole="header" style={styles.title}>
            Top result
          </Text>
          <TopResultCard top={top} />
        </View>
      )}
      {songs.length > 0 && (
        <View style={styles.padded}>
          <Text accessibilityRole="header" style={styles.title}>
            Songs
          </Text>
          {songs.map((s, i) => (
            <TrackRow
              key={s.id}
              title={s.title}
              subtitle={[s.artist, s.album].filter(Boolean).join(' · ')}
              coverUri={library.coverUri(s) ?? coverUrl(s.coverArt, 120)}
              active={current?.id === s.id}
              onPress={() => playSong(i)}
              onMore={() => trackMenu.open({ song: s })}
            />
          ))}
          {data.songs.length > SONGS_SHOWN && (
            <Button label={showAll ? 'Show fewer songs' : 'Show all songs'} variant="ghost" onPress={() => setShowAll((v) => !v)} />
          )}
        </View>
      )}
      <Shelf
        title="Artists"
        data={data.artists}
        keyExtractor={(a) => a.id}
        renderItem={(a) => <MediaCard round title={a.name} coverUri={coverUrl(a.coverArt)} onPress={() => openArtist(a.id, a.name)} />}
      />
      <Shelf
        title="Albums"
        data={data.albums}
        keyExtractor={(a) => a.id}
        renderItem={(a) => <MediaCard title={a.name} subtitle={a.artist} coverUri={coverUrl(a.coverArt)} onPress={() => openAlbum(a.id, a.name)} />}
      />
      <Shelf
        title="Playlists"
        data={matchingPlaylists}
        keyExtractor={(p) => p.id}
        renderItem={(p) => <MediaCard title={p.name} coverUri={playlistCover(p)} onPress={() => openPlaylist(p.id, p.name)} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.xl },
  padded: { paddingHorizontal: space.lg, gap: space.sm },
  title: { color: colors.text, fontSize: 20, fontWeight: '800' },
});
