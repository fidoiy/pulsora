/** No I, L, O and U: they are easy to mix up on paper. 32 letters, so every letter carries 5 bits. */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LENGTH = 8;

/** On the computer of a developer, where no letters are sent (worker/account.ts) */
export const WORKSHOP_RECOVERY = '12345678';

/** 40 random bits, sent in a letter: "7K2M-9QXT". For the hour it works, guessing is hopeless from any number of addresses, so wrong tries never have to spoil the code of its owner. */
export function newRecoveryCode(): string {
  const letters = [...crypto.getRandomValues(new Uint8Array(LENGTH))].map((byte) => LETTERS[byte & 31]).join('');
  return letters.match(/.{4}/g)!.join('-');
}

/** Reads a code the way people type it: any case, with or without dashes, O for 0. Null when it cannot be a code. */
export function readRecoveryCode(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 60) return null;
  const letters = value.toUpperCase().replace(/[\s\u2010-\u2015-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return letters.length === LENGTH && [...letters].every((letter) => LETTERS.includes(letter)) ? letters : null;
}
