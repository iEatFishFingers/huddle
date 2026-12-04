// Entry point: load config, open the store, start the sync engine and the HTTP server.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from './config';
import { createCipher } from './crypto';
import { createServer } from './http';
import { Store } from './store';
import { SyncEngine, realSpotifyFactory } from './sync';

/** package.json sits next to dist/ both in the repo and in the Docker image. */
function readVersion(): string {
  try {
    return JSON.parse(readFileSync(join(__dirname, '../../../package.json'), 'utf8')).version ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

async function main(): Promise<void> {
  const config = loadConfig();
  const store = await Store.open(join(config.dataDir, 'huddle-sync.json'), createCipher(config.secret));
  const spotify = realSpotifyFactory(config.spotifyClientId ?? '');
  const engine = new SyncEngine({
    store,
    navidromeUrl: config.navidromeUrl,
    syncIntervalMinutes: config.syncIntervalMinutes,
    spotify: config.spotifyClientId ? spotify : undefined,
  });
  const server = createServer({ config, store, engine, spotify, version: readVersion() });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, resolve);
  });
  engine.start();
  console.log(
    `Huddle sync is running on port ${config.port}, talking to Navidrome at ${config.navidromeUrl}. ` +
      `Spotify is ${config.spotifyClientId ? 'set up' : 'not set up yet (add SPOTIFY_CLIENT_ID)'}. ` +
      `Playlists re-sync every ${config.syncIntervalMinutes} minutes.`,
  );

  const shutdown = () => {
    console.log('Shutting down...');
    server.close();
    server.closeAllConnections();
    void engine.stop().then(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e: unknown) => {
  // Config and data-file problems already carry messages written for the person running the service.
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
