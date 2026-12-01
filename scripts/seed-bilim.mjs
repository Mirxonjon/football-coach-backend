// Seeds the Bilim reference content (tips / stages / principles / sources)
// from the PF extraction (bilim-raw.json: Rc/Kc/qc/Uc). Idempotent: upserts
// by `key`. Run:  node scripts/seed-bilim.mjs [path/to/bilim-raw.json]
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const RAW =
  process.argv[2] ??
  "C:/Users/Admin/AppData/Local/Temp/claude/d--project-2-shaxsiy-project-football-v-2/98c03110-42fd-45de-aa0b-ef6a263a0e6c/scratchpad/data/bilim-raw.json";

const pair = (p) => (Array.isArray(p) ? { uz: p[0], ru: p[1] } : p);
const pairs = (arr) => (arr ?? []).map(pair);

const main = async () => {
  const d = JSON.parse(await readFile(RAW, "utf8"));

  // Sources
  let i = 0;
  for (const [key, v] of Object.entries(d.Uc)) {
    await prisma.bilimSource.upsert({
      where: { key },
      create: { key, title: v.title, author: v.author, sortOrder: i },
      update: { title: v.title, author: v.author },
    });
    i++;
  }
  console.log("✓ sources:", i);

  // Tips (Rc): [id, category, sourceKey, [tUz,tRu], [bUz,bRu], cues[][]]
  i = 0;
  for (const e of d.Rc) {
    const [key, category, sourceKey, title, body, cues] = e;
    await prisma.coachingTip.upsert({
      where: { key },
      create: {
        key,
        category,
        sourceKey,
        titleUz: title[0],
        titleRu: title[1],
        bodyUz: body[0],
        bodyRu: body[1],
        cues: pairs(cues),
        sortOrder: i,
      },
      update: {
        category,
        sourceKey,
        titleUz: title[0],
        titleRu: title[1],
        bodyUz: body[0],
        bodyRu: body[1],
        cues: pairs(cues),
        sortOrder: i,
      },
    });
    i++;
  }
  console.log("✓ tips:", i);

  // Stages (Kc)
  i = 0;
  for (const st of d.Kc) {
    const data = {
      profile: pairs(st.profile),
      focus: {
        technical: pairs(st.focus.technical),
        tactical: pairs(st.focus.tactical),
        physical: pairs(st.focus.physical),
        mental: pairs(st.focus.mental),
      },
      formats: pairs(st.formats),
      session: pair(st.session),
      coachDo: pairs(st.coachDo),
      coachAvoid: pairs(st.coachAvoid),
      heading: pair(st.heading),
      sources: st.sources ?? [],
    };
    const t = pair(st.title);
    const g = pair(st.goal);
    await prisma.bilimStage.upsert({
      where: { key: st.id },
      create: {
        key: st.id,
        ages: st.ages,
        titleUz: t.uz,
        titleRu: t.ru,
        goalUz: g.uz,
        goalRu: g.ru,
        data,
        sortOrder: i,
      },
      update: { ages: st.ages, titleUz: t.uz, titleRu: t.ru, goalUz: g.uz, goalRu: g.ru, data, sortOrder: i },
    });
    i++;
  }
  console.log("✓ stages:", i);

  // Principles (qc)
  i = 0;
  for (const p of d.qc) {
    const t = pair(p.title);
    const idea = pair(p.idea);
    await prisma.bilimPrinciple.upsert({
      where: { key: p.id },
      create: {
        key: p.id,
        titleUz: t.uz,
        titleRu: t.ru,
        ideaUz: idea.uz,
        ideaRu: idea.ru,
        tips: pairs(p.tips),
        sources: p.sources ?? [],
        sortOrder: i,
      },
      update: {
        titleUz: t.uz,
        titleRu: t.ru,
        ideaUz: idea.uz,
        ideaRu: idea.ru,
        tips: pairs(p.tips),
        sources: p.sources ?? [],
        sortOrder: i,
      },
    });
    i++;
  }
  console.log("✓ principles:", i);

  console.log("\n✅ BILIM SEED TAYYOR");
};

main()
  .catch((e) => {
    console.error("XATO:", e.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
