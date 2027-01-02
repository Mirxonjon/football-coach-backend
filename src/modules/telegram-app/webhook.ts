import { Logger } from '@nestjs/common';
import * as crypto from 'crypto';

/** Telegram delivers what people write to the bot here; the address is public, so Telegram adds our secret to every call. */
const WEBHOOK = 'https://api.profootball.uz/v1/telegram/webhook';
const logger = new Logger('Telegram');

/** Made from the bot token, so there is no second secret to keep; the token cannot be read back from it. */
export const webhookSecret = (token: string) => crypto.createHmac('sha256', token).update('webhook').digest('hex');

export function fromTelegram(header: unknown, token: string): boolean {
  const want = Buffer.from(webhookSecret(token)), got = Buffer.from(typeof header === 'string' ? header : '');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/** Tells Telegram where to deliver. An address somebody else gave the bot is never replaced. */
export async function setWebhook(token: string): Promise<void> {
  const call = async (method: string, body: object = {}) => {
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    return (r ? await r.json().catch(() => null) : null) as any;
  };
  const info = await call('getWebhookInfo');
  if (!info?.ok) return logger.warn('Webhook not set: Telegram did not answer');
  if (info.result?.url && info.result.url !== WEBHOOK) return logger.warn('Webhook not set: the bot already delivers to another address');
  const r = await call('setWebhook', { url: WEBHOOK, secret_token: webhookSecret(token), allowed_updates: ['message'] });
  if (r?.ok) logger.log('Webhook is set');
  else logger.warn(`Webhook not set: ${r?.description ?? 'no answer'}`);
}
