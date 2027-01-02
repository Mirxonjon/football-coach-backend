import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class TelegramAuthDto {
  @ApiProperty({ description: 'Telegram.WebApp.initData exactly as Telegram gave it', example: 'query_id=…&user=…&auth_date=…&hash=…' })
  @IsString()
  @MinLength(10)
  @MaxLength(4096)
  initData: string;

  @ApiPropertyOptional({ description: 'Make a new account when this Telegram user has none' })
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @ApiPropertyOptional({ description: 'The new coach saw that the bot will write and agreed by signing in' })
  @IsOptional()
  @IsBoolean()
  notify?: boolean;
}
