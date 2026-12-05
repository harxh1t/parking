import jwt from 'jsonwebtoken';
import type { Prisma } from '@prisma/client';
import type {
  CancelBookingInput,
  CreateBookingInput,
  ExtendBookingInput,
  ListBookingsQuery,
  QuoteBookingInput,
  Role,
} from '@smart-parking/shared';
import { ACTIVE_BOOKING_STATUSES } from '@smart-parking/shared';
import { prisma } from '../../db/prisma.js';
import { env } from '../../config/env.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
import { calculateParkingFeePaise, calculateRefundPaise } from './pricing.js';
import { transitionBookingState } from './stateMachine.js';
import { emitLotUpdate } from '../../realtime/socket.js';
import { createNotification } from '../notifications/notifications.service.js';
import { offerFreedSlotToWaitlist } from '../waitlist/waitlist.service.js';

function isExclusionConstraintError(err: unknown): boolean {
  if (err instanceof Error) {
    return (
      err.message.includes('23P01') || err.message.includes('bookings_no_overlap_active')
    );
  }
  return false;
}

export function signBookingQrToken(booking: { id: string; lotId: string; qrJti: string }): string {
  // No personal data in QR token
  return jwt.sign(
    { bid: booking.id, lid: booking.lotId, jti: booking.qrJti },
    env.QR_SIGNING_SECRET,
    { expiresIn: '7d' },
  );
}

export async function quoteBooking(driverId: string, input: QuoteBookingInput) {
  const [lot, slot, vehicle] = await Promise.all([
    prisma.lot.findUnique({ where: { id: input.lotId } }),
    prisma.slot.findFirst({ where: { id: input.slotId, floor: { lotId: input.lotId } } }),
    prisma.vehicle.findUnique({ where: { id: input.vehicleId } }),
  ]);

  if (!lot || !lot.isActive) throw new NotFoundError('Parking lot not found');
  if (!slot) throw new NotFoundError('Parking slot not found in this lot');
  if (slot.status === 'BLOCKED') throw new ConflictError('This slot is currently blocked');
  if (!vehicle || vehicle.userId !== driverId) {
    throw new ForbiddenError('Vehicle not found or not owned by you');
  }
  if (vehicle.type !== slot.vehicleType) {
    throw new ValidationError(
      `Vehicle type (${vehicle.type}) does not match slot type (${slot.vehicleType})`,
    );
  }

  const rateRule = await prisma.rateRule.findUnique({
    where: { lotId_vehicleType: { lotId: lot.id, vehicleType: vehicle.type } },
  });
  if (!rateRule) throw new NotFoundError('Pricing rule not configured for this vehicle type');

  const startTime = new Date(input.startTime);
  const endTime = new Date(input.endTime);
  const { billableHours, amountPaise } = calculateParkingFeePaise({
    startTime,
    endTime,
    hourlyRatePaise: rateRule.hourlyRatePaise,
    dailyCapPaise: rateRule.dailyCapPaise,
  });

  return {
    lotId: lot.id,
    slotId: slot.id,
    vehicleType: vehicle.type,
    startTime: startTime.toISOString(),
    endTime: endTime.toISOString(),
    billableHours,
    hourlyRatePaise: rateRule.hourlyRatePaise,
    dailyCapPaise: rateRule.dailyCapPaise,
    amountPaise,
    rules: {
      paymentHoldMinutes: lot.paymentHoldMinutes,
      noShowReleaseMinutes: lot.noShowReleaseMinutes,
      earlyCheckInMinutes: lot.earlyCheckInMinutes,
      freeCancelMinutes: lot.freeCancelMinutes,
      checkoutGraceMinutes: lot.checkoutGraceMinutes,
      overstayMultiplier: lot.overstayMultiplier,
    },
  };
}

