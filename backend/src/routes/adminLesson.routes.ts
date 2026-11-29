import { Router } from "express";
import * as adminLessonController from "../controllers/adminLesson.controller.js";
import { requireCsrf } from "../middleware/auth.js";
import {
  validateBody,
  validateParams,
  validatePartialBody,
  validateQuery,
} from "../middleware/validate.js";
import {
  batchReplaceBlocksShape,
  contentBlockShape,
  createLessonShape,
  entityIdParamsShape,
  lessonListQueryShape,
  moduleIdParamsShape,
  updateLessonShape,
} from "../validators/learning.validator.js";
import { uuidValue } from "../utils/validation.js";

/**
 * Combined ID params for block-level operations (/lessons/:id/blocks/:blockId)
 */
const lessonBlockParamsShape = {
  id: uuidValue(),
  blockId: uuidValue(),
};

/* -------------------------------------------------------------------------- */
/* Module-Scoped Lesson Router: /api/admin/modules/:moduleId/lessons           */
/* -------------------------------------------------------------------------- */

const moduleScopedLessonRouter = Router({ mergeParams: true });

moduleScopedLessonRouter.get(
  "/",
  validateParams(moduleIdParamsShape),
  validateQuery(lessonListQueryShape),
  adminLessonController.listLessons,
);

moduleScopedLessonRouter.post(
  "/",
  requireCsrf,
  validateParams(moduleIdParamsShape),
  validateBody(createLessonShape),
  adminLessonController.createLesson,
);

/* -------------------------------------------------------------------------- */
/* Standalone Lesson Router: /api/admin/lessons                               */
/* -------------------------------------------------------------------------- */

const adminLessonRouter = Router();

// Lesson details, metadata update, lifecycle, and deletion
adminLessonRouter.get(
  "/:id",
  validateParams(entityIdParamsShape),
  adminLessonController.getLesson,
);

adminLessonRouter.patch(
  "/:id",
  requireCsrf,
  validateParams(entityIdParamsShape),
  validatePartialBody(updateLessonShape),
  adminLessonController.updateLesson,
);

adminLessonRouter.post(
  "/:id/publish",
  requireCsrf,
  validateParams(entityIdParamsShape),
  adminLessonController.publishLesson,
);

adminLessonRouter.post(
  "/:id/unpublish",
  requireCsrf,
  validateParams(entityIdParamsShape),
  adminLessonController.unpublishLesson,
);

adminLessonRouter.post(
  "/:id/archive",
  requireCsrf,
  validateParams(entityIdParamsShape),
  adminLessonController.archiveLesson,
);

adminLessonRouter.delete(
  "/:id",
  requireCsrf,
  validateParams(entityIdParamsShape),
  adminLessonController.deleteLesson,
);

/* -------------------------------------------------------------------------- */
/* Content Block Operations: /api/admin/lessons/:id/blocks                     */
/* -------------------------------------------------------------------------- */

adminLessonRouter.get(
  "/:id/blocks",
  validateParams(entityIdParamsShape),
  adminLessonController.getLessonBlocks,
);

adminLessonRouter.post(
  "/:id/blocks",
  requireCsrf,
  validateParams(entityIdParamsShape),
  validateBody(contentBlockShape),
  adminLessonController.addContentBlock,
);

adminLessonRouter.put(
  "/:id/blocks",
  requireCsrf,
  validateParams(entityIdParamsShape),
  validateBody(batchReplaceBlocksShape),
  adminLessonController.batchReplaceContentBlocks,
);

adminLessonRouter.put(
  "/:id/blocks/:blockId",
  requireCsrf,
  validateParams(lessonBlockParamsShape),
  validateBody(contentBlockShape),
  adminLessonController.updateContentBlock,
);

adminLessonRouter.delete(
  "/:id/blocks/:blockId",
  requireCsrf,
  validateParams(lessonBlockParamsShape),
  adminLessonController.deleteContentBlock,
);

export { adminLessonRouter, moduleScopedLessonRouter };
