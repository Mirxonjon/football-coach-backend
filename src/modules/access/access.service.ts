import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Central paid-access check. A user may view paid content when they are an
 * ADMIN, have their own active subscription, OR their email is shared into an
 * academy by an owner who has an active subscription.
 */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  async hasActiveSubscription(userId: number): Promise<boolean> {
    const sub = await this.prisma.subscription.findFirst({
      where: { userId, isActive: true, endDate: { gte: new Date() } },
    });
    return !!sub;
  }

  async hasPaidAccess(userId: number): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!user) return false;
    if (user.role?.name === 'ADMIN') return true;
    if (await this.hasActiveSubscription(userId)) return true;

    // Academy: inherited access from an owner who shared their subscription.
    if (user.email) {
      const memberships = await this.prisma.academyMember.findMany({
        where: { email: user.email },
        select: { ownerId: true },
      });
      for (const m of memberships) {
        if (await this.hasActiveSubscription(m.ownerId)) return true;
      }
    }
    return false;
  }
}
