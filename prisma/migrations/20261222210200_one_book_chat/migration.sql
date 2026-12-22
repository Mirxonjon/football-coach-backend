BEGIN;
LOCK TABLE "AiBookChat", "AiBookMessage" IN SHARE ROW EXCLUSIVE MODE;

-- Second chats of the same reader and book: their messages move to the newest chat (the one the reader sees), none is deleted.
UPDATE "AiBookMessage" m SET "chatId" = k.keep
FROM (SELECT id, max(id) OVER (PARTITION BY "userId", "bookId") AS keep FROM "AiBookChat") k
WHERE m."chatId" = k.id AND k.id <> k.keep;

-- Only chats that are empty now and have a newer one.
DELETE FROM "AiBookChat" c
WHERE EXISTS (SELECT 1 FROM "AiBookChat" n WHERE n."userId" = c."userId" AND n."bookId" = c."bookId" AND n.id > c.id)
  AND NOT EXISTS (SELECT 1 FROM "AiBookMessage" m WHERE m."chatId" = c.id);

CREATE UNIQUE INDEX "AiBookChat_userId_bookId_key" ON "AiBookChat"("userId", "bookId");
DROP INDEX IF EXISTS "AiBookChat_userId_bookId_idx";
COMMIT;
