import { describe, expect, it } from 'vitest';
import { BOOKING_STATUSES, type BookingStatus } from '@smart-parking/shared';
import { ALLOWED_TRANSITIONS, isTransitionAllowed } from '../src/modules/bookings/stateMachine.js';

describe('booking state machine transitions', () => {
  const expectedAllowed: Array<[BookingStatus, BookingStatus]> = [
    ['PENDING_PAYMENT', 'RESERVED'],
    ['PENDING_PAYMENT', 'EXPIRED'],
    ['PENDING_PAYMENT', 'CANCELLED'],
    ['RESERVED', 'CHECKED_IN'],
    ['RESERVED', 'CANCELLED'],
    ['RESERVED', 'EXPIRED'],
    ['CHECKED_IN', 'OVERSTAYED'],
    ['CHECKED_IN', 'COMPLETED'],
    ['OVERSTAYED', 'COMPLETED'],
  ];

  it('allows every valid transition', () => {
    for (const [from, to] of expectedAllowed) {
      expect(isTransitionAllowed(from, to)).toBe(true);
    }
  });

  it('rejects all invalid and terminal transitions', () => {
    const allowedSet = new Set(expectedAllowed.map(([f, t]) => `${f}->${t}`));
    for (const from of BOOKING_STATUSES) {
      for (const to of BOOKING_STATUSES) {
        const key = `${from}->${to}`;
        expect(isTransitionAllowed(from, to)).toBe(allowedSet.has(key));
      }
    }
    expect(ALLOWED_TRANSITIONS.COMPLETED).toEqual([]);
    expect(ALLOWED_TRANSITIONS.CANCELLED).toEqual([]);
    expect(ALLOWED_TRANSITIONS.EXPIRED).toEqual([]);
  });
});
