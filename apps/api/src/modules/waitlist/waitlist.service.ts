import type { AcceptWaitlistInput, JoinWaitlistInput } from '@smart-parking/shared';
import { ACTIVE_BOOKING_STATUSES } from '@smart-parking/shared';
import { prisma } from '../../db/prisma.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../utils/errors.js';
import { calculateParkingFeePaise } from '../bookings/pricing.js';
import { createNotification } from '../notifications/notifications.service.js';
import { emitLotUpdate } from '../../realtime/socket.js';

export async function joinWaitlist(driverId: string, input: JoinWaitlistInput) {
  const lot = await prisma.lot.findUnique({ where: { id: input.lotId } });
  if (!lot) throw new NotFoundError('Parking lot not found');

  const desiredStart = new Date(input.desiredStart);
  const desiredEnd = new Date(input.desiredEnd);

  const existing = await prisma.waitlistEntry.findFirst({
    where: {
      lotId: input.lotId,
      driverId,
      vehicleType: input.vehicleType,
      status: { in: ['WAITING', 'OFFERED'] },
    },
  });
  if (existing) {
    throw new ConflictError('You are already on the waitlist for this lot and vehicle type');
  }

  return prisma.waitlistEntry.create({
    data: {
      lotId: input.lotId,
      driverId,
      vehicleType: input.vehicleType,
      desiredStart,
      desiredEnd,
      status: 'WAITING',
    },
  });
}

export async function listMyWaitlist(driverId: string) {
  return prisma.waitlistEntry.findMany({
    where: { driverId },
    include: {
      lot: { select: { id: true, name: true, area: true } },
      offeredSlot: { select: { id: true, code: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function cancelWaitlistEntry(driverId: string, entryId: string) {
  const entry = await prisma.waitlistEntry.findUnique({ where: { id: entryId } });
  if (!entry) throw new NotFoundError('Waitlist entry not found');
  if (entry.driverId !== driverId) throw new ForbiddenError('Not your waitlist entry');
  if (!['WAITING', 'OFFERED'].includes(entry.status)) {
    throw new ConflictError('Waitlist entry is no longer active');
  }

  return prisma.waitlistEntry.update({
    where: { id: entryId },
    data: { status: 'CANCELLED' },
  });
}

/**
 * Offers a freed slot to the first eligible WAITING driver whose desired window is free on that slot.
 * Offer lasts 10 minutes.
 */
export async function offerFreedSlotToWaitlist(lotId: string, slotId: string) {
  const slot = await prisma.slot.findUnique({ where: { id: slotId } });
  if (!slot || slot.status !== 'ACTIVE') return null;

  const candidates = await prisma.waitlistEntry.findMany({
    where: {
      lotId,
      vehicleType: slot.vehicleType,
      status: 'WAITING',
      desiredEnd: { gt: new Date() },
    },
    orderBy: { createdAt: 'asc' },
    take: 10,
  });

  for (const candidate of candidates) {
    const overlapping = await prisma.booking.findFirst({
      where: {
        slotId,
        status: { in: [...ACTIVE_BOOKING_STATUSES] },
        startTime: { lt: candidate.desiredEnd },
        endTime: { gt: candidate.desiredStart },
      },
    });
    if (overlapping) continue;

    const offerExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const updated = await prisma.waitlistEntry.update({
      where: { id: candidate.id },
      data: {
        status: 'OFFERED',
        offeredSlotId: slotId,
        offerExpiresAt,
      },
    });

    await createNotification({
      userId: candidate.driverId,
      type: 'WAITLIST_OFFER',
      title: 'Parking slot available!',
      message: `Slot ${slot.code} is now free for your waitlisted window. Accept within 10 minutes.`,
      metadata: { waitlistEntryId: updated.id, slotId, offerExpiresAt: offerExpiresAt.toISOString() },
    });

    return updated;
  }

  return null;
}

export async function expireWaitlistOffersAndAdvance() {
  const now = new Date();
  const expiredOffers = await prisma.waitlistEntry.findMany({
    where: {
      status: 'OFFERED',
      offerExpiresAt: { lte: now },
    },
  });

  for (const offer of expiredOffers) {
    await prisma.waitlistEntry.update({
      where: { id: offer.id },
      data: { status: 'EXPIRED' },
    });
    if (offer.offeredSlotId) {
      await offerFreedSlotToWaitlist(offer.lotId, offer.offeredSlotId);
    }
  }
}

export async function acceptWaitlistOffer(
  driverId: string,
  entryId: string,
  input: AcceptWaitlistInput,
) {
  const entry = await prisma.waitlistEntry.findUnique({
    where: { id: entryId },
    include: { lot: true },
  });
  if (!entry) throw new NotFoundError('Waitlist entry not found');
  if (entry.driverId !== driverId) throw new ForbiddenError('Not your waitlist entry');
  if (entry.status !== 'OFFERED' || !entry.offeredSlotId) {
    throw new ConflictError('No active offer for this waitlist entry');
  }
  if (entry.offerExpiresAt && entry.offerExpiresAt <= new Date()) {
    await prisma.waitlistEntry.update({ where: { id: entryId }, data: { status: 'EXPIRED' } });
    throw new ConflictError('Waitlist offer has expired');
  }

  const vehicle = await prisma.vehicle.findUnique({ where: { id: input.vehicleId } });
  if (!vehicle || vehicle.userId !== driverId) {
    throw new ForbiddenError('Vehicle not found or not owned by you');
  }
  if (vehicle.type !== entry.vehicleType) {
    throw new ValidationError('Selected vehicle type does not match waitlist entry');
  }

  const rateRule = await prisma.rateRule.findUnique({
    where: { lotId_vehicleType: { lotId: entry.lotId, vehicleType: entry.vehicleType } },
  });
  if (!rateRule) throw new NotFoundError('Rate rule not configured for this vehicle type');

  const { amountPaise } = calculateParkingFeePaise({
    startTime: entry.desiredStart,
    endTime: entry.desiredEnd,
    hourlyRatePaise: rateRule.hourlyRatePaise,
    dailyCapPaise: rateRule.dailyCapPaise,
  });

  const holdExpiresAt = new Date(Date.now() + entry.lot.paymentHoldMinutes * 60 * 1000);

  const booking = await prisma.$transaction(async (tx) => {
    await tx.waitlistEntry.update({
      where: { id: entryId },
      data: { status: 'ACCEPTED' },
    });

    const created = await tx.booking.create({
      data: {
        lotId: entry.lotId,
        slotId: entry.offeredSlotId!,
        driverId,
        vehicleId: vehicle.id,
        vehicleType: vehicle.type,
        source: 'ONLINE',
        status: 'PENDING_PAYMENT',
        startTime: entry.desiredStart,
        endTime: entry.desiredEnd,
        holdExpiresAt,
        baseAmountPaise: amountPaise,
      },
    });

    await tx.bookingStateHistory.create({
      data: {
        bookingId: created.id,
        fromStatus: null,
        toStatus: 'PENDING_PAYMENT',
        changedById: driverId,
        reason: 'Created from accepted waitlist offer',
      },
    });

    return created;
  });

  emitLotUpdate(entry.lotId, 'slot:updated', { slotId: entry.offeredSlotId });
  return booking;
}
