import { ConflictException, Injectable, Logger, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** Files the Mini App sends to the coach's own chat with the bot (downloads do not work inside Telegram). */
@Injectable()
export class TelegramAppService {
  private readonly logger = new Logger(TelegramAppService.name);
  constructor(private readonly prisma: PrismaService) {}

  async sendFile(userId: number, file: Express.Multer.File, caption?: string) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) throw new ServiceUnavailableException('Telegram bot is not set up');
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
