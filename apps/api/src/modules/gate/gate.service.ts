import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type {
  CashPaymentInput,
  ManualOverrideInput,
  Role,
  ScanQrInput,
  WalkInInput,
} from '@smart-parking/shared';
import { ACTIVE_BOOKING_STATUSES } from '@smart-parking/shared';
import { prisma } from '../../db/prisma.js';
import { env } from '../../config/env.js';
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../utils/errors.js';
import { assertLotAccess } from '../../utils/ownership.js';
import { calculateOverstayPaise, calculateParkingFeePaise } from '../bookings/pricing.js';
import { transitionBookingState } from '../bookings/stateMachine.js';
import { emitLotUpdate } from '../../realtime/socket.js';
import { offerFreedSlotToWaitlist } from '../waitlist/waitlist.service.js';

interface QrPayload {
  bid: string;
  lid: string;
  jti: string;
}

function verifyQrToken(token: string, expectedLotId: string): QrPayload {
  try {
    const decoded = jwt.verify(token, env.QR_SIGNING_SECRET) as QrPayload;
    if (!decoded.bid || !decoded.lid || !decoded.jti) {
      throw new UnauthorizedError('Malformed QR token');
    }
    if (decoded.lid !== expectedLotId) {
      throw new ConflictError('QR pass belongs to a different parking lot');
    }
    return decoded;
  } catch (err) {
    if (err instanceof ConflictError || err instanceof UnauthorizedError) throw err;
    throw new UnauthorizedError('Invalid or expired QR pass');
  }
}

export async function scanEntry(user: { sub: string; role: Role }, input: ScanQrInput) {
  await assertLotAccess(input.lotId, user.sub, user.role);
  const payload = verifyQrToken(input.qrToken, input.lotId);

  const booking = await prisma.booking.findUnique({
    where: { id: payload.bid },
    include: { lot: true, slot: true, vehicle: true },
  });
  if (!booking || booking.qrJti !== payload.jti) {
    throw new NotFoundError('Booking not found for this QR pass');
  }
  if (booking.entryUsedAt) {
    throw new ConflictError('Entry QR pass has already been used');
  }
  if (booking.status !== 'RESERVED') {
    throw new ConflictError(`Cannot check in booking in status ${booking.status}`);
  }

  const now = new Date();
  const earliestEntry = new Date(
    booking.startTime.getTime() - booking.lot.earlyCheckInMinutes * 60 * 1000,
  );
  if (now < earliestEntry) {
    throw new ConflictError(
      `Too early for check-in. Early check-in opens ${booking.lot.earlyCheckInMinutes} minutes before start.`,
    );
  }

  // Ensure slot is not physically occupied by another vehicle right now
  const occupant = await prisma.booking.findFirst({
    where: {
      slotId: booking.slotId,
      id: { not: booking.id },
      status: { in: ['CHECKED_IN', 'OVERSTAYED'] },
    },
  });
  if (occupant) {
    throw new ConflictError('Slot is currently physically occupied by another vehicle');
  }

  const updated = await prisma.$transaction(async (tx) => {
    return transitionBookingState(tx, {
      bookingId: booking.id,
      toStatus: 'CHECKED_IN',
      changedById: user.sub,
      reason: 'QR entry scan',
      extraData: {
        checkedInAt: now,
        entryUsedAt: now,
      },
    });
  });

  emitLotUpdate(booking.lotId, 'slot:updated', { slotId: booking.slotId });
  return { booking: updated, slotCode: booking.slot.code };
}

