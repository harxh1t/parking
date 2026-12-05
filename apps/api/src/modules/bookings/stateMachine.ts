import type { Prisma } from '@prisma/client';
import type { BookingStatus } from '@smart-parking/shared';
import { ConflictError, NotFoundError } from '../../utils/errors.js';

export const ALLOWED_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  PENDING_PAYMENT: ['RESERVED', 'EXPIRED', 'CANCELLED'],
  RESERVED: ['CHECKED_IN', 'CANCELLED', 'EXPIRED'],
  CHECKED_IN: ['OVERSTAYED', 'COMPLETED'],
  OVERSTAYED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  EXPIRED: [],
};

export function isTransitionAllowed(from: BookingStatus, to: BookingStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export async function transitionBookingState(
  tx: Prisma.TransactionClient,
  params: {
    bookingId: string;
    toStatus: BookingStatus;
    changedById?: string | null;
    reason?: string | null;
    extraData?: Prisma.BookingUpdateInput;
  },
) {
  const booking = await tx.booking.findUnique({ where: { id: params.bookingId } });
  if (!booking) {
    throw new NotFoundError('Booking not found');
  }

  if (!isTransitionAllowed(booking.status, params.toStatus)) {
    throw new ConflictError(
      `Invalid booking state transition from ${booking.status} to ${params.toStatus}`,
    );
  }

  const updated = await tx.booking.update({
    where: { id: params.bookingId },
    data: {
      status: params.toStatus,
      ...params.extraData,
    },
  });

  await tx.bookingStateHistory.create({
    data: {
      bookingId: params.bookingId,
      fromStatus: booking.status,
      toStatus: params.toStatus,
      changedById: params.changedById ?? null,
      reason: params.reason ?? null,
    },
  });

  return updated;
}
