import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { MurabbiySyncService } from './murabbiy-sync.service';
import { MurabbiySyncController } from './murabbiy-sync.controller';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [MurabbiySyncController],
  providers: [MurabbiySyncService],
})
export class MurabbiySyncModule {}
