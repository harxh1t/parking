import { z } from 'zod';
import { SLOT_STATUSES, VEHICLE_TYPES } from '../constants/index.js';
import { paginationQuerySchema } from './common.schema.js';

export const searchLotsQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().optional(),
  vehicleType: z.enum(VEHICLE_TYPES).optional(),
  mineOnly: z.coerce.boolean().optional(),
});

export const lotRulesSchema = z.object({
  paymentHoldMinutes: z.number().int().min(1).max(60).default(5),
  noShowReleaseMinutes: z.number().int().min(1).max(120).default(15),
  earlyCheckInMinutes: z.number().int().min(0).max(60).default(10),
  freeCancelMinutes: z.number().int().min(0).max(1440).default(60),
  checkoutGraceMinutes: z.number().int().min(0).max(60).default(10),
  overstayMultiplier: z.number().min(1).max(5).default(1.5),
});

export const createLotSchema = z.object({
  name: z.string().trim().min(2).max(120),
  area: z.string().trim().min(2).max(120),
  address: z.string().trim().min(5).max(300),
  paymentHoldMinutes: z.number().int().min(1).max(60).optional(),
  noShowReleaseMinutes: z.number().int().min(1).max(120).optional(),
  earlyCheckInMinutes: z.number().int().min(0).max(60).optional(),
  freeCancelMinutes: z.number().int().min(0).max(1440).optional(),
  checkoutGraceMinutes: z.number().int().min(0).max(60).optional(),
  overstayMultiplier: z.number().min(1).max(5).optional(),
});

export const updateLotSchema = createLotSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const createFloorSchema = z.object({
  name: z.string().trim().min(1).max(80),
  levelOrder: z.number().int().min(-10).max(50),
});

export const createSlotsSchema = z.object({
  slots: z
    .array(
      z.object({
        code: z.string().trim().min(1).max(20),
        vehicleType: z.enum(VEHICLE_TYPES),
      }),
    )
    .min(1)
    .max(200),
});

export const blockSlotSchema = z.object({
  status: z.enum(SLOT_STATUSES),
  blockReason: z.string().trim().max(200).optional(),
});

export const upsertRatesSchema = z.object({
  rates: z
    .array(
      z.object({
        vehicleType: z.enum(VEHICLE_TYPES),
        hourlyRatePaise: z.number().int().min(100).max(1_000_000),
        dailyCapPaise: z.number().int().min(100).max(10_000_000),
      }),
    )
    .min(1),
});

export const createAttendantSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8).max(128),
  phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/)
    .optional(),
});

export const liveSlotsQuerySchema = z.object({
  startTime: z.string().datetime().optional(),
  endTime: z.string().datetime().optional(),
});

export type SearchLotsQuery = z.infer<typeof searchLotsQuerySchema>;
export type CreateLotInput = z.infer<typeof createLotSchema>;
export type UpdateLotInput = z.infer<typeof updateLotSchema>;
export type CreateFloorInput = z.infer<typeof createFloorSchema>;
export type CreateSlotsInput = z.infer<typeof createSlotsSchema>;
export type BlockSlotInput = z.infer<typeof blockSlotSchema>;
export type UpsertRatesInput = z.infer<typeof upsertRatesSchema>;
export type CreateAttendantInput = z.infer<typeof createAttendantSchema>;
export type LiveSlotsQuery = z.infer<typeof liveSlotsQuerySchema>;
