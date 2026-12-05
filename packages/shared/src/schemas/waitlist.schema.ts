import { z } from 'zod';
import { VEHICLE_TYPES } from '../constants/index.js';

export const joinWaitlistSchema = z
  .object({
    lotId: z.string().uuid(),
    vehicleType: z.enum(VEHICLE_TYPES),
    desiredStart: z.string().datetime(),
    desiredEnd: z.string().datetime(),
  })
  .refine((d) => new Date(d.desiredEnd) > new Date(d.desiredStart), {
    message: 'desiredEnd must be after desiredStart',
    path: ['desiredEnd'],
  });

export const acceptWaitlistSchema = z.object({
  vehicleId: z.string().uuid(),
});

export type JoinWaitlistInput = z.infer<typeof joinWaitlistSchema>;
export type AcceptWaitlistInput = z.infer<typeof acceptWaitlistSchema>;
