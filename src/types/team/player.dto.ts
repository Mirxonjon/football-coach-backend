import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** One personal development goal (nested DTO so the global whitelist pipe
 *  keeps its fields — plain objects get stripped to nothing). */
export class PlayerGoalDto {
  @ApiProperty({ example: 'g1' })
  @IsString()
  id: string;

  @ApiProperty({ example: 'Chap oyoq bilan aniq pas' })
  @IsString()
  text: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  done?: boolean;

  @ApiProperty({ example: '2026-11-30' })
  @IsString()
  date: string;
}

export class CreatePlayerDto {
  @ApiProperty({ example: 'Ali Valiyev' })
  @IsString()
  name: string;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  number?: number;

  @ApiPropertyOptional({ example: 'MF', description: 'GK / DF / MF / FW' })
  @IsOptional()
  @IsIn(['GK', 'DF', 'MF', 'FW'])
  position?: string;

  @ApiPropertyOptional({ example: '2016-04-12' })
  @IsOptional()
  @IsDateString()
  birthDate?: string;

  @ApiPropertyOptional({ example: 'R', description: 'R / L / B' })
  @IsOptional()
  @IsIn(['R', 'L', 'B'])
  foot?: string;

  @ApiPropertyOptional({ example: 'Valijon aka' })
  @IsOptional()
  @IsString()
  parentName?: string;

  @ApiPropertyOptional({ example: '+998901234567' })
  @IsOptional()
  @IsString()
  parentPhone?: string;

  @ApiPropertyOptional({ description: 'Allergies, past injuries etc.' })
  @IsOptional()
  @IsString()
  medical?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;

  @ApiPropertyOptional({ type: [PlayerGoalDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PlayerGoalDto)
  goals?: PlayerGoalDto[];

  @ApiPropertyOptional({
    description: 'Small compressed JPEG data-URL (PF-style, ~20KB)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200000)
  photo?: string;

  @ApiPropertyOptional({ example: 2016, description: 'Birth year fallback' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  born?: number;

  @ApiPropertyOptional({ example: '21-maktab, 5-sinf' })
  @IsOptional()
  @IsString()
  school?: string;

  @ApiPropertyOptional({ example: '+998901234567' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: 'FW', description: 'Second position' })
  @IsOptional()
  @IsIn(['GK', 'DF', 'MF', 'FW'])
  position2?: string;

  @ApiPropertyOptional({ example: '2025-09-01', description: 'In the team since' })
  @IsOptional()
  @IsDateString()
  joined?: string;

  @ApiPropertyOptional({ example: 'Nodira (onasi) +998 90 ...' })
  @IsOptional()
  @IsString()
  emergency?: string;
}

export class UpdatePlayerDto extends PartialType(CreatePlayerDto) {
  @ApiPropertyOptional({
    description: "Move the player to another of the coach's teams",
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;
}

export class UpsertPlayerEvalDto {
  @ApiProperty({ example: '2026-11-30' })
  @IsDateString()
  date: string;

  @ApiPropertyOptional({
    description: 'Field-test results keyed by test id, e.g. {"s10": 2.41, "juggle": 12}',
    type: 'object',
    additionalProperties: { type: 'number' },
  })
  @IsOptional()
  tests?: Record<string, number>;

  @ApiPropertyOptional({
    description: '1–5 marks keyed by "area.item", e.g. {"tech.pass": 4}',
    type: 'object',
    additionalProperties: { type: 'number' },
  })
  @IsOptional()
  marks?: Record<string, number>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}
