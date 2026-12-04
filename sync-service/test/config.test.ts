import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigError, SPOTIFY_SCOPES, loadConfig } from '../src/config';

const base = { NAVIDROME_URL: 'http://navidrome:4533/', SYNC_SECRET: 'x'.repeat(32) };

test('defaults', () => {
  const c = loadConfig(base);
  assert.equal(c.port, 4534);
  assert.equal(c.dataDir, '/data');
  assert.equal(c.navidromeUrl, 'http://navidrome:4533');
  assert.equal(c.spotifyClientId, null);
  assert.deepEqual(c.redirectUris, ['http://127.0.0.1:8081/spotify-callback', 'huddle://spotify-callback']);
  assert.equal(c.syncIntervalMinutes, 60);
  assert.deepEqual(SPOTIFY_SCOPES, ['playlist-read-private', 'playlist-read-collaborative', 'user-library-read']);
});

test('overrides', () => {
  const c = loadConfig({ ...base, PORT: '9000', DATA_DIR: '/tmp/x', SPOTIFY_CLIENT_ID: 'abc', SYNC_INTERVAL: '30' });
  assert.equal(c.port, 9000);
  assert.equal(c.dataDir, '/tmp/x');
  assert.equal(c.spotifyClientId, 'abc');
  assert.equal(c.syncIntervalMinutes, 30);
});

test('required values and the secret length', () => {
  assert.throws(() => loadConfig({ SYNC_SECRET: base.SYNC_SECRET }), /NAVIDROME_URL/);
  assert.throws(() => loadConfig({ ...base, NAVIDROME_URL: 'ftp://x' }), ConfigError);
  assert.throws(() => loadConfig({ ...base, NAVIDROME_URL: 'nonsense' }), ConfigError);
  assert.throws(() => loadConfig({ ...base, SYNC_SECRET: 'short' }), /openssl rand -base64 32/);
  assert.throws(() => loadConfig({ NAVIDROME_URL: base.NAVIDROME_URL }), /SYNC_SECRET/);
});

test('interval minimum and port validity', () => {
  assert.throws(() => loadConfig({ ...base, SYNC_INTERVAL: '5' }), /at least 15/);
  assert.throws(() => loadConfig({ ...base, SYNC_INTERVAL: 'soon' }), ConfigError);
  assert.throws(() => loadConfig({ ...base, PORT: 'abc' }), ConfigError);
});

test('redirect URIs follow Spotify rules', () => {
  const ok = 'https://app.example.com/cb,http://127.0.0.1:8081/cb,http://[::1]:8081/cb,huddle://spotify-callback';
  assert.equal(loadConfig({ ...base, SPOTIFY_REDIRECT_URIS: ok }).redirectUris.length, 4);
  assert.throws(() => loadConfig({ ...base, SPOTIFY_REDIRECT_URIS: 'http://localhost:8081/cb' }), /127\.0\.0\.1 instead/);
  assert.throws(() => loadConfig({ ...base, SPOTIFY_REDIRECT_URIS: 'http://nas.local/cb' }), /plain http/);
  assert.throws(() => loadConfig({ ...base, SPOTIFY_REDIRECT_URIS: 'not a url' }), ConfigError);
});
