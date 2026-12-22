import { randomBytes } from 'crypto';
import { isSealed, open, seal } from './sealed';

const KEY = randomBytes(32).toString('base64');
afterEach(() => delete process.env.DATA_ENCRYPTION_KEY);

it('without a key values are kept as they are', () => {
  expect(seal('astma')).toBe('astma');
  expect(open('astma')).toBe('astma');
});

it('with a key values are encrypted and read back, old plain ones included', () => {
  process.env.DATA_ENCRYPTION_KEY = KEY;
  const text = "O'pka shamollashi, аллергия ⚽".repeat(100);
  const sealed = seal(text);
  expect(isSealed(sealed)).toBe(true);
  expect(seal(text)).not.toBe(sealed);
  expect(open(sealed)).toBe(text);
  expect(open('astma')).toBe('astma');
  expect([seal(null), seal(undefined), seal(''), open(null)]).toEqual([null, undefined, '', null]);
});

it('a missing, wrong or malformed key is an error, not an unreadable value', () => {
  process.env.DATA_ENCRYPTION_KEY = KEY;
  const sealed = seal('astma');
  process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString('base64');
  expect(() => open(sealed)).toThrow('not the key');
  delete process.env.DATA_ENCRYPTION_KEY;
  expect(() => open(sealed)).toThrow('not set');
  process.env.DATA_ENCRYPTION_KEY = 'short';
  expect(() => seal('x')).toThrow('32 bytes');
});
