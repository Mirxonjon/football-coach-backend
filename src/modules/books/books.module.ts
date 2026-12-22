import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { BooksService } from './books.service';
import { BookPagesService } from './book-pages.service';
import { BooksController } from './books.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { PaymentsModule } from '../payments/payments.module';

@Module({
  imports: [
    PrismaModule,
    PaymentsModule,
    JwtModule.register({ secret: process.env.JWT_SECRET || process.env.JWT_SECRET_KEY || 'secret-key' }),
  ],
  controllers: [BooksController],
  providers: [BooksService, BookPagesService],
  exports: [BooksService],
})
export class BooksModule {}