export async function scanExit(user: { sub: string; role: Role }, input: ScanQrInput) {
  await assertLotAccess(input.lotId, user.sub, user.role);
  const payload = verifyQrToken(input.qrToken, input.lotId);

  const booking = await prisma.booking.findUnique({
    where: { id: payload.bid },
    include: {
      lot: true,
      slot: true,
      payments: { where: { status: 'SUCCEEDED' } },
    },
  });
  if (!booking || booking.qrJti !== payload.jti) {
    throw new NotFoundError('Booking not found for this QR pass');
  }
  if (booking.exitUsedAt) {
    throw new ConflictError('Exit QR pass has already been used');
  }
  if (!['CHECKED_IN', 'OVERSTAYED'].includes(booking.status)) {
    throw new ConflictError(`Cannot check out booking in status ${booking.status}`);
  }

  const now = new Date();
  const rateRule = await prisma.rateRule.findUnique({
    where: { lotId_vehicleType: { lotId: booking.lotId, vehicleType: booking.vehicleType } },
  });
  if (!rateRule) throw new NotFoundError('Rate rule not found');

  const overstay = calculateOverstayPaise({
    endTime: booking.endTime,
    checkoutTime: now,
    checkoutGraceMinutes: booking.lot.checkoutGraceMinutes,
    hourlyRatePaise: rateRule.hourlyRatePaise,
    overstayMultiplier: booking.lot.overstayMultiplier,
  });

  const paidOverstay = booking.payments
    .filter((p) => p.purpose === 'OVERSTAY')
    .reduce((acc, p) => acc + p.amountPaise, 0);

  const overstayDuePaise = Math.max(0, overstay.overstayAmountPaise - paidOverstay);

  if (overstayDuePaise > 0) {
    if (booking.status === 'CHECKED_IN') {
      await prisma.$transaction(async (tx) => {
        await transitionBookingState(tx, {
          bookingId: booking.id,
          toStatus: 'OVERSTAYED',
          changedById: user.sub,
          reason: `Overstay detected (${overstay.overstayMinutes} mins)`,
          extraData: { overstayAmountPaise: overstay.overstayAmountPaise },
        });
      });
    }
    throw new ConflictError(
      `Overstay dues of ₹${(overstayDuePaise / 100).toFixed(2)} must be paid or overridden before checkout`,
      { overstayDuePaise, bookingId: booking.id },
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    return transitionBookingState(tx, {
      bookingId: booking.id,
      toStatus: 'COMPLETED',
      changedById: user.sub,
      reason: 'QR exit scan',
      extraData: {
        checkedOutAt: now,
        exitUsedAt: now,
      },
    });
  });

  emitLotUpdate(booking.lotId, 'slot:updated', { slotId: booking.slotId });
  await offerFreedSlotToWaitlist(booking.lotId, booking.slotId);

  return { booking: updated, slotCode: booking.slot.code, overstayDuePaise: 0 };
}

export async function createWalkIn(user: { sub: string; role: Role }, input: WalkInInput) {
  await assertLotAccess(input.lotId, user.sub, user.role);

  const slot = await prisma.slot.findFirst({
    where: { id: input.slotId, floor: { lotId: input.lotId } },
  });
  if (!slot) throw new NotFoundError('Slot not found in this lot');
  if (slot.status === 'BLOCKED') throw new ConflictError('Slot is blocked');
  if (slot.vehicleType !== input.vehicleType) {
    throw new ValidationError('Vehicle type does not match slot type');
  }

  const rateRule = await prisma.rateRule.findUnique({
    where: { lotId_vehicleType: { lotId: input.lotId, vehicleType: input.vehicleType } },
  });
  if (!rateRule) throw new NotFoundError('Rate rule not configured for this vehicle type');

  const startTime = new Date();
  const endTime = new Date(startTime.getTime() + input.durationHours * 60 * 60 * 1000);

  // Walk-ins must not take a slot that is physically occupied OR has an overlapping booking during their stay
  const conflict = await prisma.booking.findFirst({
    where: {
      slotId: slot.id,
      status: { in: [...ACTIVE_BOOKING_STATUSES] },
      OR: [
        { status: { in: ['CHECKED_IN', 'OVERSTAYED'] } },
        { AND: [{ startTime: { lt: endTime } }, { endTime: { gt: startTime } }] },
      ],
    },
  });
  if (conflict) {
    throw new ConflictError('Slot is occupied or booked during the requested walk-in stay');
  }

  const { amountPaise } = calculateParkingFeePaise({
    startTime,
    endTime,
    hourlyRatePaise: rateRule.hourlyRatePaise,
    dailyCapPaise: rateRule.dailyCapPaise,
  });

  const booking = await prisma.$transaction(async (tx) => {
    const created = await tx.booking.create({
      data: {
        lotId: input.lotId,
        slotId: input.slotId,
        walkInPlate: input.walkInPlate,
        vehicleType: input.vehicleType,
        source: 'WALK_IN',
        status: 'CHECKED_IN',
        startTime,
        endTime,
        checkedInAt: startTime,
        entryUsedAt: startTime,
        baseAmountPaise: amountPaise,
      },
    });

    await tx.bookingStateHistory.create({
      data: {
        bookingId: created.id,
        fromStatus: null,
        toStatus: 'CHECKED_IN',
        changedById: user.sub,
        reason: 'Walk-in check-in',
      },
    });

    if (input.collectCashNow) {
      await tx.payment.create({
        data: {
          bookingId: created.id,
          provider: 'CASH',
          purpose: 'BOOKING',
          amountPaise,
          status: 'SUCCEEDED',
          providerPaymentId: `cash_${crypto.randomUUID().slice(0, 10)}`,
          idempotencyKey: `cash_walkin_${created.id}`,
        },
      });
    }

    return created;
  });

  emitLotUpdate(input.lotId, 'slot:updated', { slotId: input.slotId });
  return booking;
}

