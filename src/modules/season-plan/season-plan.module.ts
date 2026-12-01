import { Module } from '@nestjs/common';
import { SeasonPlanController } from './season-plan.controller';
import { SeasonPlanService } from './season-plan.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [SeasonPlanController],
  providers: [SeasonPlanService],
  exports: [SeasonPlanService],
})
export class SeasonPlanModule {}
