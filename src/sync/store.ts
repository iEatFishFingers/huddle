// State for Settings → Spotify sync: where the sync server is, who is linked, the playlists and their progress.
// Saved in spotify-sync.json: the address if the user changed it, and a Spotify link that's half done (the web
// flow leaves the page, and the phone may close the app, so it can't live only in memory).
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import { library } from '../library/store';
import { readJson, writeJson } from '../library/persist';
import { toast } from '../ui/toast';
import { LIKED_SONGS_ID, type ConfigResponse, type ImportResponse, type MeResponse, type SpotifyPlaylist } from './api';
import {
  buildAuthorizeUrl,
  CALLBACK_PATH,
  type CallbackResult,
  chooseRedirect,
  defaultSyncServerUrl,
  type Here,
  normalizeSyncUrl,
  SyncApi,
  SyncApiError,
  spotifyCovers,
} from './client';
import { makePkce } from './pkce';

const FILE = 'spotify-sync.json';
const PENDING_TTL_MS = 15 * 60_000;

/** A Spotify link that's been started but not finished. */
export type PendingLink = {
  verifier: string;
  state: string;
  redirectUri: string;
  serverUrl: string;
  createdAt: number;
  /** The user has to copy the address from the browser and paste it into the app. */
  paste: boolean;
};

type State = {
  /** The address the user typed, when it isn't the default. */
  override: string | null;
  pending: PendingLink | null;
  /** Which server + user the data below belongs to. */
  key: string;
  config: ConfigResponse | null;
  me: MeResponse | null;
  playlists: SpotifyPlaylist[] | null;
  loading: boolean;
  error: string | null;
  linkBusy: boolean;
  linkError: string | null;
  lastImport: ImportResponse | null;
  /** Spotify covers of synced playlists, saved so they show before the sync server answers. */
  covers: SavedCovers | null;
};

type SavedCovers = { key: string; byPlaylist: Record<string, string> };

/** A started link only counts for a while. */
export const isPendingFresh = (p: PendingLink) => Date.now() - p.createdAt < PENDING_TTL_MS;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

const saved = readJson<{ serverUrl?: string; pending?: PendingLink; covers?: SavedCovers }>(FILE);
let state: State = {
  override: saved?.serverUrl ?? null,
  pending: saved?.pending && isPendingFresh(saved.pending) ? saved.pending : null,
  key: '',
  config: null,
  me: null,
  playlists: null,
  loading: false,
  error: null,
  linkBusy: false,
  linkError: null,
  lastImport: null,
  covers: saved?.covers ?? null,
};
const listeners = new Set<() => void>();
let refreshing = false;
/** The server + user whose covers have been fetched since the app started. */
let coversFetched = '';

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function save() {
  writeJson(FILE, { serverUrl: state.override ?? undefined, pending: state.pending ?? undefined, covers: state.covers ?? undefined });
}

function setCovers(key: string, playlists: SpotifyPlaylist[]) {
  const next = { key, byPlaylist: spotifyCovers(playlists) };
  if (JSON.stringify(next) === JSON.stringify(state.covers)) return;
  set({ covers: next });
  save();
}

function setPending(pending: PendingLink | null) {
  set({ pending });
  save();
}

/** The sync server to talk to: the saved address, else the Navidrome host on the sync port. */
export function addressFor(override: string | null, navidromeUrl: string | undefined): string | null {
  return override ?? (navidromeUrl ? defaultSyncServerUrl(navidromeUrl) : null);
}

function makeApi(): { api: SyncApi; key: string } | null {
  const server = library.get().server;
  const address = addressFor(state.override, server?.url);
  return server && address ? { api: new SyncApi(address, server), key: `${address}|${server.username}` } : null;
}

function here(): Here {
  return Platform.OS === 'web'
    ? { kind: 'web', origin: window.location.origin }
    : { kind: 'native', appUrl: Linking.createURL(CALLBACK_PATH) };
}

/** How linking will work on this device, or null when the server has no address Spotify will accept. */
export function linkPlan(config: ConfigResponse) {
  return chooseRedirect(config.redirectUris, here());
}

/** Liked Songs first, then the service's own order. */
const sortPlaylists = (list: SpotifyPlaylist[]) => [...list].sort((a, b) => Number(b.id === LIKED_SONGS_ID) - Number(a.id === LIKED_SONGS_ID));

