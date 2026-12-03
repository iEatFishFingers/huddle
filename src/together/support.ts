// "Listen together" needs native modules (Bluetooth LE, TCP sockets) that Expo Go doesn't ship,
// and none of it exists on web. Check before importing anything that touches them.
import { requireOptionalNativeModule } from 'expo';
import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';

export const LISTEN_TOGETHER_UNAVAILABLE =
  Platform.OS === 'web'
    ? 'Listen together needs the Huddle app on your phone. Everything else works here in the browser.'
    : 'Listen together needs the Huddle development build. Everything else works here in Expo Go.';

let cached: boolean | undefined;

export function listenTogetherAvailable(): boolean {
  if (cached === undefined) {
    cached =
      Platform.OS !== 'web' &&
      requireOptionalNativeModule('ExpoBleKit') !== null &&
      (NativeModules.TcpSockets != null || TurboModuleRegistry.get('TcpSockets') != null);
  }
  return cached;
}
