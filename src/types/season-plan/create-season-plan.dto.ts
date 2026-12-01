import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SeasonBlockKind } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

export class SeasonBlockInput {
  @ApiProperty({ enum: SeasonBlockKind, description: 'PREP | COMP | TRANS' })
  @IsEnum(SeasonBlockKind)
  kind: SeasonBlockKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  titleUz?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  titleRu?: string;

  @ApiProperty({ example: 4, description: 'Number of weeks (microcycles).' })
  @Type(() => Number)
  @IsInt()
  weeks: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  focusUz?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  focusRu?: string;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  sequenceOrder: number;
}

export class CreateSeasonPlanDto {
  @ApiPropertyOptional({ example: 'U-12 mavsum rejasi' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  ageCategoryId?: number;

  @ApiPropertyOptional({ example: '2026-08-01' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiProperty({ type: [SeasonBlockInput] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SeasonBlockInput)
  blocks: SeasonBlockInput[];
}
