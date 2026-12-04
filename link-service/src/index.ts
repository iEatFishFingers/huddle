// Entry point.
import { loadConfig } from './config';
import { ytDlp } from './download';
import { createServer } from './http';

try {
  const config = loadConfig();
  const server = createServer({ config, downloader: ytDlp });
  server.listen(config.port, () => console.log(`huddle-add is running on port ${config.port}, saving to ${config.musicDir}.`));
  const shutdown = () => process.exit(0);
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
