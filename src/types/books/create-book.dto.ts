import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateBookDto {
  @ApiProperty()
  @IsInt()
  bookCategoryId: number;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  titleUz: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  titleRu: string;

  @ApiProperty({
    description:
      "PDF URL of the book in its original language (UZ or RU — doesn't matter). The RAG engine auto-detects the book's language at embed time and the AI coach translates answers into the user's question language. Required for both the reader (PDF only) and RAG.",
  })
  @IsString()
  fileUrl: string;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  basePrice: number;

  @ApiPropertyOptional({ enum: ['NONE', 'PERCENTAGE', 'FIXED_PRICE'], default: 'NONE' })
  @IsOptional()
  @IsEnum(['NONE', 'PERCENTAGE', 'FIXED_PRICE'])
  discountType?: 'NONE' | 'PERCENTAGE' | 'FIXED_PRICE';

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  discountPercent?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  fixedDiscountPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  coverImageUrl?: string;

  @ApiProperty()
  @IsString()
  descriptionRu: string;

  @ApiProperty()
  @IsString()
  descriptionUz: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tacticHintImg?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  totalPages?: number;

  @ApiPropertyOptional({
    default: true,
    description: 'false = archived: hidden from the catalogue, owners keep access.',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
