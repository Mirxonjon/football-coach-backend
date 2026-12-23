import { Injectable, Logger, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { GlobalFonts, createCanvas, loadImage } from '@napi-rs/canvas';
import { createHash } from 'crypto';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import { existsSync } from 'fs';
import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { StorageService } from '@/common/services/storage/storage.service';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PDFParse } = require('pdf-parse') as {
  PDFParse: new (opts: Record<string, unknown>) => {
    getInfo(): Promise<{ total: number }>;
    getScreenshot(p: Record<string, unknown>): Promise<{ pages: { data: Uint8Array }[] }>;
    destroy(): Promise<void>;
  };
};

const CACHE_DIR = join(tmpdir(), 'book-pdfs');
const PAGE_WIDTH = 1400;
const OPEN_MS = 60_000;
const PDFJS = dirname(require.resolve('pdfjs-dist/package.json')).replace(/\\/g, '/'); // pdf.js wants "/", also on Windows
// the Docker image has no system fonts; without this the watermark would be drawn empty
GlobalFonts.registerFromPath(join(PDFJS, 'standard_fonts', 'LiberationSans-Regular.ttf'), 'Watermark');

/** Turns the pages of a book's PDF into watermarked pictures, so the file itself never leaves the server. */
@Injectable()
export class BookPagesService {
  private readonly logger = new Logger(BookPagesService.name);
  /** The last book stays open for a minute, so the next page does not read the whole file again. */
  private open: { url: string; pdf: InstanceType<typeof PDFParse>; timer: NodeJS.Timeout } | null = null;
  // one at a time: a big PDF takes hundreds of MB while it is open
  // shortcut: renders on the main thread (~0.1 s a page), move to a worker when many coaches read at once
  private queue: Promise<unknown> = Promise.resolve();

  private readonly totals = new Map<string, number>(); // an uploaded file never changes under its address

  constructor(private readonly storage: StorageService) {}

  async countPages(fileUrl: string): Promise<number> {
    const known = this.totals.get(fileUrl);
    if (known) return known;
    const total = await this.withPdf(fileUrl, async (pdf) => (await pdf.getInfo()).total);
    this.totals.set(fileUrl, total);
    return total;
  }

