import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsEmail } from 'class-validator';

export class SetMembersDto {
  @ApiProperty({
    type: [String],
    description:
      'Full list of assistant coach emails to share the subscription with (replaces the current list).',
    example: ['assistant1@example.com', 'assistant2@example.com'],
  })
  @IsArray()
  @IsEmail({}, { each: true })
  emails: string[];
}
