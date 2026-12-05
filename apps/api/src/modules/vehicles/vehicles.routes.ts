import { Router, type Router as ExpressRouter } from 'express';
import {
  createVehicleSchema,
  paginationQuerySchema,
  updateVehicleSchema,
} from '@smart-parking/shared';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import * as vehiclesService from './vehicles.service.js';

export const vehiclesRouter: ExpressRouter = Router();

vehiclesRouter.use(authenticate, requireRole('DRIVER'));

vehiclesRouter.get('/', validateQuery(paginationQuerySchema), async (req, res, next) => {
  try {
    const query = req.query as unknown as { page: number; limit: number };
    const result = await vehiclesService.listMyVehicles(req.user!.sub, query);
    sendSuccess(res, result.items, 200, result.meta);
  } catch (err) {
    next(err);
  }
});

vehiclesRouter.post('/', validateBody(createVehicleSchema), async (req, res, next) => {
  try {
    const vehicle = await vehiclesService.createVehicle(req.user!.sub, req.body);
    sendSuccess(res, vehicle, 201);
  } catch (err) {
    next(err);
  }
});

vehiclesRouter.patch('/:id', validateBody(updateVehicleSchema), async (req, res, next) => {
  try {
    const vehicle = await vehiclesService.updateVehicle(
      req.user!.sub,
      req.params.id as string,
      req.body,
    );
    sendSuccess(res, vehicle);
  } catch (err) {
    next(err);
  }
});

vehiclesRouter.delete('/:id', async (req, res, next) => {
  try {
    const result = await vehiclesService.deleteVehicle(req.user!.sub, req.params.id as string);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});
