import { ApiPropertyOptional } from '@nestjs/swagger';
import { DrillMediaType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

/**
 * Boolean query flag read from the raw string: `@Type(() => Boolean)` and implicit conversion
 * both turn 'false' into true, so `?isFree=false` used to mean "free only".
 */
const QueryBool = () =>
  Transform(({ obj, key }) => {
    const raw = obj[key];
    return raw === true || raw === 'true' ? true : raw === false || raw === 'false' ? false : undefined;
  });

export enum DrillSortBy {
  id = 'id',
  createdAt = 'createdAt',
  sortOrder = 'sortOrder',
}

export enum DrillSortOrder {
  asc = 'asc',
  desc = 'desc',
}

export class FilterDrillDto {
  @ApiPropertyOptional({ description: 'Page number (1-indexed)', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ description: 'Items per page', default: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;

  @ApiPropertyOptional({
    description: 'Return all items without pagination (skips meta).',
    default: false,
  })
  @IsOptional()
  @QueryBool()
  @IsBoolean()
  all?: boolean;

  @ApiPropertyOptional({ description: 'Filter by age category ID' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  ageCategoryId?: number;

  @ApiPropertyOptional({ description: 'Filter by training category ID' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  trainingCategoryId?: number;

  @ApiPropertyOptional({
    enum: DrillMediaType,
    description:
      'Filter by media type: ANIMATION | VIDEO | BOTH. This is the "animation vs video" split.',
  })
  @IsOptional()
  @IsEnum(DrillMediaType)
  mediaType?: DrillMediaType;

  @ApiPropertyOptional({ description: 'Search by drill title (UZ/RU)' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'true → only free drills', default: false })
  @IsOptional()
  @QueryBool()
  @IsBoolean()
  isFree?: boolean;

  @ApiPropertyOptional({
    description:
      'true → only drills the current user can view (free for everyone, or everything for active subscribers / admins).',
    default: false,
  })
  @IsOptional()
  @QueryBool()
  @IsBoolean()
  unlocked?: boolean;

  @ApiPropertyOptional({
    description: 'true → only the current user\'s favorite drills.',
    default: false,
  })
  @IsOptional()
  @QueryBool()
  @IsBoolean()
  favorited?: boolean;

  @ApiPropertyOptional({
    description:
      'true → include the animation payload (PF catalogue renders every open drill diagram). Locked rows still get null.',
    default: false,
  })
  @IsOptional()
  @QueryBool()
  @IsBoolean()
  withAnimation?: boolean;

  @ApiPropertyOptional({
    enum: DrillSortBy,
    default: DrillSortBy.sortOrder,
  })
  @IsOptional()
  @IsEnum(DrillSortBy)
  sortBy?: DrillSortBy;

  @ApiPropertyOptional({
    enum: DrillSortOrder,
    default: DrillSortOrder.asc,
  })
  @IsOptional()
  @IsEnum(DrillSortOrder)
  sortOrder?: DrillSortOrder;
}

/** Admin list: everything the public filter has, plus hidden drills. */
export class AdminFilterDrillDto extends FilterDrillDto {
  @ApiPropertyOptional({ description: 'true → only active, false → only hidden; omit → both' })
  @IsOptional()
  @QueryBool()
  @IsBoolean()
  isActive?: boolean;
}
