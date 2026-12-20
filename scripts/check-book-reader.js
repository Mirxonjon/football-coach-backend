// Draws one test page with the built server code: run in a new image before switching to it.
//   docker compose run --rm --no-deps api node scripts/check-book-reader.js
const { BookPagesService } = require('../dist/src/modules/books/book-pages.service');

const PDF =
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
  '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';

(async () => {
  const pages = new BookPagesService({ urlToKey: () => null });
  const url = `data:application/pdf;base64,${Buffer.from(PDF).toString('base64')}`;
  const [blank, marked] = [await pages.renderPage(url, 1, ' '), await pages.renderPage(url, 1, 'coach@example.test')];
  if (marked.length <= blank.length) throw new Error('the watermark is not drawn');
  console.log('KITOB OYNASI: OK');
})().catch((e) => {
  console.error('KITOB OYNASI: XATO', e.message);
  process.exit(1);
});
