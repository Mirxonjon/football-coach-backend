import * as crypto from 'crypto';
import { verifyInitData } from './telegram-init-data';

const TOKEN = '123456:TEST-token';
const sign = (fields: Record<string, string>, token = TOKEN) => {
  const check = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = crypto.createHmac('sha256', key).update(check).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
};
const now = Date.UTC(2026, 11, 21);
const fresh = String(Math.floor(now / 1000) - 60);
const user = JSON.stringify({ id: 777000123, first_name: 'Ali', last_name: 'Valiyev', language_code: 'ru' });

describe('verifyInitData', () => {
  it('accepts data signed with the bot token and returns the user', () => {
    expect(verifyInitData(sign({ auth_date: fresh, query_id: 'q', user }), TOKEN, 86400, now)).toEqual({ id: '777000123', firstName: 'Ali', lastName: 'Valiyev', photoUrl: undefined, lang: 'ru' });
  });
  it('rejects another bot token, a changed field, old data and a missing hash', () => {
    expect(verifyInitData(sign({ auth_date: fresh, user }, 'other:token'), TOKEN, 86400, now)).toBeNull();
    const ok = sign({ auth_date: fresh, user });
    expect(verifyInitData(ok.replace('Ali', 'Bob'), TOKEN, 86400, now)).toBeNull();
    expect(verifyInitData(sign({ auth_date: String(Math.floor(now / 1000) - 2 * 86400), user }), TOKEN, 86400, now)).toBeNull();
    expect(verifyInitData(`auth_date=${fresh}&user=${encodeURIComponent(user)}`, TOKEN, 86400, now)).toBeNull();
    expect(verifyInitData('garbage', TOKEN, 86400, now)).toBeNull();
  });
  it('rejects a user without a proper id', () => {
    expect(verifyInitData(sign({ auth_date: fresh, user: JSON.stringify({ id: 'x' }) }), TOKEN, 86400, now)).toBeNull();
  });
});
