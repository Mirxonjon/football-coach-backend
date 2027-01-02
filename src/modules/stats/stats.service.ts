import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/modules/prisma/prisma.service';
import { PaymentStatus, Prisma } from '@prisma/client';

type DateBucketRow = { date: Date; total: number | bigint; count: number | bigint };
type CountBucketRow = { date: Date; count: number | bigint };

/** The sample coaches of prisma/seed.ts. They reached production once: their made-up payments must not count. */
const DEMO_PHONES = ['+998901111111', '+998902222222', '+998903333333', '+998904444444', '+998905555555'];
const REAL = { phone: { notIn: DEMO_PHONES } };
/** Registered coaches: no admins, no sample accounts. */
const COACH = { ...REAL, role: { name: 'USER' } };
const DEMO_IDS = Prisma.sql`SELECT "id" FROM "User" WHERE "phone" IN (${Prisma.join(DEMO_PHONES)})`;

const DAY_MS = 86_400_000;
const TASHKENT_MS = 5 * 3_600_000;

@Injectable()
export class StatsService {
  constructor(private readonly prisma: PrismaService) {}

  private resolveRange(from?: Date, to?: Date): { from: Date; to: Date } {
    const now = new Date();
    const resolvedTo = to ? this.dayEdge(to, 1) : now;
    const resolvedFrom = from
      ? this.dayEdge(from, 0)
      : new Date(resolvedTo.getTime() - 30 * 24 * 60 * 60 * 1000);
    return { from: resolvedFrom, to: resolvedTo };
  }

  /** A plain date (`2026-12-22`) means that whole Tashkent day; a full timestamp is used as it is. */
  private dayEdge(d: Date, plusDays: 0 | 1): Date {
    const ms = new Date(d).getTime();
    return new Date(ms % DAY_MS === 0 ? ms + plusDays * DAY_MS - TASHKENT_MS - plusDays : ms);
  }

