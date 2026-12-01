import { Module } from '@nestjs/common';
import { BilimService } from './bilim.service';
import { BilimController } from './bilim.controller';
import { BilimAdminController } from './bilim.admin.controller';

@Module({
  controllers: [BilimController, BilimAdminController],
  providers: [BilimService],
})
export class BilimModule {}
