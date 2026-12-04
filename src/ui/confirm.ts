import { Alert, Platform } from 'react-native';

/** Ask before a destructive action: Alert on native, window.confirm on web. */
export function confirmAction(title: string, message: string | undefined, confirmLabel: string, onOk: () => void) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(message ? `${title}\n${message}` : title) ?? true) onOk();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: confirmLabel, style: 'destructive', onPress: onOk },
  ]);
}
