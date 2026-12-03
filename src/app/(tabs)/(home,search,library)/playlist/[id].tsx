import { useLocalSearchParams } from 'expo-router';
import { PlaylistScreen } from '../../../../components/screens/PlaylistScreen';

export default function PlaylistRoute() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  return <PlaylistScreen id={id} name={name} />;
}
