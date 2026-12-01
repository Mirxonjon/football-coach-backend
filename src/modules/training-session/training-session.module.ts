import { Module } from '@nestjs/common';
import { TrainingSessionController } from './training-session.controller';
import { TrainingSessionService } from './training-session.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [TrainingSessionController],
  providers: [TrainingSessionService],
  exports: [TrainingSessionService],
})
export class TrainingSessionModule {}
