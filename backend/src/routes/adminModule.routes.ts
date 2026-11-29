import { Router } from "express";
import * as adminModuleController from "../controllers/adminModule.controller.js";
import { requireCsrf } from "../middleware/auth.js";
import {
  validateBody,
  validateParams,
  validatePartialBody,
  validateQuery,
} from "../middleware/validate.js";
import {
  createModuleShape,
  entityIdParamsShape,
  moduleListQueryShape,
  publishModuleShape,
  updateModuleShape,
} from "../validators/learning.validator.js";
import { moduleScopedLessonRouter } from "./adminLesson.routes.js";

const router = Router();

// Nested route: /api/admin/modules/:moduleId/lessons
router.use("/:moduleId/lessons", moduleScopedLessonRouter);

router.get(
  "/",
  validateQuery(moduleListQueryShape),
  adminModuleController.listModules,
);

router.post(
  "/",
  requireCsrf,
  validateBody(createModuleShape),
  adminModuleController.createModule,
);

router.get(
  "/:id",
  validateParams(entityIdParamsShape),
  adminModuleController.getModule,
);

router.patch(
  "/:id",
  requireCsrf,
  validateParams(entityIdParamsShape),
  validatePartialBody(updateModuleShape),
  adminModuleController.updateModule,
);

router.post(
  "/:id/publish",
  requireCsrf,
  validateParams(entityIdParamsShape),
  validateBody(publishModuleShape),
  adminModuleController.publishModule,
);

router.post(
  "/:id/unpublish",
  requireCsrf,
  validateParams(entityIdParamsShape),
  adminModuleController.unpublishModule,
);

router.post(
  "/:id/archive",
  requireCsrf,
  validateParams(entityIdParamsShape),
  adminModuleController.archiveModule,
);

router.delete(
  "/:id",
  requireCsrf,
  validateParams(entityIdParamsShape),
  adminModuleController.deleteModule,
);

export { router as adminModuleRouter };
