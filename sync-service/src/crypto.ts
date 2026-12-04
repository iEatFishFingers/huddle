// AES-256-GCM for secrets at rest (Navidrome tokens, Spotify refresh tokens).
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

export type Cipher = { encrypt(plain: string): string; decrypt(box: string): string };

// A fixed, app-specific salt is fine here: the salt only has to separate our key from other uses of the same
// secret, and the secret itself is a long random string (not a human password), so scrypt's cost is a bonus.
const KEY_SALT = 'huddle-sync/v1/at-rest';
const VERSION = 'v1';
const BAD_BOX = "Couldn't decrypt the saved data. Was SYNC_SECRET changed?";

export function createCipher(secret: string): Cipher {
  const key = scryptSync(secret, KEY_SALT, 32);

  return {
    encrypt(plain) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
      const parts = [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64'));
      return [VERSION, ...parts].join(':');
    },

    decrypt(box) {
      const [version, iv, tag, data] = box.split(':');
      if (version !== VERSION || !iv || !tag || data === undefined) throw new Error(BAD_BOX);
      try {
        const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
        decipher.setAuthTag(Buffer.from(tag, 'base64'));
        return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
      } catch {
        throw new Error(BAD_BOX);
      }
    },
  };
}
