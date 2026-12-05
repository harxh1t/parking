import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import type {
  CreatePaymentOrderInput,
  PaymentProvider,
  Role,
  VerifyPaymentInput,
} from '@smart-parking/shared';
import { prisma } from '../../db/prisma.js';
import { env } from '../../config/env.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../utils/errors.js';
import { transitionBookingState } from '../bookings/stateMachine.js';
import { calculateOverstayPaise } from '../bookings/pricing.js';
import { createNotification } from '../notifications/notifications.service.js';
import { emitLotUpdate } from '../../realtime/socket.js';

function isRazorpayConfigured(): boolean {
  return Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
}

function getRazorpayClient(): Razorpay | null {
  if (!isRazorpayConfigured()) return null;
  return new Razorpay({
    key_id: env.RAZORPAY_KEY_ID,
    key_secret: env.RAZORPAY_KEY_SECRET,
  });
}

export async function createPaymentOrder(
  driverId: string,
  input: CreatePaymentOrderInput & { newEndTime?: string; extraAmountPaise?: number },
) {
  const idempotencyKey =
    input.idempotencyKey ?? `ord_${input.bookingId}_${input.purpose}_${Date.now()}`;

  const existingByKey = await prisma.payment.findUnique({ where: { idempotencyKey } });
  if (existingByKey) {
    return {
      payment: existingByKey,
      provider: existingByKey.provider,
      razorpayKeyId: isRazorpayConfigured() ? env.RAZORPAY_KEY_ID : null,
      mockMode: existingByKey.provider === 'MOCK',
    };
  }

  const booking = await prisma.booking.findUnique({
    where: { id: input.bookingId },
    include: { lot: true },
  });
  if (!booking) throw new NotFoundError('Booking not found');
  if (booking.driverId !== driverId) throw new ForbiddenError('You do not own this booking');

  let amountPaise = 0;

  if (input.purpose === 'BOOKING') {
    if (booking.status !== 'PENDING_PAYMENT') {
      throw new ConflictError('Booking is not awaiting initial payment');
    }
    if (booking.holdExpiresAt && booking.holdExpiresAt <= new Date()) {
      throw new ConflictError('Payment hold has expired');
    }
    amountPaise = booking.baseAmountPaise;
  } else if (input.purpose === 'EXTENSION') {
    if (!['RESERVED', 'CHECKED_IN'].includes(booking.status)) {
      throw new ConflictError('Booking cannot be extended in its current state');
    }
    if (!input.extraAmountPaise || input.extraAmountPaise <= 0) {
      throw new ValidationError('extraAmountPaise is required for extension payment');
    }
    amountPaise = input.extraAmountPaise;
  } else if (input.purpose === 'OVERSTAY') {
    const rateRule = await prisma.rateRule.findUnique({
      where: { lotId_vehicleType: { lotId: booking.lotId, vehicleType: booking.vehicleType } },
    });
    if (!rateRule) throw new NotFoundError('Rate rule not found');
    const overstay = calculateOverstayPaise({
      endTime: booking.endTime,
      checkoutTime: new Date(),
      checkoutGraceMinutes: booking.lot.checkoutGraceMinutes,
      hourlyRatePaise: rateRule.hourlyRatePaise,
      overstayMultiplier: booking.lot.overstayMultiplier,
    });
    if (overstay.overstayAmountPaise <= 0) {
      throw new ConflictError('No overstay dues currently owed');
    }
    amountPaise = overstay.overstayAmountPaise;
  }

  const razorpay = getRazorpayClient();
  const provider: PaymentProvider = razorpay ? 'RAZORPAY' : 'MOCK';
  let providerOrderId: string;

  if (razorpay) {
    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: `bk_${booking.id.slice(0, 12)}`,
      notes: { bookingId: booking.id, purpose: input.purpose },
    });
    providerOrderId = order.id;
  } else {
    providerOrderId = `mock_order_${crypto.randomUUID().slice(0, 12)}`;
  }

  const payment = await prisma.payment.create({
    data: {
      bookingId: booking.id,
      provider,
      purpose: input.purpose,
      amountPaise,
      status: 'PENDING',
      providerOrderId,
      idempotencyKey,
    },
  });

  return {
    payment,
    provider,
    razorpayKeyId: isRazorpayConfigured() ? env.RAZORPAY_KEY_ID : null,
    mockMode: provider === 'MOCK',
  };
}

