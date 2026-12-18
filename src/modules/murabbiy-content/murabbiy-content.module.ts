import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { MurabbiyContentService } from './murabbiy-content.service';
import { MurabbiyContentController } from './murabbiy-content.controller';
import { MurabbiyContentAdminController } from './murabbiy-content.admin.controller';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [MurabbiyContentController, MurabbiyContentAdminController],
  providers: [MurabbiyContentService],
})
export class MurabbiyContentModule {}
