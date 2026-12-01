import { Module } from '@nestjs/common';
import { TacticBoardController } from './tactic-board.controller';
import { TacticBoardService } from './tactic-board.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [TacticBoardController],
  providers: [TacticBoardService],
  exports: [TacticBoardService],
})
export class TacticBoardModule {}
