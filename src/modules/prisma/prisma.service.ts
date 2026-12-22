import { /*INestApplication,*/ Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { open, SEALED } from '@/common/helpers/sealed';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  async onModuleInit() {
    await this.$connect();
    // Without the right key payments fail and a coach's medical notes could be overwritten: better not to start at all.
    const startsWith = SEALED;
    open((await this.card.findFirst({ where: { token: { startsWith } }, select: { token: true } }))?.token);
    open((await this.player.findFirst({ where: { medical: { startsWith } }, select: { medical: true } }))?.medical);
  }

  // async enableShutdownHooks(app: INestApplication) {
  //   this.$on('beforeExit', async () => {
  //     await app.close();
  //   });
  // }
}
