export type QuizStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type QuizAttemptStatus = "IN_PROGRESS" | "SUBMITTED" | "ABANDONED";

export interface AdminQuizOption {
  id: string;
  questionId: string;
  optionText: string;
  orderIndex: number;
  isCorrect: boolean;
}

export interface AdminQuizQuestion {
  id: string;
  quizId: string;
  scenarioId: string | null;
  questionText: string;
  type: "SINGLE_CHOICE";
  orderIndex: number;
  points: number;
  explanation: string | null;
  options: AdminQuizOption[];
  scenario?: {
    id: string;
    name: string;
    timeframe: string;
    difficulty: string;
  } | null;
}

export interface AdminQuizSummary {
  id: string;
  lessonId: string;
  title: string;
  description: string | null;
  passingScore: number;
  timeLimitSeconds: number;
  xpReward: number;
  status: QuizStatus;
  isCurrent: boolean;
  replacedByQuizId: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  questionCount: number;
  attemptCount: number;
  lesson: {
    id: string;
    title: string;
    slug: string;
    status: string;
    module: {
      id: string;
      title: string;
      slug: string;
      status: string;
    };
  };
}

export interface AdminQuizDetail extends Omit<AdminQuizSummary, "questionCount"> {
  xpAwardCount: number;
  questions: AdminQuizQuestion[];
  createdBy: {
    id: string;
    email: string;
    profile: { username: string; fullName: string } | null;
  };
  updatedBy: {
    id: string;
    email: string;
    profile: { username: string; fullName: string } | null;
  };
}

export interface AdminQuizListResponse {
  quizzes: AdminQuizSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CreateQuizInput {
  lessonId: string;
  title: string;
  description?: string | null;
  timeLimitSeconds: number;
  passingScore: number;
  xpReward?: number;
}

export interface UpdateQuizInput {
  title?: string;
  description?: string | null;
  timeLimitSeconds?: number;
  passingScore?: number;
  xpReward?: number;
}

export interface QuestionOptionInput {
  optionText: string;
  isCorrect: boolean;
  orderIndex?: number;
}

export interface CreateQuestionInput {
  questionText: string;
  points: number;
  orderIndex?: number;
  explanation?: string | null;
  scenarioId?: string | null;
  options: QuestionOptionInput[];
}

export interface UpdateQuestionInput {
  questionText?: string;
  points?: number;
  orderIndex?: number;
  explanation?: string | null;
  scenarioId?: string | null;
  options?: QuestionOptionInput[];
}

export interface AdminQuizPreview {
  id: string;
  lessonId: string;
  title: string;
  description: string | null;
  passingScore: number;
  timeLimitSeconds: number;
  xpReward: number;
  status: QuizStatus;
  questions: LearnerAttemptQuestion[];
}

/* -------------------------------------------------------------------------- */
/* Learner Assessment Types                                                   */
/* -------------------------------------------------------------------------- */

export interface LearnerLessonQuizSummary {
  quiz: {
    id: string;
    lessonId: string;
    title: string;
    description: string | null;
    passingScore: number;
    timeLimitSeconds: number;
    xpReward: number;
    questionCount: number;
    totalPoints: number;
  } | null;
  learnerSummary: {
    activeAttemptId: string | null;
    activeAttemptExpiresAt: string | null;
    attemptCount: number;
    hasPassed: boolean;
    bestScore: number | null;
    latestScore: number | null;
    xpEarnedForLesson: boolean;
    xpAmountEarned: number;
  } | null;
}

export interface LearnerAttemptOption {
  id: string;
  optionText: string;
  orderIndex: number;
}

export interface LearnerAttemptQuestion {
  id: string;
  questionText: string;
  type: "SINGLE_CHOICE";
  orderIndex: number;
  points: number;
  scenarioId: string | null;
  options: LearnerAttemptOption[];
}

export interface LearnerAttemptState {
  id: string;
  quizId: string;
  quizTitle: string;
  lessonId: string;
  passingScore: number;
  timeLimitSeconds: number;
  xpReward: number;
  status: QuizAttemptStatus;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  abandonedAt: string | null;
  autoSubmitted: boolean;
  serverNow: string;
  questions: LearnerAttemptQuestion[];
  answers: Array<{
    questionId: string;
    selectedOptionId: string;
    answeredAt: string;
  }>;
}

export interface AttemptReviewQuestion {
  id: string;
  questionText: string;
  points: number;
  pointsEarned: number;
  orderIndex: number;
  scenarioId: string | null;
  explanation: string | null;
  selectedOptionId: string | null;
  correctOptionId: string | null;
  isCorrect: boolean;
  options: Array<{
    id: string;
    optionText: string;
    orderIndex: number;
    isCorrect: boolean;
  }>;
}

export interface LearnerAttemptResult {
  attemptId: string;
  attemptNumber: number;
  quizId: string;
  quizTitle: string;
  passingScore: number;
  isCurrentQuiz: boolean;
  lesson: {
    id: string;
    title: string;
    slug: string;
    module: {
      id: string;
      title: string;
      slug: string;
    };
  };
  status: QuizAttemptStatus;
  score: number;
  earnedPoints: number;
  totalPoints: number;
  passed: boolean;
  autoSubmitted: boolean;
  startedAt: string;
  submittedAt: string | null;
  durationTakenSeconds: number;
  xpAwardedForAttempt: number;
  xpEarnedForLesson: boolean;
  questions: AttemptReviewQuestion[];
}

export interface LearnerQuizHistory {
  quiz: {
    id: string;
    title: string;
    lessonId: string;
    passingScore: number;
    xpReward: number;
    isCurrent: boolean;
    status: QuizStatus;
  };
  bestScore: number | null;
  latestScore: number | null;
  hasPassed: boolean;
  xpEarnedForLesson: boolean;
  xpAmountEarned: number;
  attempts: Array<{
    id: string;
    status: QuizAttemptStatus;
    score: number | null;
    earnedPoints: number | null;
    totalPoints: number | null;
    passed: boolean | null;
    autoSubmitted: boolean;
    xpAwarded: number;
    startedAt: string;
    expiresAt: string;
    submittedAt: string | null;
    abandonedAt: string | null;
  }>;
}

export interface LearnerXpSummary {
  totalXp: number;
  awardsCount: number;
  awards: Array<{
    id: string;
    xpAmount: number;
    awardedAt: string;
    attemptId: string;
    lesson: { id: string; title: string; slug: string };
    quiz: { id: string; title: string };
  }>;
}
