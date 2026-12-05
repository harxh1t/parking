export const ROLES = ['DRIVER', 'ATTENDANT', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const VEHICLE_TYPES = ['TWO_WHEELER', 'FOUR_WHEELER', 'EV', 'HEAVY'] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const SLOT_STATUSES = ['ACTIVE', 'BLOCKED'] as const;
export type SlotStatus = (typeof SLOT_STATUSES)[number];

export const LIVE_SLOT_STATES = ['FREE', 'RESERVED', 'OCCUPIED', 'BLOCKED'] as const;
export type LiveSlotState = (typeof LIVE_SLOT_STATES)[number];

export const BOOKING_STATUSES = [
  'PENDING_PAYMENT',
  'RESERVED',
  'CHECKED_IN',
  'OVERSTAYED',
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const ACTIVE_BOOKING_STATUSES: readonly BookingStatus[] = [
  'PENDING_PAYMENT',
  'RESERVED',
  'CHECKED_IN',
  'OVERSTAYED',
];

export const BOOKING_SOURCES = ['ONLINE', 'WALK_IN'] as const;
export type BookingSource = (typeof BOOKING_SOURCES)[number];

export const PAYMENT_PROVIDERS = ['RAZORPAY', 'MOCK', 'CASH'] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const PAYMENT_PURPOSES = ['BOOKING', 'EXTENSION', 'OVERSTAY'] as const;
export type PaymentPurpose = (typeof PAYMENT_PURPOSES)[number];

export const PAYMENT_STATUSES = ['PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const WAITLIST_STATUSES = [
  'WAITING',
  'OFFERED',
  'ACCEPTED',
  'EXPIRED',
  'CANCELLED',
] as const;
export type WaitlistStatus = (typeof WAITLIST_STATUSES)[number];

export const DEFAULT_LOT_RULES = {
  paymentHoldMinutes: 5,
  noShowReleaseMinutes: 15,
  earlyCheckInMinutes: 10,
  freeCancelMinutes: 60,
  checkoutGraceMinutes: 10,
  overstayMultiplier: 1.5,
} as const;
