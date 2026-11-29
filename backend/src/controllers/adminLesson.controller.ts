import type { Request, Response } from "express";
import * as adminLessonService from "../services/adminLesson.service.js";
import {
  validatedBody,
  validatedParams,
  validatedQuery,
} from "../middleware/validate.js";
import { sendSuccess } from "../utils/response.js";
import { UnauthorizedError } from "../utils/apiError.js";
import type { ContentBlockInput } from "../validators/learning.validator.js";

/* -------------------------------------------------------------------------- */
/* Lesson CRUD & Lifecycle Handlers                                           */
/* -------------------------------------------------------------------------- */

export async function listLessons(req: Request, res: Response): Promise<void> {
  const { moduleId } = validatedParams<{ moduleId: string }>(req);
  const query = validatedQuery<adminLessonService.LessonListQuery>(req);

  const result = await adminLessonService.listLessons(moduleId, query);
  sendSuccess(res, result);
}

export async function getLesson(req: Request, res: Response): Promise<void> {
  const { id } = validatedParams<{ id: string }>(req);

  const lesson = await adminLessonService.getLessonDetails(id);
  sendSuccess(res, { lesson });
}

export async function createLesson(req: Request, res: Response): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { moduleId } = validatedParams<{ moduleId: string }>(req);
  const body = validatedBody<adminLessonService.CreateLessonInput>(req);

  const lesson = await adminLessonService.createLesson(auth.user.id, moduleId, body);
  sendSuccess(res, { lesson }, 201);
}

export async function updateLesson(req: Request, res: Response): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { id } = validatedParams<{ id: string }>(req);
  const body = validatedBody<adminLessonService.UpdateLessonInput>(req);

  const lesson = await adminLessonService.updateLesson(auth.user.id, id, body);
  sendSuccess(res, { lesson });
}

export async function publishLesson(req: Request, res: Response): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { id } = validatedParams<{ id: string }>(req);
  const lesson = await adminLessonService.publishLesson(auth.user.id, id);
  sendSuccess(res, { lesson });
}

export async function unpublishLesson(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { id } = validatedParams<{ id: string }>(req);
  const lesson = await adminLessonService.unpublishLesson(auth.user.id, id);
  sendSuccess(res, { lesson });
}

export async function archiveLesson(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { id } = validatedParams<{ id: string }>(req);
  const lesson = await adminLessonService.archiveLesson(auth.user.id, id);
  sendSuccess(res, { lesson });
}

export async function deleteLesson(req: Request, res: Response): Promise<void> {
  const { id } = validatedParams<{ id: string }>(req);

  const result = await adminLessonService.deleteLesson(id);
  sendSuccess(res, result);
}

/* -------------------------------------------------------------------------- */
/* Content Block Handlers                                                     */
/* -------------------------------------------------------------------------- */

export async function getLessonBlocks(req: Request, res: Response): Promise<void> {
  const { id } = validatedParams<{ id: string }>(req);

  const blocks = await adminLessonService.getLessonBlocks(id);
  sendSuccess(res, { blocks });
}

export async function addContentBlock(req: Request, res: Response): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { id } = validatedParams<{ id: string }>(req);
  const { block: blockInput } = validatedBody<{ block: ContentBlockInput }>(req);

  const block = await adminLessonService.addContentBlock(
    auth.user.id,
    id,
    blockInput,
  );
  sendSuccess(res, { block }, 201);
}

export async function updateContentBlock(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { id, blockId } = validatedParams<{ id: string; blockId: string }>(req);
  const { block: blockInput } = validatedBody<{ block: ContentBlockInput }>(req);

  const block = await adminLessonService.updateContentBlock(
    auth.user.id,
    id,
    blockId,
    blockInput,
  );
  sendSuccess(res, { block });
}

export async function deleteContentBlock(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { id, blockId } = validatedParams<{ id: string; blockId: string }>(req);
  const result = await adminLessonService.deleteContentBlock(
    auth.user.id,
    id,
    blockId,
  );
  sendSuccess(res, result);
}

export async function batchReplaceContentBlocks(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { id } = validatedParams<{ id: string }>(req);
  const { blocks } = validatedBody<{ blocks: ContentBlockInput[] }>(req);

  const result = await adminLessonService.batchReplaceContentBlocks(
    auth.user.id,
    id,
    blocks,
  );
  sendSuccess(res, { blocks: result });
}
