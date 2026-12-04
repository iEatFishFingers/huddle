import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLikedSongs } from '../../library/likes';
import { downloadsSupported } from '../../library/store';
import { Icon } from '../../ui/Icon';
import { toast } from '../../ui/toast';
import { colors, font, radius, space } from '../../ui/theme';
import { Button, IconButton } from '../Button';
import { Tabs } from '../library/Tabs';
import { EmptyState, RemoteState } from '../StateView';
import { songCountLabel } from '../music/media';
import { Column } from './Column';
import { CollectionRow } from './library/CollectionRow';
import { CreatePlaylistSheet } from './library/CreatePlaylistSheet';
import { ALBUM_PAGE, type LibrarySort, type LibraryTab, useLibraryRows } from './library/useLibraryRows';
import { openLiked, openPlaylist } from './nav';

const TABS: { key: LibraryTab; label: string }[] = [
  { key: 'playlists', label: 'Playlists' },
  { key: 'albums', label: 'Albums' },
  { key: 'artists', label: 'Artists' },
  ...(downloadsSupported ? [{ key: 'downloaded' as const, label: 'Downloaded' }] : []),
];

const EMPTY: Record<LibraryTab, { title: string; text: string }> = {
  playlists: { title: 'No playlists yet', text: 'Tap + to make your first one.' },
  albums: { title: 'No albums on this server', text: 'Add music in Navidrome and it shows up here.' },
  artists: { title: 'No artists on this server', text: 'Add music in Navidrome and it shows up here.' },
  downloaded: { title: 'Nothing downloaded', text: 'Download songs from an album or playlist to play them offline.' },
};

function LikedRow() {
  const { songs } = useLikedSongs();
  return (
    <CollectionRow
      title="Liked Songs"
      subtitle={songCountLabel(songs.length)}
      onPress={openLiked}
      leading={
        <View style={styles.liked}>
          <Icon name="heart" size={24} color={colors.text} />
        </View>
      }
    />
  );
}

export function YourLibraryTab() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<LibraryTab>('playlists');
  const [sort, setSort] = useState<LibrarySort>('recent');
  const [albumCount, setAlbumCount] = useState(ALBUM_PAGE);
  const [creating, setCreating] = useState(false);
  const { rows, error, loading, reload, empty, hasMoreAlbums, reloadPlaylists } = useLibraryRows(tab, sort, albumCount);

  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" style={font.title}>
          Your Library
        </Text>
        <IconButton label="Create playlist" onPress={() => setCreating(true)}>
          <Icon name="plus" size={26} />
        </IconButton>
      </View>
      <Tabs<LibraryTab>
        tabs={TABS}
        value={tab}
        onChange={(t) => {
          setTab(t);
          setAlbumCount(ALBUM_PAGE);
        }}
      />
      {tab !== 'artists' && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Sort: ${sort === 'recent' ? 'Recent' : 'Alphabetical'}. Tap to change`}
          onPress={() => {
            setSort((s) => (s === 'recent' ? 'alpha' : 'recent'));
            setAlbumCount(ALBUM_PAGE);
          }}
          style={styles.sort}
        >
          <Icon name="arrow-down" size={14} color={colors.textDim} />
          <Text style={styles.sortText}>{sort === 'recent' ? 'Recent' : 'Alphabetical'}</Text>
        </Pressable>
      )}
      {tab === 'playlists' && <LikedRow />}
    </View>
  );

  const footer = (
    <View style={styles.footer}>
      <RemoteState error={error} loading={loading && rows.length === 0} onRetry={reload} />
      {empty && !loading && <EmptyState icon="musical-notes" title={EMPTY[tab].title} text={EMPTY[tab].text} />}
      {hasMoreAlbums && <Button label="Show more" variant="secondary" busy={loading} onPress={() => setAlbumCount((c) => c + ALBUM_PAGE)} />}
    </View>
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.md }]}>
      <FlatList
        data={rows}
        renderItem={({ item }) => <Column>{item}</Column>}
        keyExtractor={(item) => String(item.key)}
        ListHeaderComponent={<Column>{header}</Column>}
        ListFooterComponent={<Column>{footer}</Column>}
        contentContainerStyle={styles.list}
      />
      <CreatePlaylistSheet
        visible={creating}
        onClose={() => setCreating(false)}
        onCreated={(p) => {
          setCreating(false);
          setTab('playlists');
          reloadPlaylists();
          toast.show(`Created “${p.name}”`);
          openPlaylist(p.id, p.name);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: space.lg, paddingBottom: space.xl },
  header: { gap: space.md, paddingBottom: space.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sort: { alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.xs },
  sortText: { color: colors.textDim, fontSize: 13, fontWeight: '600' },
  liked: {
    width: 56,
    height: 56,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4b2fd8',
    backgroundImage: 'linear-gradient(135deg, #4b2fd8, #a9b8f0)',
  },
  footer: { gap: space.md, paddingTop: space.sm },
});
