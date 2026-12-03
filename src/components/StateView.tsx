import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '../ui/Icon';
import { colors, space } from '../ui/theme';
import { Banner } from './Banner';
import { Button } from './Button';

export function LoadingState() {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.accent} accessibilityLabel="Loading" />
    </View>
  );
}

export function EmptyState({ icon, title, text, action }: { icon?: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={styles.center}>
      {icon && <Icon name={icon} size={36} color={colors.textMuted} />}
      <Text style={styles.title}>{title}</Text>
      {!!text && <Text style={styles.text}>{text}</Text>}
      {action}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.section}>
      <Banner text={message} tone="warn" />
      <Button label="Try again" variant="secondary" onPress={onRetry} />
    </View>
  );
}

/** Inline loading spinner or error with retry; renders nothing when all is well. */
export function RemoteState({ error, loading, onRetry }: { error?: string; loading: boolean; onRetry: () => void }) {
  if (loading) return <ActivityIndicator color={colors.accent} accessibilityLabel="Loading" style={{ marginVertical: space.lg }} />;
  if (!error) return null;
  return <ErrorState message={error} onRetry={onRetry} />;
}

const styles = StyleSheet.create({
  section: { gap: space.md },
  center: { alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingVertical: space.xxl, paddingHorizontal: space.lg },
  title: { color: colors.text, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  text: { color: colors.textMuted, fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
