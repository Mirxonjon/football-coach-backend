import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma, WalletTransaction } from '@prisma/client';
import { PrismaService } from '@/modules/prisma/prisma.service';
import { firstPurchaseBonusDays } from '@/modules/subscription/first-purchase-bonus';
import { planPrice } from '@/modules/subscription/plan-price';
import { ClickProvider, clickErrorText, isTokenDeadError } from './providers/click.provider';

type Db = Prisma.TransactionClient;
type NewPayment = {
  userId: number;
  amount: number;
  bookId?: number;
  subscriptionsPlansId?: number;
  /** Set for an auto-renewal: the subscription to extend. */
  subscriptionId?: number;
  autoPay?: boolean;
  card: { id: number; last4?: string } | null;
};
export type PayOutcome = {
  status: 'paid' | 'failed' | 'unknown';
  errorCode?: string;
  errorMessage?: string;
  tokenDead?: boolean;
};

/** Namespace of the per-user advisory lock. */
const LOCK = 4021;
/** While a payment's result is unknown, the same purchase is not charged again for this long. */
const HOLD_MS = 60 * 60_000;
/** Younger payments may still be waiting for Click's answer (longer than the request timeout). */
const IN_FLIGHT_MS = 2 * 60_000;
const RECONCILE_MS = 24 * 60 * 60_000;

/** 423, because the mobile app reads 409 as "already bought" and 402 as "not paid": both would be wrong here. */
const pendingError = () =>
  new HttpException(
    {
      message:
        "To'lovingiz tekshirilmoqda. Qayta to'lamang: pul yechilgan bo'lsa, xarid bir necha daqiqada o'zi ochiladi.",
      error: 'PAYMENT_PENDING',
    },
    423,
  );

/**
 * Every purchase goes through here: open (PENDING) → pay (charge) → settle (SUCCESS + the product).
 * The Click callback, the status check and the admin finish a payment with the same settle().
 */
