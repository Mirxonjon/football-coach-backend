import { Module } from '@nestjs/common';
import { StorageModule } from '@/common/services/storage/storage.module';
import { PrismaModule } from '@/modules/prisma/prisma.module';
import { UploadUsageService } from './upload-usage.service';
import { UploadAdminController } from './upload.admin.controller';

@Module({
  imports: [StorageModule, PrismaModule],
  controllers: [UploadAdminController],
  providers: [UploadUsageService],
})
export class UploadModule {}
