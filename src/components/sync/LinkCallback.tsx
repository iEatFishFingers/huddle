import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { parseCallbackParams } from '../../sync/client';
import { syncStore } from '../../sync/store';
import { colors, space } from '../../ui/theme';
import { LoadingState } from '../StateView';

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Where Spotify sends the browser back to: finishes linking, then shows the Spotify sync screen. */
export function LinkCallback() {
  const params = useLocalSearchParams<{ code?: string; state?: string; error?: string }>();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void syncStore.finishLink(parseCallbackParams((k) => first(params[k as keyof typeof params]))).then(() => router.dismissTo('/spotify-sync'));
  }, [params]);

  return (
    <View style={styles.screen}>
      <LoadingState />
      <Text style={styles.text}>Finishing linking your Spotify…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: space.lg },
  text: { color: colors.textDim, fontSize: 14, textAlign: 'center' },
});
