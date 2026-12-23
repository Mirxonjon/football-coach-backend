import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { refuseIfUsed } from '@/common/helpers/in-use.helper';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { PaymentService } from '../payments/payment.service';
import { BookPagesService } from './book-pages.service';
import { CreateBookCategoryDto } from '@/types/books/create-book-category.dto';
import { UpdateBookCategoryDto } from '@/types/books/update-book-category.dto';
import { CreateBookDto } from '@/types/books/create-book.dto';
import { UpdateBookDto } from '@/types/books/update-book.dto';
import {
  BookSortBy,
  BookSortOrder,
  FilterBookDto,
} from '@/types/books/filter-book.dto';
import { FilterBookCategoryDto } from '@/types/books/filter-book-category.dto';
import { UpdateProgressDto } from '@/types/books/update-progress.dto';
import { DiscountType, Prisma } from '@prisma/client';

/** Books go out without the links to their files: people read them page by page (BookPagesService). */
export const withoutFile = <
  T extends { fileUrl: string; fileUrlUz: string | null; fileUrlRu: string | null; altFileUrl: string | null },
>({
  fileUrl: _f,
  altFileUrl: _alt,
  fileUrlUz: _uz,
  fileUrlRu: _ru,
  ...book
}: T) => book;
/** The edition to read: the main file, or the second one when its language is asked for. */
const editionOf = (
  book: { fileUrl: string; fileLang: string | null; altFileUrl: string | null; altFileLang: string | null },
  lang?: string,
) => {
  if (!lang || lang === book.fileLang) return { url: book.fileUrl, alt: false };
  if (book.altFileUrl && lang === book.altFileLang) return { url: book.altFileUrl, alt: true };
  throw new NotFoundException('No edition in this language');
};
const hideFile = <T extends { book: Parameters<typeof withoutFile>[0] }>(ub: T) => ({ ...ub, book: withoutFile(ub.book) });

export const BOOK_LINK_SECONDS = 600;

@Injectable()
export class BooksService {
  private readonly logger = new Logger(BooksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentService,
    private readonly pages: BookPagesService,
    private readonly jwt: JwtService,
  ) {}

  // ─── Book Categories ───

  async findAllCategories(filter: FilterBookCategoryDto = {}) {
    const where: Prisma.BookCategoryWhereInput = {};
    if (filter.categoryType) where.categoryType = filter.categoryType;
    if (filter.search) {
      where.OR = [
        { titleUz: { contains: filter.search, mode: 'insensitive' } },
        { titleRu: { contains: filter.search, mode: 'insensitive' } },
      ];
    }
    return this.prisma.bookCategory.findMany({
      where,
      orderBy: { id: 'desc' },
    });
  }

  async createCategory(dto: CreateBookCategoryDto) {
    return this.prisma.bookCategory.create({ data: dto });
  }

  async updateCategory(id: number, dto: UpdateBookCategoryDto) {
    await this.findCategoryOrFail(id);
    return this.prisma.bookCategory.update({ where: { id }, data: dto });
  }

  async deleteCategory(id: number) {
    await this.findCategoryOrFail(id);
    refuseIfUsed({ kitob: await this.prisma.book.count({ where: { bookCategoryId: id } }) });
    return this.prisma.bookCategory.delete({ where: { id } });
  }

  private async findCategoryOrFail(id: number) {
    const cat = await this.prisma.bookCategory.findUnique({ where: { id } });
    if (!cat) throw new NotFoundException(`BookCategory ${id} not found`);
    return cat;
  }

  // ─── Books ───

