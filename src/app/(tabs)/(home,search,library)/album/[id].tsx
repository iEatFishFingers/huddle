import { useLocalSearchParams } from 'expo-router';
import { AlbumScreen } from '../../../../components/screens/AlbumScreen';

export default function AlbumRoute() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  return <AlbumScreen id={id} name={name} />;
}
