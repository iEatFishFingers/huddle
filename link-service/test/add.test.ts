import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { loadConfig } from '../src/config';
import type { Downloader } from '../src/download';
import { createServer } from '../src/http';
import { checkUrl, describe, fileName, Refused } from '../src/links';

const config = loadConfig({ NAVIDROME_URL: 'http://navidrome:4533', ALLOWED_USERS: 'sam' });
const song = { title: 'Song', uploader: 'Band', duration: 100, extractor_key: 'Youtube' };

test('only allowed sites are accepted', () => {
  assert.ok(checkUrl('https://www.youtube.com/watch?v=x', config.allowedSites));
  for (const bad of ['http://192.168.1.1/', 'file:///etc/passwd', 'https://youtube.com.evil.test/', 'https://a@youtube.com/', 'http://youtube.com:8080/', '--exec x']) {
    assert.throws(() => checkUrl(bad, config.allowedSites), Refused, bad);
  }
});

test('playlists, live streams and long items are refused', () => {
  for (const bad of [{ _type: 'playlist' }, { ...song, is_live: true }, { ...song, duration: 3600 }, { title: 'x' }]) {
    assert.throws(() => describe(bad, 20), Refused);
  }
  assert.equal(describe(song, 20).artist, 'Band');
});

test('file names cannot escape the music folder', () => {
  assert.equal(fileName('../../etc'), 'etc');
  assert.equal(fileName('AC/DC'), 'AC DC');
  assert.equal(fileName('...'), 'Unknown');
});

test('add: sign-in, allowed users, and a finished job', async () => {
  const saved: string[] = [];
  const downloader: Downloader = { info: async () => song, save: async (r) => void saved.push(r.title) };
  const fetchFn = (async (url: string) => {
    const status = String(url).includes('t=bad') ? 'failed' : 'ok';
    return new Response(JSON.stringify({ 'subsonic-response': { status, error: { code: 40 } } }));
  }) as typeof fetch;
  const server = createServer({ config, downloader, fetchFn });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = (path: string, user: string, token: string, body?: object) =>
    fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'X-Navidrome-User': user, 'X-Navidrome-Token': token, 'X-Navidrome-Salt': 's' },
      body: body && JSON.stringify(body),
    });
  const request = { url: 'https://youtu.be/x', title: 'My song', artist: 'Me', album: '' };
  try {
    assert.equal((await call('/api/add', 'sam', 'bad', request)).status, 401);
    assert.equal((await call('/api/add', 'alex', 'good', request)).status, 403);
    const added = await call('/api/add', 'sam', 'good', request);
    assert.equal(added.status, 202);
    const { id } = (await added.json()) as { id: string };
    await new Promise((resolve) => setTimeout(resolve, 20));
    const job = (await (await call(`/api/jobs/${id}`, 'sam', 'good')).json()) as { state: string };
    assert.equal(job.state, 'done');
    assert.deepEqual(saved, ['My song']);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