export async function recordCashPayment(
  user: { sub: string; role: Role },
  input: CashPaymentInput,
) {
  const booking = await prisma.booking.findUnique({
    where: { id: input.bookingId },
    include: { lot: true },
  });
  if (!booking) throw new NotFoundError('Booking not found');
  await assertLotAccess(booking.lotId, user.sub, user.role);

  const idempotencyKey =
    input.idempotencyKey ?? `cash_${booking.id}_${input.purpose}_${Date.now()}`;
  const existing = await prisma.payment.findUnique({ where: { idempotencyKey } });
  if (existing) return existing;

  let amountPaise = booking.baseAmountPaise;
  if (input.purpose === 'OVERSTAY') {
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
    amountPaise = Math.max(overstay.overstayAmountPaise, booking.overstayAmountPaise);
    if (amountPaise <= 0) throw new ConflictError('No overstay dues to collect');
  }

  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.create({
      data: {
        bookingId: booking.id,
        provider: 'CASH',
        purpose: input.purpose,
        amountPaise,
        status: 'SUCCEEDED',
        providerPaymentId: `cash_${crypto.randomUUID().slice(0, 10)}`,
        idempotencyKey,
      },
    });

    if (input.purpose === 'OVERSTAY') {
      await tx.booking.update({
        where: { id: booking.id },
        data: { overstayAmountPaise: amountPaise },
      });
    }

    await tx.activityLog.create({
      data: {
        lotId: booking.lotId,
        actorId: user.sub,
        action: 'CASH_PAYMENT_RECORDED',
        entityType: 'BOOKING',
        entityId: booking.id,
        details: { purpose: input.purpose, amountPaise },
      },
    });

    return payment;
  });
}

export async function manualOverride(user: { sub: string; role: Role }, input: ManualOverrideInput) {
  const booking = await prisma.booking.findUnique({
    where: { id: input.bookingId },
    include: { lot: true },
  });
  if (!booking) throw new NotFoundError('Booking not found');
  await assertLotAccess(booking.lotId, user.sub, user.role);

  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    let result = booking;

    if (input.action === 'CHECK_IN') {
      result = (await transitionBookingState(tx, {
        bookingId: booking.id,
        toStatus: 'CHECKED_IN',
        changedById: user.sub,
        reason: `Manual override: ${input.reason}`,
        extraData: { checkedInAt: now, entryUsedAt: now },
      })) as typeof booking;
    } else if (input.action === 'CHECK_OUT' || input.action === 'WAIVE_OVERSTAY') {
      result = (await transitionBookingState(tx, {
        bookingId: booking.id,
        toStatus: 'COMPLETED',
        changedById: user.sub,
        reason: `Manual override (${input.action}): ${input.reason}`,
        extraData: { checkedOutAt: now, exitUsedAt: now },
      })) as typeof booking;
    }

    await tx.activityLog.create({
      data: {
        lotId: booking.lotId,
        actorId: user.sub,
        action: `OVERRIDE_${input.action}`,
        entityType: 'BOOKING',
        entityId: booking.id,
        reason: input.reason,
      },
    });

    return result;
  });

  emitLotUpdate(booking.lotId, 'slot:updated', { slotId: booking.slotId });
  if (input.action !== 'CHECK_IN') {
    await offerFreedSlotToWaitlist(booking.lotId, booking.slotId);
  }

  return updated;
}
