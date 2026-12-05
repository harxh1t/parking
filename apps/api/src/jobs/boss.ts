import PgBoss from 'pg-boss';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { prisma } from '../db/prisma.js';
import { transitionBookingState } from '../modules/bookings/stateMachine.js';
import { resolvePhysicalOccupancyConflicts } from '../modules/bookings/conflictResolver.js';
import { createNotification } from '../modules/notifications/notifications.service.js';
import {
  expireWaitlistOffersAndAdvance,
  offerFreedSlotToWaitlist,
} from '../modules/waitlist/waitlist.service.js';
import { emitLotUpdate } from '../realtime/socket.js';

let boss: PgBoss | null = null;

export async function runSweepJobs(): Promise<void> {
  const now = new Date();

  // 1. Expire PENDING_PAYMENT bookings past holdExpiresAt
  const expiredHolds = await prisma.booking.findMany({
    where: {
      status: 'PENDING_PAYMENT',
      holdExpiresAt: { lte: now },
    },
  });

  for (const b of expiredHolds) {
    await prisma.$transaction(async (tx) => {
      const fresh = await tx.booking.findUnique({ where: { id: b.id } });
      if (fresh?.status !== 'PENDING_PAYMENT') return;
      await transitionBookingState(tx, {
        bookingId: b.id,
        toStatus: 'EXPIRED',
        reason: 'Payment hold expired',
      });
    });
    emitLotUpdate(b.lotId, 'slot:updated', { slotId: b.slotId });
    await offerFreedSlotToWaitlist(b.lotId, b.slotId);
  }

  // 2. Release RESERVED no-shows past startTime + lot.noShowReleaseMinutes (no refund)
  const reservedBookings = await prisma.booking.findMany({
    where: { status: 'RESERVED' },
    include: { lot: true },
  });

  for (const b of reservedBookings) {
    const releaseAt = new Date(b.startTime.getTime() + b.lot.noShowReleaseMinutes * 60 * 1000);
    if (now >= releaseAt) {
      await prisma.$transaction(async (tx) => {
        const fresh = await tx.booking.findUnique({ where: { id: b.id } });
        if (fresh?.status !== 'RESERVED') return;
        await transitionBookingState(tx, {
          bookingId: b.id,
          toStatus: 'EXPIRED',
          reason: `No-show after ${b.lot.noShowReleaseMinutes} minutes (no refund)`,
        });
      });
      if (b.driverId) {
        await createNotification({
          userId: b.driverId,
          type: 'BOOKING_NO_SHOW',
          title: 'Booking released (no-show)',
          message: 'Your booking was released because you did not check in within the grace window.',
          metadata: { bookingId: b.id },
        });
      }
      emitLotUpdate(b.lotId, 'slot:updated', { slotId: b.slotId });
      await offerFreedSlotToWaitlist(b.lotId, b.slotId);
    }
  }

  // 3. Check CHECKED_IN bookings for expiring soon (15m) & overstay past checkoutGraceMinutes
  const checkedInBookings = await prisma.booking.findMany({
    where: { status: 'CHECKED_IN' },
    include: { lot: true },
  });

  for (const b of checkedInBookings) {
    const graceEnd = new Date(b.endTime.getTime() + b.lot.checkoutGraceMinutes * 60 * 1000);
    if (now > graceEnd) {
      await prisma.$transaction(async (tx) => {
        const fresh = await tx.booking.findUnique({ where: { id: b.id } });
        if (fresh?.status !== 'CHECKED_IN') return;
        await transitionBookingState(tx, {
          bookingId: b.id,
          toStatus: 'OVERSTAYED',
          reason: 'Exceeded checkout grace period',
        });
      });
      if (b.driverId) {
        await createNotification({
          userId: b.driverId,
          type: 'OVERSTAY_ALERT',
          title: 'Overstay alert',
          message: `Your parking time has exceeded the grace period. Overstay charges (${b.lot.overstayMultiplier}x hourly rate) now apply.`,
          metadata: { bookingId: b.id },
        });
      }
      emitLotUpdate(b.lotId, 'slot:updated', { slotId: b.slotId });
      await resolvePhysicalOccupancyConflicts(b.slotId);
    } else if (
      b.driverId &&
      b.endTime.getTime() - now.getTime() <= 15 * 60 * 1000 &&
      b.endTime > now
    ) {
      const existingAlert = await prisma.notification.findFirst({
        where: {
          userId: b.driverId,
          type: 'EXPIRING_SOON',
          metadata: { path: ['bookingId'], equals: b.id },
        },
      });
      if (!existingAlert) {
        await createNotification({
          userId: b.driverId,
          type: 'EXPIRING_SOON',
          title: 'Parking session expiring soon',
          message: 'Your parking booking ends within 15 minutes. Extend or exit to avoid overstay fees.',
          metadata: { bookingId: b.id },
        });
      }
    }
  }

  // 4. Expire waitlist offers and advance queue
  await expireWaitlistOffersAndAdvance();
}

export async function startBackgroundJobs(): Promise<void> {
  if (env.NODE_ENV === 'test') return;

  boss = new PgBoss(env.DATABASE_URL);
  boss.on('error', (err) => logger.error({ err }, 'pg-boss error'));

  await boss.start();
  await boss.createQueue('parking-sweep');
  await boss.work('parking-sweep', async () => {
    await runSweepJobs();
  });
  await boss.schedule('parking-sweep', '* * * * *');
  logger.info('pg-boss background scheduler started (every 1 minute)');
}

export async function stopBackgroundJobs(): Promise<void> {
  if (boss) {
    await boss.stop();
    boss = null;
  }
}
