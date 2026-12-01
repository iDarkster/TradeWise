/**
 * Pure, deterministic scoring and XP eligibility engine for M3 Assessments.
 *
 * Independent of Express/HTTP and Prisma so all rules can be unit-tested
 * exhaustively.
 */

export interface ScorableQuestion {
  id: string;
  points: number;
  correctOptionId: string | null;
}

export interface ScorableAnswer {
  questionId: string;
  selectedOptionId: string;
}

export interface QuestionScoreBreakdown {
  questionId: string;
  pointsPossible: number;
  pointsEarned: number;
  isCorrect: boolean;
  selectedOptionId: string | null;
  correctOptionId: string | null;
}

export interface AttemptScoringResult {
  totalPoints: number;
  earnedPoints: number;
  rawPercentage: number;
  score: number;
  passed: boolean;
  breakdown: QuestionScoreBreakdown[];
}

export interface XpEligibilityInput {
  passed: boolean;
  xpReward: number;
  alreadyAwardedForLesson: boolean;
}

/**
 * Computes the score for an attempt.
 *
 * Rules:
 * - Correct answer earns question points.
 * - Incorrect or unanswered questions earn 0 (no negative marking).
 * - Total points must be > 0.
 * - Pass/fail uses the UNROUNDED percentage compared against passingScore.
 * - `score` is the consistently rounded integer percentage (0..100).
 */
export function scoreAttemptPure(
  questions: readonly ScorableQuestion[],
  answers: readonly ScorableAnswer[],
  passingScore: number,
): AttemptScoringResult {
  if (questions.length === 0) {
    throw new Error("Cannot score a quiz with zero questions.");
  }

  if (passingScore < 0 || passingScore > 100) {
    throw new Error("passingScore must be between 0 and 100.");
  }

  const answerMap = new Map<string, string>();
  for (const ans of answers) {
    answerMap.set(ans.questionId, ans.selectedOptionId);
  }

  let totalPoints = 0;
  let earnedPoints = 0;
  const breakdown: QuestionScoreBreakdown[] = [];

  for (const q of questions) {
    if (!Number.isInteger(q.points) || q.points <= 0) {
      throw new Error(`Invalid points (${q.points}) on question ${q.id}.`);
    }

    totalPoints += q.points;
    const selectedOptionId = answerMap.get(q.id) ?? null;
    const isCorrect =
      selectedOptionId !== null &&
      q.correctOptionId !== null &&
      selectedOptionId === q.correctOptionId;

    const pointsEarned = isCorrect ? q.points : 0;
    earnedPoints += pointsEarned;

    breakdown.push({
      questionId: q.id,
      pointsPossible: q.points,
      pointsEarned,
      isCorrect,
      selectedOptionId,
      correctOptionId: q.correctOptionId,
    });
  }

  if (totalPoints <= 0) {
    throw new Error("Total quiz points must be greater than zero.");
  }

  const rawPercentage = (earnedPoints / totalPoints) * 100;
  const passed = rawPercentage >= passingScore;
  const score = Math.round(rawPercentage);

  return {
    totalPoints,
    earnedPoints,
    rawPercentage,
    score,
    passed,
    breakdown,
  };
}

/**
 * Determines how much XP should be awarded for a submitted attempt.
 * XP is awarded only on the first successful pass for a lesson.
 */
export function determineXpAwardAmount(input: XpEligibilityInput): number {
  if (!input.passed || input.xpReward <= 0 || input.alreadyAwardedForLesson) {
    return 0;
  }
  return input.xpReward;
}
