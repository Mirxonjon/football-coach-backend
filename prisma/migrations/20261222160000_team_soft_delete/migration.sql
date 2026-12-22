-- A deleted group or player is hidden, not erased: the attendance and assessments stay. New empty columns only, existing rows are not touched.
ALTER TABLE "Team" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
ALTER TABLE "Player" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
