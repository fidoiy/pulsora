const ROUNDS = 600_000;

/**
 * Turns the password into a key before anything leaves the device, so the server never sees the password.
 * Changing the salt prefix or the number of rounds would lock every existing account out.
 */
async function makeKey(email: string, password: string): Promise<string> {
  const encoder = new TextEncoder();
  const material = await crypto.subtle.importKey('raw', encoder.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: ROUNDS, salt: encoder.encode(`pulsora:v1:${email.trim().toLowerCase()}`) },
    material,
    256,
  );
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

let ready: { email: string; password: string; key: Promise<string> } | null = null;

/** The same key for the same words is made only once, so it can be started while the form is still being filled in. */
export function passwordKey(email: string, password: string): Promise<string> {
  if (ready?.email !== email || ready.password !== password) {
    const key = makeKey(email, password);
    ready = { email, password, key };
    key.catch(() => { ready = null; });
  }
  return ready!.key;
}
export const forgetKey = () => { ready = null; };
