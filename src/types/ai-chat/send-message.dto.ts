import { IsString, IsNotEmpty, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SendMessageDto {
  @ApiProperty({ example: 'How do I improve my dribbling?' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  text: string;
}
