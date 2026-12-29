-- New accounts now start with the free days. Coaches who signed up earlier and never turned them on get them once, from today.
-- Data only: no table changes, nothing is updated or deleted. Whoever had a free plan before, or has a running subscription, is left alone.
CREATE TEMP TABLE "_trial" ON COMMIT DROP AS
SELECT u."id" AS "userId", p."id" AS "planId", p."durationDays" AS "days"
FROM "User" u JOIN "Role" r ON r."id" = u."roleId"
CROSS JOIN (SELECT "id", "durationDays" FROM "SubscriptionPlan" WHERE "isActive" AND "basePrice" <= 0 ORDER BY "id" LIMIT 1) p
WHERE r."name" = 'USER' AND u."isActive" AND NOT EXISTS (
  SELECT 1 FROM "Subscription" s JOIN "SubscriptionPlan" sp ON sp."id" = s."subscriptionsPlansId"
  WHERE s."userId" = u."id" AND (sp."basePrice" <= 0 OR (s."isActive" AND s."endDate" >= (now() AT TIME ZONE 'UTC'))));

INSERT INTO "Subscription" ("userId", "startDate", "endDate", "subscriptionsPlansId", "createdAt", "updatedAt")
SELECT t."userId", (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC') + make_interval(days => t."days"), t."planId", (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
FROM "_trial" t;

INSERT INTO "Notification" ("userId", "type", "titleUz", "titleRu", "messageUz", "messageRu", "createdAt", "updatedAt")
SELECT t."userId", 'SUBSCRIPTION',
  t."days" || ' kun Premium bepul yoqildi',
  'Premium включён бесплатно, дней: ' || t."days",
  'Barcha mashq va rejalar hamda jamoa bo''limi ochildi. Hech narsa to''lash shart emas, karta kerak emas. Muddat tugagach pul yechilmaydi, kiritgan ma''lumotlaringiz saqlanadi.',
  'Открыты все упражнения и планы и раздел «Команда». Платить не нужно, карта не нужна. Когда срок закончится, деньги не спишутся, а ваши данные сохранятся.',
  (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
FROM "_trial" t;
