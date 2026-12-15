import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export interface PasswordRecord {
  salt: string;
  hash: string;
}

const KEY_LENGTH = 64;
const OPTIONS = { N: 16384, r: 8, p: 1 };

/** Salted scrypt — deliberately slow to brute force. */
export function hashPassword(password: string): PasswordRecord {
  const salt = randomBytes(16);
  const hash = scryptSync(password.normalize('NFKC'), salt, KEY_LENGTH, OPTIONS);
  return { salt: salt.toString('hex'), hash: hash.toString('hex') };
}

/** Constant-time comparison. It always computes a hash, so timing never reveals whether one exists. */
export function verifyPassword(password: string, stored: PasswordRecord | null): boolean {
  const salt = Buffer.from(stored?.salt ?? '00000000000000000000000000000000', 'hex');
  const expected = Buffer.from(stored?.hash ?? '00'.repeat(KEY_LENGTH), 'hex');
  const actual = scryptSync(password.normalize('NFKC'), salt, KEY_LENGTH, OPTIONS);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
