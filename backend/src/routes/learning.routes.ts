import { Router } from "express";
import * as learnerContentController from "../controllers/learnerContent.controller.js";
import { optionalAuth, requireAuth, requireCsrf } from "../middleware/auth.js";
import {
  validateParams,
  validateQuery,
} from "../middleware/validate.js";
import {
  entityIdParamsShape,
  learnerCatalogueQueryShape,
  lessonScenarioParamsShape,
} from "../validators/learning.validator.js";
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

export { router as learningRouter };
