import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { BookPagesService } from './book-pages.service';
import { BooksService } from './books.service';
import { JwtService } from '@nestjs/jwt';
import { PDFDocument } from 'pdf-lib';

const FILE = 'https://files.test/secret.pdf';
const book = { id: 5, titleUz: 'A', titleRu: 'B', fileUrl: FILE, fileUrlUz: FILE, fileUrlRu: null, fileLang: 'uz', altFileUrl: 'https://files.test/secret-ru.pdf', altFileLang: 'ru', basePrice: 10, discountType: 'NONE', isActive: true, bookCategory: {} };

describe('BooksService: the file never leaves the server', () => {
  const pages = { countPages: jest.fn().mockResolvedValue(12), renderPage: jest.fn().mockResolvedValue(Buffer.from('jpg')), markedPdf: jest.fn().mockResolvedValue(Buffer.from('pdf')) };
  const prisma: any = {
    book: { findUnique: jest.fn().mockResolvedValue(book), findMany: jest.fn().mockResolvedValue([book]), count: jest.fn() },
    userBook: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([{ id: 1, bookId: 5, book }]) },
    bookProgress: {
      findUnique: jest.fn().mockResolvedValue({ lastPageRead: 7, altLastPage: 3 }),
      upsert: jest.fn(),
      findMany: jest.fn().mockResolvedValue([{ bookId: 5, lastPageRead: 7 }]),
    },
    user: { findUniqueOrThrow: jest.fn().mockResolvedValue({ email: null, phone: '+998901112233' }) },
    $transaction: (x: Promise<unknown>[]) => Promise.all(x),
  };
  const jwt = new JwtService({ secret: 's' });
  const service = new BooksService(prisma, {} as any, pages as any, jwt);

  it('hides file links from the catalogue, the book page and my books', async () => {
    for (const out of [await service.findPublicBooks({ includeArchived: true }), await service.findPublicBookById(5), await service.getUserBooks(1)])
      expect(JSON.stringify(out)).not.toMatch(/fileUrl|secret/);
    expect(prisma.book.findMany.mock.calls[0][0].where.isActive).toBe(true); // archived ones are for the admin only
  });

  it('my books say where the coach stopped', async () => {
    expect((await service.getUserBooks(1))[0].lastPageRead).toBe(7);
    prisma.bookProgress.findMany.mockResolvedValueOnce([]);
    expect((await service.getUserBooks(1))[0].lastPageRead).toBe(0);
  });

  it('keeps the two language editions apart', async () => {
    prisma.userBook.findUnique.mockResolvedValue({ isActive: true, book });
    expect((await service.openBook(1, 5, 'ru')).lastPageRead).toBe(3);
    expect(pages.countPages).toHaveBeenLastCalledWith(book.altFileUrl);
    expect((await service.openBook(1, 5, 'uz')).lastPageRead).toBe(7);
    expect(pages.countPages).toHaveBeenLastCalledWith(FILE);
    await expect(service.openBook(1, 5, 'en')).rejects.toThrow('No edition');
    await service.updateProgress(1, 5, { lastPageRead: 9, lang: 'ru' });
    expect(prisma.bookProgress.upsert.mock.calls[0][0].update).toEqual({ altLastPage: 9, isCompleted: false });
    await expect(service.updateBook(5, { altFileLang: 'uz' })).rejects.toThrow('tili');
  });

  it('the download link opens one book, for its owner, for a short time, and is marked', async () => {
    prisma.userBook.findUnique.mockResolvedValue({ isActive: true, book });
    const token = await service.getDownloadToken(1, 5);
    await service.getBookFile(token);
    expect(pages.markedPdf).toHaveBeenLastCalledWith(FILE, '+998901112233 · ID 1');
    for (const bad of ['x', jwt.sign({ sub: 1, bookId: 5 }), jwt.sign({ type: 'book', sub: 1, bookId: 5 }, { expiresIn: -1 })])
      await expect(service.getBookFile(bad)).rejects.toThrow('expired');
    prisma.userBook.findUnique.mockResolvedValue(null);
    await expect(service.getBookFile(token)).rejects.toThrow();
    await expect(service.getDownloadToken(1, 5)).rejects.toThrow();
  });

  it('does not sell an archived book, not even a free one', async () => {
    prisma.userBook.findUnique.mockResolvedValue(null);
    for (const basePrice of [10, 0]) {
      prisma.book.findUnique.mockResolvedValueOnce({ ...book, basePrice, isActive: false });
      await expect(service.purchaseBook(1, 5)).rejects.toThrow('not on sale');
    }
  });

  it('opens pages only for the owner and marks them with the account', async () => {
    for (const row of [null, { isActive: false, book }]) {
      prisma.userBook.findUnique.mockResolvedValue(row);
      await expect(service.openBook(1, 5)).rejects.toThrow('You do not own this book');
      await expect(service.readPage(1, 5, 1)).rejects.toThrow('You do not own this book');
    }
    expect(pages.renderPage).not.toHaveBeenCalled();
    prisma.userBook.findUnique.mockResolvedValue({ isActive: true, book });
    expect(await service.openBook(1, 5)).toEqual({ bookId: 5, titleUz: 'A', titleRu: 'B', totalPages: 12, lastPageRead: 7 });
    await service.readPage(1, 5, 3);
    expect(pages.renderPage).toHaveBeenCalledWith(FILE, 3, '+998901112233 · ID 1');
    prisma.userBook.findUnique.mockResolvedValue({ isActive: true, book: { ...book, basePrice: 0 } });
    await service.readPage(1, 5, 4);
    expect(pages.renderPage).toHaveBeenLastCalledWith(FILE, 4, null); // a free book has no marks
  });
});