  private formatDay(d: Date): string {
    // YYYY-MM-DD
    const year = d.getUTCFullYear();
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  async getOverview() {
    const now = new Date();
    const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const last30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      activeUsers,
      newUsers7d,
      newUsers30d,
      activeSubs,
      activeTrials,
      expiredSubs,
      totalSubs,
      totalSuccessAgg,
      last7dAgg,
      last30dAgg,
      pendingAgg,
      lessonsCount,
      booksCount,
      booksArchived,
      drillsCount,
      planTemplatesCount,
      trainingCatCount,
      ageCatCount,
      totalLessonProgress,
      completedLessons,
      aiChats,
      aiBookChats,
      matchesTotal,
      matchCoaches,
      parentsLinked,
      parentMessages,
      ledgerCoaches,
      telegramCoaches,
      telegramMessages,
      [back],
    ] = await Promise.all([
      this.prisma.user.count({ where: COACH }),
      this.prisma.user.count({ where: { ...COACH, isActive: true } }),
      this.prisma.user.count({ where: { ...COACH, createdAt: { gte: last7d } } }),
      this.prisma.user.count({ where: { ...COACH, createdAt: { gte: last30d } } }),
      this.prisma.subscription.count({
        where: { user: REAL, isActive: true, endDate: { gte: now } },
      }),
      this.prisma.subscription.count({
        where: { user: REAL, isActive: true, endDate: { gte: now }, subscriptionsPlan: { basePrice: 0 } },
      }),
      this.prisma.subscription.count({
        where: {
          user: REAL,
          OR: [{ isActive: false }, { endDate: { lt: now } }],
        },
      }),
      this.prisma.subscription.count({ where: { user: REAL } }),
      this.prisma.walletTransaction.aggregate({
        where: { user: REAL, status: PaymentStatus.SUCCESS },
        _sum: { amount: true },
      }),
      this.prisma.walletTransaction.aggregate({
        where: { user: REAL, status: PaymentStatus.SUCCESS, createdAt: { gte: last7d } },
        _sum: { amount: true },
      }),
      this.prisma.walletTransaction.aggregate({
        where: { user: REAL, status: PaymentStatus.SUCCESS, createdAt: { gte: last30d } },
        _sum: { amount: true },
      }),
      this.prisma.walletTransaction.aggregate({
        where: { user: REAL, status: PaymentStatus.PENDING },
        _sum: { amount: true },
      }),
      this.prisma.trainingLesson.count(),
      this.prisma.book.count({ where: { isActive: true } }),
      this.prisma.book.count({ where: { isActive: false } }),
      this.prisma.drill.count({ where: { isActive: true } }),
      this.prisma.planTemplate.count({ where: { isActive: true } }),
      this.prisma.trainingCategory.count(),
      this.prisma.ageCategory.count(),
      this.prisma.lessonProgress.count({ where: { user: REAL } }),
      this.prisma.lessonProgress.count({ where: { user: REAL, isCompleted: true } }),
      // opening a book's chat creates an empty one, so only chats with a message count
      this.prisma.aiChat.count({ where: { user: REAL, messages: { some: {} } } }),
      this.prisma.aiBookChat.count({ where: { user: REAL, messages: { some: {} } } }),
      this.prisma.match.count(),
      this.prisma.user.count({ where: { matches: { some: {} } } }),
      this.prisma.parentLink.groupBy({ by: ['telegramId'] }).then((r) => r.length),
      this.prisma.parentMessage.count(),
      this.prisma.user.count({ where: { ledger: { some: {} } } }),
      this.prisma.user.count({ where: { ...COACH, telegramNotifyAt: { not: null } } }),
      this.prisma.telegramMessage.count({ where: { user: REAL } }),
      // a new session is saved at every token refresh, so one a day after sign-up means the coach came back
      this.prisma.$queryRaw<{ returned: number; of: number }[]>`
        SELECT COUNT(*) FILTER (WHERE EXISTS (
                 SELECT 1 FROM "Session" s WHERE s."userId" = u."id" AND s."createdAt" > u."createdAt" + INTERVAL '1 day'
               ))::int AS "returned",
               COUNT(*)::int AS "of"
        FROM "User" u JOIN "Role" r ON r."id" = u."roleId"
        WHERE r."name" = 'USER' AND u."createdAt" < (NOW() AT TIME ZONE 'UTC') - INTERVAL '1 day'
          AND u."id" NOT IN (${DEMO_IDS})`,
    ]);

    return {
      users: {
        total: totalUsers,
        active: activeUsers,
        newLast7d: newUsers7d,
        newLast30d: newUsers30d,
      },
      subscriptions: {
        active: activeSubs,
        activeTrials,
        expired: expiredSubs,
        totalEver: totalSubs,
      },
      revenue: {
        totalSuccess: Number(totalSuccessAgg._sum.amount ?? 0),
        last7d: Number(last7dAgg._sum.amount ?? 0),
        last30d: Number(last30dAgg._sum.amount ?? 0),
        pendingAmount: Number(pendingAgg._sum.amount ?? 0),
      },
      content: {
        lessons: lessonsCount,
        books: booksCount,
        booksArchived,
        drills: drillsCount,
        planTemplates: planTemplatesCount,
        trainingCategories: trainingCatCount,
        ageCategories: ageCatCount,
      },
      engagement: {
        totalLessonProgress,
        completedLessons,
        aiChatsTotal: aiChats + aiBookChats,
        matchesTotal,
        matchCoaches,
        parentsLinked,
        parentMessages,
        ledgerCoaches,
        telegramCoaches,
        telegramMessages,
        returnedCoaches: back.returned,
        returnedOf: back.of,
      },
    };
  }

