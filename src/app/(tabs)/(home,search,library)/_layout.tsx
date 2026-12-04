import { Stack } from 'expo-router';
import { colors } from '../../../ui/theme';

// One stack per tab, so album/artist/playlist pages open inside the tab you are in.
export const unstable_settings = { anchor: 'index', search: { anchor: 'search' }, library: { anchor: 'your-library' } };

export default function SharedLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
