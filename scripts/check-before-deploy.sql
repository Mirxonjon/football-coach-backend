-- Read only. Every "must be 0" row has to be 0, otherwise the migrations stop and the server does not start.
--   docker exec -i <postgres container> psql -U <user> -d <database> < scripts/check-before-deploy.sql
BEGIN TRANSACTION READ ONLY;
SELECT * FROM (
  SELECT 1 AS n, 'must be 0' AS rule, 'subscriptions with a card that does not exist' AS what, count(*) AS found
    FROM "Subscription" s WHERE s."cardId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Card" c WHERE c.id = s."cardId")
  UNION ALL SELECT 2, 'must be 0', 'owned books with a payment that does not exist', count(*)
    FROM "UserBook" b WHERE b."transactionId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "WalletTransaction" t WHERE t.id = b."transactionId")
  UNION ALL SELECT 3, 'must be 0', 'legal document types with two active versions', count(*)
    FROM (SELECT 1 FROM "LegalDocument" WHERE "isActive" GROUP BY type HAVING count(*) > 1) x
  UNION ALL SELECT 4, 'for information', 'second book chats, their messages will be joined', count(*)
    FROM (SELECT 1 FROM "AiBookChat" GROUP BY "userId", "bookId" HAVING count(*) > 1) x
  -- to_jsonb: works even where the pfKey column does not exist yet
  UNION ALL SELECT 5, 'for later (J5)', 'repeated pfKey: sessions', count(*)
    FROM (SELECT 1 FROM "TrainingSession" t WHERE to_jsonb(t)->>'pfKey' IS NOT NULL GROUP BY t."userId", to_jsonb(t)->>'pfKey' HAVING count(*) > 1) x
  UNION ALL SELECT 6, 'for later (J5)', 'repeated pfKey: boards', count(*)
    FROM (SELECT 1 FROM "TacticBoard" t WHERE to_jsonb(t)->>'pfKey' IS NOT NULL GROUP BY t."userId", to_jsonb(t)->>'pfKey' HAVING count(*) > 1) x
  UNION ALL SELECT 7, 'for later (J5)', 'repeated pfKey: season plans', count(*)
    FROM (SELECT 1 FROM "SeasonPlan" t WHERE to_jsonb(t)->>'pfKey' IS NOT NULL GROUP BY t."userId", to_jsonb(t)->>'pfKey' HAVING count(*) > 1) x
  UNION ALL SELECT 8, 'for later (J5)', 'repeated pfKey: players', count(*)
    FROM (SELECT 1 FROM "Player" p JOIN "Team" t ON t.id = p."teamId" WHERE to_jsonb(p)->>'pfKey' IS NOT NULL GROUP BY t."userId", to_jsonb(p)->>'pfKey' HAVING count(*) > 1) x
) r ORDER BY n;
ROLLBACK;
