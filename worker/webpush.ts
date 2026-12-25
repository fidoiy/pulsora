/** Notifications for browsers: encryption (RFC 8291) and the signature that says who sends them (RFC 8292). Only the device can read the text, not the service that carries it. */

type Bytes = Uint8Array<ArrayBuffer>;
const text = (value: string) => new TextEncoder().encode(value) as Bytes;

export const fromBase64 = (value: string): Bytes => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0));
export const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function join(...parts: Uint8Array[]): Bytes {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  return all;
}

const CURVE = { name: 'ECDH', namedCurve: 'P-256' };

async function derive(secret: Bytes, salt: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** `own` is given only by the test, which compares with the example of the standard. */
export async function encrypt(message: string, device: { p256dh: string; auth: string }, own?: { keys: CryptoKeyPair; salt: Bytes }): Promise<Bytes> {
  const keys = own?.keys ?? (await crypto.subtle.generateKey(CURVE, true, ['deriveBits'])) as CryptoKeyPair;
  const salt = own?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const theirs = fromBase64(device.p256dh);
  const ours = new Uint8Array((await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer);
  const their = await crypto.subtle.importKey('raw', theirs, CURVE, false, []);
  // The types of the worker call `public` by another name than the standard and the worker itself.
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: their } as unknown as { name: string; public: CryptoKey }, keys.privateKey, 256));
  const secret = await derive(shared, fromBase64(device.auth), join(text('WebPush: info\0'), theirs, ours), 32);
  const [key, nonce] = await Promise.all([derive(secret, salt, text('Content-Encoding: aes128gcm\0'), 16), derive(secret, salt, text('Content-Encoding: nonce\0'), 12)]);
  const cipher = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, cipher, join(text(message), new Uint8Array([2]))));
  // Salt, size of a piece (4096), length of our key, our key, the text
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, sealed);
}

interface Key { kty: string; crv: string; x: string; y: string; d: string }
const readKey = (secret: string) => JSON.parse(secret) as Key;

/** The half of our key that browsers ask for when a device signs up. */
export function publicKey(secret: string): string {
  const { x, y } = readKey(secret);
  return toBase64(join(new Uint8Array([4]), fromBase64(x), fromBase64(y)));
}

const HALF_DAY = 12 * 60 * 60;

/** Who we are, for one service, for half a day. */
export async function sign(secret: string, origin: string, now = Date.now()): Promise<string> {
  const { kty, crv, x, y, d } = readKey(secret);
  const key = await crypto.subtle.importKey('jwk', { kty, crv, x, y, d }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = (value: object) => toBase64(text(JSON.stringify(value)));
  const claim = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: origin, exp: Math.floor(now / 1000) + HALF_DAY, sub: 'https://pulsora.uz' })}`;
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text(claim)));
  return `vapid t=${claim}.${toBase64(signature)}, k=${publicKey(secret)}`;
}

/** The services of Chrome and Samsung Internet, Safari, Firefox and Edge. An address anywhere else is refused: the server must not call whatever it is told to. */
export function isPushAddress(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1000 || !URL.canParse(value)) return false;
  const { protocol, hostname, port, username } = new URL(value);
  return protocol === 'https:' && !port && !username
    && (hostname === 'fcm.googleapis.com' || hostname === 'updates.push.services.mozilla.com' || hostname.endsWith('.push.apple.com') || hostname.endsWith('.notify.windows.com'));
}
