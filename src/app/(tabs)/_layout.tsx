import { Tabs } from 'expo-router';
import { ConnectScreen } from '../../components/screens/ConnectScreen';
import { TabBar } from '../../components/TabBar';
import { useLibrary } from '../../library/store';
import { colors } from '../../ui/theme';

export default function TabsLayout() {
  const server = useLibrary((s) => s.server);
  if (!server) return <ConnectScreen />;
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="(home)" options={{ title: 'Home' }} />
      <Tabs.Screen name="(search)" options={{ title: 'Search' }} />
      <Tabs.Screen name="(library)" options={{ title: 'Your Library' }} />
    </Tabs>
  );
}
