import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class TelegramStopDto {
  @ApiProperty({ description: 'Telegram.WebApp.initData exactly as Telegram gave it' })
  @IsString()
  @MinLength(10)
  @MaxLength(4096)
  initData: string;
}

export class TelegramConnectDto extends TelegramStopDto {
  @ApiProperty({ description: 'The one-time code from POST /me/telegram/connect' })
  @Matches(/^[\w-]{24}$/)
  code: string;
}
