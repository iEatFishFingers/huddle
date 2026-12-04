import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCipher } from '../src/crypto';

const secret = 'a-long-enough-secret-for-the-tests-123';

test('round trip, including empty and unicode text', () => {
  const c = createCipher(secret);
  for (const plain of ['', 'hello', 'Beyoncé 🎵']) assert.equal(c.decrypt(c.encrypt(plain)), plain);
});

test('box format and a fresh IV every time', () => {
  const c = createCipher(secret);
  const a = c.encrypt('same');
  const b = c.encrypt('same');
  assert.match(a, /^v1:[^:]+:[^:]+:[^:]*$/);
  assert.notEqual(a, b);
  assert.equal(Buffer.from(a.split(':')[1], 'base64').length, 12);
});

test('tampering, a wrong key and junk are rejected clearly', () => {
  const box = createCipher(secret).encrypt('secret value');
  const [v, iv, tag, data] = box.split(':');
  const flipped = Buffer.from(data, 'base64');
  flipped[0] ^= 1;
  const msg = /Was SYNC_SECRET changed\?/;
  assert.throws(() => createCipher(secret).decrypt([v, iv, tag, flipped.toString('base64')].join(':')), msg);
  assert.throws(() => createCipher('another-secret-another-secret-12345').decrypt(box), msg);
  assert.throws(() => createCipher(secret).decrypt('plaintext'), msg);
});