export async function finalizeSucceededPayment(params: {
  paymentId: string;
  providerPaymentId: string;
  actorId?: string;
  newEndTime?: string;
}) {
  const payment = await prisma.payment.findUnique({
    where: { id: params.paymentId },
    include: { booking: { include: { lot: true, slot: true } } },
  });
  if (!payment) throw new NotFoundError('Payment not found');

  // Idempotent: if already processed, return immediately
  if (payment.status === 'SUCCEEDED' || payment.status === 'REFUNDED') {
    return { payment, refundedDueToExpiry: payment.status === 'REFUNDED' };
  }

  const now = new Date();
  const booking = payment.booking;

  // Late payment after hold expired -> auto-refund
  if (
    payment.purpose === 'BOOKING' &&
    (booking.status === 'EXPIRED' ||
      booking.status === 'CANCELLED' ||
      (booking.status === 'PENDING_PAYMENT' &&
        booking.holdExpiresAt &&
        booking.holdExpiresAt <= now))
  ) {
    const refunded = await prisma.$transaction(async (tx) => {
      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: 'REFUNDED',
          providerPaymentId: params.providerPaymentId,
        },
      });
      await tx.refund.create({
        data: {
          paymentId: payment.id,
          amountPaise: payment.amountPaise,
          reason: 'Payment completed after 5-minute hold expired',
          status: 'SUCCEEDED',
          providerRefundId: `rfnd_late_${payment.id.slice(0, 8)}`,
        },
      });
      if (booking.status === 'PENDING_PAYMENT') {
        await transitionBookingState(tx, {
          bookingId: booking.id,
          toStatus: 'EXPIRED',
          changedById: params.actorId ?? null,
          reason: 'Hold expired before payment completed',
        });
      }
      return updatedPayment;
    });

    if (booking.driverId) {
      await createNotification({
        userId: booking.driverId,
        type: 'REFUND_ISSUED',
        title: 'Hold expired — payment refunded',
        message: `Your payment hold for slot ${booking.slot.code} expired. A full refund of ₹${(payment.amountPaise / 100).toFixed(2)} has been issued.`,
        metadata: { bookingId: booking.id, paymentId: payment.id },
      });
    }

    return { payment: refunded, refundedDueToExpiry: true };
  }

  const updated = await prisma.$transaction(async (tx) => {
    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: 'SUCCEEDED',
        providerPaymentId: params.providerPaymentId,
      },
    });

    if (payment.purpose === 'BOOKING') {
      await transitionBookingState(tx, {
        bookingId: booking.id,
        toStatus: 'RESERVED',
        changedById: params.actorId ?? booking.driverId ?? null,
        reason: 'Payment succeeded',
        extraData: { holdExpiresAt: null },
      });
    } else if (payment.purpose === 'EXTENSION' && params.newEndTime) {
      await tx.booking.update({
        where: { id: booking.id },
        data: {
          endTime: new Date(params.newEndTime),
          baseAmountPaise: booking.baseAmountPaise + payment.amountPaise,
        },
      });
    } else if (payment.purpose === 'OVERSTAY') {
      await tx.booking.update({
        where: { id: booking.id },
        data: {
          overstayAmountPaise: booking.overstayAmountPaise + payment.amountPaise,
        },
      });
    }

    return updatedPayment;
  });

  if (booking.driverId && payment.purpose === 'BOOKING') {
    await createNotification({
      userId: booking.driverId,
      type: 'BOOKING_CONFIRMED',
      title: 'Booking confirmed',
      message: `Your booking at ${booking.lot.name} (Slot ${booking.slot.code}) is confirmed.`,
      metadata: { bookingId: booking.id },
    });
  }

  emitLotUpdate(booking.lotId, 'slot:updated', { slotId: booking.slotId });
  return { payment: updated, refundedDueToExpiry: false };
}

export async function verifyClientPayment(
  driverId: string,
  input: VerifyPaymentInput & { newEndTime?: string },
) {
  const payment = await prisma.payment.findUnique({
    where: { id: input.paymentId },
    include: { booking: true },
  });
  if (!payment) throw new NotFoundError('Payment not found');
  if (payment.booking.driverId !== driverId) {
    throw new ForbiddenError('You do not own this payment');
  }

  if (payment.provider === 'RAZORPAY') {
    const expectedSig = crypto
      .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
      .update(`${input.razorpayOrderId}|${input.razorpayPaymentId}`)
      .digest('hex');

    if (expectedSig !== input.razorpaySignature) {
      throw new UnauthorizedError('Invalid Razorpay payment signature');
    }
  }

  return finalizeSucceededPayment({
    paymentId: payment.id,
    providerPaymentId: input.razorpayPaymentId,
    actorId: driverId,
    newEndTime: input.newEndTime,
  });
}

export async function handleRazorpayWebhook(rawBody: string, signature: string | undefined) {
  if (env.RAZORPAY_WEBHOOK_SECRET) {
    if (!signature) throw new UnauthorizedError('Missing Razorpay webhook signature');
    const expected = crypto
      .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET)
      .update(rawBody)
      .digest('hex');
    if (expected !== signature) {
      throw new UnauthorizedError('Invalid Razorpay webhook signature');
    }
  }

  const payload = JSON.parse(rawBody) as {
    event?: string;
    payload?: {
      payment?: {
        entity?: {
          id?: string;
          order_id?: string;
        };
      };
    };
  };

  if (payload.event !== 'payment.captured') {
    return { ignored: true, event: payload.event ?? 'unknown' };
  }

  const orderId = payload.payload?.payment?.entity?.order_id;
  const providerPaymentId = payload.payload?.payment?.entity?.id;
  if (!orderId || !providerPaymentId) {
    return { ignored: true, reason: 'missing order_id or payment id' };
  }

  const payment = await prisma.payment.findUnique({ where: { providerOrderId: orderId } });
  if (!payment) {
    return { ignored: true, reason: 'order not found' };
  }

  const result = await finalizeSucceededPayment({
    paymentId: payment.id,
    providerPaymentId,
  });

  return { processed: true, ...result };
}

export async function getReceipt(user: { sub: string; role: Role }, paymentId: string) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      refunds: true,
      booking: {
        include: {
          lot: true,
          slot: { include: { floor: true } },
          vehicle: true,
        },
      },
    },
  });
  if (!payment) throw new NotFoundError('Payment not found');

  if (user.role === 'DRIVER' && payment.booking.driverId !== user.sub) {
    throw new ForbiddenError('You do not own this receipt');
  }
  if (user.role === 'ADMIN' && payment.booking.lot.ownerId !== user.sub) {
    throw new ForbiddenError('You do not own this lot');
  }

  return payment;
}
