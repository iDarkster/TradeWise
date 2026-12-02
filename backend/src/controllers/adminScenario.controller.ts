import type { Request, Response } from "express";
import { asyncHandler } from "../middleware/errorHandler.js";
import * as adminScenarioService from "../services/adminScenario.service.js";
import { sendSuccess } from "../utils/response.js";
import type {
  CreateScenarioInput,
  ScenarioCandleInput,
  UpdateScenarioInput,
} from "../validators/scenario.validator.js";

export const listScenarios = asyncHandler(
  async (req: Request, res: Response) => {
    const result = await adminScenarioService.listScenarios(
      req.validatedQuery as adminScenarioService.ScenarioListQuery,
    );
    sendSuccess(res, result);
  },
);

export const getScenario = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.validatedParams as { id: string };
  const scenario = await adminScenarioService.getScenarioDetails(id);
  sendSuccess(res, { scenario });
});

export const createScenario = asyncHandler(
  async (req: Request, res: Response) => {
    const adminUserId = req.auth!.user.id;
    const scenario = await adminScenarioService.createScenario(
      adminUserId,
      req.validatedBody as CreateScenarioInput,
    );
    sendSuccess(res, { scenario }, 201);
  },
);

export const updateScenario = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.validatedParams as { id: string };
    const scenario = await adminScenarioService.updateScenario(
      id,
      req.validatedBody as UpdateScenarioInput,
    );
    sendSuccess(res, { scenario });
  },
);

export const deleteScenario = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.validatedParams as { id: string };
    await adminScenarioService.deleteScenario(id);
    res.status(204).send();
  },
);

export const addCandle = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.validatedParams as { id: string };
  const { candle } = req.validatedBody as { candle: ScenarioCandleInput };
  const scenario = await adminScenarioService.addCandle(id, candle);
  sendSuccess(res, { scenario }, 201);
});

export const replaceCandles = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.validatedParams as { id: string };
    const { candles } = req.validatedBody as { candles: ScenarioCandleInput[] };
    const scenario = await adminScenarioService.replaceCandles(id, candles);
    sendSuccess(res, { scenario });
  },
);

export const deleteCandle = asyncHandler(
  async (req: Request, res: Response) => {
    const { id, candleId } = req.validatedParams as {
      id: string;
      candleId: string;
    };
    const scenario = await adminScenarioService.deleteCandle(id, candleId);
    sendSuccess(res, { scenario });
  },
);
