import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsObject, IsOptional, IsString } from 'class-validator';

export class CreateTacticBoardDto {
  @ApiPropertyOptional({ example: 'Hujum sxemasi' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiProperty({
    description:
      'Canonical animation JSON: { field[], actors[], ball[], steps, speed }.',
    type: 'object',
    additionalProperties: true,
  })
  @IsObject()
  data: Record<string, any>;
}
