import type { Request, Response } from "express";
import * as learnerContentService from "../services/learnerContent.service.js";
import * as learnerProgressService from "../services/learnerProgress.service.js";
import * as learnerScenarioService from "../services/learnerScenario.service.js";
import {
  validatedParams,
  validatedQuery,
} from "../middleware/validate.js";
import { sendSuccess } from "../utils/response.js";
import { UnauthorizedError } from "../utils/apiError.js";

/* -------------------------------------------------------------------------- */
/* Catalogue & Module Detail Handlers                                         */
/* -------------------------------------------------------------------------- */

export async function getCatalogue(req: Request, res: Response): Promise<void> {
  const query = validatedQuery<learnerContentService.LearnerCatalogueQuery>(req);
  const userId = req.auth?.user.id;

  const result = await learnerContentService.getCatalogue(query, userId);
  sendSuccess(res, result);
}

export async function getModuleDetail(req: Request, res: Response): Promise<void> {
  const { id } = validatedParams<{ id: string }>(req);
  const userId = req.auth?.user.id;

  const result = await learnerContentService.getModuleDetail(id, userId);
  sendSuccess(res, { module: result });
}

/* -------------------------------------------------------------------------- */
/* Lesson Content Handler                                                     */
/* -------------------------------------------------------------------------- */

export async function getLessonDetail(req: Request, res: Response): Promise<void> {
  const { id } = validatedParams<{ id: string }>(req);
  const userId = req.auth?.user.id;

  const result = await learnerContentService.getLessonDetail(id, userId);
  sendSuccess(res, { lesson: result });
}

/* -------------------------------------------------------------------------- */
/* Learner Progress Handlers                                                  */
/* -------------------------------------------------------------------------- */

export async function completeLesson(req: Request, res: Response): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { id } = validatedParams<{ id: string }>(req);
  const result = await learnerProgressService.completeLesson(auth.user.id, id);
  sendSuccess(res, { progress: result });
}

export async function getLessonProgress(req: Request, res: Response): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { id } = validatedParams<{ id: string }>(req);
  const result = await learnerProgressService.getLessonProgress(auth.user.id, id);
  sendSuccess(res, { progress: result });
}

export async function getProgressOverview(req: Request, res: Response): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const result = await learnerProgressService.getProgressOverview(auth.user.id);
  sendSuccess(res, { overview: result });
}

export async function getResumeLesson(req: Request, res: Response): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const result = await learnerProgressService.getResumeLesson(auth.user.id);
  sendSuccess(res, { resume: result });
}

/* -------------------------------------------------------------------------- */
/* Scenario Delivery Handler                                                  */
/* -------------------------------------------------------------------------- */

export async function getLessonScenarioData(req: Request, res: Response): Promise<void> {
  const { lessonId, scenarioId } = validatedParams<{
    lessonId: string;
    scenarioId: string;
  }>(req);

  const result = await learnerScenarioService.getLessonScenarioData(
    lessonId,
    scenarioId,
  );
  sendSuccess(res, { scenario: result });
}
