import { Router } from "express";
import * as adminScenarioController from "../controllers/adminScenario.controller.js";
import { requireCsrf } from "../middleware/auth.js";
import {
  validateBody,
  validateParams,
  validatePartialBody,
  validateQuery,
} from "../middleware/validate.js";
import {
  batchReplaceCandlesShape,
  createCandleShape,
  createScenarioShape,
  scenarioCandleParamsShape,
  scenarioIdParamsShape,
  scenarioListQueryShape,
  updateScenarioShape,
} from "../validators/scenario.validator.js";

const router = Router();

router.get(
  "/",
  validateQuery(scenarioListQueryShape),
  adminScenarioController.listScenarios,
);

router.post(
  "/",
  requireCsrf,
  validateBody(createScenarioShape),
  adminScenarioController.createScenario,
);

router.get(
  "/:id",
  validateParams(scenarioIdParamsShape),
  adminScenarioController.getScenario,
);

router.patch(
  "/:id",
  requireCsrf,
  validateParams(scenarioIdParamsShape),
  validatePartialBody(updateScenarioShape),
  adminScenarioController.updateScenario,
);

router.delete(
  "/:id",
  requireCsrf,
  validateParams(scenarioIdParamsShape),
  adminScenarioController.deleteScenario,
);

/* -------------------------------------------------------------------------- */
/* Candle Authoring: /api/admin/scenarios/:id/candles                         */
/* -------------------------------------------------------------------------- */

router.post(
  "/:id/candles",
  requireCsrf,
  validateParams(scenarioIdParamsShape),
  validateBody(createCandleShape),
  adminScenarioController.addCandle,
);

router.put(
  "/:id/candles",
  requireCsrf,
  validateParams(scenarioIdParamsShape),
  validateBody(batchReplaceCandlesShape),
  adminScenarioController.replaceCandles,
);

router.delete(
  "/:id/candles/:candleId",
  requireCsrf,
  validateParams(scenarioCandleParamsShape),
  adminScenarioController.deleteCandle,
);

export { router as adminScenarioRouter };
