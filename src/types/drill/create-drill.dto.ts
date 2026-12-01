import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DrillMediaType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateDrillDto {
  @ApiProperty({ example: 'Pas va qabul — uchburchak' })
  @IsString()
  titleUz: string;

  @ApiProperty({ example: 'Пас и приём — треугольник' })
  @IsString()
  titleRu: string;

  @ApiPropertyOptional({ description: 'Nima uchun foydali (why useful)' })
  @IsOptional()
  @IsString()
  descriptionUz?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  descriptionRu?: string;

  @ApiPropertyOptional({ description: 'Rivojlantiradi (develops)' })
  @IsOptional()
  @IsString()
  developsUz?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  developsRu?: string;

  @ApiPropertyOptional({ description: 'Murabbiyga maslahatlar (coach tips)' })
  @IsOptional()
  @IsString()
  tipsUz?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tipsRu?: string;

  @ApiPropertyOptional({ description: "Mashqlar va me'yori (dosage)" })
  @IsOptional()
  @IsString()
  doseUz?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  doseRu?: string;

  @ApiPropertyOptional({
    enum: DrillMediaType,
    default: DrillMediaType.ANIMATION,
    description: 'ANIMATION | VIDEO | BOTH',
  })
  @IsOptional()
  @IsEnum(DrillMediaType)
  mediaType?: DrillMediaType;

  @ApiPropertyOptional({
    description:
      'Canonical animation JSON: { field[], actors[], ball[], steps, speed }. See Drill model comment in schema.prisma.',
    type: 'object',
    additionalProperties: true,
  })
  @IsOptional()
  @IsObject()
  animation?: Record<string, any>;

  @ApiPropertyOptional({ description: 'R2 key or external (YouTube) URL' })
  @IsOptional()
  @IsString()
  videoUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  thumbnailUrl?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isFree?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;

  @ApiPropertyOptional({
    description: 'Age category IDs this drill belongs to (many-to-many).',
    type: [Number],
    example: [1, 2],
  })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  ageCategoryIds?: number[];

  @ApiPropertyOptional({ description: 'Optional training category ID' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  trainingCategoryId?: number;

  @ApiPropertyOptional({
    description: 'Source id from the Pro Football export (idempotent import key).',
  })
  @IsOptional()
  @IsString()
  sourceId?: string;
}
