import { TelegramAppService } from './telegram-app.service';
import { fromTelegram, setWebhook, webhookSecret } from './webhook';

const TOKEN = '123:TEST';
const answer = (o: object) => new Response(JSON.stringify(o));

describe('what people write to the bot', () => {
  const calls: { url: string; body: any }[] = [];
  let webhookUrl = '';
  const realFetch = global.fetch, realToken = process.env.TELEGRAM_BOT_TOKEN;
  beforeEach(() => {
    calls.length = 0; webhookUrl = ''; process.env.TELEGRAM_BOT_TOKEN = TOKEN;
    global.fetch = (async (url: string, o: any) => { calls.push({ url, body: JSON.parse(o.body) }); return answer({ ok: true, result: { url: webhookUrl } }); }) as any;
  });
  afterAll(() => { global.fetch = realFetch; if (realToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = realToken; });

  const service = new TelegramAppService({} as any);
  const msg = (text: string, type = 'private', lang = 'uz') => ({ message: { text, chat: { id: 5, type }, from: { language_code: lang } } });

  it('only Telegram may call', async () => {
    for (const bad of [undefined, '', 'x', webhookSecret('other')]) {
      expect(fromTelegram(bad, TOKEN)).toBe(false);
      await expect(service.update(bad, msg('/start'))).rejects.toThrow();
    }
    expect(calls).toHaveLength(0);
  });

  it('answers Start, in the language of the person, and nothing else', async () => {
    const ok = webhookSecret(TOKEN);
    await service.update(ok, msg('/start'));
    await service.update(ok, msg('/start x', 'private', 'ru-RU'));
    expect(calls.map((c) => c.body.chat_id)).toEqual(['5', '5']);
    expect(calls[0].body.text).toContain('Assalomu alaykum');
    expect(calls[1].body.text).toContain('Здравствуйте');
    for (const b of [msg('salom'), msg('/started'), msg('/start', 'group'), {}, null, { message: {} }]) await service.update(ok, b);
    expect(calls).toHaveLength(2);
  });

  it('never replaces an address somebody else set', async () => {
    webhookUrl = 'https://other.example/hook';
    await setWebhook(TOKEN);
    expect(calls.map((c) => c.url.split('/').pop())).toEqual(['getWebhookInfo']);
    webhookUrl = '';
    await setWebhook(TOKEN);
    expect(calls.at(-1)!.body.secret_token).toBe(webhookSecret(TOKEN));
  });
});
