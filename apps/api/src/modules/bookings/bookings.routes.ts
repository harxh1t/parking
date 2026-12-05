import { Router, type Router as ExpressRouter } from 'express';
import {
  cancelBookingSchema,
  createBookingSchema,
  extendBookingSchema,
  listBookingsQuerySchema,
  quoteBookingSchema,
} from '@smart-parking/shared';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import * as bookingsService from './bookings.service.js';

export const bookingsRouter: ExpressRouter = Router();

bookingsRouter.use(authenticate);

bookingsRouter.post(
  '/quote',
  requireRole('DRIVER'),
  validateBody(quoteBookingSchema),
  async (req, res, next) => {
    try {
      const quote = await bookingsService.quoteBooking(req.user!.sub, req.body);
      sendSuccess(res, quote);
    } catch (err) {
      next(err);
    }
  },
);

bookingsRouter.post(
  '/',
  requireRole('DRIVER'),
  validateBody(createBookingSchema),
  async (req, res, next) => {
    try {
      const booking = await bookingsService.createBooking(req.user!.sub, req.body);
      sendSuccess(res, booking, 201);
    } catch (err) {
      next(err);
    }
  },
);

bookingsRouter.get('/', validateQuery(listBookingsQuerySchema), async (req, res, next) => {
  try {
    const result = await bookingsService.listBookings(req.user!, req.query as never);
    sendSuccess(res, result.items, 200, result.meta);
  } catch (err) {
    next(err);
  }
});

bookingsRouter.get('/:id', async (req, res, next) => {
  try {
    const booking = await bookingsService.getBookingById(req.user!, req.params.id as string);
    sendSuccess(res, booking);
  } catch (err) {
    next(err);
  }
});

bookingsRouter.post(
  '/:id/extend',
  requireRole('DRIVER'),
  validateBody(extendBookingSchema),
  async (req, res, next) => {
    try {
      const quote = await bookingsService.extendBookingQuote(
        req.user!.sub,
        req.params.id as string,
        req.body,
      );
      sendSuccess(res, quote);
    } catch (err) {
      next(err);
    }
  },
);

bookingsRouter.post(
  '/:id/cancel',
  requireRole('DRIVER'),
  validateBody(cancelBookingSchema),
  async (req, res, next) => {
    try {
      const result = await bookingsService.cancelBooking(
        req.user!.sub,
        req.params.id as string,
        req.body,
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  },
);