export async function createBooking(driverId: string, input: CreateBookingInput) {
  const quote = await quoteBooking(driverId, input);
  const startTime = new Date(input.startTime);
  const endTime = new Date(input.endTime);

  if (endTime <= new Date()) {
    throw new ValidationError('Booking endTime must be in the future');
  }

  const holdExpiresAt = new Date(Date.now() + quote.rules.paymentHoldMinutes * 60 * 1000);

  try {
    const booking = await prisma.$transaction(async (tx) => {
      const created = await tx.booking.create({
        data: {
          lotId: quote.lotId,
          slotId: quote.slotId,
          driverId,
          vehicleId: input.vehicleId,
          vehicleType: quote.vehicleType,
          source: 'ONLINE',
          status: 'PENDING_PAYMENT',
          startTime,
          endTime,
          holdExpiresAt,
          baseAmountPaise: quote.amountPaise,
        },
        include: {
          lot: { select: { name: true, area: true } },
          slot: { select: { code: true } },
          vehicle: { select: { plateNumber: true, type: true } },
        },
      });

      await tx.bookingStateHistory.create({
        data: {
          bookingId: created.id,
          fromStatus: null,
          toStatus: 'PENDING_PAYMENT',
          changedById: driverId,
          reason: 'Booking created with payment hold',
        },
      });

      return created;
    });

    emitLotUpdate(quote.lotId, 'slot:updated', { slotId: quote.slotId });
    return booking;
  } catch (err) {
    if (isExclusionConstraintError(err)) {
      throw new ConflictError('Slot is already booked or held for this time window');
    }
    throw err;
  }
}

export async function listBookings(user: { sub: string; role: Role }, query: ListBookingsQuery) {
  const skip = (query.page - 1) * query.limit;

  const where: Prisma.BookingWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.lotId ? { lotId: query.lotId } : {}),
    ...(user.role === 'DRIVER' ? { driverId: user.sub } : {}),
    ...(user.role === 'ADMIN' ? { lot: { ownerId: user.sub } } : {}),
    ...(user.role === 'ATTENDANT'
      ? { lot: { attendants: { some: { attendantId: user.sub } } } }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.booking.findMany({
      where,
      include: {
        lot: { select: { id: true, name: true, area: true } },
        slot: { select: { id: true, code: true, floor: { select: { name: true } } } },
        vehicle: { select: { id: true, plateNumber: true, type: true } },
        payments: { orderBy: { createdAt: 'desc' } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: query.limit,
    }),
    prisma.booking.count({ where }),
  ]);

  const enriched = items.map((b) => ({
    ...b,
    qrToken: ['RESERVED', 'CHECKED_IN', 'OVERSTAYED'].includes(b.status)
      ? signBookingQrToken(b)
      : null,
  }));

  return {
    items: enriched,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getBookingById(user: { sub: string; role: Role }, bookingId: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      lot: true,
      slot: { include: { floor: true } },
      vehicle: true,
      payments: { include: { refunds: true }, orderBy: { createdAt: 'desc' } },
      stateHistory: { orderBy: { createdAt: 'asc' } },
    },
  });
  if (!booking) throw new NotFoundError('Booking not found');

  if (user.role === 'DRIVER' && booking.driverId !== user.sub) {
    throw new ForbiddenError('You do not own this booking');
  }
  if (user.role === 'ADMIN' && booking.lot.ownerId !== user.sub) {
    throw new ForbiddenError('You do not own this lot');
  }
  if (user.role === 'ATTENDANT') {
    const assigned = await prisma.lotAttendant.findUnique({
      where: { lotId_attendantId: { lotId: booking.lotId, attendantId: user.sub } },
    });
    if (!assigned) throw new ForbiddenError('You are not assigned to this lot');
  }

  return {
    ...booking,
    qrToken: ['RESERVED', 'CHECKED_IN', 'OVERSTAYED'].includes(booking.status)
      ? signBookingQrToken(booking)
      : null,
  };
}

