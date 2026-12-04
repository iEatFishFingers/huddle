import { View } from 'react-native';
import { LISTEN_TOGETHER_UNAVAILABLE } from '../../together/support';
import { colors } from '../../ui/theme';
import { Button } from '../Button';
import { ScreenHeader } from '../library/ScreenHeader';
import { EmptyState } from '../StateView';

/** Shown instead of the session home where Bluetooth / TCP modules are missing (Expo Go, web). */
export function TogetherGate({ onBack }: { onBack: () => void }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title="Listen together" onBack={onBack} />
      <EmptyState icon="people" title="Listen together" text={LISTEN_TOGETHER_UNAVAILABLE} action={<Button label="Back" variant="secondary" onPress={onBack} />} />
    </View>
  );
}
