import { Router, type Router as ExpressRouter } from 'express';
import { acceptWaitlistSchema, joinWaitlistSchema } from '@smart-parking/shared';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import * as waitlistService from './waitlist.service.js';

export const waitlistRouter: ExpressRouter = Router();

waitlistRouter.use(authenticate, requireRole('DRIVER'));

waitlistRouter.get('/', async (req, res, next) => {
  try {
    const entries = await waitlistService.listMyWaitlist(req.user!.sub);
    sendSuccess(res, entries);
  } catch (err) {
    next(err);
  }
});

waitlistRouter.post('/', validateBody(joinWaitlistSchema), async (req, res, next) => {
  try {
    const entry = await waitlistService.joinWaitlist(req.user!.sub, req.body);
    sendSuccess(res, entry, 201);
  } catch (err) {
    next(err);
  }
});

waitlistRouter.post('/:id/accept', validateBody(acceptWaitlistSchema), async (req, res, next) => {
  try {
    const booking = await waitlistService.acceptWaitlistOffer(
      req.user!.sub,
      req.params.id as string,
      req.body,
    );
    sendSuccess(res, booking, 201);
  } catch (err) {
    next(err);
  }
});

waitlistRouter.delete('/:id', async (req, res, next) => {
  try {
    const updated = await waitlistService.cancelWaitlistEntry(
      req.user!.sub,
      req.params.id as string,
    );
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});
