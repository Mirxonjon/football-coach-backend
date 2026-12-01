import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SessionPhase, SessionStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';

export class SessionItemInput {
  @ApiProperty({ enum: SessionPhase, description: 'WARMUP | MAIN | COOLDOWN' })
  @IsEnum(SessionPhase)
  phase: SessionPhase;

  @ApiPropertyOptional({ description: 'Referenced drill id (optional).' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  drillId?: number;

  @ApiPropertyOptional({ description: 'Free-text title when no drill is linked.' })
  @IsOptional()
  @IsString()
  titleUz?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  titleRu?: string;

  @ApiPropertyOptional({ description: 'Duration in minutes.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  durationMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notesUz?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notesRu?: string;

  @ApiProperty({ description: 'Order within the session (across phases).' })
  @Type(() => Number)
  @IsInt()
  sequenceOrder: number;
}

export class CreateTrainingSessionDto {
  @ApiPropertyOptional({ example: "Chorshanba mashg'uloti" })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({ description: 'Optional age category context.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  ageCategoryId?: number;

  @ApiPropertyOptional({ description: "The coach's group this session is for." })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  teamId?: number;

  @ApiPropertyOptional({ description: 'Scheduled date (ISO YYYY-MM-DD).', example: '2026-11-26' })
  @IsOptional()
  @IsDateString()
  scheduledDate?: string;

  @ApiPropertyOptional({ description: 'Start time HH:MM.', example: '16:00' })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  scheduledTime?: string;

  @ApiPropertyOptional({ description: 'Free note (Izoh).' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ description: "Konspekt tasks (ta'limiy / rivojlantiruvchi / tarbiyaviy)." })
  @IsOptional()
  @IsString()
  tasks?: string;

  @ApiPropertyOptional({ example: "2-maydon, sun'iy qoplama" })
  @IsOptional()
  @IsString()
  place?: string;

  @ApiPropertyOptional({ example: "20 ta to'p, 30 ta fishka, 4 ta kichik darvoza" })
  @IsOptional()
  @IsString()
  equipment?: string;

  @ApiPropertyOptional({ enum: SessionStatus, description: 'DRAFT | PLANNED | DONE' })
  @IsOptional()
  @IsEnum(SessionStatus)
  status?: SessionStatus;

  @ApiProperty({ type: [SessionItemInput] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SessionItemInput)
  items: SessionItemInput[];
}
