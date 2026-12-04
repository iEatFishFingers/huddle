import { likes, useIsLiked } from '../../library/likes';
import type { Album, Artist, Song } from '../../library/subsonic';
import { Icon } from '../../ui/Icon';
import { colors } from '../../ui/theme';
import { IconButton } from '../Button';

type Props =
  | { kind: 'song'; item: Song; size?: number }
  | { kind: 'album'; item: Album; size?: number }
  | { kind: 'artist'; item: Artist; size?: number };

/** Like / unlike toggle (optimistic; see likes.ts). */
export function HeartButton({ kind, item, size = 22 }: Props) {
  const liked = useIsLiked(kind, item.id);
  const name = 'title' in item ? item.title : item.name;
  return (
    <IconButton label={liked ? `Remove ${name} from Liked` : `Like ${name}`} onPress={() => likes.toggle(kind, item)}>
      <Icon name={liked ? 'heart' : 'heart-outline'} size={size} color={liked ? colors.accent : colors.textDim} />
    </IconButton>
  );
}
