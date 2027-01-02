import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { PrismaService } from '../prisma/prisma.service';
import { ageRange, day2Text, dueReminder, Lang, planBand, tashkentDay, trialText, weeklyText } from './reminder';
import { tellTelegram } from './tell-telegram';

const PHASES = ['warm', 'main', 'cool'];

/** The bot's messages to the coaches who agreed to them (reminder.ts says what and when). */
@Injectable()
export class TelegramReminderCron {
  private readonly logger = new Logger(TelegramReminderCron.name);
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService) {}

  /** At 10:00 in Tashkent; 11:00 and 12:00 only pick up what Telegram did not take the first time. */
  @Cron('0 10-12 * * *', { timeZone: 'Asia/Tashkent' })
  async run(now = new Date()) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) return;
    const users = await this.prisma.user.findMany({
      where: { isActive: true, telegramId: { not: null }, telegramNotifyAt: { not: null } },
      select: {
        id: true, telegramId: true, firstName: true, language: true,
        coachProfile: { select: { data: true } },
        subscriptions: { where: { subscriptionsPlan: { basePrice: { lte: 0 } } }, orderBy: { id: 'desc' }, take: 1, select: { startDate: true, endDate: true } },
        telegramMessages: { select: { kind: true, createdAt: true } },
        _count: { select: { trainingSessions: true } },
      },
    });
    let sent = 0;
    // one after another: Telegram takes about 30 messages a second
    for (const u of users) {
      try {
        const kind = dueReminder({ trial: u.subscriptions[0] ?? null, paid: await this.access.hasPaidAccess(u.id), sent: u.telegramMessages }, now);
        if (!kind) continue;
        const msg = await this.write(kind, u.language === 'RU' ? 'ru' : 'uz', u.firstName, (u.coachProfile?.data as { ages?: unknown } | null)?.ages, u._count.trainingSessions > 0, now);
        if (!msg) continue;
        // the record is made first: if two rounds run at once, the second one cannot make it and sends nothing
        const row = await this.prisma.telegramMessage.create({ data: { userId: u.id, kind, createdAt: now } });
        const r = await tellTelegram(token, u.telegramId!, msg.text, msg.buttons);
        if (r === 'sent') { sent++; continue; }
        await this.prisma.telegramMessage.delete({ where: { id: row.id } });
        // the coach stopped the bot: that is a "no" too, the site offers to connect again
        if (r === 'blocked') await this.prisma.user.update({ where: { id: u.id }, data: { telegramNotifyAt: null } });
      } catch (e: any) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') continue;
        this.logger.error(`Reminder failed userId=${u.id}: ${e?.message}`);
      }
    }
    if (sent) this.logger.log(`[TELEGRAM] reminders sent=${sent}`);
  }

  private async write(kind: NonNullable<ReturnType<typeof dueReminder>>, l: Lang, name: string | null, ages: unknown, hasSessions: boolean, now: Date) {
    if (kind === 'trial1' || kind === 'trial0') return trialText(l, kind === 'trial0', await this.prisma.drill.count({ where: { isActive: true, isFree: true } }));
    if (kind === 'day2') return day2Text(l, name?.trim() || null, await this.plan(l, ages, hasSessions));
    const free = await this.prisma.drill.findMany({
      where: { isActive: true, isFree: true }, orderBy: { id: 'asc' },
      select: { id: true, titleUz: true, titleRu: true, durationMin: true, ageLabel: true },
    });
    const mine = ageRange(ages);
    const fit = mine ? free.filter((d) => { const r = ageRange(d.ageLabel); return r && r[0] <= mine[1] && r[1] >= mine[0]; }) : free;
    const list = fit.length ? fit : free;
    if (!list.length) return null;
    const d = list[Math.floor(tashkentDay(now) / 7) % list.length];
    return weeklyText(l, { id: d.id, title: l === 'ru' ? d.titleRu : d.titleUz, minutes: d.durationMin });
  }

  /** The coach's age: the first ready session, or the second for a coach who already has one of their own. */
  private async plan(l: Lang, ages: unknown, hasSessions: boolean) {
    const rows = await this.prisma.planTemplate.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { key: true, ages: true, data: true } });
    const band = planBand(ages, [...new Set(rows.map((r) => r.ages))]);
    const list = rows.filter((r) => r.ages === band);
    const row = (hasSessions && list[1]) || list[0];
    if (!row) return null;
    const data = (row.data ?? {}) as { title?: Record<Lang, string>; phases?: Record<string, string[]> };
    const keys = PHASES.flatMap((p) => data.phases?.[p] ?? []);
    const drills = await this.prisma.drill.findMany({ where: { sourceId: { in: keys } }, select: { sourceId: true, durationMin: true } });
    const min = new Map(drills.map((d) => [d.sourceId, d.durationMin ?? 0]));
    return { key: row.key, ages: row.ages, title: data.title?.[l] ?? data.title?.uz ?? row.key, minutes: keys.reduce((a, k) => a + (min.get(k) ?? 0), 0) };
  }
}