  /** `mark` is written across the page; null leaves it clean. */
  async renderPage(fileUrl: string, page: number, mark: string | null): Promise<Buffer> {
    const clean = await this.cleanPage(fileUrl, page);
    if (!mark) return clean;
    const img = await loadImage(clean);
    const canvas = createCanvas(img.width, img.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    ctx.font = '26px Watermark';
    ctx.fillStyle = 'rgba(110, 110, 110, 0.2)';
    ctx.translate(img.width / 2, img.height / 2);
    ctx.rotate(-Math.PI / 7);
    const r = Math.hypot(img.width, img.height) / 2;
    const step = ctx.measureText(mark).width + 160;
    for (let y = -r, odd = 0; y < r; y += 230, odd ^= 1)
      for (let x = -r - (odd * step) / 2; x < r; x += step) ctx.fillText(mark, x, y);
    return canvas.encode('jpeg', 82);
  }

  /** The page without marks: drawn from the PDF once, then kept on disk until the container is replaced. */
  private async cleanPage(fileUrl: string, page: number): Promise<Buffer> {
    const path = `${this.cachePath(fileUrl)}-${page}.jpg`;
    const saved = () => readFile(path).catch(() => null);
    const ready = await saved();
    if (ready) return ready;
    return this.withPdf(fileUrl, async (pdf) => {
      const drawn = await saved(); // another reader's request drew it while this one waited in the queue
      if (drawn) return drawn;
      const { pages } = await pdf.getScreenshot({ partial: [page], desiredWidth: PAGE_WIDTH, imageDataUrl: false });
      if (!pages[0]?.data) return null;
      const img = await loadImage(Buffer.from(pages[0].data));
      const canvas = createCanvas(img.width, img.height);
      canvas.getContext('2d').drawImage(img, 0, 0);
      const jpeg = await canvas.encode('jpeg', 82);
      await this.save(path, jpeg).catch((e) => this.logger.warn(`Page not cached: ${e?.message}`)); // a full disk must not stop reading
      return jpeg;
    }).then((jpeg) => {
      if (!jpeg) throw new NotFoundException(`Page ${page} not found`);
      return jpeg;
    });
  }

  private cachePath(fileUrl: string): string {
    return join(CACHE_DIR, createHash('sha256').update(fileUrl).digest('hex'));
  }

  private async save(path: string, data: Buffer): Promise<void> {
    await mkdir(CACHE_DIR, { recursive: true, mode: 0o700 });
    await writeFile(`${path}.part`, data);
    await rename(`${path}.part`, path);
  }

  /** The whole PDF; `mark` is written across every page, null leaves the file as it is. */
  markedPdf(fileUrl: string, mark: string | null): Promise<Buffer> {
    const line = mark?.replace(/[^\x20-\x7e·]/g, '?'); // the letters the PDF's own font has
    const job = this.queue.then(async () => {
      const file = await this.file(fileUrl);
      if (!line) return file;
      try {
        const pdf = await PDFDocument.load(new Uint8Array(file), { updateMetadata: false });
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        for (const page of pdf.getPages()) {
          const { x, y, width, height } = page.getCropBox();
          const size = width / 45;
          const step = font.widthOfTextAtSize(line, size) + size * 6;
          for (let py = y + height * 0.08, odd = 0; py < y + height; py += height / 6, odd ^= 1)
            for (let px = x - (odd * step) / 2; px < x + width; px += step)
              page.drawText(line, { x: px, y: py, size, font, color: rgb(0.43, 0.43, 0.43), opacity: 0.25, rotate: degrees(20) });
        }
        return Buffer.from(await pdf.save());
      } catch (e: any) {
        // never hand out a paid book without the mark
        this.logger.error(`Cannot mark ${fileUrl}: ${e?.message}`);
        throw new UnprocessableEntityException("Kitob faylini tayyorlab bo'lmadi");
      }
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  private close() {
    const was = this.open;
    this.open = null;
    if (!was) return;
    clearTimeout(was.timer);
    return was.pdf.destroy().catch(() => undefined);
  }

  private withPdf<T>(fileUrl: string, use: (pdf: InstanceType<typeof PDFParse>) => Promise<T>): Promise<T> {
    const job = this.queue.then(async () => {
      if (this.open?.url !== fileUrl) await this.close();
      const pdf = this.open?.pdf ?? new PDFParse({
        data: new Uint8Array(await this.file(fileUrl)),
        cMapUrl: `${PDFJS}/cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${PDFJS}/standard_fonts/`,
        wasmUrl: `${PDFJS}/wasm/`,
        isEvalSupported: false,
        verbosity: 0,
      });
      try {
        const result = await use(pdf);
        if (this.open) clearTimeout(this.open.timer);
        // through the queue: never closed while a page is being drawn
        const timer = setTimeout(() => { this.queue = this.queue.then(() => (this.open?.timer === timer ? this.close() : undefined)); }, OPEN_MS);
        timer.unref();
        this.open = { url: fileUrl, pdf, timer };
        return result;
      } catch (e: any) {
        if (this.open) await this.close();
        else await pdf.destroy().catch(() => undefined);
        this.logger.error(`Cannot read ${fileUrl}: ${e?.message}`);
        throw new UnprocessableEntityException("Kitob faylini ochib bo'lmadi");
      }
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  /** The PDF, downloaded once and kept on disk until the container is replaced. */
  private async file(fileUrl: string): Promise<Buffer> {
    const path = this.cachePath(fileUrl);
    if (existsSync(path)) return readFile(path);
    const key = this.storage.urlToKey(fileUrl);
    try {
      const res = await fetch(key ? await this.storage.getSignedDownloadUrl(key, 600) : fileUrl, {
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      await this.save(path, buf);
      return buf;
    } catch (e: any) {
      this.logger.error(`Cannot download ${fileUrl}: ${e?.message}`);
      throw new UnprocessableEntityException("Kitob fayli topilmadi");
    }
  }
}
