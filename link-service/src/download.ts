// Everything that runs yt-dlp and ffmpeg. No shell is involved, so a link or tag can't become a command.
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, copyFile, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { AddRequest } from '../../src/add/api';
import { Refused, targetPath } from './links';

// The "generic" extractor would fetch any web page, so it's switched off.
const BASE = ['--ignore-config', '--no-playlist', '--no-warnings', '--use-extractors', 'default,-generic', '--js-runtimes', 'node'];

function run(command: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: timeoutMs, maxBuffer: 20 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      console.error(`${command} failed: ${stderr.trim() || error.message}`);
      reject(new Refused("Couldn't get that link. It may be private or removed, or the downloader may need updating."));
    });
  });
}

export type Downloader = {
  info(url: string): Promise<Record<string, unknown>>;
  save(request: AddRequest, musicDir: string): Promise<void>;
};

const exists = (path: string) =>
  access(path, constants.F_OK).then(
    () => true,
    () => false,
  );

export const ytDlp: Downloader = {
  async info(url) {
    return JSON.parse(await run('yt-dlp', [...BASE, '--flat-playlist', '-J', '--', url], 60_000));
  },

  async save({ url, title, artist, album }, musicDir) {
    const target = targetPath(musicDir, artist, title);
    if (await exists(target)) throw new Refused('A song with that artist and title has already been added.');
    const work = await mkdtemp(join(tmpdir(), 'huddle-add-'));
    try {
      await run(
        'yt-dlp',
        [...BASE, '--max-filesize', '200M', '-f', 'bestaudio[ext=m4a][audio_channels<=2]/bestaudio[ext=m4a]/bestaudio/best', '-x', '--audio-format', 'm4a',
          '-o', join(work, 'audio.%(ext)s'), '--', url],
        10 * 60_000,
      );
      const tagged = join(work, 'tagged.m4a');
      await run(
        'ffmpeg',
        ['-nostdin', '-i', join(work, 'audio.m4a'), '-map', '0:a', '-c', 'copy', '-map_metadata', '-1',
          '-metadata', `title=${title}`, '-metadata', `artist=${artist}`, '-metadata', `album=${album}`, tagged],
        60_000,
      );
      await mkdir(dirname(target), { recursive: true });
      // Navidrome ignores ".part" files, so it never scans a half-copied song.
      const part = `${target}.part`;
      await copyFile(tagged, part);
      await rename(part, target);
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  },
};
