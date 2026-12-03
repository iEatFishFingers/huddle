import { View } from 'react-native';
import type { Song } from '../../library/subsonic';
import { formatTime } from '../../ui/theme';
import { trackMenu } from '../../ui/trackMenu';
import { player, useCurrentSong } from '../../player/store';
import type { QueueContext } from '../../player/queue';
import { songCover } from './media';
import { TrackRow } from './TrackRow';

type Props = {
  songs: Song[];
  context: QueueContext;
  /** Album pages: show track numbers instead of covers. */
  numbered?: boolean;
  /** Set for the user's playlists: adds "Remove from this playlist" to each row's menu. */
  playlist?: { id: string; onRemoved: () => void };
};

/** Songs as rows: tap plays the list from there, the current song is green, "⋯" opens the track menu. */
export function TrackList({ songs, context, numbered, playlist }: Props) {
  const currentId = useCurrentSong()?.id;
  return (
    <View>
      {songs.map((s, i) => (
        <TrackRow
          key={`${i}-${s.id}`}
          title={s.title}
          subtitle={[numbered ? undefined : s.artist, s.duration ? formatTime(s.duration * 1000) : undefined].filter(Boolean).join(' · ')}
          coverUri={numbered ? undefined : songCover(s, 120)}
          leading={numbered ? s.track ?? i + 1 : undefined}
          active={s.id === currentId}
          onPress={() => player.playList(songs, i, context)}
          onMore={() => trackMenu.open({ song: s, playlist: playlist && { ...playlist, index: i } })}
        />
      ))}
    </View>
  );
}
