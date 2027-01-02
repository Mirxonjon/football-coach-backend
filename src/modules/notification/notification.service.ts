import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '@/modules/prisma/prisma.service';
import { FirebaseAdminService } from './firebase-admin.service';
import { NotificationQueryDto } from './dto/notification-query.dto';
import { NotificationType } from '@prisma/client';
import * as admin from 'firebase-admin';

export type NotificationPayload = {
  title: string;
  body: string;
  /** Russian texts; without them the Uzbek ones are stored for both languages. */
  titleRu?: string;
  bodyRu?: string;
  type: string;
  data?: Record<string, any>;
};

export type BilingualNotificationPayload = {
  titleUz: string;
  titleRu: string;
  messageUz: string;
  messageRu: string;
  type: NotificationType;
  relatedId?: number;
  data?: Record<string, any>;
};

/** Firebase refuses a multicast with more tokens than this. */
const FCM_BATCH = 500;

/** "Not older than N days" for a notification query; nothing without N. */
const notOlder = (days?: number) =>
  days ? { createdAt: { gte: new Date(Date.now() - days * 86_400_000) } } : {};

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebase: FirebaseAdminService,
  ) {}

  private toMessagingData(
    data?: Record<string, any>,
  ): Record<string, string> | undefined {
    if (!data) return undefined;
    return Object.fromEntries(
      Object.entries(data).map(([k, v]) => [String(k), String(v ?? '')]),
    );
  }

  // ─── Device management ───

  async registerDevice(userId: number, fcmToken: string, deviceType: string) {
    return this.prisma.userDevice.upsert({
      where: { fcmToken: fcmToken },
      update: { userId, deviceType },
      create: {
        userId,
        fcmToken: fcmToken,
        deviceType,
      },
    });
  }

  async removeDeviceById(userId: number, id: number) {
    const device = await this.prisma.userDevice.findUnique({ where: { id } });
    if (!device || device.userId !== userId) {
      throw new NotFoundException('Device not found');
    }
    await this.prisma.userDevice.delete({ where: { id } });
    return { success: true };
  }

  // ─── Notification queries ───

  async listMy(userId: number, query: NotificationQueryDto) {
    const { type, unread, isRead, cursor, days, page = 1, limit = 20 } = query;

    const where: any = { userId, ...notOlder(days) };
    if (type) where.type = type;
    if (isRead !== undefined) where.isRead = isRead;
    if (unread === true) where.isRead = false;

    const [total, unreadCount, items] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId, isRead: false, ...notOlder(days) } }),
      this.prisma.notification.findMany({
      where: {
        ...where,
        ...(cursor ? { id: { lt: cursor } } : {}),
      },
      orderBy: { id: 'desc' },
      skip: cursor ? 0 : (page - 1) * limit,
      take: limit + 1,
    }),
    ]);

    const hasMore = items.length > limit;
    if (hasMore) items.pop();

    return {
      items,
      nextCursor: hasMore ? items[items.length - 1].id : null,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), unreadCount },
    };
  }

  async markRead(userId: number, id: number) {
    const notif = await this.prisma.notification.findUnique({ where: { id } });
    if (!notif || notif.userId !== userId) {
      throw new NotFoundException('Notification not found');
    }
    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true },
    });
  }

  async markAllRead(userId: number, days?: number) {
    return this.prisma.notification.updateMany({
      where: { userId, isRead: false, ...notOlder(days) },
      data: { isRead: true },
    });
  }

  // ─── Push sending (used by other modules) ───

  async sendToUser(userId: number, payload: NotificationPayload) {
    const devices = await this.prisma.userDevice.findMany({
      where: { userId },
      select: { fcmToken: true },
    });

    await this.prisma.notification.create({
      data: {
        userId,
        titleUz: payload.title,

        titleRu: payload.titleRu ?? payload.title,

        messageUz: payload.body,

        messageRu: payload.bodyRu ?? payload.body,
        type: payload.type as any
      },
    });

    if (devices.length === 0) return { success: true, sent: 0 };

    const tokens = devices.map((d) => d.fcmToken);
    const res = await this.sendMulticast(
      tokens,
      payload.title,
      payload.body,
      payload.data,
    );
    return { success: true, sent: res?.successCount ?? 0 };
  }

  async sendToMany(userIds: number[], payload: NotificationPayload) {
    const devices = await this.prisma.userDevice.findMany({
      where: { userId: { in: userIds } },
      select: { fcmToken: true },
    });

    await this.prisma.$transaction(
      userIds.map((uid) =>
        this.prisma.notification.create({
          data: {
            userId: uid,
            titleUz: payload.title,

            titleRu: payload.titleRu ?? payload.title,

            messageUz: payload.body,

            messageRu: payload.bodyRu ?? payload.body,
            type: payload.type as any
          },
        }),
      ),
    );

    if (devices.length === 0) return { success: true, sent: 0 };

    const tokens = devices.map((d) => d.fcmToken);
    const res = await this.sendMulticast(
      tokens,
      payload.title,
      payload.body,
      payload.data,
    );
    return { success: true, sent: res?.successCount ?? 0 };
  }

  async broadcast(payload: NotificationPayload) {
    const devices = await this.prisma.userDevice.findMany({
      where: {},
      select: { fcmToken: true, userId: true },
    });

    const uniqueUserIds = [...new Set(devices.map((d) => d.userId))];

    await this.prisma.$transaction(
      uniqueUserIds.map((uid) =>
        this.prisma.notification.create({
          data: {
            userId: uid,
            titleUz: payload.title,

            titleRu: payload.titleRu ?? payload.title,

            messageUz: payload.body,

            messageRu: payload.bodyRu ?? payload.body,
            type: payload.type as any
          },
        }),
      ),
    );

    if (devices.length === 0) return { success: true, sent: 0 };

    const tokens = devices.map((d) => d.fcmToken);
    const res = await this.sendMulticast(
      tokens,
      payload.title,
      payload.body,
      payload.data,
    );
    return { success: true, sent: res?.successCount ?? 0 };
  }

  // ─── Admin bilingual sending ───

  async adminSendToUser(userId: number, payload: BilingualNotificationPayload) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User ${userId} not found`);

    const devices = await this.prisma.userDevice.findMany({
      where: { userId },
      select: { fcmToken: true },
    });

    const notification = await this.prisma.notification.create({
      data: {
        userId,
        titleUz: payload.titleUz,
        titleRu: payload.titleRu,
        messageUz: payload.messageUz,
        messageRu: payload.messageRu,
        type: payload.type,
        relatedId: payload.relatedId,
      },
    });

    let sent = 0;
    if (devices.length > 0) {
      const tokens = devices.map((d) => d.fcmToken);
      const res = await this.sendMulticast(
        tokens,
        payload.titleUz,
        payload.messageUz,
        payload.data,
      );
      sent = res?.successCount ?? 0;
    }

    return { success: true, notificationId: notification.id, sent, devices: devices.length };
  }

  async adminSendToMany(userIds: number[], payload: BilingualNotificationPayload) {
    const existing = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true },
    });
    const validIds = existing.map((u) => u.id);
    if (validIds.length === 0) {
      throw new NotFoundException('No valid users found for given ids');
    }

    const devices = await this.prisma.userDevice.findMany({
      where: { userId: { in: validIds } },
      select: { fcmToken: true },
    });

    const created = await this.prisma.$transaction(
      validIds.map((uid) =>
        this.prisma.notification.create({
          data: {
            userId: uid,
            titleUz: payload.titleUz,
            titleRu: payload.titleRu,
            messageUz: payload.messageUz,
            messageRu: payload.messageRu,
            type: payload.type,
            relatedId: payload.relatedId,
          },
        }),
      ),
    );

    let sent = 0;
    if (devices.length > 0) {
      const tokens = devices.map((d) => d.fcmToken);
      const res = await this.sendMulticast(
        tokens,
        payload.titleUz,
        payload.messageUz,
        payload.data,
      );
      sent = res?.successCount ?? 0;
    }

    return {
      success: true,
      recipients: validIds.length,
      created: created.length,
      devices: devices.length,
      sent,
    };
  }

  async adminBroadcast(payload: BilingualNotificationPayload) {
    const users = await this.prisma.user.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);

    if (userIds.length === 0) {
      return { success: true, recipients: 0, created: 0, devices: 0, sent: 0 };
    }

    const devices = await this.prisma.userDevice.findMany({
      where: { userId: { in: userIds } },
      select: { fcmToken: true },
    });

    const created = await this.prisma.$transaction(
      userIds.map((uid) =>
        this.prisma.notification.create({
          data: {
            userId: uid,
            titleUz: payload.titleUz,
            titleRu: payload.titleRu,
            messageUz: payload.messageUz,
            messageRu: payload.messageRu,
            type: payload.type,
            relatedId: payload.relatedId,
          },
        }),
      ),
    );

    let sent = 0;
    if (devices.length > 0) {
      const tokens = devices.map((d) => d.fcmToken);
      const res = await this.sendMulticast(
        tokens,
        payload.titleUz,
        payload.messageUz,
        payload.data,
      );
      sent = res?.successCount ?? 0;
    }

    return {
      success: true,
      recipients: userIds.length,
      created: created.length,
      devices: devices.length,
      sent,
    };
  }

  // ─── FCM transport ───

  private async sendMulticast(
    tokens: string[],
    title: string,
    body: string,
    data?: Record<string, any>,
  ) {
    if (!this.firebase.messaging) {
      this.logger.warn('Firebase not initialized — push skipped');
      return null;
    }

    let successCount = 0;
    let failureCount = 0;
    for (let i = 0; i < tokens.length; i += FCM_BATCH) {
      const batch = tokens.slice(i, i + FCM_BATCH);
      try {
        const message: admin.messaging.MulticastMessage = {
          tokens: batch,
          notification: { title, body },
          data: this.toMessagingData(data),
          android: { notification: { sound: 'default' } },
          apns: { payload: { aps: { sound: 'default' } } },
        };

        const response =
          await this.firebase.messaging.sendEachForMulticast(message);
        successCount += response.successCount;
        failureCount += response.failureCount;

        if (response.failureCount > 0) {
          await this.deactivateInvalidTokens(batch, response.responses);
        }
      } catch (e: any) {
        // one failed batch must not stop the others
        failureCount += batch.length;
        this.logger.error('Multicast send error', e?.message);
      }
    }
    return { successCount, failureCount };
  }

  private async deactivateInvalidTokens(
    tokens: string[],
    responses: admin.messaging.SendResponse[],
  ) {
    for (let i = 0; i < responses.length; i++) {
      const resp = responses[i];
      if (resp.success) continue;

      const code = (resp.error as any)?.code as string | undefined;
      if (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token'
      ) {
        try {
          await this.prisma.userDevice.deleteMany({ where: { fcmToken: tokens[i] } });
        } catch {}
      }
    }
  }
}
