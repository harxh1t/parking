import { Router, type Router as ExpressRouter } from 'express';
import {
  cashPaymentSchema,
  manualOverrideSchema,
  scanQrSchema,
  walkInSchema,
} from '@smart-parking/shared';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import * as gateService from './gate.service.js';

export const gateRouter: ExpressRouter = Router();

gateRouter.use(authenticate, requireRole('ATTENDANT', 'ADMIN'));

gateRouter.post('/scan-entry', validateBody(scanQrSchema), async (req, res, next) => {
  try {
    const result = await gateService.scanEntry(req.user!, req.body);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

gateRouter.post('/scan-exit', validateBody(scanQrSchema), async (req, res, next) => {
  try {
    const result = await gateService.scanExit(req.user!, req.body);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

gateRouter.post('/walk-in', validateBody(walkInSchema), async (req, res, next) => {
  try {
    const booking = await gateService.createWalkIn(req.user!, req.body);
    sendSuccess(res, booking, 201);
  } catch (err) {
    next(err);
  }
});

gateRouter.post('/cash-payment', validateBody(cashPaymentSchema), async (req, res, next) => {
  try {
    const payment = await gateService.recordCashPayment(req.user!, req.body);
    sendSuccess(res, payment, 201);
  } catch (err) {
    next(err);
  }
});

gateRouter.post('/override', validateBody(manualOverrideSchema), async (req, res, next) => {
  try {
    const booking = await gateService.manualOverride(req.user!, req.body);
    sendSuccess(res, booking);
  } catch (err) {
    next(err);
  }
});
