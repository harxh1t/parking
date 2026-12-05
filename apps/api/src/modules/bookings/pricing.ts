export interface FeeCalculationInput {
  startTime: Date;
  endTime: Date;
  hourlyRatePaise: number;
  dailyCapPaise: number;
}

export function calculateParkingFeePaise(input: FeeCalculationInput): {
  billableHours: number;
  amountPaise: number;
} {
  const durationMs = Math.max(0, input.endTime.getTime() - input.startTime.getTime());
  const billableHours = Math.max(1, Math.ceil(durationMs / (60 * 60 * 1000)));

  const fullDays = Math.floor(billableHours / 24);
  const remainderHours = billableHours % 24;

  const remainderFee = Math.min(remainderHours * input.hourlyRatePaise, input.dailyCapPaise);
  const amountPaise = fullDays * input.dailyCapPaise + remainderFee;

  return { billableHours, amountPaise };
}

export function calculateRefundPaise(input: {
  paidAmountPaise: number;
  startTime: Date;
  cancelTime: Date;
  freeCancelMinutes: number;
}): { refundPaise: number; refundPercent: 100 | 50 } {
  const msBeforeStart = input.startTime.getTime() - input.cancelTime.getTime();
  const freeCancelMs = input.freeCancelMinutes * 60 * 1000;

  if (msBeforeStart >= freeCancelMs) {
    return { refundPaise: input.paidAmountPaise, refundPercent: 100 };
  }
  return { refundPaise: Math.floor(input.paidAmountPaise * 0.5), refundPercent: 50 };
}

export function calculateOverstayPaise(input: {
  endTime: Date;
  checkoutTime: Date;
  checkoutGraceMinutes: number;
  hourlyRatePaise: number;
  overstayMultiplier: number;
}): { overstayMinutes: number; overstayHours: number; overstayAmountPaise: number } {
  const graceEndMs = input.endTime.getTime() + input.checkoutGraceMinutes * 60 * 1000;
  const checkoutMs = input.checkoutTime.getTime();

  if (checkoutMs <= graceEndMs) {
    return { overstayMinutes: 0, overstayHours: 0, overstayAmountPaise: 0 };
  }

  const overstayMs = checkoutMs - graceEndMs;
  const overstayMinutes = Math.ceil(overstayMs / (60 * 1000));
  const overstayHours = Math.ceil(overstayMs / (60 * 60 * 1000));
  const overstayAmountPaise = Math.round(
    overstayHours * input.hourlyRatePaise * input.overstayMultiplier,
  );

  return { overstayMinutes, overstayHours, overstayAmountPaise };
}
