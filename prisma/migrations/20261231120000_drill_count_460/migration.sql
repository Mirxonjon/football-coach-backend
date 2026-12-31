-- The library has grown to 460+ drills: the tariffs' feature lines say so too. Text only, safe to run again.
UPDATE "SubscriptionPlan" SET "features" = replace("features"::text, '430+', '460+')::jsonb
WHERE "features"::text LIKE '%430+%';
