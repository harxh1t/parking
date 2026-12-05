import { z } from 'zod';
import { BOOKING_STATUSES } from '../constants/index.js';
import { paginationQuerySchema } from './common.schema.js';

export const quoteBookingSchema = z
  .object({
    lotId: z.string().uuid(),
    slotId: z.string().uuid(),
    vehicleId: z.string().uuid(),
    startTime: z.string().datetime(),
    endTime: z.string().datetime(),
  })
  .refine((d) => new Date(d.endTime) > new Date(d.startTime), {
    message: 'endTime must be after startTime',
    path: ['endTime'],
  });

export const createBookingSchema = quoteBookingSchema;

export const extendBookingSchema = z.object({
  newEndTime: z.string().datetime(),
});

export const cancelBookingSchema = z.object({
  reason: z.string().trim().max(250).optional(),
});

export const listBookingsQuerySchema = paginationQuerySchema.extend({
  lotId: z.string().uuid().optional(),
  status: z.enum(BOOKING_STATUSES).optional(),
});

export type QuoteBookingInput = z.infer<typeof quoteBookingSchema>;
export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type ExtendBookingInput = z.infer<typeof extendBookingSchema>;
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;
export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;