  // Days are Tashkent days (UTC+5 all year); `createdAt` is stored in UTC.
  async getRevenue(fromInput?: Date, toInput?: Date) {
    const { from, to } = this.resolveRange(fromInput, toInput);

    const rows = await this.prisma.$queryRaw<DateBucketRow[]>`
      SELECT
        DATE_TRUNC('day', "createdAt" + INTERVAL '5 hours') AS date,
        COALESCE(SUM("amount"), 0) AS total,
        COUNT(*) AS count
      FROM "WalletTransaction"
      WHERE "status" = 'SUCCESS'
        AND "userId" NOT IN (${DEMO_IDS})
        AND "createdAt" >= ${from}::timestamptz AT TIME ZONE 'UTC'
        AND "createdAt" <= ${to}::timestamptz AT TIME ZONE 'UTC'
      GROUP BY DATE_TRUNC('day', "createdAt" + INTERVAL '5 hours')
      ORDER BY DATE_TRUNC('day', "createdAt" + INTERVAL '5 hours') ASC
    `;

    return rows.map((row) => ({
      date: this.formatDay(new Date(row.date)),
      total: Number(row.total),
      count: Number(row.count),
    }));
  }

  async getUsersGrowth(fromInput?: Date, toInput?: Date) {
    const { from, to } = this.resolveRange(fromInput, toInput);

    const rows = await this.prisma.$queryRaw<CountBucketRow[]>`
      SELECT
        DATE_TRUNC('day', "createdAt" + INTERVAL '5 hours') AS date,
        COUNT(*) AS count
      FROM "User"
      WHERE "phone" NOT IN (${Prisma.join(DEMO_PHONES)})
        AND "roleId" IN (SELECT "id" FROM "Role" WHERE "name" = 'USER')
        AND "createdAt" >= ${from}::timestamptz AT TIME ZONE 'UTC'
        AND "createdAt" <= ${to}::timestamptz AT TIME ZONE 'UTC'
      GROUP BY DATE_TRUNC('day', "createdAt" + INTERVAL '5 hours')
      ORDER BY DATE_TRUNC('day', "createdAt" + INTERVAL '5 hours') ASC
    `;

    return rows.map((row) => ({
      date: this.formatDay(new Date(row.date)),
      count: Number(row.count),
    }));
  }

  async getTopLessons(limit = 10) {
    const grouped = await this.prisma.lessonProgress.groupBy({
      by: ['lessonId'],
      where: { user: REAL },
      _count: { lessonId: true },
      orderBy: { _count: { lessonId: 'desc' } },
      take: limit,
    });

    if (grouped.length === 0) return [];

    const lessonIds = grouped.map((g) => g.lessonId);

    const [lessons, completedGroups] = await Promise.all([
      this.prisma.trainingLesson.findMany({
        where: { id: { in: lessonIds } },
        select: {
          id: true,
          titleUz: true,
          titleRu: true,
          trainingCategory: { select: { titleUz: true, titleRu: true } },
        },
      }),
      this.prisma.lessonProgress.groupBy({
        by: ['lessonId'],
        where: { user: REAL, lessonId: { in: lessonIds }, isCompleted: true },
        _count: { lessonId: true },
      }),
    ]);

    const lessonMap = new Map(lessons.map((l) => [l.id, l]));
    const completedMap = new Map(
      completedGroups.map((g) => [g.lessonId, g._count.lessonId]),
    );

    return grouped.map((g) => {
      const lesson = lessonMap.get(g.lessonId);
      return {
        lessonId: g.lessonId,
        titleUz: lesson?.titleUz ?? null,
        titleRu: lesson?.titleRu ?? null,
        categoryTitleUz: lesson?.trainingCategory?.titleUz ?? null,
        categoryTitleRu: lesson?.trainingCategory?.titleRu ?? null,
        progressCount: g._count.lessonId,
        completedCount: completedMap.get(g.lessonId) ?? 0,
      };
    });
  }

