import { Module } from '@nestjs/common';
import { TelegramAppController } from './telegram-app.controller';
import { TelegramAppService } from './telegram-app.service';

@Module({ controllers: [TelegramAppController], providers: [TelegramAppService] })
export class TelegramAppModule {}
