-- The team section (players, attendance, tests, fees, matches) becomes Premium. Data only: no table changes, nothing is deleted.

-- 1. Free library: 5 drills per age band (30), 2 ready plans (their drills are among the 30), 1 season programme.
--    A database without the library (fresh install) is left alone.
UPDATE "Drill" SET "isFree" = ("sourceId" IN (
  'r69-1','r69-2','r69-6','r69-7','e6-3',
  'cv-g1','cv-g2','cv-g3','r69-44','r69-51',
  'ftc61-1','ftc61-2','ftcft-5','a14-17','e12-18',
  'cv-b1','cv-b2','cv-b3','a14-21','a14-25',
  'a17-1','a17-2','a17-3','f82-1','f82-2',
  'f81-6','pp-19','pp-26','pp-29','pp-32'))
WHERE "sourceId" IS NOT NULL AND EXISTS (SELECT 1 FROM "Drill" WHERE "sourceId" = 'cv-b1');
UPDATE "PlanTemplate" SET "isFree" = ("key" IN ('cv-u8-finish','cv-switch-play'))
WHERE EXISTS (SELECT 1 FROM "PlanTemplate" WHERE "key" = 'cv-switch-play');
UPDATE "SeasonProgram" SET "isFree" = ("key" = 'epysa10')
WHERE EXISTS (SELECT 1 FROM "SeasonProgram" WHERE "key" = 'epysa10');

-- 2. Every coach registered before this release gets 7 full days. Running trials are extended, paid subscriptions stay as they are.
CREATE TEMP TABLE "_grace" ON COMMIT DROP AS
SELECT u."id" AS "userId", (SELECT p."id" FROM "SubscriptionPlan" p WHERE p."isActive" AND p."basePrice" <= 0 ORDER BY p."id" LIMIT 1) AS "planId"
FROM "User" u JOIN "Role" r ON r."id" = u."roleId"
WHERE r."name" = 'USER' AND NOT EXISTS (
  SELECT 1 FROM "Subscription" s JOIN "SubscriptionPlan" p ON p."id" = s."subscriptionsPlansId"
  WHERE s."userId" = u."id" AND s."isActive" AND s."endDate" >= (now() AT TIME ZONE 'UTC') AND p."basePrice" > 0);
DELETE FROM "_grace" WHERE "planId" IS NULL;

UPDATE "Subscription" s SET "endDate" = GREATEST(s."endDate", (now() AT TIME ZONE 'UTC') + interval '7 days'), "lastExpiryNoticeDay" = NULL, "updatedAt" = (now() AT TIME ZONE 'UTC')
FROM "_grace" g WHERE s."userId" = g."userId" AND s."isActive" AND s."endDate" >= (now() AT TIME ZONE 'UTC');

INSERT INTO "Subscription" ("userId", "startDate", "endDate", "subscriptionsPlansId", "createdAt", "updatedAt")
SELECT g."userId", (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC') + interval '7 days', g."planId", (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
FROM "_grace" g WHERE NOT EXISTS (
  SELECT 1 FROM "Subscription" s WHERE s."userId" = g."userId" AND s."isActive" AND s."endDate" >= (now() AT TIME ZONE 'UTC'));

INSERT INTO "Notification" ("userId", "type", "titleUz", "titleRu", "messageUz", "messageRu", "createdAt", "updatedAt")
SELECT g."userId", 'SUBSCRIPTION',
  'Jamoa bo''limi Premium obunaga o''tdi',
  'Раздел «Команда» перешёл в Premium',
  'Sizga 7 kun Premium bepul ochildi. Shundan keyin o''yinchilar, davomat, testlar, to''lov daftari va o''yin kunlariga yangi yozuv kiritish uchun obuna kerak bo''ladi. Kiritgan ma''lumotlaringiz saqlanadi va ko''rinib turadi.',
  'Мы открыли вам Premium на 7 дней бесплатно. После этого для новых записей об игроках, посещаемости, тестах, взносах и матчах понадобится подписка. Ваши данные сохранятся, их можно будет смотреть.',
  (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
FROM "_grace" g;

-- 3. The paid tariffs name the new part.
UPDATE "SubscriptionPlan" SET "features" = "features" || '[{"uz":"Jamoa: davomat, testlar, to‘lov daftari, o‘yin kunlari","ru":"Команда: посещаемость, тесты, взносы, матчи","highlight":false}]'::jsonb
WHERE "isActive" AND "basePrice" > 0 AND jsonb_typeof("features") = 'array' AND "features"::text NOT LIKE '%davomat%';
