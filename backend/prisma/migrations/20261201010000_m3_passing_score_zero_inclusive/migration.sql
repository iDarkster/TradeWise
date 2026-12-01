-- Align Quiz_passingScore_check with approved M3 ER Specification v1.0 (0..100 inclusive)
ALTER TABLE "Quiz" DROP CONSTRAINT "Quiz_passingScore_check";
ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_passingScore_check" CHECK ("passingScore" >= 0 AND "passingScore" <= 100);
