import { View } from 'react-native';
import { downloadsSupported, library, useLibrary } from '../../library/store';
import type { Song } from '../../library/subsonic';
import { Icon } from '../../ui/Icon';
import { colors, HIT } from '../../ui/theme';
import { toast } from '../../ui/toast';
import { IconButton } from '../Button';
import { songCountLabel } from './media';

/** Download every song of a collection; shows a tick once all are on the phone. Hidden on web. */
export function DownloadAllButton({ songs }: { songs: Song[] }) {
  const downloaded = useLibrary((s) => s.songs);
  const downloads = useLibrary((s) => s.downloads);
  if (!downloadsSupported || songs.length === 0) return null;

  const missing = songs.filter((s) => !downloaded.some((d) => d.id === s.id));
  if (missing.length === 0) {
    return (
      <View accessible accessibilityLabel="All songs downloaded" style={{ width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="check" size={22} color={colors.accent} />
      </View>
    );
  }
  const busy = missing.every((s) => downloads[s.id] && downloads[s.id].status !== 'error');
  return (
    <IconButton
      label={busy ? 'Downloading' : `Download ${songCountLabel(missing.length)}`}
      disabled={busy}
      onPress={() => {
        library.download(missing);
        toast.show(`Downloading ${songCountLabel(missing.length)}`);
      }}
    >
      <Icon name="download" size={24} color={busy ? colors.accent : colors.textDim} />
    </IconButton>
  );
}
