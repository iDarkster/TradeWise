import { Router } from 'express';
import { tradingConfigHandler } from '../controllers/trading.controller.js';
import { authenticate } from '../middleware/authenticate.js';

export const tradingRouter = Router();

tradingRouter.use(authenticate);

tradingRouter.get('/config', tradingConfigHandler);