  async getTopBooks(limit = 10) {
    const grouped = await this.prisma.userBook.groupBy({
      by: ['bookId'],
      where: { user: REAL, book: { isActive: true } },
      _count: { bookId: true },
      orderBy: { _count: { bookId: 'desc' } },
      take: limit,
    });

    if (grouped.length === 0) return [];

    const bookIds = grouped.map((g) => g.bookId);

    const [books, sold] = await Promise.all([
      this.prisma.book.findMany({
        where: { id: { in: bookIds } },
        select: { id: true, titleUz: true, titleRu: true },
      }),
      // a free book is taken without a payment
      this.prisma.userBook.groupBy({
        by: ['bookId'],
        where: { user: REAL, bookId: { in: bookIds }, transactionId: { not: null } },
        _count: { bookId: true },
      }),
    ]);
    const soldMap = new Map(sold.map((g) => [g.bookId, g._count.bookId]));

    const bookMap = new Map(books.map((b) => [b.id, b]));

    return grouped.map((g) => {
      const book = bookMap.get(g.bookId);
      return {
        bookId: g.bookId,
        titleUz: book?.titleUz ?? null,
        titleRu: book?.titleRu ?? null,
        purchaseCount: g._count.bookId,
        salesCount: soldMap.get(g.bookId) ?? 0,
      };
    });
  }

  async getSubscriptionsByPlan() {
    const now = new Date();

    const plans = await this.prisma.subscriptionPlan.findMany({
      select: { id: true, titleUz: true, titleRu: true },
    });

    if (plans.length === 0) return [];

    const planIds = plans.map((p) => p.id);

    const [totalGroups, activeGroups, revenueGroups] = await Promise.all([
      this.prisma.subscription.groupBy({
        by: ['subscriptionsPlansId'],
        where: { user: REAL, subscriptionsPlansId: { in: planIds } },
        _count: { subscriptionsPlansId: true },
      }),
      this.prisma.subscription.groupBy({
        by: ['subscriptionsPlansId'],
        where: {
          user: REAL,
          subscriptionsPlansId: { in: planIds },
          isActive: true,
          endDate: { gte: now },
        },
        _count: { subscriptionsPlansId: true },
      }),
      this.prisma.walletTransaction.groupBy({
        by: ['subscriptionsPlansId'],
        where: {
          user: REAL,
          subscriptionsPlansId: { in: planIds },
          status: PaymentStatus.SUCCESS,
        },
        _sum: { amount: true },
      }),
    ]);

    const totalMap = new Map(
      totalGroups.map((g) => [g.subscriptionsPlansId, g._count.subscriptionsPlansId]),
    );
    const activeMap = new Map(
      activeGroups.map((g) => [g.subscriptionsPlansId, g._count.subscriptionsPlansId]),
    );
    const revenueMap = new Map(
      revenueGroups.map((g) => [g.subscriptionsPlansId, Number(g._sum.amount ?? 0)]),
    );

    return plans.map((plan) => ({
      planId: plan.id,
      titleUz: plan.titleUz,
      titleRu: plan.titleRu,
      activeCount: activeMap.get(plan.id) ?? 0,
      totalCount: totalMap.get(plan.id) ?? 0,
      revenue: revenueMap.get(plan.id) ?? 0,
    }));
  }

  async getNotificationsSummary() {
    const [total, unread, byTypeTotal, byTypeUnread] = await Promise.all([
      this.prisma.notification.count(),
      this.prisma.notification.count({ where: { isRead: false } }),
      this.prisma.notification.groupBy({
        by: ['type'],
        _count: { type: true },
      }),
      this.prisma.notification.groupBy({
        by: ['type'],
        where: { isRead: false },
        _count: { type: true },
      }),
    ]);

    const unreadMap = new Map(
      byTypeUnread.map((g) => [g.type, g._count.type]),
    );

    const byType = byTypeTotal.map((g) => ({
      type: g.type,
      total: g._count.type,
      unread: unreadMap.get(g.type) ?? 0,
    }));

    return { total, unread, byType };
  }
}
