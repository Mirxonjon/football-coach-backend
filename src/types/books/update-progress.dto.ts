import { IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateProgressDto {
  @ApiProperty()
  @IsInt()
  @Min(0)
  lastPageRead: number;

  @ApiPropertyOptional({ enum: ['uz', 'ru', 'en'], description: 'Which edition; the main one by default' })
  @IsOptional()
  @IsIn(['uz', 'ru', 'en'])
  lang?: string;
}
