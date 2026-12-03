import { router } from 'expo-router';
import { HomeScreen } from '../components/HomeScreen';
import { TogetherGate } from '../components/screens/TogetherGate';
import { player } from '../player/store';
import { sessionStore } from '../session/store';
import { listenTogetherAvailable } from '../together/support';
import { goBack } from '../ui/navigation';
import { LoopbackTransport } from '../transport/LoopbackTransport';
import { WebSocketTransport } from '../transport/WebSocketTransport';

// LoopbackTransport only reaches react-native-tcp-socket through a dynamic import when a session
// starts, so importing it here is safe even where that native module is missing (Expo Go, web).
export default function TogetherRoute() {
  if (!listenTogetherAvailable()) return <TogetherGate onBack={goBack} />;
  return (
    <HomeScreen
      onBack={goBack}
      onHost={(sessionName) => {
        player.yieldToSession();
        sessionStore.start({ transport: new LoopbackTransport({ sessionName }), role: 'host', sessionName });
        // replace (not push): this screen unmounts, which stops the Bluetooth scan while in a session
        router.replace('/session');
      }}
      onJoin={(host, port, sessionName) => {
        player.yieldToSession();
        sessionStore.start({ transport: new WebSocketTransport(host, port), role: 'joiner', sessionName });
        router.replace('/session');
      }}
    />
  );
}
