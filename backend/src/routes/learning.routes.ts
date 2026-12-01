import { Router } from "express";
import * as learnerContentController from "../controllers/learnerContent.controller.js";
import * as learnerQuizController from "../controllers/learnerQuiz.controller.js";
import { optionalAuth, requireAuth, requireCsrf } from "../middleware/auth.js";
import {
  validateBody,
  validateParams,
  validateQuery,
} from "../middleware/validate.js";
import {
  entityIdParamsShape,
  learnerCatalogueQueryShape,
  lessonScenarioParamsShape,
} from "../validators/learning.validator.js";
import {
  attemptIdParamsShape,
  attemptQuestionParamsShape,
  lessonIdParamsShape,
  quizIdParamsShape,
  saveAnswersShape,
} from "../validators/assessment.validator.js";
import { stringValue } from "../utils/validation.js";

const router = Router();

/**
 * Route parameter shape supporting either a UUID or a slug for modules.
 */
const moduleParamShape = {
  id: stringValue({ min: 1, max: 128, trim: true }),
};

/* -------------------------------------------------------------------------- */
/* Public / Authenticated Catalogue & Content Browsing                        */
/* -------------------------------------------------------------------------- */

// GET /api/learning/modules — Module catalogue (open to public, enriched if authenticated)
router.get(
  "/modules",
  optionalAuth,
  validateQuery(learnerCatalogueQueryShape),
  learnerContentController.getCatalogue,
);

// GET /api/learning/modules/:id — Module details & syllabus (by UUID or slug)
router.get(
  "/modules/:id",
  optionalAuth,
  validateParams(moduleParamShape),
  learnerContentController.getModuleDetail,
);

// GET /api/learning/lessons/:id — Lesson content & blocks (requires authentication for full access)
router.get(
  "/lessons/:id",
  requireAuth,
  validateParams(entityIdParamsShape),
  learnerContentController.getLessonDetail,
);

/* -------------------------------------------------------------------------- */
/* Learner Progress Tracking (Authenticated)                                  */
/* -------------------------------------------------------------------------- */

// GET /api/learning/progress — Overall progress overview across published modules
router.get(
  "/progress",
  requireAuth,
  learnerContentController.getProgressOverview,
);

// GET /api/learning/resume — Get the next incomplete published lesson
router.get(
  "/resume",
  requireAuth,
  learnerContentController.getResumeLesson,
);

// GET /api/learning/lessons/:id/progress — Progress for a specific lesson
router.get(
  "/lessons/:id/progress",
  requireAuth,
  validateParams(entityIdParamsShape),
  learnerContentController.getLessonProgress,
);

// POST /api/learning/lessons/:id/complete — Mark lesson complete (state-changing, requires CSRF)
router.post(
  "/lessons/:id/complete",
  requireAuth,
  requireCsrf,
  validateParams(entityIdParamsShape),
  learnerContentController.completeLesson,
);

/* -------------------------------------------------------------------------- */
/* Authorized Scenario Delivery (Authenticated)                               */
/* -------------------------------------------------------------------------- */

// GET /api/learning/lessons/:lessonId/scenarios/:scenarioId — Delivery of synthetic scenario data
router.get(
  "/lessons/:lessonId/scenarios/:scenarioId",
  requireAuth,
  validateParams(lessonScenarioParamsShape),
  learnerContentController.getLessonScenarioData,
);

/* -------------------------------------------------------------------------- */
/* Learner Assessment & XP (M3 - Authenticated)                               */
/* -------------------------------------------------------------------------- */

// GET /api/learning/xp — Learner XP summary and award history
router.get("/xp", requireAuth, learnerQuizController.getXpSummary);

// GET /api/learning/lessons/:lessonId/quiz — Discover current published quiz for a lesson
router.get(
  "/lessons/:lessonId/quiz",
  requireAuth,
  validateParams(lessonIdParamsShape),
  learnerQuizController.getLessonQuiz,
);

// POST /api/learning/quizzes/:quizId/attempts — Start or resume an attempt
router.post(
  "/quizzes/:quizId/attempts",
  requireAuth,
  requireCsrf,
  validateParams(quizIdParamsShape),
  learnerQuizController.startOrResumeAttempt,
);

// GET /api/learning/quizzes/:quizId/attempts — Attempt history for a quiz
router.get(
  "/quizzes/:quizId/attempts",
  requireAuth,
  validateParams(quizIdParamsShape),
  learnerQuizController.getQuizHistory,
);

// GET /api/learning/attempts/:attemptId — Retrieve active or finalized attempt state
router.get(
  "/attempts/:attemptId",
  requireAuth,
  validateParams(attemptIdParamsShape),
  learnerQuizController.getAttempt,
);

// PUT /api/learning/attempts/:attemptId/answers — Autosave one or more answers
router.put(
  "/attempts/:attemptId/answers",
  requireAuth,
  requireCsrf,
  validateParams(attemptIdParamsShape),
  validateBody(saveAnswersShape),
  learnerQuizController.saveAnswers,
);

// POST /api/learning/attempts/:attemptId/submit — Submit and score attempt
router.post(
  "/attempts/:attemptId/submit",
  requireAuth,
  requireCsrf,
  validateParams(attemptIdParamsShape),
  learnerQuizController.submitAttempt,
);

// POST /api/learning/attempts/:attemptId/abandon — Explicitly abandon attempt
router.post(
  "/attempts/:attemptId/abandon",
  requireAuth,
  requireCsrf,
  validateParams(attemptIdParamsShape),
  learnerQuizController.abandonAttempt,
);

// GET /api/learning/attempts/:attemptId/results — Post-submission results and review
router.get(
  "/attempts/:attemptId/results",
  requireAuth,
  validateParams(attemptIdParamsShape),
  learnerQuizController.getAttemptResults,
);

// GET /api/learning/attempts/:attemptId/questions/:questionId/scenario — Scenario data for quiz question
router.get(
  "/attempts/:attemptId/questions/:questionId/scenario",
  requireAuth,
  validateParams(attemptQuestionParamsShape),
  learnerQuizController.getAttemptQuestionScenario,
);

export { router as learningRouter };
