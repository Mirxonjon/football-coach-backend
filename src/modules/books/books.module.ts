import { Module } from '@nestjs/common';
import { BooksService } from './books.service';
import { BookPagesService } from './book-pages.service';
import { BooksController } from './books.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { PaymentsModule } from '../payments/payments.module';

@Module({
  imports: [PrismaModule, PaymentsModule],
  controllers: [BooksController],
  providers: [BooksService, BookPagesService],
  exports: [BooksService],
})
export class BooksModule {}
