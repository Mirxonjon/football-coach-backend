import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** Bilingual text pair. Nested DTO so the global whitelist pipe keeps the
 *  fields (plain objects inside arrays get stripped otherwise). */
export class LocDto {
  @ApiProperty({ example: "O'yinchi o'zi qaror qilsin" })
  @IsString()
  uz: string;

  @ApiProperty({ example: 'Игрок решает сам' })
  @IsString()
  ru: string;
}

export const TIP_CATEGORIES = ['method', 'game', 'kids', 'physical', 'pro'] as const;

// ── Coaching tip ──────────────────────────────────────────────────────────
export class CreateCoachingTipDto {
  @ApiPropertyOptional({ description: 'Stable key for seeding (n1…).' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  key?: string;

  @ApiProperty({ enum: TIP_CATEGORIES })
  @IsIn(TIP_CATEGORIES as unknown as string[])
  category: string;

  @ApiPropertyOptional({ description: 'BilimSource.key reference.' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  sourceKey?: string;

  @ApiProperty()
  @IsString()
  titleUz: string;

  @ApiProperty()
  @IsString()
  titleRu: string;

  @ApiProperty()
  @IsString()
  bodyUz: string;

  @ApiProperty()
  @IsString()
  bodyRu: string;

  @ApiPropertyOptional({ type: [LocDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LocDto)
  cues?: LocDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
export class UpdateCoachingTipDto extends PartialType(CreateCoachingTipDto) {}

// ── Age stage ─────────────────────────────────────────────────────────────
export class CreateBilimStageDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  key?: string;

  @ApiProperty({ example: '8–11' })
  @IsString()
  @MaxLength(16)
  ages: string;

  @ApiProperty()
  @IsString()
  titleUz: string;

  @ApiProperty()
  @IsString()
  titleRu: string;

  @ApiProperty()
  @IsString()
  goalUz: string;

  @ApiProperty()
  @IsString()
  goalRu: string;

  @ApiProperty({
    description:
      'Rich body: {profile:[{uz,ru}], focus:{technical/tactical/physical/mental:[{uz,ru}]}, formats:[{uz,ru}], session:{uz,ru}, coachDo:[{uz,ru}], coachAvoid:[{uz,ru}], heading:{uz,ru}, sources:[key]}',
    type: 'object',
    additionalProperties: true,
  })
  @IsObject()
  data: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
export class UpdateBilimStageDto extends PartialType(CreateBilimStageDto) {}

// ── Principle ─────────────────────────────────────────────────────────────
export class CreateBilimPrincipleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  key?: string;

  @ApiProperty()
  @IsString()
  titleUz: string;

  @ApiProperty()
  @IsString()
  titleRu: string;

  @ApiProperty()
  @IsString()
  ideaUz: string;

  @ApiProperty()
  @IsString()
  ideaRu: string;

  @ApiPropertyOptional({ type: [LocDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LocDto)
  tips?: LocDto[];

  @ApiPropertyOptional({ type: [String], description: 'BilimSource keys.' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  sources?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
export class UpdateBilimPrincipleDto extends PartialType(CreateBilimPrincipleDto) {}

// ── Source (book) ─────────────────────────────────────────────────────────
export class CreateBilimSourceDto {
  @ApiProperty({ example: 'beale60' })
  @IsString()
  @MaxLength(40)
  key: string;

  @ApiProperty({ example: "60 ta mashg'ulot o'yini" })
  @IsString()
  @MaxLength(300)
  title: string;

  @ApiProperty({ example: 'Michael Beale' })
  @IsString()
  @MaxLength(200)
  author: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;
}
export class UpdateBilimSourceDto extends PartialType(CreateBilimSourceDto) {}
