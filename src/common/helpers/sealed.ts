import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

export const SEALED = 'enc:v1:';

/** Encryption is on when DATA_ENCRYPTION_KEY (32 bytes, base64) is set. */
function key(): Buffer | null {
  const raw = process.env.DATA_ENCRYPTION_KEY?.trim();
  if (!raw) return null;
  const k = Buffer.from(raw, 'base64');
  if (k.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must be 32 bytes in base64');
  return k;
}

export const isSealed = (v: string) => v.startsWith(SEALED);

/** Encrypts a value for the database; without a key it is kept as it is. */
export function seal<T extends string | null | undefined>(value: T): T {
  const k = key();
  if (!k || !value) return value;
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', k, iv);
  const text = Buffer.concat([c.update(value, 'utf8'), c.final()]);
  return (SEALED + Buffer.concat([iv, c.getAuthTag(), text]).toString('base64')) as T;
}

/** Reads a value from the database, encrypted or not. Throws rather than returning something unreadable. */
export function open<T extends string | null | undefined>(value: T): T {
  if (!value || !isSealed(value)) return value;
  const k = key();
  if (!k) throw new Error('The database has encrypted values, but DATA_ENCRYPTION_KEY is not set');
  const b = Buffer.from(value.slice(SEALED.length), 'base64');
  try {
    const d = createDecipheriv('aes-256-gcm', k, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8') as T;
  } catch {
    throw new Error('An encrypted value cannot be read: DATA_ENCRYPTION_KEY is not the key it was written with');
  }
}
