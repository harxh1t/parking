import { Router, type Router as ExpressRouter } from 'express';
import rateLimit from 'express-rate-limit';
import { createPaymentOrderSchema, verifyPaymentSchema } from '@smart-parking/shared';
import { env } from '../../config/env.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import * as paymentsService from './payments.service.js';

export const paymentsRouter: ExpressRouter = Router();

const paymentRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 1000 : 60,
  standardHeaders: true,
  legacyHeaders: false,
});

// Razorpay webhook (no user auth, verified via HMAC signature)
paymentsRouter.post('/webhooks/razorpay', async (req, res, next) => {
  try {
    const reqWithRaw = req as typeof req & { rawBody?: string };
    const rawBody =
      reqWithRaw.rawBody ?? (typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));
    const signature = req.headers['x-razorpay-signature'] as string | undefined;
    const result = await paymentsService.handleRazorpayWebhook(rawBody, signature);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

paymentsRouter.use(authenticate);

paymentsRouter.post(
  '/orders',
  paymentRateLimiter,
  requireRole('DRIVER'),
  validateBody(createPaymentOrderSchema),
  async (req, res, next) => {
    try {
      const result = await paymentsService.createPaymentOrder(req.user!.sub, req.body);
      sendSuccess(res, result, 201);
    } catch (err) {
      next(err);
    }
  },
);

paymentsRouter.post(
  '/verify',
  paymentRateLimiter,
  requireRole('DRIVER'),
  validateBody(verifyPaymentSchema),
  async (req, res, next) => {
    try {
      const result = await paymentsService.verifyClientPayment(req.user!.sub, req.body);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  },
);

paymentsRouter.get('/:id/receipt', async (req, res, next) => {
  try {
    const receipt = await paymentsService.getReceipt(req.user!, req.params.id as string);
    sendSuccess(res, receipt);
  } catch (err) {
    next(err);
  }
});
