// The service's only state: one JSON file, with secrets encrypted at rest.
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { MissingTrack, SyncSettings, SyncStatus } from '../../src/sync/api';
import type { Cipher } from './crypto';

export type PlaylistRecord = {
  name: string;
  followed: boolean;
  status: SyncStatus;
  missing: MissingTrack[];
  /** Song ids last written to Navidrome, to skip writes when nothing changed. */
  writtenSongIds?: string[];
};

export type UserRecord = {
  username: string;
  navidrome: { token: string; salt: string };
  spotify?: { id: string; displayName: string; refreshToken: string; ok: boolean };
  settings: SyncSettings;
  playlists: Record<string, PlaylistRecord>;
  imports: Record<string, { name: string; navidromePlaylistId: string }>;
  lastSyncAt?: string;
};

type FileShape = { version: 1; users: Record<string, UserRecord> };

const clone = <T>(value: T): T => structuredClone(value);
const keyOf = (username: string) => username.toLowerCase();

export class Store {
  private chain: Promise<unknown> = Promise.resolve();

  private constructor(
    private readonly file: string,
    private readonly cipher: Cipher,
    private users: Record<string, UserRecord>,
  ) {}

  static async open(file: string, cipher: Cipher): Promise<Store> {
    await mkdir(dirname(file), { recursive: true });
    let text: string | undefined;
    try {
      text = await readFile(file, 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    if (text === undefined) {
      const store = new Store(file, cipher, {});
      await store.persist();
      return store;
    }

    let parsed: FileShape;
    try {
      parsed = JSON.parse(text);
      if (parsed?.version !== 1 || typeof parsed.users !== 'object' || parsed.users === null) throw new Error('shape');
    } catch {
      // Never wipe: the admin can restore a backup or inspect the file.
      throw new Error(`The saved data file (${file}) is damaged and can't be read. Restore it from a backup, or move it aside to start fresh.`);
    }
    for (const user of Object.values(parsed.users)) {
      user.navidrome = {
        token: cipher.decrypt(user.navidrome.token),
        salt: cipher.decrypt(user.navidrome.salt),
      };
      if (user.spotify) user.spotify.refreshToken = cipher.decrypt(user.spotify.refreshToken);
    }
    return new Store(file, cipher, parsed.users);
  }

  get(username: string): UserRecord | undefined {
    const user = this.users[keyOf(username)];
    return user && clone(user);
  }

  list(): UserRecord[] {
    return Object.values(this.users).map(clone);
  }

  /** Creates the user if missing, or refreshes their Navidrome token+salt. */
  saveUser(username: string, navidrome: { token: string; salt: string }): Promise<UserRecord> {
    return this.write(() => {
      const existing = this.users[keyOf(username)];
      if (existing) {
        existing.navidrome = { ...navidrome };
        return existing;
      }
      const created: UserRecord = {
        username,
        navidrome: { ...navidrome },
        settings: { starLikedSongs: false },
        playlists: {},
        imports: {},
      };
      this.users[keyOf(username)] = created;
      return created;
    });
  }

  /** Mutate a user's record and persist. Throws if the user doesn't exist. Returns a copy of the result. */
  update(username: string, mutate: (u: UserRecord) => void): Promise<UserRecord> {
    return this.write(() => {
      const user = this.users[keyOf(username)];
      if (!user) throw new Error(`Unknown user "${username}".`);
      // Mutate a copy so a throwing mutate can't leave a half-changed record in memory.
      const draft = clone(user);
      mutate(draft);
      this.users[keyOf(username)] = draft;
      return draft;
    });
  }

  /** Runs `change` and saves, strictly one at a time, so concurrent callers never interleave or lose writes. */
  private write(change: () => UserRecord): Promise<UserRecord> {
    const run = this.chain.then(async () => {
      const result = change();
      await this.persist();
      return clone(result);
    });
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async persist(): Promise<void> {
    const users: Record<string, UserRecord> = {};
    for (const [key, user] of Object.entries(this.users)) {
      const onDisk = clone(user);
      onDisk.navidrome = { token: this.cipher.encrypt(user.navidrome.token), salt: this.cipher.encrypt(user.navidrome.salt) };
      if (onDisk.spotify) onDisk.spotify.refreshToken = this.cipher.encrypt(user.spotify!.refreshToken);
      users[key] = onDisk;
    }
    const body: FileShape = { version: 1, users };
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, JSON.stringify(body, null, 2), { mode: 0o600 });
    await chmod(tmp, 0o600);
    await rename(tmp, this.file);
  }
}
