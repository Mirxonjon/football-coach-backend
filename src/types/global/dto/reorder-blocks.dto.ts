import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsInt } from 'class-validator';

export class ReorderBlocksDto {
  @ApiProperty({ type: [Number], description: 'Ids of all blocks, in the new order' })
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ArrayUnique()
  @IsInt({ each: true })
  ids: number[];
}
