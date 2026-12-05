import { ACTIVE_BOOKING_STATUSES } from '@smart-parking/shared';
import { prisma } from '../../db/prisma.js';
import { transitionBookingState } from './stateMachine.js';

/**
 * When a vehicle is physically occupying a slot (`CHECKED_IN` or `OVERSTAYED`)
 * and an upcoming `RESERVED` booking is about to start on that same slot,
 * move the upcoming booking to a free compatible slot in the same lot.
 * If none exists, cancel it with a full refund and notify the driver.
 */
export async function resolvePhysicalOccupancyConflicts(slotId: string) {
  const now = new Date();
  const occupiedBooking = await prisma.booking.findFirst({
    where: {
      slotId,
      status: { in: ['CHECKED_IN', 'OVERSTAYED'] },
    },
  });
  if (!occupiedBooking) return;

  // Look for any RESERVED booking on this slot starting within the next 15 minutes (or already started)
  const horizon = new Date(now.getTime() + 15 * 60 * 1000);
  const upcomingBookings = await prisma.booking.findMany({
    where: {
      slotId,
      status: 'RESERVED',
      startTime: { lte: horizon },
    },
    include: {
      payments: { where: { status: 'SUCCEEDED', purpose: 'BOOKING' } },
    },
  });

  for (const upcoming of upcomingBookings) {
    // Find a compatible active slot in the same lot with no overlapping active booking
    const candidateSlots = await prisma.slot.findMany({
      where: {
        floor: { lotId: upcoming.lotId },
        vehicleType: upcoming.vehicleType,
        status: 'ACTIVE',
        id: { not: slotId },
        bookings: {
          none: {
            status: { in: [...ACTIVE_BOOKING_STATUSES] },
            startTime: { lt: upcoming.endTime },
            endTime: { gt: upcoming.startTime },
          },
        },
      },
      take: 1,
    });

    const freeSlot = candidateSlots[0];

    if (freeSlot) {
      await prisma.booking.update({
        where: { id: upcoming.id },
        data: { slotId: freeSlot.id },
      });

      if (upcoming.driverId) {
        await prisma.notification.create({
          data: {
            userId: upcoming.driverId,
            type: 'SLOT_REASSIGNED',
            title: 'Parking slot reassigned',
            message: `Your previous slot was still occupied, so we moved your booking to slot ${freeSlot.code}.`,
            metadata: { bookingId: upcoming.id, newSlotId: freeSlot.id, newSlotCode: freeSlot.code },
          },
        });
      }
    } else {
      await prisma.$transaction(async (tx) => {
        await transitionBookingState(tx, {
          bookingId: upcoming.id,
          toStatus: 'CANCELLED',
          reason: 'Previous occupant overstayed and no compatible slot was available',
        });

        for (const payment of upcoming.payments) {
          await tx.refund.create({
            data: {
              paymentId: payment.id,
              amountPaise: payment.amountPaise,
              reason: 'Full refund due to slot occupancy conflict',
              status: 'SUCCEEDED',
              providerRefundId: `rfnd_conflict_${payment.id.slice(0, 8)}`,
            },
          });
          await tx.payment.update({
            where: { id: payment.id },
            data: { status: 'REFUNDED' },
          });
        }

        if (upcoming.driverId) {
          await tx.notification.create({
            data: {
              userId: upcoming.driverId,
              type: 'BOOKING_CANCELLED_CONFLICT',
              title: 'Booking cancelled with full refund',
              message:
                'Your reserved slot is still occupied and no alternative slot is available. A full refund has been issued.',
              metadata: { bookingId: upcoming.id },
            },
          });
        }
      });
    }
  }
}
