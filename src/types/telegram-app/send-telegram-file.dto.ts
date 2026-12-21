import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class SendTelegramFileDto {
  @ApiPropertyOptional({ description: 'Text under the file in the chat' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  caption?: string;
}