@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly click: ClickProvider,
  ) {}

  /** Creates the PENDING payment. Parallel requests of one user queue up, `check` runs inside that queue. */
  async open(p: NewPayment, check: (db: Db) => Promise<void>): Promise<WalletTransaction> {
    const unfinished: Prisma.WalletTransactionWhereInput = {
      userId: p.userId,
      status: 'PENDING',
      provider: 'click',
      createdAt: { gte: new Date(Date.now() - HOLD_MS) },
      ...(p.bookId ? { bookId: p.bookId } : { subscriptionsPlansId: { not: null } }),
    };
    const old = await this.prisma.walletTransaction.findFirst({ where: unfinished });
    if (old && Date.now() - old.createdAt.getTime() > IN_FLIGHT_MS) await this.resolve(old);

    return this.prisma.$transaction(async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK}::int, ${p.userId}::int)`;
      await check(db);
      if (await db.walletTransaction.findFirst({ where: unfinished })) throw pendingError();
      const { card, ...data } = p;
      return db.walletTransaction.create({
        data: {
          ...data,
          cardId: card?.id ?? null,
          cardLast4: card?.last4 ?? null,
          provider: card ? 'click' : null,
          status: 'PENDING',
        },
      });
    });
  }

  /** Charges the card and finishes the payment. An unclear answer leaves it PENDING for reconcile(). */
  async pay(payment: WalletTransaction, card: { id: number; token: string }): Promise<PayOutcome> {
    const { id } = payment;
    const charge = await this.click.charge(payment.amount, card.token, String(id));

    if (charge.success) {
      try {
        await this.settle(id, charge.externalId);
        return { status: 'paid' };
      } catch (err: any) {
        this.logger.error(`Payment ${id} was charged but not settled, will be retried: ${err?.message}`);
        return { status: 'unknown' };
      }
    }

    if (charge.unknown) {
      this.logger.error(`Payment ${id}: Click's answer is unclear (${charge.errorCode}: ${charge.errorMessage})`);
      await this.prisma.walletTransaction.updateMany({
        where: { id, status: 'PENDING' },
        data: { errorCode: 'unknown', errorMessage: "To'lov holati tekshirilmoqda" },
      });
      return { status: (await this.isPaid(id)) ? 'paid' : 'unknown' };
    }

    // Click's callback may have finished it before this answer arrived.
    if (!(await this.fail(id, charge.errorCode, charge.errorMessage)) && (await this.isPaid(id))) {
      return { status: 'paid' };
    }
    const tokenDead = isTokenDeadError(charge.errorCode, charge.errorMessage);
    if (tokenDead) {
      await this.prisma.card.update({ where: { id: card.id }, data: { isActive: false } });
    }
    return { status: 'failed', errorCode: charge.errorCode, errorMessage: charge.errorMessage, tokenDead };
  }

  /** pay() for a person who is waiting: anything but success becomes an HTTP error. */
  async payOrThrow(payment: WalletTransaction, card: { id: number; token: string }) {
    const r = await this.pay(payment, card);
    if (r.status === 'paid') return;
    if (r.status === 'unknown') throw pendingError();
    throw new HttpException(
      {
        message: r.tokenDead
          ? "Saqlangan kartaning tokeni eskirgan — iltimos, kartani qayta qo'shing"
          : clickErrorText(r.errorCode, r.errorMessage),
        error: r.tokenDead ? 'CARD_TOKEN_EXPIRED' : 'PAYMENT_FAILED',
        errorCode: r.errorCode,
        errorMessage: r.errorMessage,
      },
      HttpStatus.PAYMENT_REQUIRED,
    );
  }

  /** PENDING → SUCCESS and the product, all or nothing. Calling it again gives nothing twice. */
  async settle(id: number, externalId?: string | null): Promise<{ settled: boolean; payment: WalletTransaction }> {
    return this.prisma.$transaction(async (db) => {
      const { count } = await db.walletTransaction.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: 'SUCCESS', errorCode: null, errorMessage: null },
      });
      if (externalId) {
        await db.walletTransaction.updateMany({ where: { id, status: 'SUCCESS' }, data: { externalId } });
      }
      if (count) await this.grant(db, await db.walletTransaction.findUniqueOrThrow({ where: { id } }));
      return { settled: count > 0, payment: await db.walletTransaction.findUniqueOrThrow({ where: { id } }) };
    });
  }

  /** PENDING → FAILED. False when the payment was already finished: a paid one is never overwritten. */
  async fail(id: number, errorCode?: string | null, errorMessage?: string | null, externalId?: string) {
    const { count } = await this.prisma.walletTransaction.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        status: 'FAILED',
        errorCode: errorCode ?? null,
        errorMessage: errorMessage ?? null,
        ...(externalId && { externalId }),
      },
    });
    return count > 0;
  }

  /** Payments left without an answer: asks Click what happened to them. */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async reconcile() {
    const now = Date.now();
    const left = await this.prisma.walletTransaction.findMany({
      where: {
        status: 'PENDING',
        provider: 'click',
        createdAt: { gte: new Date(now - RECONCILE_MS), lte: new Date(now - IN_FLIGHT_MS) },
        OR: [{ bookId: { not: null } }, { subscriptionsPlansId: { not: null } }],
      },
      take: 50,
    });
    for (const p of left) await this.resolve(p);
  }

  private async resolve(p: WalletTransaction) {
    try {
      const r = await this.click.paymentStatus(String(p.id), p.createdAt);
      if (r.state === 'paid') await this.settle(p.id, r.externalId);
      if (r.state === 'failed') await this.fail(p.id, r.errorCode, "To'lov amalga oshmadi", r.externalId);
      this.logger.log(`Payment ${p.id}: Click status check says ${r.state}`);
    } catch (err: any) {
      this.logger.error(`Payment ${p.id}: status check failed: ${err?.message}`);
    }
  }

  private async isPaid(id: number) {
    const row = await this.prisma.walletTransaction.findUnique({ where: { id }, select: { status: true } });
    return row?.status === 'SUCCESS';
  }

  private async grant(db: Db, p: WalletTransaction) {
    if (p.bookId) {
      const key = { userId: p.userId, bookId: p.bookId };
      const owned = await db.userBook.findUnique({ where: { userId_bookId: key } });
      if (owned) this.logger.error(`Payment ${p.id}: user ${p.userId} already owns book ${p.bookId}, refund needed`);
      else await db.userBook.create({ data: { ...key, transactionId: p.id } });
      return;
    }
    if (!p.subscriptionsPlansId) return;
    const plan = await db.subscriptionPlan.findUnique({ where: { id: p.subscriptionsPlansId } });
    if (!plan) return;
    const addDays = (from: Date, days: number) => {
      const d = new Date(from);
      d.setDate(d.getDate() + days);
      return d;
    };

    const renewed = p.subscriptionId && (await db.subscription.findUnique({ where: { id: p.subscriptionId } }));
    if (renewed) {
      await db.subscription.update({
        where: { id: renewed.id },
        // Paid after the end (a retry): the days without access are not counted.
        data: {
          endDate: addDays(new Date(Math.max(renewed.endDate.getTime(), Date.now())), plan.durationDays),
          lastExpiryNoticeDay: null,
          isActive: true,
        },
      });
      return;
    }

    const now = new Date();
    let from = now;
    if (p.amount > 0) {
      const active = await db.subscription.findMany({
        where: { userId: p.userId, isActive: true, endDate: { gte: now } },
        include: { subscriptionsPlan: true },
      });
      const isFree = (s: (typeof active)[number]) => planPrice(s.subscriptionsPlan) <= 0;
      const free = active.filter(isFree);
      if (free.length) {
        // A running free plan is replaced by the paid one.
        await db.subscription.updateMany({ where: { id: { in: free.map((s) => s.id) } }, data: { isActive: false } });
      }
      // A late payment on top of a running paid plan adds its days after it, so none are lost.
      for (const s of active) if (!isFree(s) && s.endDate > from) from = s.endDate;
    }
    const bonusDays = await firstPurchaseBonusDays(db, p);
    const sub = await db.subscription.create({
      data: {
        userId: p.userId,
        subscriptionsPlansId: plan.id,
        startDate: now,
        endDate: addDays(from, plan.durationDays + bonusDays),
        isActive: true,
        autoPay: p.autoPay && !!p.cardId,
        cardId: p.cardId,
      },
    });
    await db.walletTransaction.update({ where: { id: p.id }, data: { subscriptionId: sub.id } });
  }
}
