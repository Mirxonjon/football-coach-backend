import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuditAdminController } from './audit.admin.controller';
import { AuditInterceptor } from './audit.interceptor';

@Module({
  controllers: [AuditAdminController],
  providers: [{ provide: APP_INTERCEPTOR, useClass: AuditInterceptor }],
})
export class AuditModule {}
