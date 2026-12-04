import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../../ui/Icon';
import { goBack } from '../../ui/navigation';
import { colors, HIT, space } from '../../ui/theme';
import { IconButton } from '../Button';
import { ScreenHeader } from '../library/ScreenHeader';
import { RemoteState } from '../StateView';

/** Room under the content for the mini player and tab bar. */
const CHROME_CLEARANCE = 150;

type Props = {
  /** Shown in a plain header until `ready`. */
  title: string;
  ready: boolean;
  loading: boolean;
  error?: string;
  onRetry: () => void;
  children: ReactNode;
};

/** Scaffold for album / artist / playlist / liked pages: loading and error first, then the scrolling page with a floating back button. */
export function CollectionPage({ title, ready, loading, error, onRetry, children }: Props) {
  const insets = useSafeAreaInsets();
  if (!ready) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title={title} onBack={goBack} />
        <RemoteState error={error} loading={loading} onRetry={onRetry} />
      </View>
    );
  }
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + HIT, paddingBottom: insets.bottom + CHROME_CLEARANCE }}>
        {children}
      </ScrollView>
      <View style={[styles.back, { top: insets.top }]}>
        <IconButton label="Back" onPress={goBack} style={styles.backButton}>
          <Icon name="chevron-left" size={22} />
        </IconButton>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  back: { position: 'absolute', left: space.md },
  backButton: { backgroundColor: 'rgba(0,0,0,0.4)' },
});
