import { Module } from '@nestjs/common';
import { TelegramReminderCron } from './reminder.cron';
import { TelegramAppController, TelegramConnectController } from './telegram-app.controller';
import { TelegramAppService } from './telegram-app.service';

@Module({ controllers: [TelegramAppController, TelegramConnectController], providers: [TelegramAppService, TelegramReminderCron] })
export class TelegramAppModule {}
