// Encrypts card tokens and players' medical notes written before DATA_ENCRYPTION_KEY was set.
//   node scripts/seal-data.js                  counts only, changes nothing
//   node scripts/seal-data.js --apply          encrypts
//   node scripts/seal-data.js --open --apply   back to plain text (before removing the key or going back to an older version)
// Needs a built project (dist). Can be stopped and run again. Take a pg_dump first.
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });
const { DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DATABASE } = process.env;
if (DB_HOST && DB_PORT && DB_USERNAME && DB_PASSWORD && DATABASE) {
  const enc = encodeURIComponent;
  process.env.DATABASE_URL = `postgresql://${enc(DB_USERNAME)}:${enc(DB_PASSWORD)}@${DB_HOST}:${DB_PORT}/${DATABASE}?schema=public`;
}
const { PrismaClient } = require('@prisma/client');
const { seal, open, isSealed, SEALED } = require('../dist/src/common/helpers/sealed');

const apply = process.argv.includes('--apply');
const back = process.argv.includes('--open');
const convert = back ? open : seal;

(async () => {
  if (!isSealed(seal('x'))) throw new Error('DATA_ENCRYPTION_KEY is not set');
  const db = new PrismaClient();
  for (const [table, column] of [['Card', 'token'], ['Player', 'medical']]) {
    const rows = await db.$queryRawUnsafe(
      `SELECT id, "${column}" AS v FROM "${table}" WHERE "${column}" <> '' AND ("${column}" LIKE '${SEALED}%') = ${back} ORDER BY id`,
    );
    let done = 0;
    for (const { id, v } of rows) {
      const next = convert(v);
      if (open(next) !== open(v)) throw new Error(`${table} ${id}: the result does not read back, stopped`);
      // Raw SQL keeps updatedAt: the coach's devices compare it. A value changed meanwhile is left alone.
      if (apply) done += await db.$executeRawUnsafe(`UPDATE "${table}" SET "${column}" = $1 WHERE id = $2 AND "${column}" = $3`, next, id, v);
    }
    console.log(`${table}.${column}: ${rows.length} to ${back ? 'open' : 'seal'}, ${done} done`);
  }
  if (!apply) console.log('Nothing was changed. Add --apply to do it.');
  await db.$disconnect();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
