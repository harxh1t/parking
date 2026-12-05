import { Router, type Router as ExpressRouter } from 'express';
import {
  activityLogsQuerySchema,
  analyticsQuerySchema,
  reportExportQuerySchema,
} from '@smart-parking/shared';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateQuery } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import * as analyticsService from './analytics.service.js';

export const analyticsRouter: ExpressRouter = Router();

analyticsRouter.use(authenticate, requireRole('ADMIN'));

analyticsRouter.get(
  '/lots/:lotId/dashboard',
  validateQuery(analyticsQuerySchema),
  async (req, res, next) => {
    try {
      const data = await analyticsService.getLotDashboard(
        req.params.lotId as string,
        req.user!.sub,
        req.query as never,
      );
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  },
);

analyticsRouter.get(
  '/lots/:lotId/activity-logs',
  validateQuery(activityLogsQuerySchema),
  async (req, res, next) => {
    try {
      const result = await analyticsService.getActivityLogs(
        req.params.lotId as string,
        req.user!.sub,
        req.query as never,
      );
      sendSuccess(res, result.items, 200, result.meta);
    } catch (err) {
      next(err);
    }
  },
);

analyticsRouter.get(
  '/lots/:lotId/reports/export',
  validateQuery(reportExportQuerySchema),
  async (req, res, next) => {
    try {
      const file = await analyticsService.generateReport(
        req.params.lotId as string,
        req.user!.sub,
        req.query as never,
      );
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
      res.send(file.buffer);
    } catch (err) {
      next(err);
    }
  },
);
