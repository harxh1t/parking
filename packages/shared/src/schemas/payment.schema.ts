import { z } from 'zod';
import { PAYMENT_PURPOSES } from '../constants/index.js';

export const createPaymentOrderSchema = z.object({
  bookingId: z.string().uuid(),
  purpose: z.enum(PAYMENT_PURPOSES).default('BOOKING'),
  idempotencyKey: z.string().min(8).max(128).optional(),
  extraAmountPaise: z.number().int().positive().optional(),
});

export const verifyPaymentSchema = z.object({
  paymentId: z.string().uuid(),
  razorpayOrderId: z.string().min(1),
  razorpayPaymentId: z.string().min(1),
  razorpaySignature: z.string().min(1),
  newEndTime: z.string().datetime().optional(),
});

export const cashPaymentSchema = z.object({
  bookingId: z.string().uuid(),
  purpose: z.enum(PAYMENT_PURPOSES),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

export type CreatePaymentOrderInput = z.infer<typeof createPaymentOrderSchema>;
export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;
export type CashPaymentInput = z.infer<typeof cashPaymentSchema>;
