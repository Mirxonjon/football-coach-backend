-- The library has grown to 430+ drills: the tariffs' feature lines say so too. Text only, safe to run again.
UPDATE "SubscriptionPlan" SET "features" = replace("features"::text, '300+', '430+')::jsonb
WHERE "features"::text LIKE '%300+%';
