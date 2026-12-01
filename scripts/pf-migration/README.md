# Pro Football → Coach Hub migratsiyasi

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
