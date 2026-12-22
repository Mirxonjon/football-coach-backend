import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

/** Deletes sessions and SMS codes that ended over a day ago: neither can be used any more. */
@Injectable()
export class AuthCleanupCron {
  private readonly logger = new Logger(AuthCleanupCron.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async run() {
    const where = { expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60_000) } };
    try {
      const sessions = await this.prisma.session.deleteMany({ where });
      const codes = await this.prisma.otpCode.deleteMany({ where });
      this.logger.log(`Expired and deleted: ${sessions.count} sessions, ${codes.count} codes`);
    } catch (e: any) {
      this.logger.error(`Cleanup failed: ${e?.message}`);
    }
  }
}
