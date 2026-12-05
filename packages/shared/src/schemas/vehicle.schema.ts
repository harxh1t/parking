import { z } from 'zod';
import { VEHICLE_TYPES } from '../constants/index.js';

export const createVehicleSchema = z.object({
  plateNumber: z
    .string()
    .trim()
    .toUpperCase()
    .min(4, 'Plate number is too short')
    .max(20, 'Plate number is too long')
    .regex(/^[A-Z0-9-]+$/, 'Plate number may only contain letters, digits, and hyphens'),
  type: z.enum(VEHICLE_TYPES),
  label: z.string().trim().max(60).optional(),
});

export const updateVehicleSchema = createVehicleSchema.partial();

export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;
