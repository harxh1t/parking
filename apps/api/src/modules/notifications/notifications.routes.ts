import { Router, type Router as ExpressRouter } from 'express';
import { paginationQuerySchema } from '@smart-parking/shared';
import { authenticate } from '../../middleware/auth.js';
import { validateQuery } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import * as notificationsService from './notifications.service.js';

export const notificationsRouter: ExpressRouter = Router();

notificationsRouter.use(authenticate);

notificationsRouter.get('/', validateQuery(paginationQuerySchema), async (req, res, next) => {
  try {
    const result = await notificationsService.listMyNotifications(req.user!.sub, req.query as never);
    sendSuccess(res, { items: result.items, unreadCount: result.unreadCount }, 200, result.meta);
  } catch (err) {
    next(err);
  }
});

notificationsRouter.patch('/read-all', async (req, res, next) => {
  try {
    const result = await notificationsService.markAllNotificationsRead(req.user!.sub);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

notificationsRouter.patch('/:id/read', async (req, res, next) => {
  try {
    const updated = await notificationsService.markNotificationRead(
      req.user!.sub,
      req.params.id as string,
    );
    sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});