/** Who's linked and their playlists. A refused Spotify login shows up as "link again" instead of an error. */
async function fetchAccount(api: SyncApi): Promise<{ me: MeResponse; playlists: SpotifyPlaylist[] | null }> {
  let me = await api.me();
  let playlists: SpotifyPlaylist[] | null = null;
  if (me.spotify?.ok) {
    try {
      playlists = sortPlaylists((await api.playlists()).playlists);
    } catch (e) {
      if (!(e instanceof SyncApiError && e.code === 'spotify-relink')) throw e;
      me = { ...me, spotify: { ...me.spotify, ok: false } };
    }
  }
  return { me, playlists };
}

function patchPlaylist(id: string, patch: (p: SpotifyPlaylist) => SpotifyPlaylist) {
  set({ playlists: state.playlists?.map((p) => (p.id === id ? patch(p) : p)) ?? null });
}

export const syncStore = {
  /** Loads everything for the screen. Shows the spinner only the first time, so coming back doesn't flash. */
  async load() {
    const target = makeApi();
    if (!target) return;
    const { api, key } = target;
    if (key !== state.key) set({ key, config: null, me: null, playlists: null, lastImport: null });
    set({ loading: state.me === null, error: null });
    try {
      const config = await api.config();
      const account = await fetchAccount(api);
      if (state.key === key) {
        set({ config, ...account });
        if (account.playlists) setCovers(key, account.playlists);
      }
    } catch (e) {
      if (state.key === key) set({ error: errText(e) });
    } finally {
      if (state.key === key) set({ loading: false });
    }
  },

  /** Quiet refresh while a sync is running: keeps what's shown if the server hiccups. */
  async refresh() {
    const target = makeApi();
    if (!target || refreshing || target.key !== state.key) return;
    refreshing = true;
    try {
      const account = await fetchAccount(target.api);
      if (state.key === target.key) {
        set(account);
        if (account.playlists) setCovers(target.key, account.playlists);
      }
    } catch {
      // the next tick tries again
    } finally {
      refreshing = false;
    }
  },

  /** Fetches the covers once per server + user. Quiet: without a sync server, playlists keep their own art. */
  async loadCovers() {
    const target = makeApi();
    if (!target || coversFetched === target.key) return;
    coversFetched = target.key;
    try {
      const { playlists } = await target.api.playlists();
      if (makeApi()?.key === target.key) setCovers(target.key, playlists);
    } catch {
      coversFetched = ''; // not linked or unreachable: try again next time
    }
  },

  /** The saved covers, if they belong to the current server + user. */
  coversNow(covers: SavedCovers | null) {
    return covers && covers.key === makeApi()?.key ? covers.byPlaylist : null;
  },

  /** Checks and saves a new sync server address. Resolves to a message when it can't be used, else null. */
  async setAddress(input: string): Promise<string | null> {
    const url = normalizeSyncUrl(input);
    if (!url) return "That doesn't look like an address. Try something like http://192.168.1.20:4534";
    try {
      await new SyncApi(url, null).health();
    } catch (e) {
      return e instanceof SyncApiError && e.code === 'network'
        ? `Can't reach the sync server at ${url}. Check it's running on the NAS and the address is right.`
        : errText(e);
    }
    const server = library.get().server;
    set({ override: url === (server && defaultSyncServerUrl(server.url)) ? null : url });
    save();
    await syncStore.load();
    return null;
  },

  /** Sends the user to Spotify to agree. */
  async startLink() {
    const { config } = state;
    if (!config?.spotifyClientId) {
      set({ linkError: "Spotify isn't set up on the sync server yet. Ask whoever runs it to add the Spotify details." });
      return;
    }
    const plan = linkPlan(config);
    const target = makeApi();
    if (!plan || !target) {
      set({ linkError: "The sync server doesn't have a Spotify sign-in address this device can use. Ask whoever runs it to check its Spotify settings." });
      return;
    }
    set({ linkError: null });
    const paste = plan.mode === 'paste';
    // a new tab has to be opened straight from the tap, before the awaits below, or browsers block it
    const tab = Platform.OS === 'web' && paste ? window.open('about:blank', '_blank') : null;
    try {
      let pkce;
      try {
        pkce = await makePkce();
      } catch {
        throw new Error(
          Platform.OS === 'web'
            ? 'Linking needs a secure page. Open Huddle at http://127.0.0.1:8081 in your browser, or use the phone app.'
            : "Couldn't prepare the Spotify sign-in on this device.",
        );
      }
      setPending({
        verifier: pkce.verifier,
        state: pkce.state,
        redirectUri: plan.redirectUri,
        serverUrl: target.api.baseUrl,
        createdAt: Date.now(),
        paste,
      });
      const url = buildAuthorizeUrl({
        clientId: config.spotifyClientId,
        redirectUri: plan.redirectUri,
        challenge: pkce.challenge,
        state: pkce.state,
        scopes: config.scopes,
      });
      if (Platform.OS !== 'web') await Linking.openURL(url);
      else if (tab) tab.location.href = url;
      else window.location.assign(url);
    } catch (e) {
      tab?.close();
      set({ linkError: errText(e) });
    }
  },

  /** Finishes linking with what Spotify sent back (from the callback route, or pasted). True when linked. */
  async finishLink(result: CallbackResult | null): Promise<boolean> {
    const { pending } = state;
    const fail = (linkError: string, clearPending = true) => {
      if (clearPending) setPending(null);
      set({ linkError, linkBusy: false });
      return false;
    };
    set({ linkBusy: true, linkError: null });
    if (!result) {
      return fail("That doesn't look like the address Spotify sent you to. Copy the whole address from the browser's address bar.", false);
    }
    if (!pending || !isPendingFresh(pending)) return fail('That sign-in took too long or was already used. Press Link Spotify to start again.');
    if ('error' in result) {
      return fail(
        result.error === 'access_denied'
          ? 'You said no on the Spotify page, so nothing was linked.'
          : `Spotify didn't finish linking (${result.error}). Please try again.`,
      );
    }
    if (result.state !== pending.state) {
      return fail('That address is from a different attempt. Use the one from the Spotify page you just agreed on, or start again.', false);
    }
    const target = makeApi();
    if (!target || target.api.baseUrl !== pending.serverUrl) return fail('The sync server changed while you were linking. Please start again.');
    try {
      await target.api.link({ code: result.code, codeVerifier: pending.verifier, redirectUri: pending.redirectUri });
      setPending(null);
      set({ linkBusy: false });
      toast.show('Spotify linked.');
      await syncStore.load();
      return true;
    } catch (e) {
      return fail(errText(e));
    }
  },

  cancelLink() {
    setPending(null);
    set({ linkError: null });
  },

  clearLinkError() {
    if (state.linkError) set({ linkError: null });
  },

  async unlink() {
    const target = makeApi();
    if (!target) return;
    try {
      set({ me: await target.api.unlink(), playlists: null });
    } catch (e) {
      toast.show(errText(e));
    }
  },

  /** Syncs everything now; the screen's polling shows the progress. */
  async syncNow() {
    const target = makeApi();
    if (!target) return;
    try {
      await target.api.sync();
      if (state.me) set({ me: { ...state.me, syncing: true } });
      await syncStore.refresh();
    } catch (e) {
      toast.show(errText(e));
    }
  },

  /** Switch a playlist on or off. Shows the change at once and puts it back if the server says no. */
  async follow(id: string, follow: boolean) {
    const target = makeApi();
    const before = state.playlists?.find((p) => p.id === id);
    if (!target || !before) return;
    patchPlaylist(id, (p) => ({
      ...p,
      followed: follow,
      status: follow && p.status.state === 'never' ? { ...p.status, state: 'queued' } : p.status,
    }));
    try {
      const { playlist } = await target.api.follow(id, follow);
      patchPlaylist(id, () => playlist);
    } catch (e) {
      patchPlaylist(id, () => before);
      toast.show(errText(e));
    }
  },

  async setStarLikedSongs(starLikedSongs: boolean) {
    const target = makeApi();
    const before = state.me;
    if (!target || !before) return;
    set({ me: { ...before, settings: { ...before.settings, starLikedSongs } } });
    try {
      const me = await target.api.updateSettings({ starLikedSongs });
      set({ me });
    } catch (e) {
      set({ me: before });
      toast.show(errText(e));
    }
  },

  /** Sends an Exportify CSV. Throws a readable error. */
  async importCsv(name: string, csv: string): Promise<ImportResponse> {
    const target = makeApi();
    if (!target) throw new Error('Sign in to your music server first.');
    const lastImport = await target.api.importCsv({ name, csv });
    set({ lastImport });
    return lastImport;
  },

  /** The missing-songs list of one synced playlist. */
  missing(id: string) {
    const target = makeApi();
    if (!target) return Promise.reject(new Error('Sign in to your music server first.'));
    return target.api.missing(id);
  },
};

export function useSyncStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => select(state), () => select(state));
}
