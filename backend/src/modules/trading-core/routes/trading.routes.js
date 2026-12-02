import { Router } from 'express';
import { tradingConfigHandler } from '../controllers/trading.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { ensureWallet } from '../middleware/ensureWallet.js';

export const tradingRouter = Router();

tradingRouter.use(authenticate, ensureWallet);

tradingRouter.get('/config', tradingConfigHandler);
