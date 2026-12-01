import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AccessService } from '../access/access.service';
import { SetMembersDto } from '@/types/academy/set-members.dto';

@Injectable()
export class AcademyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  listMembers(ownerId: number) {
    return this.prisma.academyMember.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async setMembers(ownerId: number, dto: SetMembersDto) {
    // Normalize: trim, lowercase, dedupe, drop the owner's own email.
    const owner = await this.prisma.user.findUnique({
      where: { id: ownerId },
      select: { email: true },
    });
    const ownEmail = owner?.email?.toLowerCase();
    const emails = Array.from(
      new Set(dto.emails.map((e) => e.trim().toLowerCase()).filter(Boolean)),
    ).filter((e) => e !== ownEmail);

    await this.prisma.$transaction([
      this.prisma.academyMember.deleteMany({ where: { ownerId } }),
      this.prisma.academyMember.createMany({
        data: emails.map((email) => ({ ownerId, email })),
        skipDuplicates: true,
      }),
    ]);
    return this.listMembers(ownerId);
  }

  /**
   * Status for the current user: whether they themselves have paid access, and
   * which owners (by email match) currently share a subscription with them.
   */
  async myStatus(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    const hasAccess = await this.access.hasPaidAccess(userId);
    const ownMembers = await this.listMembers(userId);
    let sharedWithMe = 0;
    if (user?.email) {
      sharedWithMe = await this.prisma.academyMember.count({
        where: { email: user.email },
      });
    }
    return { hasAccess, sharedCount: ownMembers.length, sharedWithMe };
  }
}
