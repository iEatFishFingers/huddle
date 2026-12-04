// The rules for what may be downloaded, and where it's saved. Pure functions.
import { join } from 'node:path';
import type { LookupResponse } from '../../src/add/api';

/** A refusal with a message safe to show the family member. */
export class Refused extends Error {}

/**
 * The link, if it points at an allowed site. Anything else is refused, which also stops the service
 * being used to reach addresses on the home network.
 */
export function checkUrl(input: unknown, allowedSites: string[]): string {
  let url: URL;
  try {
    url = new URL(String(input).trim());
  } catch {
    throw new Refused("That doesn't look like a link. Copy the whole address, starting with https://");
  }
  const host = url.hostname.toLowerCase();
  const allowed = allowedSites.some((site) => host === site || host.endsWith(`.${site}`));
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password || url.port || !allowed) {
    throw new Refused(`Links are only accepted from: ${allowedSites.join(', ')}.`);
  }
  return url.href;
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Reads yt-dlp's JSON about one link, refusing anything that isn't a single, finished, short enough item. */
export function describe(info: Record<string, unknown>, maxMinutes: number): LookupResponse {
  if (info._type === 'playlist' || info._type === 'multi_video') {
    throw new Refused('That link is a playlist, channel or album. Add one song at a time.');
  }
  if (info.is_live === true || info.live_status === 'is_upcoming') throw new Refused("Live streams can't be added.");
  const durationSec = typeof info.duration === 'number' ? Math.round(info.duration) : 0;
  if (durationSec <= 0) throw new Refused("Couldn't tell how long that is, so it wasn't added.");
  if (durationSec > maxMinutes * 60) throw new Refused(`That's longer than the ${maxMinutes} minute limit.`);
  return {
    title: str(info.track) || str(info.title) || 'Untitled',
    artist: str(info.artist) || str(info.creator) || str(info.uploader) || 'Unknown artist',
    album: str(info.album),
    durationSec,
    site: str(info.extractor_key) || 'Unknown',
    license: str(info.license) || null,
  };
}

/** One tag, trimmed, on one line, and not absurdly long. */
export const cleanTag = (v: unknown) =>
  str(v)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .slice(0, 200)
    .trim();

/** A tag made safe to use as a file or folder name (never empty, never hidden, never a path). */
export function fileName(tag: string): string {
  const safe = tag
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+/, '')
    .slice(0, 80)
    .replace(/[. ]+$/, '');
  return safe || 'Unknown';
}

export const targetPath = (musicDir: string, artist: string, title: string) =>
  join(musicDir, fileName(artist), `${fileName(title)}.m4a`);
