// The "⋯" sheet for a song. Mounted once in the root layout; rows call trackMenu.open().
import { useState } from 'react';
import { downloadsSupported, library, useLibrary } from '../../library/store';
import { likes, useIsLiked } from '../../library/likes';
import { player } from '../../player/store';
import { confirmAction } from '../../ui/confirm';
import { useGoTo } from '../../ui/navigation';
import { toast } from '../../ui/toast';
import { type TrackMenuTarget, trackMenu, useTrackMenu } from '../../ui/trackMenu';
import { BottomSheet, SheetItem } from '../BottomSheet';
import { songCover } from '../music/media';
import { AddToPlaylistSheet } from './AddToPlaylistSheet';

/** Let the sheet's Modal finish dismissing before navigating (iOS drops a push made mid-dismiss). */
const AFTER_CLOSE_MS = 300;

export function TrackMenuHost() {
  const target = useTrackMenu();
  // Keep showing the last song while the sheet slides out.
  const [shown, setShown] = useState<TrackMenuTarget | null>(null);
  const [adding, setAdding] = useState(false);
  if (target && target !== shown) {
    setShown(target);
    setAdding(false);
  }
  const song = shown?.song;
  const liked = useIsLiked('song', song?.id ?? '');
  const downloaded = useLibrary((s) => !!song && s.songs.some((x) => x.id === song.id));
  const goTo = useGoTo();

  return (
    <BottomSheet
      visible={!!target}
      onClose={trackMenu.close}
      header={song && { title: song.title, subtitle: song.artist, coverUri: songCover(song, 120) }}
    >
      {shown && song && (
        adding ? (
          <AddToPlaylistSheet song={song} onDone={trackMenu.close} />
        ) : (
          <>
            <SheetItem icon="arrow-up" label="Play next" onPress={() => run(() => player.playNext(song))} />
            <SheetItem
              icon="queue"
              label="Add to queue"
              onPress={() =>
                run(() => {
                  player.addToQueue(song);
                  toast.show('Added to queue');
                })
              }
            />
            <SheetItem icon="add-to-playlist" label="Add to playlist" onPress={() => setAdding(true)} />
            <SheetItem
              icon={liked ? 'heart' : 'heart-outline'}
              label={liked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
              onPress={() => run(() => likes.toggle('song', song))}
            />
            {song.albumId && (
              <SheetItem
                icon="musical-notes"
                label="Go to album"
                onPress={() => navigate(() => goTo({ pathname: '/album/[id]', params: { id: song.albumId!, name: song.album ?? '' } }))}
              />
            )}
            {song.artistId && (
              <SheetItem
                icon="person"
                label="Go to artist"
                onPress={() => navigate(() => goTo({ pathname: '/artist/[id]', params: { id: song.artistId!, name: song.artist ?? '' } }))}
              />
            )}
            {downloadsSupported &&
              (downloaded ? (
                <SheetItem
                  icon="trash"
                  label="Remove download"
                  onPress={() => run(() => confirmAction('Remove from this phone?', song.title, 'Remove', () => library.remove(song.id)))}
                />
              ) : (
                <SheetItem
                  icon="download"
                  label="Download"
                  onPress={() =>
                    run(() => {
                      library.download([song]);
                      toast.show('Downloading');
                    })
                  }
                />
              ))}
            {shown.playlist && (
              <SheetItem icon="close" label="Remove from this playlist" destructive onPress={() => removeFromPlaylist(shown)} />
            )}
          </>
        )
      )}
    </BottomSheet>
  );
}

function run(action: () => void) {
  trackMenu.close();
  action();
}

function navigate(action: () => void) {
  trackMenu.close();
  setTimeout(action, AFTER_CLOSE_MS);
}

function removeFromPlaylist({ song, playlist }: TrackMenuTarget) {
  trackMenu.close();
  const client = library.client();
  if (!playlist || !client) return;
  client.updatePlaylist(playlist.id, { songIndexesToRemove: [playlist.index] }).then(
    () => {
      toast.show(`Removed “${song.title}”`);
      playlist.onRemoved();
    },
    (e) => toast.show(`Couldn't remove the song. ${e instanceof Error ? e.message : String(e)}`),
  );
}
