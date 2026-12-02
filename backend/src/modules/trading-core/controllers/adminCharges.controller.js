import {
  activateSchedule,
  createDraft,
  deleteDraft,
  getScheduleById,
  listSchedules,
  previewSchedule,
  updateDraft,
} from '../services/chargeSchedule.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listSchedulesHandler = asyncHandler(async (req, res) => {
  const data = await listSchedules({ status: req.query.status });
  return sendSuccess(res, data);
});

export const getScheduleHandler = asyncHandler(async (req, res) => {
  const data = await getScheduleById(req.params.id);
  return sendSuccess(res, data);
});

export const createScheduleHandler = asyncHandler(async (req, res) => {
  const data = await createDraft({
    adminId: req.user.id,
    name: req.body.name,
    notes: req.body.notes,
    copyFromScheduleId: req.body.copyFromScheduleId,
    rules: req.body.rules,
  });
  return sendSuccess(res, data, { status: 201 });
});

export const updateScheduleHandler = asyncHandler(async (req, res) => {
  const data = await updateDraft({
    adminId: req.user.id,
    id: req.params.id,
    name: req.body.name,
    notes: req.body.notes,
    rules: req.body.rules,
  });
  return sendSuccess(res, data);
});

export const deleteScheduleHandler = asyncHandler(async (req, res) => {
  const data = await deleteDraft({ adminId: req.user.id, id: req.params.id });
  return sendSuccess(res, data);
});

export const activateScheduleHandler = asyncHandler(async (req, res) => {
  const data = await activateSchedule({ adminId: req.user.id, id: req.params.id });
  return sendSuccess(res, data);
});

export const previewScheduleHandler = asyncHandler(async (req, res) => {
  const data = await previewSchedule(req.body);
  return sendSuccess(res, data);
});
