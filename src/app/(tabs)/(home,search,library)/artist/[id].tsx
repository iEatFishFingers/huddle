import { useLocalSearchParams } from 'expo-router';
import { ArtistScreen } from '../../../../components/screens/ArtistScreen';

export default function ArtistRoute() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  return <ArtistScreen id={id} name={name} />;
}
