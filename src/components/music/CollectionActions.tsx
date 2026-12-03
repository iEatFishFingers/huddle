import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { Song } from '../../library/subsonic';
import { Icon } from '../../ui/Icon';
import { colors } from '../../ui/theme';
import type { QueueContext } from '../../player/queue';
import { player, usePlayer } from '../../player/store';
import { IconButton } from '../Button';
import { DownloadAllButton } from './DownloadAllButton';
import { PlayButton } from './PlayButton';

type Props = {
  songs: Song[];
  context: QueueContext;
  /** Heart / more buttons placed between shuffle and download. */
  children?: ReactNode;
  /** Hide download-all (e.g. artist pages, whose songs are only the popular few). */
  noDownload?: boolean;
};

/** Play / shuffle for a collection. Play toggles pause when this collection is what's playing. */
export function CollectionActions({ songs, context, children, noDownload }: Props) {
  const isContext = usePlayer((s) => s.context?.kind === context.kind && s.context?.id === context.id);
  const playing = usePlayer((s) => s.playing);
  const shuffle = usePlayer((s) => s.shuffle);
  const active = isContext && playing;
  const empty = songs.length === 0;

  return (
    <>
      <IconButton label="Shuffle play" disabled={empty} onPress={() => player.playList(songs, 0, context, { shuffle: true })}>
        <Icon name="shuffle" size={24} color={isContext && shuffle ? colors.accent : colors.textDim} />
      </IconButton>
      {children}
      {!noDownload && <DownloadAllButton songs={songs} />}
      <View style={{ flex: 1 }} />
      {!empty && (
        <PlayButton
          playing={active}
          label={active ? 'Pause' : 'Play'}
          onPress={() => (isContext ? player.toggle() : player.playList(songs, 0, context))}
        />
      )}
    </>
  );
}
