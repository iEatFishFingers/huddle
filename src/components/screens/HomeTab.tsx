import { router } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { likes } from '../../library/likes';
import { downloadsSupported, useLibrary } from '../../library/store';
import { Icon } from '../../ui/Icon';
import { colors, font, radius, space } from '../../ui/theme';
import { Banner } from '../Banner';
import { Button, IconButton } from '../Button';
import { EmptyState } from '../StateView';
import { Column } from './Column';
import { QuickPicks } from './home/QuickPicks';
import { Shelves } from './home/Shelves';
import { useHomeData } from './home/useHomeData';

function greeting(date = new Date()) {
  const h = date.getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function HomeTab() {
  const insets = useSafeAreaInsets();
  const hasDownloads = useLibrary((s) => s.songs.length > 0);
  const { data, error, loading, reload } = useHomeData();
  const refreshing = loading && !!data;
  const offline = !data && !!error;
  const isEmpty = !!data && ![data.recent, data.playlists, data.frequent, data.newest, data.random].some((l) => l.length);

  const refresh = () => {
    reload();
    likes.refresh().catch(() => {});
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + space.md }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
    >
      <Column wide>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.greeting}>
            {greeting()}
          </Text>
          <IconButton label="Settings" onPress={() => router.push('/settings')} style={styles.avatar}>
            <Icon name="person" size={20} />
          </IconButton>
        </View>
        {offline ? (
          <EmptyState
            icon="cloud-offline"
            title="Can't reach your music server"
            text={`${error}\nYou can still play anything you downloaded.`}
            action={
              <View style={styles.actions}>
                <Button label="Try again" onPress={reload} busy={loading} />
                {downloadsSupported && hasDownloads && <Button label="Downloads" variant="secondary" onPress={() => router.push('/downloads')} />}
              </View>
            }
          />
        ) : isEmpty ? (
          <EmptyState icon="musical-notes" title="Your server has no music yet" text="Add some songs in Navidrome, then pull down to refresh." />
        ) : (
          <View style={styles.sections}>
            {!!error && <Banner text={`Couldn't refresh. ${error}`} tone="warn" />}
            {data && (
              <View style={styles.picks}>
                <QuickPicks albums={data.recent} playlists={data.playlists} />
              </View>
            )}
            <TogetherCard />
            <Shelves data={data} />
          </View>
        )}
      </Column>
    </ScrollView>
  );
}

function TogetherCard() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Listen together. Play the same music in sync with people nearby."
      onPress={() => router.push('/together')}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <Icon name="people" size={24} color={colors.accent} />
      <View style={styles.cardText}>
        <Text style={styles.cardTitle}>Listen together</Text>
        <Text style={font.small}>Play the same music in sync with people nearby.</Text>
      </View>
      <Icon name="chevron-right" size={16} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: space.xl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingBottom: space.md },
  greeting: { ...font.title },
  avatar: { backgroundColor: colors.surfaceHigh },
  sections: { gap: space.xl },
  picks: { paddingHorizontal: space.lg },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  card: {
    marginHorizontal: space.lg,
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  cardPressed: { backgroundColor: colors.surfacePressed },
  cardText: { flex: 1 },
  cardTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
});
