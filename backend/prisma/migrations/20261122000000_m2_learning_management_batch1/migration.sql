-- 1. Fail-closed validation guard
DO $$
DECLARE
    invalid_module_count INT;
    invalid_lesson_count INT;
BEGIN
    SELECT COUNT(*) INTO invalid_module_count 
    FROM "Module" 
    WHERE status IS NULL OR TRIM(UPPER(status)) NOT IN ('DRAFT', 'PUBLISHED', 'ARCHIVED');

    SELECT COUNT(*) INTO invalid_lesson_count 
    FROM "Lesson" 
    WHERE status IS NULL OR TRIM(UPPER(status)) NOT IN ('DRAFT', 'PUBLISHED', 'ARCHIVED');

    IF invalid_module_count > 0 OR invalid_lesson_count > 0 THEN
        RAISE EXCEPTION 'Aborting migration: Found % invalid/NULL Module status records and % invalid/NULL Lesson status records. Manual intervention required.', 
            invalid_module_count, invalid_lesson_count;
    END IF;
END $$;

-- 2. Create Enum Types
CREATE TYPE "ContentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "ContentBlockType" AS ENUM ('MARKDOWN', 'IMAGE', 'VIDEO', 'CALLOUT', 'CODE', 'SCENARIO');

-- 3. Normalize existing status values in place
UPDATE "Module" SET status = TRIM(UPPER(status));
UPDATE "Lesson" SET status = TRIM(UPPER(status));

-- 4. Convert status columns to ContentStatus enum (fail-closed, no fallback)
ALTER TABLE "Module" 
    ALTER COLUMN status DROP DEFAULT,
    ALTER COLUMN status TYPE "ContentStatus" 
    USING (
        CASE status
            WHEN 'DRAFT' THEN 'DRAFT'::"ContentStatus"
            WHEN 'PUBLISHED' THEN 'PUBLISHED'::"ContentStatus"
            WHEN 'ARCHIVED' THEN 'ARCHIVED'::"ContentStatus"
        END
    ),
    ALTER COLUMN status SET DEFAULT 'DRAFT'::"ContentStatus";

ALTER TABLE "Lesson" 
    ALTER COLUMN status DROP DEFAULT,
    ALTER COLUMN status TYPE "ContentStatus" 
    USING (
        CASE status
            WHEN 'DRAFT' THEN 'DRAFT'::"ContentStatus"
            WHEN 'PUBLISHED' THEN 'PUBLISHED'::"ContentStatus"
            WHEN 'ARCHIVED' THEN 'ARCHIVED'::"ContentStatus"
        END
    ),
    ALTER COLUMN status SET DEFAULT 'DRAFT'::"ContentStatus";

-- 5. Add new columns to Module
ALTER TABLE "Module"
    ADD COLUMN "slug" VARCHAR(128),
    ADD COLUMN "description" TEXT,
    ADD COLUMN "publishedAt" TIMESTAMPTZ(6),
    ADD COLUMN "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "Module" ALTER COLUMN "title" TYPE VARCHAR(255);
ALTER TABLE "Module" ALTER COLUMN "orderIndex" SET DEFAULT 0;

-- 6. Add new columns to Lesson
ALTER TABLE "Lesson"
    ADD COLUMN "slug" VARCHAR(128),
    ADD COLUMN "summary" TEXT,
    ADD COLUMN "durationMinutes" INTEGER,
    ADD COLUMN "orderIndex" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "publishedAt" TIMESTAMPTZ(6),
    ADD COLUMN "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "Lesson" ALTER COLUMN "title" TYPE VARCHAR(255);

-- 7. Add new columns to LessonProgress and MarketScenario
ALTER TABLE "LessonProgress"
    ADD COLUMN "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "MarketScenario"
    ADD COLUMN "timeframe" VARCHAR(16) NOT NULL DEFAULT '1D',
    ADD COLUMN "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- 8. Deterministic slug backfills using full UUIDs (collision-free)
UPDATE "Module" 
SET slug = 'module-' || LOWER(id::text) 
WHERE slug IS NULL;

UPDATE "Lesson" 
SET slug = 'lesson-' || LOWER(id::text) 
WHERE slug IS NULL;

-- 9. Deterministic spaced order backfill using existing title, then id
WITH ordered_lessons AS (
    SELECT id, ROW_NUMBER() OVER (
        PARTITION BY "moduleId" 
        ORDER BY title ASC, id ASC
    ) * 10 AS calculated_order
    FROM "Lesson"
)
UPDATE "Lesson"
SET "orderIndex" = ordered_lessons.calculated_order
FROM ordered_lessons
WHERE "Lesson".id = ordered_lessons.id;

-- 10. Enforce NOT NULL and unique constraints
ALTER TABLE "Module" ALTER COLUMN slug SET NOT NULL;
ALTER TABLE "Module" ADD CONSTRAINT "Module_slug_key" UNIQUE (slug);

ALTER TABLE "Lesson" ALTER COLUMN slug SET NOT NULL;
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_moduleId_slug_key" UNIQUE ("moduleId", slug);

-- 11. Tighten LessonScenario scenarioId FK to ON DELETE RESTRICT
ALTER TABLE "LessonScenario" DROP CONSTRAINT "LessonScenario_scenarioId_fkey";
ALTER TABLE "LessonScenario" ADD CONSTRAINT "LessonScenario_scenarioId_fkey" 
    FOREIGN KEY ("scenarioId") REFERENCES "MarketScenario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 12. Create LessonContentBlock table
CREATE TABLE "LessonContentBlock" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "lessonId" UUID NOT NULL,
    "type" "ContentBlockType" NOT NULL,
    "orderIndex" INTEGER NOT NULL,
    "markdownContent" TEXT,
    "config" JSONB,
    "scenarioId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LessonContentBlock_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "LessonContentBlock" ADD CONSTRAINT "LessonContentBlock_lessonId_fkey" 
    FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LessonContentBlock" ADD CONSTRAINT "LessonContentBlock_scenarioId_fkey" 
    FOREIGN KEY ("scenarioId") REFERENCES "MarketScenario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 13. Create composite query-optimized indexes
CREATE INDEX "LessonContentBlock_lessonId_orderIndex_idx" ON "LessonContentBlock"("lessonId", "orderIndex");
CREATE INDEX "LessonContentBlock_scenarioId_idx" ON "LessonContentBlock"("scenarioId");
CREATE INDEX "LessonProgress_userId_status_idx" ON "LessonProgress"("userId", "status");

-- Drop old index on Lesson(moduleId, status) and create expanded (moduleId, status, orderIndex)
DROP INDEX IF EXISTS "Lesson_moduleId_status_idx";
CREATE INDEX "Lesson_moduleId_status_orderIndex_idx" ON "Lesson"("moduleId", "status", "orderIndex");
