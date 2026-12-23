import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** PF AppData collections that are synced. */
export const SYNC_KINDS = [
  'groups',
  'players',
  'sessions',
  'customDrills',
  'favorites',
  'seasons',
  'evals',
  'matches',
  'ledger',
  'ownTests',
  'profile',
] as const;
export type SyncKind = (typeof SYNC_KINDS)[number];

/** One PF item (syncCore Row). `data` is the PF object; it is sanitized field by field in the service. */
export class SyncRowDto {
  @ApiProperty({ enum: SYNC_KINDS })
  @IsIn(SYNC_KINDS as unknown as string[])
  kind: SyncKind;

  @ApiProperty({ example: 'k3x9a1' })
  @IsString()
  @MaxLength(2000) // a long id is refused row by row in the service: it must not stop the whole push
  id: string;

  @ApiPropertyOptional({ description: 'The PF item (object, or a string for groups/favorites).' })
  @IsOptional()
  data?: unknown;

  @ApiProperty()
  @IsBoolean()
  deleted: boolean;

  @ApiPropertyOptional({ description: 'Client edit time (ms); informational.' })
  @IsOptional()
  @IsNumber()
  updated_at?: number;

  @ApiPropertyOptional({ description: 'Server version (updated_at) the client edited; 0 = it has not seen one. Without it the row replaces the server copy.' })
  @IsOptional()
  @IsNumber()
  base?: number;
}

export class SyncPushDto {
  @ApiProperty({ type: [SyncRowDto] })
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => SyncRowDto)
  rows: SyncRowDto[];
}
