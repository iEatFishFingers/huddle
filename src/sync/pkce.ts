// The random parts of Spotify's PKCE sign-in (RFC 7636). The service does the code-for-tokens swap; the app only
// makes the secret verifier, its challenge and the anti-forgery `state`.
import * as Crypto from 'expo-crypto';
import { base64url } from './client';

// 64 of the "unreserved" characters, so a random byte maps onto them without bias.
const VERIFIER_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export async function makePkce(): Promise<{ verifier: string; challenge: string; state: string }> {
  const verifier = Array.from(Crypto.getRandomBytes(64), (b) => VERIFIER_CHARS[b & 63]).join('');
  // on the web this needs a secure page (https or 127.0.0.1)
  const hash = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(new Uint8Array(hash)), state: base64url(Crypto.getRandomBytes(16)) };
}
