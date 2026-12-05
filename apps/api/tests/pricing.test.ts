import { describe, expect, it } from 'vitest';
import {
  calculateOverstayPaise,
  calculateParkingFeePaise,
  calculateRefundPaise,
} from '../src/modules/bookings/pricing.js';

describe('pricing calculations (integer paise)', () => {
  it('bills per started hour and applies daily cap', () => {
    const start = new Date('2026-12-05T10:00:00.000Z');

    // 61 minutes -> 2 started hours @ ₹50/hr = ₹100 (10000 paise)
    const twoHours = calculateParkingFeePaise({
      startTime: start,
      endTime: new Date('2026-12-05T11:01:00.000Z'),
      hourlyRatePaise: 5000,
      dailyCapPaise: 30000,
    });
    expect(twoHours.billableHours).toBe(2);
    expect(twoHours.amountPaise).toBe(10000);

    // 10 hours @ ₹50/hr = ₹500, capped at ₹300 (30000 paise)
    const capped = calculateParkingFeePaise({
      startTime: start,
      endTime: new Date('2026-12-05T20:00:00.000Z'),
      hourlyRatePaise: 5000,
      dailyCapPaise: 30000,
    });
    expect(capped.amountPaise).toBe(30000);

    // 26 hours = 1 full day (30000) + 2 hours (10000) = 40000 paise
    const multiDay = calculateParkingFeePaise({
      startTime: start,
      endTime: new Date('2026-12-06T12:00:00.000Z'),
      hourlyRatePaise: 5000,
      dailyCapPaise: 30000,
    });
    expect(multiDay.amountPaise).toBe(40000);
  });

  it('computes 100% refund >= 60 mins before start and 50% otherwise', () => {
    const start = new Date('2026-12-05T12:00:00.000Z');

    const full = calculateRefundPaise({
      paidAmountPaise: 10000,
      startTime: start,
      cancelTime: new Date('2026-12-05T11:00:00.000Z'),
      freeCancelMinutes: 60,
    });
    expect(full).toEqual({ refundPaise: 10000, refundPercent: 100 });

    const half = calculateRefundPaise({
      paidAmountPaise: 10000,
      startTime: start,
      cancelTime: new Date('2026-12-05T11:30:00.000Z'),
      freeCancelMinutes: 60,
    });
    expect(half).toEqual({ refundPaise: 5000, refundPercent: 50 });
  });

  it('computes overstay with 10-min grace and 1.5x hourly multiplier', () => {
    const end = new Date('2026-12-05T12:00:00.000Z');

    // Within 10-min grace -> 0
    const withinGrace = calculateOverstayPaise({
      endTime: end,
      checkoutTime: new Date('2026-12-05T12:10:00.000Z'),
      checkoutGraceMinutes: 10,
      hourlyRatePaise: 5000,
      overstayMultiplier: 1.5,
    });
    expect(withinGrace.overstayAmountPaise).toBe(0);

    // 11 mins past end (1 min past grace) -> 1 overstay hour * 5000 * 1.5 = 7500 paise
    const overstayed = calculateOverstayPaise({
      endTime: end,
      checkoutTime: new Date('2026-12-05T12:11:00.000Z'),
      checkoutGraceMinutes: 10,
      hourlyRatePaise: 5000,
      overstayMultiplier: 1.5,
    });
    expect(overstayed.overstayHours).toBe(1);
    expect(overstayed.overstayAmountPaise).toBe(7500);
  });
});
