import { Router, type Router as ExpressRouter } from 'express';
import {
  blockSlotSchema,
  createAttendantSchema,
  createFloorSchema,
  createLotSchema,
  createSlotsSchema,
  liveSlotsQuerySchema,
  searchLotsQuerySchema,
  type SearchLotsQuery,
  updateLotSchema,
  upsertRatesSchema,
} from '@smart-parking/shared';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import * as lotsService from './lots.service.js';

export const lotsRouter: ExpressRouter = Router();

// Public / Driver search & live slot map
lotsRouter.get('/', validateQuery(searchLotsQuerySchema), async (req, res, next) => {
  try {
    const result = await lotsService.searchLots(req.query as never, req.user);
    sendSuccess(res, result.items, 200, result.meta);
  } catch (err) {
    next(err);
  }
});

// Authenticated "mine" lots for Admin / Attendant
lotsRouter.get(
  '/mine',
  authenticate,
  requireRole('ADMIN', 'ATTENDANT'),
  validateQuery(searchLotsQuerySchema),
  async (req, res, next) => {
    try {
      const result = await lotsService.searchLots(
        { ...(req.query as unknown as SearchLotsQuery), mineOnly: true },
        req.user,
      );
      sendSuccess(res, result.items, 200, result.meta);
    } catch (err) {
      next(err);
    }
  },
);

lotsRouter.get('/:lotId', async (req, res, next) => {
  try {
    const lot = await lotsService.getLotById(req.params.lotId as string);
    sendSuccess(res, lot);
  } catch (err) {
    next(err);
  }
});

lotsRouter.get(
  '/:lotId/slots/live',
  validateQuery(liveSlotsQuerySchema),
  async (req, res, next) => {
    try {
      const map = await lotsService.getLiveSlotMap(req.params.lotId as string, req.query as never);
      sendSuccess(res, map);
    } catch (err) {
      next(err);
    }
  },
);

// Admin lot management
lotsRouter.post(
  '/',
  authenticate,
  requireRole('ADMIN'),
  validateBody(createLotSchema),
  async (req, res, next) => {
    try {
      const lot = await lotsService.createLot(req.user!.sub, req.body);
      sendSuccess(res, lot, 201);
    } catch (err) {
      next(err);
    }
  },
);

lotsRouter.patch(
  '/:lotId',
  authenticate,
  requireRole('ADMIN'),
  validateBody(updateLotSchema),
  async (req, res, next) => {
    try {
      const lot = await lotsService.updateLot(req.params.lotId as string, req.user!.sub, req.body);
      sendSuccess(res, lot);
    } catch (err) {
      next(err);
    }
  },
);

lotsRouter.post(
  '/:lotId/floors',
  authenticate,
  requireRole('ADMIN'),
  validateBody(createFloorSchema),
  async (req, res, next) => {
    try {
      const floor = await lotsService.createFloor(
        req.params.lotId as string,
        req.user!.sub,
        req.body,
      );
      sendSuccess(res, floor, 201);
    } catch (err) {
      next(err);
    }
  },
);

lotsRouter.post(
  '/:lotId/floors/:floorId/slots',
  authenticate,
  requireRole('ADMIN'),
  validateBody(createSlotsSchema),
  async (req, res, next) => {
    try {
      const slots = await lotsService.createSlots(
        req.params.lotId as string,
        req.params.floorId as string,
        req.user!.sub,
        req.body,
      );
      sendSuccess(res, slots, 201);
    } catch (err) {
      next(err);
    }
  },
);

lotsRouter.patch(
  '/:lotId/slots/:slotId/block',
  authenticate,
  requireRole('ADMIN', 'ATTENDANT'),
  validateBody(blockSlotSchema),
  async (req, res, next) => {
    try {
      const slot = await lotsService.blockOrUnblockSlot(
        req.params.lotId as string,
        req.params.slotId as string,
        req.user!,
        req.body,
      );
      sendSuccess(res, slot);
    } catch (err) {
      next(err);
    }
  },
);

lotsRouter.put(
  '/:lotId/rates',
  authenticate,
  requireRole('ADMIN'),
  validateBody(upsertRatesSchema),
  async (req, res, next) => {
    try {
      const rates = await lotsService.upsertRates(
        req.params.lotId as string,
        req.user!.sub,
        req.body,
      );
      sendSuccess(res, rates);
    } catch (err) {
      next(err);
    }
  },
);

lotsRouter.get(
  '/:lotId/attendants',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const attendants = await lotsService.listAttendants(req.params.lotId as string, req.user!.sub);
      sendSuccess(res, attendants);
    } catch (err) {
      next(err);
    }
  },
);

lotsRouter.post(
  '/:lotId/attendants',
  authenticate,
  requireRole('ADMIN'),
  validateBody(createAttendantSchema),
  async (req, res, next) => {
    try {
      const attendant = await lotsService.createAndAssignAttendant(
        req.params.lotId as string,
        req.user!.sub,
        req.body,
      );
      sendSuccess(res, attendant, 201);
    } catch (err) {
      next(err);
    }
  },
);

lotsRouter.delete(
  '/:lotId/attendants/:attendantId',
  authenticate,
  requireRole('ADMIN'),
  async (req, res, next) => {
    try {
      const result = await lotsService.removeAttendant(
        req.params.lotId as string,
        req.params.attendantId as string,
        req.user!.sub,
      );
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  },
);
