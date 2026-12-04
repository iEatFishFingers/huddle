import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { parseCallbackUrl, relativeTime } from '../../sync/client';
import { isPendingFresh, linkPlan, syncStore, useSyncStore } from '../../sync/store';
import { confirmAction } from '../../ui/confirm';
import { colors, space } from '../../ui/theme';
import { Banner } from '../Banner';
import { Button } from '../Button';
import { TextField } from '../TextField';
import { syncStyles } from './styles';

/** The button that sends the user to Spotify, and, where the browser can't come back by itself, the paste box. */
function LinkBlock({ label }: { label: string }) {
  const config = useSyncStore((s) => s.config);
  const pending = useSyncStore((s) => s.pending);
  const busy = useSyncStore((s) => s.linkBusy);
  const error = useSyncStore((s) => s.linkError);
  const [pasted, setPasted] = useState('');

  if (!config) return null;
  if (!config.spotifyClientId) {
    return <Banner text="Spotify isn't set up on the sync server yet. Ask whoever runs it to add the Spotify details." />;
  }
  const plan = linkPlan(config);
  const onLocalhost = Platform.OS === 'web' && window.location.hostname === 'localhost';
  const waiting = !!pending?.paste && isPendingFresh(pending);

  return (
    <>
      {plan?.mode === 'paste' && (
        <Text style={syncStyles.hint}>
          After you agree on Spotify, your browser will land on a page that won&apos;t load. That&apos;s expected: copy the whole
          address from the address bar and paste it back here.
          {onLocalhost ? ' (Opening Huddle at http://127.0.0.1:8081 instead skips this step.)' : ''}
        </Text>
      )}
      {!!error && <Banner text={error} tone="warn" />}
      {waiting ? (
        <>
          <TextField
            label="Address from your browser"
            value={pasted}
            onChangeText={setPasted}
            placeholder="http://127.0.0.1:8081/spotify-callback?code=…"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
          />
          <View style={styles.buttons}>
            <Button label="Finish linking" onPress={() => syncStore.finishLink(parseCallbackUrl(pasted))} busy={busy} disabled={!pasted.trim()} />
            <Button label="Start again" variant="ghost" onPress={() => syncStore.startLink()} disabled={busy} />
            <Button label="Cancel" variant="ghost" onPress={() => syncStore.cancelLink()} disabled={busy} />
          </View>
        </>
      ) : (
        <Button label={label} onPress={() => syncStore.startLink()} busy={busy} />
      )}
    </>
  );
}

/** Spotify account: link, sync now, unlink. */
export function AccountCard() {
  const me = useSyncStore((s) => s.me);
  if (!me) return null;
  const { spotify } = me;

  if (!spotify) {
    return (
      <View style={syncStyles.card}>
        <Text style={syncStyles.hint}>
          Pick Spotify playlists to copy into your Huddle library. Songs you don&apos;t have yet are listed so you know what to get.
        </Text>
        <LinkBlock label="Link Spotify" />
      </View>
    );
  }
  const unlink = () =>
    confirmAction('Unlink Spotify?', 'Your playlists stay in Huddle; they just stop updating.', 'Unlink', () => syncStore.unlink());

  return (
    <View style={syncStyles.card}>
      <Text style={syncStyles.hint}>
        Linked as <Text style={syncStyles.strong}>{spotify.displayName}</Text>
      </Text>
      {spotify.ok ? (
        <>
          <Text style={styles.sub}>{me.lastSyncAt ? `Last synced ${relativeTime(me.lastSyncAt)}` : 'Not synced yet'}</Text>
          <View style={styles.buttons}>
            <Button label={me.syncing ? 'Syncing…' : 'Sync now'} onPress={() => syncStore.syncNow()} busy={me.syncing} />
            <Button label="Unlink" variant="danger" onPress={unlink} />
          </View>
        </>
      ) : (
        <>
          <Banner text="Spotify stopped letting Huddle in, so your playlists can't update. Link again to carry on." tone="warn" />
          <LinkBlock label="Link again" />
          <Button label="Unlink" variant="danger" onPress={unlink} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sub: { color: colors.textMuted, fontSize: 13 },
});
