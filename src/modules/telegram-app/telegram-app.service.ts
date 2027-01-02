import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, ServiceUnavailableException, UnauthorizedException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import { TelegramConnectDto, TelegramStopDto } from '@/types/telegram-app/telegram-connect.dto';
import { verifyInitData } from '../auth/telegram-init-data';
import { PrismaService } from '../prisma/prisma.service';
import { helloText, startText } from './reminder';
import { tellTelegram } from './tell-telegram';
import { fromTelegram, setWebhook } from './webhook';

const CONNECT_MIN = 15;
const hash = (code: string) => crypto.createHash('sha256').update(code).digest('hex');
/** "aziz.k@gmail.com" → "az***@gmail.com": enough to know one's own account, not to learn somebody else's. */
const maskEmail = (e: string | null) => e?.replace(/^(.{0,2}).*(@.*)$/, '$1***$2') ?? null;

/** The coach's chat with the bot: files from the Mini App (downloads do not work inside Telegram) and the consent to messages. */
@Injectable()
export class TelegramAppService implements OnApplicationBootstrap {
  private readonly logger = new Logger(TelegramAppService.name);
  constructor(private readonly prisma: PrismaService) {}

  /** Only the live server: the address is its own. Not awaited, the API must start without Telegram too. */
  onApplicationBootstrap() {
    const t = process.env.TELEGRAM_BOT_TOKEN;
    if (t && process.env.NODE_ENV === 'production') void setWebhook(t);
  }

  private token() {
    const t = process.env.TELEGRAM_BOT_TOKEN;
    if (!t) throw new ServiceUnavailableException('Telegram bot is not set up');
    return t;
  }

  // ── the coach's side, signed in on the site ──
  async status(userId: number) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { telegramId: true, telegramNotifyAt: true } });
    return { on: !!u?.telegramId && !!u.telegramNotifyAt };
  }

  /** A new one-time code for the link to the bot; an older one stops working. */
  async connect(userId: number) {
    this.token();
    const code = crypto.randomBytes(18).toString('base64url');
    const data = { codeHash: hash(code), expiresAt: new Date(Date.now() + CONNECT_MIN * 60_000) };
    await this.prisma.telegramConnect.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    return { code };
  }

  async off(userId: number) {
    await this.prisma.user.update({ where: { id: userId }, data: { telegramNotifyAt: null } });
    return { on: false };
  }

  // ── in Telegram: who it is comes only from Telegram's signature, the account only from the code ──
  private telegramUser(dto: TelegramStopDto) {
    const u = verifyInitData(dto.initData, this.token());
    if (!u) throw new UnauthorizedException('Invalid Telegram data');
    return u;
  }
  private async account(code: string) {
    const c = await this.prisma.telegramConnect.findUnique({ where: { codeHash: hash(code) }, include: { user: true } });
    if (!c || c.expiresAt < new Date() || !c.user.isActive) throw new NotFoundException('This link no longer works');
    return c.user;
  }

  /** Whose account the code is for: shown before the coach agrees. */
  async connectPage(dto: TelegramConnectDto) {
    this.telegramUser(dto);
    const u = await this.account(dto.code);
    return { name: [u.firstName, u.lastName].filter(Boolean).join(' ') || null, email: maskEmail(u.email) };
  }

  /** The coach pressed "I agree": the account is linked to this Telegram and the bot may write. */
  async connectAccept(dto: TelegramConnectDto) {
    const tg = this.telegramUser(dto);
    const user = await this.account(dto.code);
    // Never swap the Telegram of an account: whoever holds the linked Telegram can sign in to it.
    const taken = new ConflictException('This Telegram or this account is linked already');
    try {
      const { count } = await this.prisma.user.updateMany({
        where: { id: user.id, OR: [{ telegramId: null }, { telegramId: tg.id }] },
        data: { telegramId: tg.id, telegramNotifyAt: new Date() },
      });
      if (!count) throw taken;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw taken;
      throw e;
    }
    const hello = helloText(user.language === 'RU' ? 'ru' : 'uz');
    // not allowed to write: the code stays, so the coach can allow it and press again
    if ((await tellTelegram(this.token(), tg.id, hello.text, hello.buttons)) === 'blocked') {
      await this.off(user.id);
      return { canWrite: false };
    }
    await this.prisma.telegramConnect.deleteMany({ where: { codeHash: hash(dto.code) } });
    this.logger.log(`[TELEGRAM] messages on userId=${user.id}`);
    return { canWrite: true };
  }

  /** "Stop the messages" under a message of the bot. The account stays linked. */
  async stop(dto: TelegramStopDto) {
    await this.prisma.user.updateMany({ where: { telegramId: this.telegramUser(dto).id }, data: { telegramNotifyAt: null } });
    return { on: false };
  }

  /** What people write to the bot: only Start in a private chat is answered. */
  async update(secret: unknown, body: any) {
    const token = this.token();
    if (!fromTelegram(secret, token)) throw new ForbiddenException();
    const m = body?.message;
    if (m?.chat?.type === 'private' && Number.isSafeInteger(m.chat.id) && typeof m.text === 'string' && /^\/start(\s|$)/.test(m.text)) {
      const hi = startText(String(m.from?.language_code ?? '').startsWith('ru') ? 'ru' : 'uz');
      await tellTelegram(token, String(m.chat.id), hi.text, hi.buttons);
    }
    return { ok: true };
  }

  async sendFile(userId: number, file: Express.Multer.File, caption?: string) {
    const token = this.token();
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { telegramId: true } });
    if (!user?.telegramId) throw new ConflictException('Open the site from the Telegram bot first');
    const form = new FormData();
    form.append('chat_id', user.telegramId);
    if (caption) form.append('caption', caption.slice(0, 1000));
    form.append('document', new Blob([file.buffer], { type: file.mimetype }), file.originalname.replace(/[\r\n"]/g, ' ').slice(0, 120));
    const res = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: 'POST', body: form, signal: AbortSignal.timeout(60_000) }).catch(() => null);
    const body: any = res ? await res.json().catch(() => null) : null;
    if (body?.ok) return { sent: true };
    this.logger.warn(`[TG] sendDocument failed userId=${userId} code=${body?.error_code} ${body?.description ?? 'no answer'}`);
    // 403: the coach has not started the bot or blocked it
    if (body?.error_code === 403) throw new ConflictException('Start the bot in Telegram, then try again');
    throw new UnprocessableEntityException('Telegram did not accept the file');
  }
}
