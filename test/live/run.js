// Checks of the running API: `npm run test:live` (builds first).
// Makes its own database "football_live_test" on the local PostgreSQL, fills it from the seed, starts the API
// on port 4999, runs every file next to this one and deletes the database. Nothing real is called:
// Click is a fake on port 4998, all other services are played by outside.js on port 4997.
const { spawn, spawnSync } = require('child_process');
const { openSync, readdirSync, readFileSync } = require('fs');
const { tmpdir } = require('os');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const only = process.argv[2]; // e.g. `node test/live/run.js payments`
const root = path.resolve(__dirname, '../..');
require('dotenv').config({ path: path.join(root, '.env') });

const { DATABASE_URL, DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DATABASE } = process.env;
const enc = encodeURIComponent;
const url = new URL(
  DB_HOST && DB_PORT && DB_USERNAME && DB_PASSWORD && DATABASE
    ? `postgresql://${enc(DB_USERNAME)}:${enc(DB_PASSWORD)}@${DB_HOST}:${DB_PORT}/postgres`
    : DATABASE_URL
);
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Only a local PostgreSQL is allowed here');

const NAME = 'football_live_test';
url.pathname = '/postgres';
const server = url.href;
url.pathname = `/${NAME}`;
url.search = '?schema=public';

const env = {
  ...process.env,
  DATABASE_URL: url.href,
  // empty: otherwise main.ts builds the address of the real database from the DB_* parts
  DATABASE: '',
  APP_PORT: '4999',
  APP_HOST: '127.0.0.1',
  JWT_SECRET: 'live-test-secret',
  ACCESS_TOKEN_TTL: '360h',
  TELEGRAM_BOT_TOKEN: '1:test',
  R2_ACCESS_KEY_ID: 'x',
  R2_SECRET_ACCESS_KEY: 'x',
  R2_ENDPOINT: 'http://127.0.0.1:4997',
  R2_BUCKET_NAME: 'bucket',
  R2_PUBLIC_URL: 'http://127.0.0.1:4997/pub',
  OPENAI_API_KEY: 'x',
  GEMINI_API_KEY: 'x',
  GEMINI_MAX_RETRIES: '0',
  OPENAI_BASE_URL: 'http://127.0.0.1:4997/openai',
  GOOGLE_WEB_CLIENT_ID: 'web',
  GOOGLE_ADMIN_CLIENT_ID: 'adm',
  WEAVIATE_API_KEY: 'x',
  WEAVIATE_HOST: 'nowhere.invalid',
  ESKIZ_EMAIL: 'x',
  ESKIZ_PASSWORD: 'x',
  FIREBASE_CREDENTIALS_PATH: '',
  FIREBASE_PROJECT_ID: '',
  FIREBASE_CLIENT_EMAIL: '',
  FIREBASE_PRIVATE_KEY: '',
  CLICK_BASE_URL: 'http://localhost:4998',
  CLICK_MERCHANT_ID: '1',
  CLICK_SERVICE_ID: '5',
  CLICK_SECRET_KEY: 'k',
  CLICK_MERCHANT_USER_ID: '1',
  DATA_ENCRYPTION_KEY: '',
};

const sql = async (query) => {
  const db = new PrismaClient({ datasources: { db: { url: server } } });
  await db.$executeRawUnsafe(query);
  await db.$disconnect();
};
const run = (args, extra) => {
  const r = spawnSync(process.execPath, args, { cwd: root, env: { ...env, ...extra }, encoding: 'utf8', timeout: 180_000 });
  return { ok: r.status === 0, out: `${r.stdout}${r.stderr}` };
};
const must = (r, what) => {
  if (!r.ok) throw new Error(`${what} failed:\n${r.out.slice(-3000)}`);
};

const log = path.join(tmpdir(), 'football-live-api.log');

// On GitHub the reason is also shown on the page of the run, not only in its log.
const tellGithub = (title, text) =>
  process.env.GITHUB_ACTIONS &&
  console.log(`::error title=${title}::${text.slice(0, 3000).replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A')}`);

async function withApi(extra, work) {
  const busy = await fetch('http://127.0.0.1:4999/v1/plans').catch(() => null);
  if (busy) throw new Error('Port 4999 is taken');
  const out = openSync(log, 'w');
  const api = spawn(process.execPath, ['-r', './test/live/outside.js', 'dist/src/main.js'], {
    cwd: root,
    env: { ...env, ...extra },
    stdio: ['ignore', out, out],
  });
  const gone = new Promise((done) => api.once('exit', done));
  try {
    for (let i = 0; ; i++) {
      if (await fetch('http://127.0.0.1:4999/v1/plans').catch(() => null)) break;
      if (i > 60 || api.exitCode !== null) throw new Error(`The API did not start:\n${readFileSync(log, 'utf8').slice(-3000)}`);
      await new Promise((r) => setTimeout(r, 500));
    }
    await work();
  } finally {
    api.kill();
    await gone;
  }
}

(async () => {
  await sql(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`);
  await sql(`CREATE DATABASE ${NAME}`);
  const failed = [];
  try {
    must(run(['node_modules/prisma/build/index.js', 'migrate', 'deploy']), 'Migrations');
    must(run(['node_modules/tsx/dist/cli.mjs', 'prisma/seed.ts']), 'Seed');
    const check = (file, extra) => {
      const { ok, out } = run([path.join(__dirname, file)], extra);
      const lines = out.split('\n');
      console.log(`${ok ? 'ok    ' : 'FAILED'} ${file} (${lines.filter((l) => l.startsWith('OK')).length} checks)`);
      if (ok) return;
      const wrong = lines.filter((l) => !l.startsWith('OK')).join('\n');
      failed.push(file);
      console.log(wrong);
      tellGithub(file, wrong);
    };
    const files = readdirSync(__dirname).filter(
      (f) => f.endsWith('.js') && !['run.js', 'outside.js'].includes(f) && (!only || f.startsWith(only))
    );
    await withApi({}, () => files.forEach((f) => check(f)));
    // Encryption is optional, so what touches it is checked once more with a key.
    const sealed = { DATA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64') };
    await withApi(sealed, () =>
      ['all-routes.js', 'data-rules.js', 'payments.js']
        .filter((f) => !only || f.startsWith(only))
        .forEach((f) => check(f, sealed))
    );
  } finally {
    await sql(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`);
  }
  if (failed.length) console.log(`API log: ${log}`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  tellGithub('run.js', String(e?.stack ?? e));
  process.exit(1);
});
