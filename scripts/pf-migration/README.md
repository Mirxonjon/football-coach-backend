# Pro Football → Coach Hub migratsiyasi

## v3 (PF 1:1 porti): `import-pf-content.ts` — asosiy yo'l

Barcha PF kontentini bitta skript import qiladi: mashqlar (sahna, nuqtalar, "nima uchun
foydali"), bilim kartalari, yosh bosqichlari, tamoyillar, manbalar, tayyor rejalar
(`PlanTemplate`) va mavsum dasturlari (`SeasonProgram`). Manba — PF repo kodi; ixtiyoriy
ravishda PF Supabase'idagi admin tahrirlari ustiga qo'yiladi.

```bash
# PF repo yonida bo'lsin: git clone https://github.com/BMA199117/Pro-Football- ../pro-football-source
npx tsx scripts/pf-migration/import-pf-content.ts --dry-run   # avval ko'rib chiqish
npx tsx scripts/pf-migration/import-pf-content.ts             # xavfsiz import

# Supabase tahrirlari bilan (kalitni shell'da bering, faylga yozmang):
PF_SUPABASE_URL=https://<loyiha>.supabase.co PF_SERVICE_KEY=<service_role> \
  npx tsx scripts/pf-migration/import-pf-content.ts --dry-run
```

- **Xavfsiz rejim (default):** yo'q qatorlar yaratiladi; mavjudlarida faqat bo'sh maydonlar
  to'ldiriladi. Admin tahrirlari, `isFree`, `isActive`, tartib o'zgarmaydi. Hech narsa o'chirilmaydi.
- `--overwrite`: PF qiymatlarini to'liq ustidan yozadi — faqat ataylab qayta import uchun.
- Qayta ishga tushirish xavfsiz (idempotent): kalitlar `Drill.sourceId` va `key`.
- Prod: avval prod bazaning nusxasida `--dry-run`, keyin prod `DB_*` bilan ishga tushiriladi.

## Murabbiyning shaxsiy ma'lumoti: `import-pf-coach.js`

Profil, jamoa, mashg'ulot, davomat, animatsiya va saqlanganlarni bitta hisob uchun ko'chiradi.
`--write` bo'lmasa faqat hisoblaydi. Eski saytdagi parolni terminalda so'raydi.

```bash
docker compose run --rm --no-deps api node scripts/pf-migration/import-pf-coach.js --email siz@mail.com
```

Quyidagi v1/v2 skriptlari (`export-pf.mjs`, `import-pf-drills.mjs`) eski yo'l, faqat tarix uchun.

---


Pro Football (Supabase MVP) dagi mashq + animatsiya ma'lumotini Coach Hub
Postgres bazasidagi yangi `Drill` jadvaliga ko'chirish uchun skriptlar.

## Bosqichlar

### 1. Eksport (Supabase → JSON) — `export-pf.mjs`

Faqat **o'qiydi**. Supabase REST API orqali qatorlarni JSON qilib chiqaradi.
Anon kalit bundle'dan oldindan yozilgan — biror kalit topishga hojat yo'q.

**3 ta rejim** (football-coach-backend papkasidan):

```bash
# 1) Anon (shunchaki sinab ko'rish — RLS ochiq bo'lsa hammasi):
node scripts/pf-migration/export-pf.mjs

# 2) Login (o'z email+parol — BARCHA mashqlar):  ← tavsiya
PF_EMAIL="siz@email.com" PF_PASSWORD="parol" node scripts/pf-migration/export-pf.mjs

# 3) Service kalit (RLS'ni chetlab):
PF_SERVICE_KEY="<service_role>" node scripts/pf-migration/export-pf.mjs
```

- Anon rejimda kam mashq kelsa (RLS premiumlarni yashirsa), skript login bilan
  qayta urinishni maslahat beradi.
- Natija: `scripts/pf-migration/data/*.json` (drill_details, free_items, media, content_items, academy_members).

Ixtiyoriy env: `PF_SUPABASE_URL`, `PF_ANON_KEY`, `PF_TABLES` (vergul bilan).

### 2. Import (JSON → Postgres) — `import-pf-drills.ts` *(keyingi qadam)*

`data/*.json` ni o'qib, yangi `Drill` jadvaliga `upsert` qiladi (`sourceId` bo'yicha —
qayta ishga tushsa dublikat bo'lmaydi). Mavjud jadvallarga **tegilmaydi**.

> Import skripti eksport ma'lumoti chiqqandan keyin, real maydon nomlariga qarab yoziladi.

## Xavfsizlik

- `data/` va kalitlar **git'ga tushmaydi** (`.gitignore` qarang).
- Import avval lokal/staging bazada sinaladi, keyin prodda.
