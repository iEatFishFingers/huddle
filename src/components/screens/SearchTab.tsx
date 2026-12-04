import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { library } from '../../library/store';
import { Icon } from '../../ui/Icon';
import { useDebounced } from '../../ui/useDebounced';
import { colors, font, space } from '../../ui/theme';
import { IconButton } from '../Button';
import { useRemote } from '../library/useRemote';
import { LoadingState, RemoteState } from '../StateView';
import { TextField } from '../TextField';
import { Column } from './Column';
import { Genres } from './search/Genres';
import { SearchResults } from './search/SearchResults';
import { useSearch } from './search/useSearch';

export function SearchTab() {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const q = useDebounced(text.trim(), 300);
  // Clearing the box shows Browse all at once; typing waits for the debounce before searching.
  const active = text.trim() !== '' ? q : '';
  const { data, error, loading, retry } = useSearch(active);
  const playlists = useRemote(active ? 'playlists' : null, () => library.client()!.playlists());

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.content, { paddingTop: insets.top + space.md }]}
      >
        <Column wide>
          <View style={styles.padded}>
            <Text accessibilityRole="header" style={font.title}>
              Search
            </Text>
            <View>
              <TextField
                value={text}
                onChangeText={setText}
                placeholder="Songs, artists, albums, playlists"
                accessibilityLabel="Search"
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
                style={styles.input}
              />
              {text !== '' && (
                <IconButton label="Clear search" onPress={() => setText('')} style={styles.clear}>
                  <Icon name="close" size={18} color={colors.textDim} />
                </IconButton>
              )}
            </View>
          </View>
          {active === '' ? (
            <View style={styles.padded}>
              <Genres />
            </View>
          ) : error ? (
            <View style={styles.padded}>
              <RemoteState error={error} loading={false} onRetry={retry} />
            </View>
          ) : data && !loading ? (
            <SearchResults query={active} data={data} playlists={playlists.data ?? []} />
          ) : (
            <LoadingState />
          )}
        </Column>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: space.xl },
  padded: { paddingHorizontal: space.lg, gap: space.md, marginBottom: space.lg },
  input: { paddingRight: 52 },
  clear: { position: 'absolute', right: 2, top: 4 },
});