  async findAllBooks(filter: FilterBookDto = {}) {
    const where: Prisma.BookWhereInput = {};
    // Public catalogue hides archived books; the admin panel asks for them.
    if (!filter.includeArchived) where.isActive = true;
    if (filter.categoryId) where.bookCategoryId = filter.categoryId;
    if (filter.categoryType) {
      where.bookCategory = { is: { categoryType: filter.categoryType } };
    }
    if (filter.search) {
      const q = filter.search.trim();
      where.OR = [
        { titleUz: { contains: q, mode: 'insensitive' } },
        { titleRu: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (filter.hasDiscount === true) {
      where.discountType = { not: 'NONE' };
    } else if (filter.hasDiscount === false) {
      where.discountType = 'NONE';
    }
    if (filter.isFree === true) where.basePrice = 0;
    else if (filter.isFree === false) where.basePrice = { gt: 0 };

    // sort
    const sortDir: 'asc' | 'desc' =
      filter.sortOrder === BookSortOrder.asc ? 'asc' : 'desc';
    let orderBy: Prisma.BookOrderByWithRelationInput;
    if (filter.sortBy === BookSortBy.createdAt) orderBy = { createdAt: sortDir };
    else if (filter.sortBy === BookSortBy.basePrice) orderBy = { basePrice: sortDir };
    else orderBy = { id: sortDir };

    if (filter.all) {
      const data = await this.prisma.book.findMany({
        where,
        include: { bookCategory: true },
        orderBy,
      });
      return { data };
    }

    const page = Math.max(1, filter.page ?? 1);
    const limit = Math.min(100, Math.max(1, filter.limit ?? 12));
    const skip = (page - 1) * limit;

    const [data, total] = await this.prisma.$transaction([
      this.prisma.book.findMany({
        where,
        include: { bookCategory: true },
        orderBy,
        skip,
        take: limit,
      }),
      this.prisma.book.count({ where }),
    ]);

    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  /** The catalogue for everyone: active books, no file links. */
  async findPublicBooks(filter: FilterBookDto = {}) {
    const res = await this.findAllBooks({ ...filter, includeArchived: false });
    return { ...res, data: res.data.map(withoutFile) };
  }

  async findPublicBookById(id: number) {
    return withoutFile(await this.findBookById(id));
  }

  async findBookById(id: number) {
    const book = await this.prisma.book.findUnique({
      where: { id },
      include: { bookCategory: true },
    });
    if (!book) throw new NotFoundException(`Book ${id} not found`);
    return book;
  }

  async createBook(dto: CreateBookDto) {
    await this.findCategoryOrFail(dto.bookCategoryId);
    this.checkEditions(dto);
    return this.prisma.book.create({
      data: dto,
      include: { bookCategory: true },
    });
  }

  async updateBook(id: number, dto: UpdateBookDto) {
    const book = await this.findBookById(id);
    if (dto.bookCategoryId) await this.findCategoryOrFail(dto.bookCategoryId);
    this.checkEditions({ ...book, ...dto });
    return this.prisma.book.update({
      where: { id },
      data: dto,
      include: { bookCategory: true },
    });
  }

  /** Two editions are told apart by language, so both languages must be known and different. */
  private checkEditions(b: { fileLang?: string | null; altFileUrl?: string | null; altFileLang?: string | null }) {
    if (b.altFileUrl && (!b.fileLang || !b.altFileLang || b.fileLang === b.altFileLang))
      throw new BadRequestException("Ikki tildagi kitobda har ikkala PDF'ning tili ko'rsatilishi va har xil bo'lishi kerak");
  }

  async deleteBook(id: number) {
    await this.findBookById(id);
    // Purchases are financial history — a bought book can only be archived.
    const owners = await this.prisma.userBook.count({ where: { bookId: id } });
    if (owners > 0) {
      // Auto-archive instead, so the admin's intent (hide it) still happens.
      await this.prisma.book.update({ where: { id }, data: { isActive: false } });
      throw new ConflictException(
        `Bu kitobni ${owners} ta foydalanuvchi sotib olgan — o'chirish xaridlar tarixini buzadi. ` +
          `Kitob ARXIVLANDI: katalogda ko'rinmaydi, egalariga ochiq qoladi. ` +
          `Qayta yoqish — tahrirlashdagi "Faol" tugmasi.`,
      );
    }
    // No owners: clean delete, clearing the dependents that block the FK.
    return this.prisma.$transaction(async (tx) => {
      await tx.bookProgress.deleteMany({ where: { bookId: id } });
      await tx.aiBookChat.deleteMany({ where: { bookId: id } }); // messages cascade
      return tx.book.delete({ where: { id } });
    });
  }

  // ─── User Books ───

  async getUserBooks(userId: number) {
    const books = await this.prisma.userBook.findMany({
      where: { userId, isActive: true },
      include: { book: { include: { bookCategory: true } } },
      orderBy: { acquiredAt: 'desc' },
    });
    const progress = await this.prisma.bookProgress.findMany({
      where: { userId, bookId: { in: books.map((b) => b.bookId) } },
      select: { bookId: true, lastPageRead: true, altLastPage: true },
    });
    const pageOf = new Map(progress.map((p) => [p.bookId, p]));
    return books.map((b) => ({
      ...hideFile(b),
      lastPageRead: pageOf.get(b.bookId)?.lastPageRead ?? 0,
      altLastPage: pageOf.get(b.bookId)?.altLastPage ?? 0,
    }));
  }

  /**
   * Purchase flow:
   * 1. Validate the book exists and isn't already purchased.
   * 2. Resolve the card to charge:
   *    - If the user passed an explicit cardId, use it.
   *    - Else if the user has exactly one verified card, auto-select it.
   *    - Else (zero / multiple cards, no cardId) → 400 — the UI must let the user pick.
   * 3. Compute the final price (basePrice − discount). If 0, skip Click and just hand the book over.
   * 4. Charge Click with the saved card token. Failure → 402 + WalletTransaction(FAILED).
   *    No clear answer → 423, the payment stays PENDING and is finished by PaymentService.
   * 5. Success → create WalletTransaction(SUCCESS) + UserBook, link them by transactionId.
   */
  async purchaseBook(userId: number, bookId: number, cardId?: number) {
    const book = await this.findBookById(bookId);

    const existing = await this.prisma.userBook.findUnique({
      where: { userId_bookId: { userId, bookId } },
    });
    if (existing) throw new ConflictException('Book already purchased');
    // archived = not on sale; knowing the id must not be enough to buy it
    if (!book.isActive) throw new BadRequestException('Book is not on sale');

    const finalPrice = this.calculateFinalPrice(book);

    // Free book — no payment, just grant access.
    if (finalPrice <= 0) {
      const userBook = await this.prisma.userBook.create({
        data: { userId, bookId },
        include: { book: { include: { bookCategory: true } } },
      });
      return { userBook: hideFile(userBook), transaction: null };
    }

    // Pick a card.
    const card = await this.resolveCard(userId, cardId);

    const transaction = await this.payments.open(
      { userId, amount: finalPrice, bookId, card },
      async (db) => {
        if (await db.userBook.findUnique({ where: { userId_bookId: { userId, bookId } } })) {
          throw new ConflictException('Book already purchased');
        }
      },
    );
    await this.payments.payOrThrow(transaction, card);
    const userBook = await this.prisma.userBook.findUniqueOrThrow({
      where: { userId_bookId: { userId, bookId } },
      include: { book: { include: { bookCategory: true } } },
    });

    this.logger.log(
      `[BOOK-BUY] ✓ userId=${userId} bookId=${bookId} amount=${finalPrice} txId=${transaction.id}`,
    );

    return {
      userBook: hideFile(userBook),
      transaction: {
        id: transaction.id,
        amount: transaction.amount,
        status: 'SUCCESS' as const,
      },
    };
  }

  /**
   * DEV-ONLY: grant a book without charging Click. Refuses to run in
   * production. Useful when Click credentials are not yet configured.
   */
  async devGrantBook(userId: number, bookId: number) {
    if (process.env.NODE_ENV === 'production') {
      throw new BadRequestException('dev-grant is disabled in production');
    }
    const book = await this.findBookById(bookId);
    const existing = await this.prisma.userBook.findUnique({
      where: { userId_bookId: { userId, bookId } },
    });
    if (existing) throw new ConflictException('Book already purchased');

    const userBook = await this.prisma.userBook.create({
      data: { userId, bookId },
      include: { book: { include: { bookCategory: true } } },
    });
    this.logger.log(
      `[BOOK-DEV-GRANT] userId=${userId} bookId=${bookId} price=${book.basePrice} (charge skipped)`,
    );
    return { userBook: hideFile(userBook), transaction: null };
  }

  // ─── Reading ───

  /** What the reader needs to open: the number of pages and where the coach stopped. */
  async openBook(userId: number, bookId: number, lang?: string) {
    const book = await this.findOwnedBook(userId, bookId);
    const { url, alt } = editionOf(book, lang);
    const totalPages = await this.pages.countPages(url);
    const progress = await this.getProgress(userId, bookId);
    const lastPageRead = alt ? progress.altLastPage : progress.lastPageRead;
    return { bookId, titleUz: book.titleUz, titleRu: book.titleRu, totalPages, lastPageRead };
  }

  /** One page as a JPEG. Paid books are marked with the reader's own account, free ones stay clean. */
  async readPage(userId: number, bookId: number, page: number, lang?: string) {
    const book = await this.findOwnedBook(userId, bookId);
    const { url } = editionOf(book, lang);
    return this.pages.renderPage(url, page, await this.markFor(userId, book));
  }

  /** The reader's account for the watermark; null for a free book. */
  private async markFor(userId: number, book: Parameters<BooksService['calculateFinalPrice']>[0]) {
    if (this.calculateFinalPrice(book) <= 0) return null;
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, phone: true },
    });
    return `${user.email ?? user.phone} · ID ${userId}`;
  }

  /** The mobile app downloads the book without a header, so the link itself carries a short permission. */
  async getDownloadToken(userId: number, bookId: number) {
    await this.findOwnedBook(userId, bookId);
    return this.jwt.sign({ type: 'book', sub: userId, bookId }, { expiresIn: BOOK_LINK_SECONDS });
  }

  /** The PDF for the mobile app; a paid book has the owner's account on every page. */
  async getBookFile(token: string) {
    let p: { type?: string; sub: number; bookId: number };
    try {
      p = this.jwt.verify(token);
    } catch {
      throw new NotFoundException('The link has expired');
    }
    if (p.type !== 'book') throw new NotFoundException('The link has expired');
    const book = await this.findOwnedBook(p.sub, p.bookId);
    return this.pages.markedPdf(book.fileUrl, await this.markFor(p.sub, book));
  }

  private async findOwnedBook(userId: number, bookId: number) {
    const owned = await this.prisma.userBook.findUnique({
      where: { userId_bookId: { userId, bookId } },
      include: { book: true },
    });
    if (!owned?.isActive) throw new NotFoundException('You do not own this book');
    return owned.book;
  }

  // ─── Helpers ───────────────────────────────────────────────────────

  private calculateFinalPrice(book: {
    basePrice: number;
    discountType: DiscountType;
    discountPercent: number;
    fixedDiscountPrice: number | null;
  }): number {
    if (book.basePrice <= 0) return 0;
    switch (book.discountType) {
      case 'PERCENTAGE':
        return Math.max(
          0,
          Math.round(book.basePrice * (1 - book.discountPercent / 100) * 100) / 100,
        );
      case 'FIXED_PRICE':
        return book.fixedDiscountPrice ?? book.basePrice;
      default:
        return book.basePrice;
    }
  }

  private async resolveCard(userId: number, cardId?: number) {
    if (cardId) {
      const card = await this.prisma.card.findFirst({
        where: { id: cardId, userId, isActive: true, isVerified: true },
      });
      if (!card) {
        throw new BadRequestException('Card not found or not verified');
      }
      return card;
    }

    const cards = await this.prisma.card.findMany({
      where: { userId, isActive: true, isVerified: true },
    });
    if (cards.length === 0) {
      throw new BadRequestException('No saved card. Please add a card first.');
    }
    if (cards.length > 1) {
      throw new BadRequestException(
        'Multiple cards found. Please pass cardId to choose one.',
      );
    }
    return cards[0];
  }

  // ─── Book Progress ───

  async getProgress(userId: number, bookId: number) {
    const progress = await this.prisma.bookProgress.findUnique({
      where: { userId_bookId: { userId, bookId } },
    });
    if (!progress) {
      return { userId, bookId, lastPageRead: 0, altLastPage: 0, isCompleted: false };
    }
    return progress;
  }

  async updateProgress(userId: number, bookId: number, dto: UpdateProgressDto) {
    const { alt } = editionOf(await this.findOwnedBook(userId, bookId), dto.lang);
    const place = alt ? { altLastPage: dto.lastPageRead } : { lastPageRead: dto.lastPageRead };

    // totalPages not in baseline schema — caller passes isCompleted via lastPageRead >= threshold separately
    const isCompleted = false;

    return this.prisma.bookProgress.upsert({
      where: { userId_bookId: { userId, bookId } },
      create: {
        userId,
        bookId,
        ...place,
        isCompleted,
      },
      update: {
        ...place,
        isCompleted,
      },
    });
  }
}
