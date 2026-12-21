import * as crypto from 'crypto';

export interface TelegramUser {
  id: string;
  firstName?: string;
  lastName?: string;
  photoUrl?: string;
  lang?: string;
}

/**
 * Checks Telegram Mini App init data (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app):
 * the hash must be HMAC-SHA256 of the sorted fields with the key HMAC-SHA256("WebAppData", botToken),
 * and the data must be fresh. Returns the Telegram user, or null when anything is off.
 */
export function verifyInitData(initData: string, botToken: string, maxAgeSec = 24 * 3600, now = Date.now()): TelegramUser | null {
  let params: URLSearchParams;
  try { params = new URLSearchParams(initData); } catch { return null; }
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  params.delete('hash');
  const check = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const want = crypto.createHmac('sha256', key).update(check).digest();
  if (!crypto.timingSafeEqual(want, Buffer.from(hash, 'hex'))) return null;
  const authDate = Number(params.get('auth_date'));
  if (!authDate || now / 1000 - authDate > maxAgeSec) return null;
  try {
    const u = JSON.parse(params.get('user') ?? '');
    if (!u || !Number.isSafeInteger(u.id) || u.id <= 0) return null;
    const s = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined);
    return { id: String(u.id), firstName: s(u.first_name, 100), lastName: s(u.last_name, 100), photoUrl: s(u.photo_url, 500), lang: s(u.language_code, 10) };
  } catch {
    return null;
  }
}
