import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

const KEY = /^[\w-]{1,40}$/;

export class ParentInviteDto {
  @ApiProperty({ description: 'PF player id' })
  @Matches(KEY)
  player: string;
}

export const PARENT_TYPES = ['att', 'match', 'result', 'fee'] as const;
export type ParentType = (typeof PARENT_TYPES)[number];

/** Facts about one player; the server writes the text, so nothing else can reach a parent. */
export class ParentItemDto {
  @ApiProperty({ description: 'PF player id' })
  @Matches(KEY)
  player: string;

  @ApiPropertyOptional({ enum: ['yes', 'late', 'no'], description: 'att: came, came late, was absent' })
  @IsOptional()
  @IsIn(['yes', 'late', 'no'])
  state?: 'yes' | 'late' | 'no';

  @ApiPropertyOptional({ description: 'result: minutes played' })
  @IsOptional() @IsInt() @Min(0) @Max(240)
  mins?: number;

  @ApiPropertyOptional({ description: 'result: goals' })
  @IsOptional() @IsInt() @Min(0) @Max(99)
  goals?: number;

  @ApiPropertyOptional({ description: 'result: assists' })
  @IsOptional() @IsInt() @Min(0) @Max(99)
  assists?: number;

  @ApiPropertyOptional({ description: "fee: what is left to pay, so'm" })
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000)
  sum?: number;
}

export class ParentSendDto {
  @ApiProperty({ enum: PARENT_TYPES })
  @IsIn(PARENT_TYPES as unknown as string[])
  type: ParentType;

  @ApiProperty({ description: 'What it is about: session id, match id or month (YYYY-MM)' })
  @Matches(KEY)
  ref: string;

  @ApiPropertyOptional({ description: 'Only show the texts, send nothing' })
  @IsOptional()
  @IsBoolean()
  dry?: boolean;

  @ApiPropertyOptional({ example: '2026-12-22' })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
  date?: string;

  @ApiPropertyOptional({ example: '16:00' })
  @IsOptional()
  @Matches(/^\d{2}:\d{2}$/)
  time?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(200)
  rival?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(200)
  place?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsInt() @Min(0) @Max(99)
  us?: number;

  @ApiPropertyOptional()
  @IsOptional() @IsInt() @Min(0) @Max(99)
  them?: number;

  @ApiProperty({ type: [ParentItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ParentItemDto)
  items: ParentItemDto[];
}

/** Calls from the parent's page inside Telegram: the signed initData says who the parent is. */
export class ParentPageDto {
  @ApiProperty({ description: 'Telegram.WebApp.initData exactly as Telegram gave it' })
  @IsString() @MinLength(10) @MaxLength(4096)
  initData: string;

  @ApiPropertyOptional({ description: 'Code from the coach’s link' })
  @IsOptional()
  @Matches(KEY)
  code?: string;
}

export class ParentAcceptDto extends ParentPageDto {
  @ApiProperty({ enum: ['uz', 'ru'] })
  @IsIn(['uz', 'ru'])
  lang: 'uz' | 'ru';
}

export class ParentLeaveDto extends ParentPageDto {
  @ApiProperty()
  @IsInt()
  id: number;
}
