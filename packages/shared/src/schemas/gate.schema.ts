import { z } from 'zod';
import { VEHICLE_TYPES } from '../constants/index.js';

export const scanQrSchema = z.object({
  qrToken: z.string().min(10),
  lotId: z.string().uuid(),
});

export const walkInSchema = z.object({
  lotId: z.string().uuid(),
  slotId: z.string().uuid(),
  vehicleType: z.enum(VEHICLE_TYPES),
  walkInPlate: z
    .string()
    .trim()
    .toUpperCase()
    .min(4)
    .max(20)
    .regex(/^[A-Z0-9-]+$/),
  durationHours: z.number().int().min(1).max(24),
  collectCashNow: z.boolean().default(true),
});

export const manualOverrideSchema = z.object({
  bookingId: z.string().uuid(),
  action: z.enum(['CHECK_IN', 'CHECK_OUT', 'WAIVE_OVERSTAY']),
  reason: z.string().trim().min(5, 'Mandatory override reason (min 5 chars)').max(300),
});

export type ScanQrInput = z.infer<typeof scanQrSchema>;
export type WalkInInput = z.infer<typeof walkInSchema>;
export type ManualOverrideInput = z.infer<typeof manualOverrideSchema>;
