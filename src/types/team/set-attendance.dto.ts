import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  ValidateNested,
} from 'class-validator';

export class AttendanceRecordInput {
  @ApiProperty({ example: 42 })
  @Type(() => Number)
  @IsInt()
  playerId: number;

  @ApiProperty({ example: true })
  @IsBoolean()
  present: boolean;

  @ApiPropertyOptional({
    description:
      "PF AttWhy: 'late' (present) or absence reason 'ill' | 'inj' | 'exc'",
    example: 'late',
  })
  @IsOptional()
  @IsIn(['late', 'ill', 'inj', 'exc'])
  why?: string;
}

export class SetAttendanceDto {
  @ApiProperty({ example: '2026-11-25', description: 'ISO date (YYYY-MM-DD).' })
  @IsDateString()
  date: string;

  @ApiProperty({ type: [AttendanceRecordInput] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttendanceRecordInput)
  records: AttendanceRecordInput[];
}
