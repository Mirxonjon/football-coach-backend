import { Logger } from '@nestjs/common';

const logger = new Logger('Telegram');

export type TelegramButton = { text: string; web_app: { url: string } };

/** A message from the bot to a person's chat, each button on its own row. */
export async function tellTelegram(token: string, chat: string, text: string, buttons: TelegramButton[] = []): Promise<'sent' | 'blocked' | 'failed'> {
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: chat, text, link_preview_options: { is_disabled: true },
      ...(buttons.length ? { reply_markup: { inline_keyboard: buttons.map((b) => [b]) } } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  const body: any = res ? await res.json().catch(() => null) : null;
  if (body?.ok) return 'sent';
  logger.warn(`sendMessage failed code=${body?.error_code} ${body?.description ?? 'no answer'}`);
  // 403: never started the bot or blocked it; 400 "chat not found": never opened it
  return body?.error_code === 403 || /chat not found/i.test(body?.description ?? '') ? 'blocked' : 'failed';
}
