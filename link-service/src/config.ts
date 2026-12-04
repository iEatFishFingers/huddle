// Environment configuration. Fails fast with messages an admin can act on.
import { ADD_DEFAULT_PORT } from '../../src/add/api';

export type Config = {
  port: number;
  navidromeUrl: string;
  musicDir: string;
  allowedSites: string[];
  /** Lower-case Navidrome usernames. Empty means every Navidrome account. */
  allowedUsers: string[];
  maxMinutes: number;
};

const DEFAULT_SITES = 'youtube.com,youtu.be,soundcloud.com,bandcamp.com,archive.org,vimeo.com';

const list = (text: string) =>
  text
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const text = (name: string) => env[name]?.trim() || undefined;
  const number = (name: string, fallback: number) => {
    const value = Number(text(name) ?? fallback);
    if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a whole number above 0.`);
    return value;
  };
  const navidromeUrl = text('NAVIDROME_URL')?.replace(/\/+$/, '');
  if (!navidromeUrl || !/^https?:\/\//i.test(navidromeUrl)) {
    throw new Error('Set NAVIDROME_URL to the address of your Navidrome server, e.g. http://192.168.1.20:4533.');
  }
  return {
    port: number('PORT', ADD_DEFAULT_PORT),
    navidromeUrl,
    musicDir: text('MUSIC_DIR') ?? '/music',
    allowedSites: list(text('ALLOWED_SITES') ?? DEFAULT_SITES),
    allowedUsers: list(text('ALLOWED_USERS') ?? ''),
    maxMinutes: number('MAX_MINUTES', 20),
  };
}
