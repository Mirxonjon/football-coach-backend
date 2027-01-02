import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '@/modules/prisma/prisma.service';
import { PaymentService } from '@/modules/payments/payment.service';
import { NotificationService } from '@/modules/notification/notification.service';
import { NotificationType } from '@prisma/client';
import { planPrice } from './plan-price';

const DAY_MS = 86_400_000;
/** A failed auto-renewal is tried again once a day for this many days after the subscription ended. */
const RETRY_DAYS = 3;

/** A free trial has no auto-payment, so it is told about the plans instead. */
export function expiryText(daysLeft: number, trial: boolean) {
  const uz = trial ? 'Bepul sinovingiz' : 'Obunangiz';
  const ru = trial ? 'Бесплатный период' : 'Подписка';
  if (daysLeft === 0) {
    return {
      title: `${uz} tugadi`,
      body: "Ma'lumotlaringiz saqlangan. Davom etish uchun tarif tanlang.",
      titleRu: trial ? 'Бесплатный период закончился' : 'Подписка закончилась',
      bodyRu: 'Ваши данные сохранены. Чтобы продолжить, выберите тариф.',
    };
  }
  return {
    title: daysLeft === 1 ? `${uz} ertaga tugaydi` : `${uz} ${daysLeft} kundan keyin tugaydi`,
    body: trial
      ? "Ma'lumotlaringiz saqlanadi. Uzilib qolmasligi uchun tarif tanlang."
      : "Uzilib qolmasligi uchun avto-to'lovni yoqing yoki tugagach obunani qaytadan oling.",
    titleRu: daysLeft === 1 ? `${ru} закончится завтра` : `${ru} закончится через ${daysLeft} дня`,
    bodyRu: trial
      ? 'Ваши данные сохранятся. Чтобы не прерываться, выберите тариф.'
      : 'Чтобы не прерываться, включите автоплатёж или оформите подписку заново, когда она закончится.',
  };
}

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
   *     extend endDate by plan.durationDays. A failed charge is retried daily, up to 3 days after the end.
   *   - Subscriptions expiring in 3 days or 1 day with autoPay=false → notification
   *     (deduped by lastExpiryNoticeDay so we don't spam).
   * "It is over" goes out within the hour: see runEnded.
   */
  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async run() {
    const now = new Date();

    await this.processAutoRenewals(now);
    await this.processExpiryNotices(now, 3);
    await this.processExpiryNotices(now, 1);
  }

  @Cron(CronExpression.EVERY_HOUR)
  async runEnded() {
    await this.processExpiryNotices(new Date(), 0);
  }

  private async processAutoRenewals(now: Date) {
    // Subs ending in the next 24h, and those that ended lately and could not be charged yet
    const upper = new Date(now);
    upper.setDate(upper.getDate() + 1);

    const subs = await this.prisma.subscription.findMany({
      where: {
        isActive: true,
        autoPay: true,
        endDate: { gte: new Date(now.getTime() - RETRY_DAYS * DAY_MS), lte: upper },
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
            // Takes today's attempt; nothing to take if it was renewed, switched off or tried already.
            const { count } = await db.subscription.updateMany({
              where: {
                id: sub.id,
                endDate: sub.endDate,
                isActive: true,
                autoPay: true,
                OR: [
                  { lastRenewalAttemptAt: null },
                  { lastRenewalAttemptAt: { lt: new Date(now.getTime() - DAY_MS / 2) } },
                ],
              },
              data: { lastRenewalAttemptAt: now },
            });
            if (!count) throw new Error('renewed, switched off or already tried today');
            // The person bought a new subscription after this one ended.
            const another = await db.subscription.findFirst({
              where: { userId: sub.userId, id: { not: sub.id }, isActive: true, endDate: { gte: now } },
            });
            if (sub.endDate < now && another) throw new Error('replaced by another subscription');
            // Yesterday's answer is still unclear: the money may already be taken.
            const unclear = await db.walletTransaction.findFirst({
              where: {
                subscriptionId: sub.id,
                status: 'PENDING',
                createdAt: { gte: new Date(now.getTime() - 10 * DAY_MS) },
              },
            });
            if (unclear) throw new Error('the previous payment is still being checked');
          },
        );
        const result = await this.payments.pay(payment, card);

        // Noaniq javob: to'lov PENDING qoladi, holati Click'dan so'raladi (PaymentService.reconcile).
        if (result.status === 'paid') {
          await this.notifications.sendToUser(sub.userId, {
            title: 'Obuna yangilandi',
            body: 'Obunangiz avtomatik ravishda yangilandi. Rahmat!',
            titleRu: 'Подписка продлена',
            bodyRu: 'Ваша подписка продлена автоматически. Спасибо!',
            type: NotificationType.PAYMENT,
            data: { subscriptionId: sub.id },
          });
        } else if (result.status === 'failed') {
          await this.notifications.sendToUser(sub.userId, {
            title: "Avtomatik to'lov amalga oshmadi",
            titleRu: 'Автоплатёж не прошёл',
            bodyRu: result.tokenDead
              ? 'Сохранённая карта больше не действует. Чтобы продолжить подписку, добавьте карту заново.'
              : now.getTime() - sub.endDate.getTime() < (RETRY_DAYS - 1) * DAY_MS
                ? 'Оплата за продление не прошла. Проверьте, есть ли деньги на карте: завтра попробуем ещё раз. Чтобы остановить, удалите карту.'
                : 'Оплата за продление не прошла, больше попыток не будет. Чтобы продолжить, оформите подписку заново.',
            body: result.tokenDead
              ? "Saqlangan kartangizning tokeni eskirgan. Obunani davom ettirish uchun ilovada kartani qayta qo'shing."
              : now.getTime() - sub.endDate.getTime() < (RETRY_DAYS - 1) * DAY_MS
                ? "Obunani yangilash uchun to'lov o'tmadi. Kartangizda mablag' borligini tekshiring, ertaga yana urinamiz. To'xtatish uchun kartani o'chiring."
                : "Obunani yangilash uchun to'lov o'tmadi va boshqa urinilmaydi. Davom ettirish uchun obunani qaytadan oling.",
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

  /** `daysBefore` 0 = the subscription ended within the last 24 hours. */
  private async processExpiryNotices(now: Date, daysBefore: number) {
    // Subscriptions ending in [daysBefore, daysBefore + 1) days, autoPay off, not yet notified for this threshold.
    const start = new Date(now);
    start.setDate(start.getDate() + (daysBefore || -1));
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    const subs = await this.prisma.subscription.findMany({
      where: {
        isActive: true,
        autoPay: false,
        endDate: { gte: start, lt: end },
        // somebody who already has a later subscription loses nothing
        user: { isActive: true, subscriptions: { none: { isActive: true, endDate: { gte: end } } } },
        OR: [
          { lastExpiryNoticeDay: null },
          { lastExpiryNoticeDay: { gt: daysBefore } },
        ],
      },
      include: { subscriptionsPlan: true },
    });

    for (const sub of subs) {
      try {
        await this.notifications.sendToUser(sub.userId, {
          ...expiryText(daysBefore, planPrice(sub.subscriptionsPlan) <= 0),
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
      titleRu: 'Не найдена карта для автоплатежа',
      bodyRu: 'Нет сохранённой карты для продления подписки. Пожалуйста, добавьте карту.',
      type: NotificationType.SUBSCRIPTION,
    });
  }
}
