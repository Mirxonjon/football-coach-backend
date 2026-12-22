import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '@/modules/prisma/prisma.service';
import { PaymentService } from '@/modules/payments/payment.service';
import { NotificationService } from '@/modules/notification/notification.service';
import { NotificationType } from '@prisma/client';
import { planPrice } from './plan-price';

@Injectable()
export class SubscriptionCron {
  private readonly logger = new Logger(SubscriptionCron.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentService,
    private readonly notifications: NotificationService,
  ) {}

  /**
   * Runs every day at 02:00 server time.
   *   - Subscriptions expiring within the next 24h with autoPay=true → charge saved card,
   *     extend endDate by plan.durationDays.
   *   - Subscriptions expiring in 3 days or 1 day with autoPay=false → push notification
   *     (deduped by lastExpiryNoticeDay so we don't spam).
   */
  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async run() {
    const now = new Date();

    await this.processAutoRenewals(now);
    await this.processExpiryNotices(now, 3);
    await this.processExpiryNotices(now, 1);
  }

  private async processAutoRenewals(now: Date) {
    // Find subs whose endDate falls in the next 24h and have autoPay on
    const upper = new Date(now);
    upper.setDate(upper.getDate() + 1);

    const subs = await this.prisma.subscription.findMany({
      where: {
        isActive: true,
        autoPay: true,
        endDate: { gte: now, lte: upper },
        cardId: { not: null },
        // never charge an account that was deactivated
        user: { isActive: true },
      },
      include: { subscriptionsPlan: true },
    });

    for (const sub of subs) {
      if (!sub.cardId) continue;
      try {
        const card = await this.prisma.card.findUnique({ where: { id: sub.cardId } });
        if (!card || !card.isActive || !card.isVerified) {
          await this.notifyNoCard(sub.userId);
          continue;
        }

        // To'lov yozuvi avval PENDING, uning id'si Click uchun o'zgarmas kalit.
        // Cron ikki marta ishga tushsa ham bitta muddat uchun bir marta yechiladi.
        const payment = await this.payments.open(
          {
            userId: sub.userId,
            amount: planPrice(sub.subscriptionsPlan),
            subscriptionsPlansId: sub.subscriptionsPlansId,
            subscriptionId: sub.id,
            card,
          },
          async (db) => {
            const fresh = await db.subscription.findUnique({ where: { id: sub.id } });
            if (fresh?.endDate.getTime() !== sub.endDate.getTime()) throw new Error('already renewed');
          },
        );
        const result = await this.payments.pay(payment, card);
        await this.prisma.subscription.update({
          where: { id: sub.id },
          data: { lastRenewalAttemptAt: now },
        });

        // Noaniq javob: to'lov PENDING qoladi, holati Click'dan so'raladi (PaymentService.reconcile).
        if (result.status === 'paid') {
          await this.notifications.sendToUser(sub.userId, {
            title: 'Obuna yangilandi',
            body: 'Obunangiz avtomatik ravishda yangilandi. Rahmat!',
            type: NotificationType.SUBSCRIPTION,
            data: { subscriptionId: sub.id },
          });
        } else if (result.status === 'failed') {
          await this.notifications.sendToUser(sub.userId, {
            title: "Avtomatik to'lov amalga oshmadi",
            body: result.tokenDead
              ? "Saqlangan kartangizning tokeni eskirgan. Obunani davom ettirish uchun ilovada kartani qayta qo'shing."
              : "Obunangizni yangilashda xatolik yuz berdi. Iltimos, kartangizni tekshiring va qo'lda to'lovni amalga oshiring.",
            type: NotificationType.SUBSCRIPTION,
            data: {
              subscriptionId: sub.id,
              errorCode: result.errorCode ?? '',
            },
          });
        }
      } catch (err: any) {
        this.logger.error(`Auto-renew failed for subscription ${sub.id}: ${err?.message}`);
      }
    }
  }

  private async processExpiryNotices(now: Date, daysBefore: number) {
    // Subscriptions ending in [daysBefore, daysBefore + 1) days, autoPay off, not yet notified for this threshold.
    const start = new Date(now);
    start.setDate(start.getDate() + daysBefore);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    const subs = await this.prisma.subscription.findMany({
      where: {
        isActive: true,
        autoPay: false,
        endDate: { gte: start, lt: end },
        OR: [
          { lastExpiryNoticeDay: null },
          { lastExpiryNoticeDay: { gt: daysBefore } },
        ],
      },
    });

    for (const sub of subs) {
      try {
        await this.notifications.sendToUser(sub.userId, {
          title: 'Obuna tugash arafasida',
          body:
            daysBefore === 1
              ? "Obunangiz ertaga tugaydi. Uzilishlarning oldini olish uchun to'lovni amalga oshiring yoki avto-to'lovni yoqing."
              : `Obunangiz ${daysBefore} kundan keyin tugaydi. To'lovni amalga oshiring yoki avto-to'lovni yoqing.`,
          type: NotificationType.SUBSCRIPTION,
          data: { subscriptionId: sub.id, daysLeft: daysBefore },
        });
        await this.prisma.subscription.update({
          where: { id: sub.id },
          data: { lastExpiryNoticeDay: daysBefore },
        });
      } catch (err: any) {
        this.logger.error(
          `Expiry notice (d-${daysBefore}) failed for subscription ${sub.id}: ${err?.message}`,
        );
      }
    }
  }

  private async notifyNoCard(userId: number) {
    await this.notifications.sendToUser(userId, {
      title: "Avto-to'lov uchun karta topilmadi",
      body: "Obunani yangilash uchun saqlangan karta yo'q. Iltimos, karta qo'shing.",
      type: NotificationType.SUBSCRIPTION,
    });
  }
}
