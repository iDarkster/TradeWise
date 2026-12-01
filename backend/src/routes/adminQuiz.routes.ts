import { Router } from "express";
import * as adminQuizController from "../controllers/adminQuiz.controller.js";
import { requireCsrf } from "../middleware/auth.js";
import {
  validateBody,
  validateParams,
  validatePartialBody,
  validateQuery,
} from "../middleware/validate.js";
import {
  createQuestionShape,
  createQuizShape,
  entityIdParamsShape,
  quizIdParamsShape,
  quizListQueryShape,
  quizQuestionParamsShape,
  reorderQuestionsShape,
  updateQuestionShape,
  updateQuizShape,
} from "../validators/assessment.validator.js";

const router = Router();

router.get(
  "/",
  validateQuery(quizListQueryShape),
  adminQuizController.listQuizzes,
);

router.post(
  "/",
  requireCsrf,
  validateBody(createQuizShape),
  adminQuizController.createQuiz,
);

router.get(
  "/:id",
  validateParams(entityIdParamsShape),
  adminQuizController.getQuiz,
);

router.patch(
  "/:id",
  requireCsrf,
  validateParams(entityIdParamsShape),
  validatePartialBody(updateQuizShape),
  adminQuizController.updateQuiz,
);

router.post(
  "/:id/publish",
  requireCsrf,
  validateParams(entityIdParamsShape),
  adminQuizController.publishQuiz,
);

router.post(
  "/:id/replace",
  requireCsrf,
  validateParams(entityIdParamsShape),
  adminQuizController.replaceQuiz,
);

router.post(
  "/:id/archive",
  requireCsrf,
  validateParams(entityIdParamsShape),
  adminQuizController.archiveQuiz,
);

router.delete(
  "/:id",
  requireCsrf,
  validateParams(entityIdParamsShape),
  adminQuizController.deleteQuiz,
);

router.get(
  "/:id/preview",
  validateParams(entityIdParamsShape),
  adminQuizController.previewQuiz,
);

/* -------------------------------------------------------------------------- */
/* Question Management: /api/admin/quizzes/:quizId/questions                  */
/* -------------------------------------------------------------------------- */

router.post(
  "/:quizId/questions",
  requireCsrf,
  validateParams(quizIdParamsShape),
  validateBody(createQuestionShape),
  adminQuizController.addQuestion,
);

router.put(
  "/:quizId/questions/reorder",
  requireCsrf,
  validateParams(quizIdParamsShape),
  validateBody(reorderQuestionsShape),
  adminQuizController.reorderQuestions,
);

router.patch(
  "/:quizId/questions/:questionId",
  requireCsrf,
  validateParams(quizQuestionParamsShape),
  validatePartialBody(updateQuestionShape),
  adminQuizController.updateQuestion,
);

router.delete(
  "/:quizId/questions/:questionId",
  requireCsrf,
  validateParams(quizQuestionParamsShape),
  adminQuizController.deleteQuestion,
);

export { router as adminQuizRouter };
