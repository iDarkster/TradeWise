import type { Request, Response } from "express";
import * as adminModuleService from "../services/adminModule.service.js";
import {
  validatedBody,
  validatedParams,
  validatedQuery,
} from "../middleware/validate.js";
import { sendSuccess } from "../utils/response.js";
import { UnauthorizedError } from "../utils/apiError.js";

export async function listModules(req: Request, res: Response): Promise<void> {
  const query =
    validatedQuery<adminModuleService.ModuleListQuery>(req);

  const result = await adminModuleService.listModules(query);
  sendSuccess(res, result);
}

export async function getModule(req: Request, res: Response): Promise<void> {
  const { id } = validatedParams<{ id: string }>(req);

  const module = await adminModuleService.getModuleDetails(id);
  sendSuccess(res, { module });
}

export async function createModule(req: Request, res: Response): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const body = validatedBody<adminModuleService.CreateModuleInput>(req);
  const module = await adminModuleService.createModule(auth.user.id, body);
  sendSuccess(res, { module }, 201);
}

export async function updateModule(req: Request, res: Response): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { id } = validatedParams<{ id: string }>(req);
  const body = validatedBody<adminModuleService.UpdateModuleInput>(req);

  const module = await adminModuleService.updateModule(auth.user.id, id, body);
  sendSuccess(res, { module });
}

export async function publishModule(req: Request, res: Response): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { id } = validatedParams<{ id: string }>(req);
  const body = validatedBody<adminModuleService.PublishModuleInput>(req);

  const module = await adminModuleService.publishModule(auth.user.id, id, body);
  sendSuccess(res, { module });
}

export async function unpublishModule(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { id } = validatedParams<{ id: string }>(req);
  const module = await adminModuleService.unpublishModule(auth.user.id, id);
  sendSuccess(res, { module });
}

export async function archiveModule(
  req: Request,
  res: Response,
): Promise<void> {
  const auth = req.auth;
  if (!auth) {
    throw new UnauthorizedError();
  }

  const { id } = validatedParams<{ id: string }>(req);
  const module = await adminModuleService.archiveModule(auth.user.id, id);
  sendSuccess(res, { module });
}

export async function deleteModule(req: Request, res: Response): Promise<void> {
  const { id } = validatedParams<{ id: string }>(req);

  const result = await adminModuleService.deleteModule(id);
  sendSuccess(res, result);
}
