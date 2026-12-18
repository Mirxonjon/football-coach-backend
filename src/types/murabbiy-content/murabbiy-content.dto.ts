import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

/** Shared shape of PF ready plans (Template) and season programmes (SeasonProgram). */
export class CreateMurabbiyContentDto {
  @ApiProperty({ example: 'u6w1', description: 'Stable PF id (letters, digits, - and _).' })
  @IsString()
  @MaxLength(40)
  @Matches(/^[A-Za-z0-9_-]+$/)
  key: string;

  @ApiProperty({ example: '5–6', description: 'Age group shown in the age picker.' })
  @IsString()
  @MaxLength(16)
  ages: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'The PF object as is (Template or SeasonProgram).',
  })
  @IsObject()
  data: Record<string, any>;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isFree?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;
}

export class UpdateMurabbiyContentDto extends PartialType(CreateMurabbiyContentDto) {}
