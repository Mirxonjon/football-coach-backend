import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DrillMediaType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ValidateBy,
  IsIn,
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** A bilingual text pair, PF `Text`. */
export const PF_DIAGRAMS = ['dribble', 'pass', 'rondo', 'smallgame', 'sprint', 'warmup', 'shoot', 'gk', 'duel', 'overload'];

const text = (x: unknown) => typeof x === 'string' && x.length <= 500;
/** PF benefit row: [skill keys, why (uz), why (ru)] — the user site renders it as is. */
export function isBenefit(b: unknown): boolean {
  return (
    Array.isArray(b) && b.length === 3 &&
    Array.isArray(b[0]) && b[0].length >= 1 && b[0].length <= 6 &&
    b[0].every((k) => typeof k === 'string' && /^[a-z]{2,12}$/.test(k)) &&
    text(b[1]) && text(b[2])
  );
}

export class TextPairDto {
  @ApiProperty() @IsString() uz: string;
  @ApiProperty() @IsString() ru: string;
}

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

  @ApiPropertyOptional({ enum: PF_DIAGRAMS, description: 'PF diagram type' })
  @IsOptional()
  @IsIn(PF_DIAGRAMS)
  diagram?: string;

  @ApiPropertyOptional({ description: 'PF book key (BilimSource.key)' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  bookKey?: string;

  @ApiPropertyOptional({ type: [TextPairDto], description: 'Coaching points [{uz, ru}]' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => TextPairDto)
  points?: TextPairDto[] | null;

  @ApiPropertyOptional({
    description: 'PF Benefit: [skillKeys[], uz, ru]',
    example: [['pass', 'touch'], 'Pas aniqligi', 'Точность паса'],
  })
  @IsOptional()
  @ValidateBy({
    name: 'isPfBenefit',
    validator: {
      validate: (v: unknown) => v == null || isBenefit(v),
      defaultMessage: () => 'benefit must be [skillKeys[] (1-6), uz text, ru text] (text up to 500 chars)',
    },
  })
  benefit?: [string[], string, string] | null;

  @ApiPropertyOptional({ default: true, description: 'false = hidden from coaches' })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isActive?: boolean;
}
