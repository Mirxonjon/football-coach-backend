import { Module } from '@nestjs/common';
import { DrillController } from './drill.controller';
import { DrillFavoriteController } from './drill.favorite.controller';
import { DrillAdminController } from './drill.admin.controller';
import { DrillService } from './drill.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [DrillController, DrillFavoriteController, DrillAdminController],
  providers: [DrillService],
  exports: [DrillService],
})
export class DrillModule {}
