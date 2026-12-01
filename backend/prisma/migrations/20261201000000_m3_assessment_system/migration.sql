-- AlterEnum
ALTER TYPE "QuizStatus" ADD VALUE 'ARCHIVED';

-- DropForeignKey
ALTER TABLE "Question" DROP CONSTRAINT "Question_scenarioId_fkey";

-- AlterTable
ALTER TABLE "Option" ADD COLUMN     "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "orderIndex" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Question" ADD COLUMN     "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "explanation" TEXT,
ADD COLUMN     "orderIndex" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "type" SET DEFAULT 'SINGLE_CHOICE';

-- AlterTable
ALTER TABLE "Quiz" ADD COLUMN     "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "isCurrent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "publishedAt" TIMESTAMPTZ(6),
ADD COLUMN     "replacedByQuizId" UUID,
ADD COLUMN     "timeLimitSeconds" INTEGER NOT NULL,
ADD COLUMN     "title" VARCHAR(255) NOT NULL,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "xpReward" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "QuizAttempt" ADD COLUMN     "abandonedAt" TIMESTAMPTZ(6),
ADD COLUMN     "autoSubmitted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "earnedPoints" INTEGER,
ADD COLUMN     "totalPoints" INTEGER,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "UserAnswer" ADD COLUMN     "answeredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "QuizXpAward" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "lessonId" UUID NOT NULL,
    "quizId" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "xpAmount" INTEGER NOT NULL,
    "awardedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuizXpAward_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "QuizXpAward_attemptId_key" ON "QuizXpAward"("attemptId");

-- CreateIndex
CREATE INDEX "QuizXpAward_quizId_idx" ON "QuizXpAward"("quizId");

-- CreateIndex
CREATE INDEX "QuizXpAward_lessonId_idx" ON "QuizXpAward"("lessonId");

-- CreateIndex
CREATE UNIQUE INDEX "QuizXpAward_userId_lessonId_key" ON "QuizXpAward"("userId", "lessonId");

-- CreateIndex
CREATE UNIQUE INDEX "Option_questionId_orderIndex_key" ON "Option"("questionId", "orderIndex");

-- CreateIndex
CREATE UNIQUE INDEX "Question_quizId_orderIndex_key" ON "Question"("quizId", "orderIndex");

-- CreateIndex
CREATE INDEX "Quiz_replacedByQuizId_idx" ON "Quiz"("replacedByQuizId");

-- Partial Unique Indexes (PostgreSQL-specific integrity invariants)
CREATE UNIQUE INDEX "Quiz_one_current_per_lesson_idx" ON "Quiz" ("lessonId") WHERE "isCurrent" = true;

CREATE UNIQUE INDEX "QuizAttempt_one_in_progress_per_user_quiz_idx" ON "QuizAttempt" ("userId", "quizId") WHERE "status" = 'IN_PROGRESS';

CREATE UNIQUE INDEX "Option_one_correct_per_question_idx" ON "Option" ("questionId") WHERE "isCorrect" = true;

-- Check Constraints
ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_passingScore_check" CHECK ("passingScore" >= 1 AND "passingScore" <= 100);
ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_timeLimitSeconds_check" CHECK ("timeLimitSeconds" > 0);
ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_xpReward_check" CHECK ("xpReward" >= 0);
ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_isCurrent_published_check" CHECK (NOT "isCurrent" OR "status" = 'PUBLISHED');

ALTER TABLE "Question" ADD CONSTRAINT "Question_points_positive_check" CHECK ("points" > 0);

ALTER TABLE "QuizAttempt" ADD CONSTRAINT "QuizAttempt_score_range_check" CHECK ("score" IS NULL OR ("score" >= 0 AND "score" <= 100));
ALTER TABLE "QuizAttempt" ADD CONSTRAINT "QuizAttempt_points_check" CHECK (("totalPoints" IS NULL AND "earnedPoints" IS NULL) OR ("totalPoints" > 0 AND "earnedPoints" >= 0 AND "earnedPoints" <= "totalPoints"));

ALTER TABLE "QuizXpAward" ADD CONSTRAINT "QuizXpAward_xpAmount_positive_check" CHECK ("xpAmount" > 0);

-- AddForeignKey
ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_replacedByQuizId_fkey" FOREIGN KEY ("replacedByQuizId") REFERENCES "Quiz"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "MarketScenario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizXpAward" ADD CONSTRAINT "QuizXpAward_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizXpAward" ADD CONSTRAINT "QuizXpAward_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizXpAward" ADD CONSTRAINT "QuizXpAward_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuizXpAward" ADD CONSTRAINT "QuizXpAward_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "QuizAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
