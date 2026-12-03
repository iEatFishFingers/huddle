import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCipher } from '../src/crypto';
import { Store } from '../src/store';

const cipher = createCipher('a-long-enough-secret-for-the-tests-123');
const tempFile = async () => join(await mkdtemp(join(tmpdir(), 'huddle-store-')), 'sub', 'state.json');

test('creates the file, saves and reads back users case-insensitively', async () => {
  const file = await tempFile();
  const store = await Store.open(file, cipher);
  assert.equal(((await stat(file)).mode & 0o777).toString(8), '600');
  const saved = await store.saveUser('Alice', { token: 't1', salt: 's1' });
  assert.deepEqual(saved.settings, { starLikedSongs: false });
  assert.equal(store.get('aLiCe')?.username, 'Alice');
  assert.equal(store.get('bob'), undefined);
  assert.equal(store.list().length, 1);

  await store.saveUser('ALICE', { token: 't2', salt: 's2' });
  assert.equal(store.list().length, 1);
  assert.equal(store.get('alice')?.username, 'Alice');
  assert.deepEqual(store.get('alice')?.navidrome, { token: 't2', salt: 's2' });
});

test('returns deep copies', async () => {
  const store = await Store.open(await tempFile(), cipher);
  await store.saveUser('alice', { token: 't', salt: 's' });
  store.get('alice')!.settings.starLikedSongs = true;
  store.list()[0].navidrome.token = 'hacked';
  assert.equal(store.get('alice')!.settings.starLikedSongs, false);
  assert.equal(store.get('alice')!.navidrome.token, 't');
});

test('update persists, reopens, and keeps secrets encrypted on disk', async () => {
  const file = await tempFile();
  const store = await Store.open(file, cipher);
  await store.saveUser('alice', { token: 'NAV-TOKEN', salt: 'NAV-SALT' });
  await store.update('alice', (u) => {
    u.spotify = { id: 'sp1', displayName: 'Alice S', refreshToken: 'SPOTIFY-REFRESH', ok: true };
    u.playlists.p1 = { name: 'Road trip', followed: true, status: { state: 'ok', matched: 1, total: 2 }, missing: [] };
  });

  const raw = await readFile(file, 'utf8');
  for (const secret of ['NAV-TOKEN', 'NAV-SALT', 'SPOTIFY-REFRESH']) assert.ok(!raw.includes(secret), secret);
  assert.ok(raw.includes('Road trip'));
  assert.equal(JSON.parse(raw).version, 1);

  const again = await Store.open(file, cipher);
  const u = again.get('alice')!;
  assert.equal(u.navidrome.token, 'NAV-TOKEN');
  assert.equal(u.spotify?.refreshToken, 'SPOTIFY-REFRESH');
  assert.equal(u.playlists.p1.name, 'Road trip');
});

test('update of an unknown user throws, and a throwing mutate changes nothing', async () => {
  const store = await Store.open(await tempFile(), cipher);
  await assert.rejects(store.update('nobody', () => {}), /Unknown user/);
  await store.saveUser('alice', { token: 't', salt: 's' });
  await assert.rejects(
    store.update('alice', (u) => {
      u.lastSyncAt = 'x';
      throw new Error('boom');
    }),
    /boom/,
  );
  assert.equal(store.get('alice')!.lastSyncAt, undefined);
  await store.update('alice', (u) => (u.lastSyncAt = 'y'));
  assert.equal(store.get('alice')!.lastSyncAt, 'y');
});

test('concurrent updates do not lose writes', async () => {
  const file = await tempFile();
  const store = await Store.open(file, cipher);
  await store.saveUser('alice', { token: 't', salt: 's' });
  await Promise.all(
    Array.from({ length: 25 }, (_, i) =>
      store.update('alice', (u) => {
        u.imports[`n${i}`] = { name: `n${i}`, navidromePlaylistId: String(i) };
      }),
    ),
  );
  assert.equal(Object.keys(store.get('alice')!.imports).length, 25);
  assert.equal(Object.keys((await Store.open(file, cipher)).get('alice')!.imports).length, 25);
});

test('a wrong secret fails clearly', async () => {
  const file = await tempFile();
  const store = await Store.open(file, cipher);
  await store.saveUser('alice', { token: 't', salt: 's' });
  await assert.rejects(Store.open(file, createCipher('different-secret-different-secret-99')), /Was SYNC_SECRET changed\?/);
});

test('a corrupt file fails clearly and is left alone', async () => {
  const file = await tempFile();
  await Store.open(file, cipher);
  await writeFile(file, '{ not json');
  await assert.rejects(Store.open(file, cipher), /damaged/);
  assert.equal(await readFile(file, 'utf8'), '{ not json');
});