describe('BookPagesService', () => {
  const PDF =
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';
  let server: Server;
  let url: string;
  beforeAll((done) => {
    server = createServer((req, res) => res.end(req.url === '/bad' ? 'not a pdf' : PDF)).listen(0, () => {
      url = `http://localhost:${(server.address() as AddressInfo).port}/${Date.now()}.pdf`;
      done();
    });
  });
  afterAll((done) => void server.close(done));
  const service = new BookPagesService({ urlToKey: () => null } as any);

  it('writes the account on every page of the PDF; a broken paid book is refused, not given clean', async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 3; i++) doc.addPage([300, 400]);
    const src = Buffer.from(await doc.save());
    const s = new BookPagesService({ urlToKey: () => null } as any);
    jest.spyOn(s as any, 'file').mockResolvedValue(src);
    expect(await s.markedPdf('u', null)).toBe(src);
    const out = await PDFDocument.load(new Uint8Array(await s.markedPdf('u', 'coach@example.test · ID 7')));
    expect(out.getPageCount()).toBe(3);
    for (const p of out.getPages()) expect(p.node.Contents()).toBeDefined();
    jest.spyOn(s as any, 'file').mockResolvedValue(Buffer.from('broken'));
    await expect(s.markedPdf('u', 'x')).rejects.toThrow('tayyorlab');
  });

  it('draws the page with the watermark; unknown pages and broken files are refused', async () => {
    expect(await service.countPages(url)).toBe(1);
    const img = await loadImage(await service.renderPage(url, 1, 'coach@example.test'));
    expect([img.width, img.height]).toEqual([1400, 1866]);
    const ctx = createCanvas(img.width, img.height).getContext('2d');
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, img.width, img.height).data;
    expect(px.filter((v, i) => i % 4 === 0 && v < 240).length).toBeGreaterThan(1000); // the PDF page is blank: the marks are ours
    const clean = await loadImage(await service.renderPage(url, 1, null));
    ctx.drawImage(clean, 0, 0);
    expect(ctx.getImageData(0, 0, img.width, img.height).data.every((v) => v > 240)).toBe(true);
    for (const n of [0, 2]) await expect(service.renderPage(url, n, 'x')).rejects.toThrow('not found');
    await expect(service.countPages(url.replace(/\d+\.pdf$/, 'bad'))).rejects.toThrow('ochib');
    expect(await service.countPages(url)).toBe(1); // a failure does not block the queue
  });

  it('draws a page once: the next readers get it from the disk, still with their own marks', async () => {
    const fresh = url.replace('.pdf', '-once.pdf');
    const open = jest.spyOn(service as any, 'withPdf');
    const [a, b] = await Promise.all([service.renderPage(fresh, 1, null), service.renderPage(fresh, 1, null)]);
    expect(a.equals(b)).toBe(true);
    open.mockClear();
    expect((await service.renderPage(fresh, 1, null)).equals(a)).toBe(true);
    const [mine, theirs] = [await service.renderPage(fresh, 1, 'a@example.test'), await service.renderPage(fresh, 1, 'b@example.test')];
    expect(mine.equals(a) || mine.equals(theirs)).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });
});
