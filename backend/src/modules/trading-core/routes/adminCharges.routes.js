import { Router } from 'express';
import {
  activateScheduleHandler,
  createScheduleHandler,
  deleteScheduleHandler,
  getScheduleHandler,
  listSchedulesHandler,
  previewScheduleHandler,
  updateScheduleHandler,
} from '../controllers/adminCharges.controller.js';
import { validate } from '../middleware/validate.js';
import {
  createScheduleSchema,
  listSchedulesQuerySchema,
  previewSchema,
  scheduleIdParamSchema,
  updateScheduleSchema,
} from '../validation/charge.schemas.js';

/** Mounted inside the admin router, which already enforces authenticate + admin. */
export const adminChargesRouter = Router();

adminChargesRouter.get(
  '/charges/schedules',
  validate({ query: listSchedulesQuerySchema }),
  listSchedulesHandler,
);
adminChargesRouter.post(
  '/charges/schedules',
  validate(createScheduleSchema),
  createScheduleHandler,
);
adminChargesRouter.get(
  '/charges/schedules/:id',
  validate({ params: scheduleIdParamSchema }),
  getScheduleHandler,
);
adminChargesRouter.put(
  '/charges/schedules/:id',
  validate({ params: scheduleIdParamSchema, body: updateScheduleSchema }),
  updateScheduleHandler,
);
adminChargesRouter.delete(
  '/charges/schedules/:id',
  validate({ params: scheduleIdParamSchema }),
  deleteScheduleHandler,
);
adminChargesRouter.post(
  '/charges/schedules/:id/activate',
  validate({ params: scheduleIdParamSchema }),
  activateScheduleHandler,
);
adminChargesRouter.post('/charges/preview', validate(previewSchema), previewScheduleHandler);
