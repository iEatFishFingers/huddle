import { useLocalSearchParams } from 'expo-router';
import { MissingScreen } from '../components/sync/MissingScreen';

export default function SpotifyMissingRoute() {
  const { id, import: fromImport } = useLocalSearchParams<{ id?: string; import?: string }>();
  return <MissingScreen playlistId={id} fromImport={fromImport === '1'} />;
}