export async function extendBookingQuote(
  driverId: string,
  bookingId: string,
  input: ExtendBookingInput,
) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { lot: true },
  });
  if (!booking) throw new NotFoundError('Booking not found');
  if (booking.driverId !== driverId) throw new ForbiddenError('You do not own this booking');
  if (!['RESERVED', 'CHECKED_IN'].includes(booking.status)) {
    throw new ConflictError('Only RESERVED or CHECKED_IN bookings can be extended');
  }

  const newEndTime = new Date(input.newEndTime);
  if (newEndTime <= booking.endTime) {
    throw new ValidationError('newEndTime must be after current booking endTime');
  }

  // Check if slot is free for the extension window [booking.endTime, newEndTime)
  const conflict = await prisma.booking.findFirst({
    where: {
      id: { not: booking.id },
      slotId: booking.slotId,
      status: { in: [...ACTIVE_BOOKING_STATUSES] },
      startTime: { lt: newEndTime },
      endTime: { gt: booking.endTime },
    },
  });
  if (conflict) {
    throw new ConflictError('Slot is already booked during the requested extension window');
  }

  const rateRule = await prisma.rateRule.findUnique({
    where: { lotId_vehicleType: { lotId: booking.lotId, vehicleType: booking.vehicleType } },
  });
  if (!rateRule) throw new NotFoundError('Rate rule not found');

  const newTotal = calculateParkingFeePaise({
    startTime: booking.startTime,
    endTime: newEndTime,
    hourlyRatePaise: rateRule.hourlyRatePaise,
    dailyCapPaise: rateRule.dailyCapPaise,
  });

  const extraAmountPaise = Math.max(0, newTotal.amountPaise - booking.baseAmountPaise);
  return {
    bookingId: booking.id,
    oldEndTime: booking.endTime.toISOString(),
    newEndTime: newEndTime.toISOString(),
    extraAmountPaise,
    newTotalPaise: Math.max(booking.baseAmountPaise, newTotal.amountPaise),
  };
}

export async function cancelBooking(
  driverId: string,
  bookingId: string,
  input: CancelBookingInput,
) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      lot: true,
      payments: { where: { status: 'SUCCEEDED', purpose: 'BOOKING' } },
    },
  });
  if (!booking) throw new NotFoundError('Booking not found');
  if (booking.driverId !== driverId) throw new ForbiddenError('You do not own this booking');

  if (!['PENDING_PAYMENT', 'RESERVED'].includes(booking.status)) {
    throw new ConflictError('Only PENDING_PAYMENT or RESERVED bookings can be cancelled');
  }

  const now = new Date();
  let refundPaise = 0;
  let refundPercent: 100 | 50 | 0 = 0;

  if (booking.status === 'RESERVED' && booking.payments.length > 0) {
    const totalPaid = booking.payments.reduce((acc, p) => acc + p.amountPaise, 0);
    const calc = calculateRefundPaise({
      paidAmountPaise: totalPaid,
      startTime: booking.startTime,
      cancelTime: now,
      freeCancelMinutes: booking.lot.freeCancelMinutes,
    });
    refundPaise = calc.refundPaise;
    refundPercent = calc.refundPercent;
  }

  const updated = await prisma.$transaction(async (tx) => {
    const transitioned = await transitionBookingState(tx, {
      bookingId: booking.id,
      toStatus: 'CANCELLED',
      changedById: driverId,
      reason: input.reason ?? 'Cancelled by driver',
    });

    if (refundPaise > 0 && booking.payments[0]) {
      await tx.refund.create({
        data: {
          paymentId: booking.payments[0].id,
          amountPaise: refundPaise,
          reason: `Driver cancellation (${refundPercent}% refund)`,
          status: 'SUCCEEDED',
          providerRefundId: `rfnd_cancel_${booking.payments[0].id.slice(0, 8)}`,
        },
      });
      await tx.payment.update({
        where: { id: booking.payments[0].id },
        data: { status: 'REFUNDED' },
      });
    }

    await tx.activityLog.create({
      data: {
        lotId: booking.lotId,
        actorId: driverId,
        action: 'BOOKING_CANCELLED',
        entityType: 'BOOKING',
        entityId: booking.id,
        reason: input.reason ?? 'Cancelled by driver',
        details: { refundPaise, refundPercent },
      },
    });

    return transitioned;
  });

  if (refundPaise > 0) {
    await createNotification({
      userId: driverId,
      type: 'REFUND_ISSUED',
      title: 'Refund issued',
      message: `Your booking was cancelled. A ${refundPercent}% refund of ₹${(refundPaise / 100).toFixed(2)} has been processed.`,
      metadata: { bookingId: booking.id, refundPaise },
    });
  }

  emitLotUpdate(booking.lotId, 'slot:updated', { slotId: booking.slotId });
  await offerFreedSlotToWaitlist(booking.lotId, booking.slotId);

  return { booking: updated, refundPaise, refundPercent };
}
