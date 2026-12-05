import argon2 from 'argon2';
import type { Prisma } from '@prisma/client';
import type {
  BlockSlotInput,
  CreateAttendantInput,
  CreateFloorInput,
  CreateLotInput,
  CreateSlotsInput,
  LiveSlotState,
  LiveSlotsQuery,
  Role,
  SearchLotsQuery,
  UpdateLotInput,
  UpsertRatesInput,
} from '@smart-parking/shared';
import { ACTIVE_BOOKING_STATUSES } from '@smart-parking/shared';
import { prisma } from '../../db/prisma.js';
import { ConflictError, NotFoundError, ValidationError } from '../../utils/errors.js';
import { assertLotAccess, assertLotOwner } from '../../utils/ownership.js';

export async function searchLots(query: SearchLotsQuery, user?: { sub: string; role: Role }) {
  const skip = (query.page - 1) * query.limit;
  const where: Prisma.LotWhereInput = {
    isActive: true,
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { area: { contains: query.search, mode: 'insensitive' } },
          ],
        }
      : {}),
    ...(query.vehicleType
      ? {
          rateRules: { some: { vehicleType: query.vehicleType } },
        }
      : {}),
    ...(query.mineOnly && user?.role === 'ADMIN' ? { ownerId: user.sub } : {}),
    ...(query.mineOnly && user?.role === 'ATTENDANT'
      ? { attendants: { some: { attendantId: user.sub } } }
      : {}),
  };

  const [lots, total] = await Promise.all([
    prisma.lot.findMany({
      where,
      include: {
        rateRules: true,
        floors: {
          include: {
            _count: { select: { slots: true } },
          },
          orderBy: { levelOrder: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: query.limit,
    }),
    prisma.lot.count({ where }),
  ]);

  return {
    items: lots,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getLotById(lotId: string) {
  const lot = await prisma.lot.findUnique({
    where: { id: lotId },
    include: {
      rateRules: true,
      floors: {
        orderBy: { levelOrder: 'asc' },
        include: {
          slots: { orderBy: { code: 'asc' } },
        },
      },
    },
  });
  if (!lot) throw new NotFoundError('Parking lot not found');
  return lot;
}

export async function getLiveSlotMap(lotId: string, query: LiveSlotsQuery) {
  const lot = await prisma.lot.findUnique({
    where: { id: lotId },
    include: {
      floors: {
        orderBy: { levelOrder: 'asc' },
        include: {
          slots: { orderBy: { code: 'asc' } },
        },
      },
    },
  });
  if (!lot) throw new NotFoundError('Parking lot not found');

  const now = new Date();
  const windowStart = query.startTime ? new Date(query.startTime) : now;
  const windowEnd = query.endTime ? new Date(query.endTime) : new Date(now.getTime() + 60 * 60 * 1000);

  if (windowEnd <= windowStart) {
    throw new ValidationError('endTime must be after startTime');
  }

  // Find all active bookings overlapping the requested window, OR currently checked-in/overstayed
  const activeBookings = await prisma.booking.findMany({
    where: {
      lotId,
      status: { in: [...ACTIVE_BOOKING_STATUSES] },
      OR: [
        {
          AND: [{ startTime: { lt: windowEnd } }, { endTime: { gt: windowStart } }],
        },
        {
          status: { in: ['CHECKED_IN', 'OVERSTAYED'] },
        },
      ],
    },
    select: {
      id: true,
      slotId: true,
      status: true,
      startTime: true,
      endTime: true,
      walkInPlate: true,
      vehicle: { select: { plateNumber: true } },
    },
  });

  const bookingBySlot = new Map<string, (typeof activeBookings)[number]>();
  for (const b of activeBookings) {
    const existing = bookingBySlot.get(b.slotId);
    // Physical occupancy takes precedence over future reservation
    if (!existing || b.status === 'CHECKED_IN' || b.status === 'OVERSTAYED') {
      bookingBySlot.set(b.slotId, b);
    }
  }

  const floors = lot.floors.map((floor) => ({
    id: floor.id,
    name: floor.name,
    levelOrder: floor.levelOrder,
    slots: floor.slots.map((slot) => {
      let liveState: LiveSlotState = 'FREE';
      const booking = bookingBySlot.get(slot.id);

      if (slot.status === 'BLOCKED') {
        liveState = 'BLOCKED';
      } else if (booking) {
        if (booking.status === 'CHECKED_IN' || booking.status === 'OVERSTAYED') {
          liveState = 'OCCUPIED';
        } else {
          liveState = 'RESERVED';
        }
      }

      return {
        id: slot.id,
        code: slot.code,
        vehicleType: slot.vehicleType,
        status: slot.status,
        blockReason: slot.blockReason,
        liveState,
        activeBooking: booking
          ? {
              id: booking.id,
              status: booking.status,
              startTime: booking.startTime,
              endTime: booking.endTime,
              plateNumber: booking.vehicle?.plateNumber ?? booking.walkInPlate ?? null,
            }
          : null,
      };
    }),
  }));

  return {
    lotId: lot.id,
    lotName: lot.name,
    windowStart: windowStart.toISOString(),
    windowEnd: windowEnd.toISOString(),
    floors,
  };
}

export async function createLot(ownerId: string, input: CreateLotInput) {
  return prisma.lot.create({
    data: {
      ownerId,
      name: input.name,
      area: input.area,
      address: input.address,
      ...(input.paymentHoldMinutes !== undefined ? { paymentHoldMinutes: input.paymentHoldMinutes } : {}),
      ...(input.noShowReleaseMinutes !== undefined
        ? { noShowReleaseMinutes: input.noShowReleaseMinutes }
        : {}),
      ...(input.earlyCheckInMinutes !== undefined
        ? { earlyCheckInMinutes: input.earlyCheckInMinutes }
        : {}),
      ...(input.freeCancelMinutes !== undefined ? { freeCancelMinutes: input.freeCancelMinutes } : {}),
      ...(input.checkoutGraceMinutes !== undefined
        ? { checkoutGraceMinutes: input.checkoutGraceMinutes }
        : {}),
      ...(input.overstayMultiplier !== undefined ? { overstayMultiplier: input.overstayMultiplier } : {}),
    },
  });
}

export async function updateLot(lotId: string, ownerId: string, input: UpdateLotInput) {
  await assertLotOwner(lotId, ownerId);
  return prisma.lot.update({
    where: { id: lotId },
    data: input,
  });
}

export async function createFloor(lotId: string, ownerId: string, input: CreateFloorInput) {
  await assertLotOwner(lotId, ownerId);
  const existing = await prisma.floor.findUnique({
    where: { lotId_levelOrder: { lotId, levelOrder: input.levelOrder } },
  });
  if (existing) throw new ConflictError('A floor with this level order already exists');

  return prisma.floor.create({
    data: { lotId, name: input.name, levelOrder: input.levelOrder },
  });
}

export async function createSlots(
  lotId: string,
  floorId: string,
  ownerId: string,
  input: CreateSlotsInput,
) {
  await assertLotOwner(lotId, ownerId);
  const floor = await prisma.floor.findFirst({ where: { id: floorId, lotId } });
  if (!floor) throw new NotFoundError('Floor not found in this lot');

  const created = await prisma.$transaction(
    input.slots.map((s) =>
      prisma.slot.create({
        data: { floorId, code: s.code, vehicleType: s.vehicleType },
      }),
    ),
  );
  return created;
}

export async function blockOrUnblockSlot(
  lotId: string,
  slotId: string,
  user: { sub: string; role: Role },
  input: BlockSlotInput,
) {
  await assertLotAccess(lotId, user.sub, user.role);

  const slot = await prisma.slot.findFirst({
    where: { id: slotId, floor: { lotId } },
  });
  if (!slot) throw new NotFoundError('Slot not found in this lot');

  if (input.status === 'BLOCKED' && (!input.blockReason || input.blockReason.trim().length < 3)) {
    throw new ValidationError('A reason (min 3 characters) is required when blocking a slot');
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.slot.update({
      where: { id: slotId },
      data: {
        status: input.status,
        blockReason: input.status === 'BLOCKED' ? input.blockReason!.trim() : null,
      },
    });

    await tx.activityLog.create({
      data: {
        lotId,
        actorId: user.sub,
        action: input.status === 'BLOCKED' ? 'SLOT_BLOCKED' : 'SLOT_UNBLOCKED',
        entityType: 'SLOT',
        entityId: slotId,
        reason: input.blockReason ?? null,
        details: { code: slot.code },
      },
    });

    return updated;
  });
}

export async function upsertRates(lotId: string, ownerId: string, input: UpsertRatesInput) {
  await assertLotOwner(lotId, ownerId);

  return prisma.$transaction(async (tx) => {
    const results = [];
    for (const rate of input.rates) {
      const updated = await tx.rateRule.upsert({
        where: { lotId_vehicleType: { lotId, vehicleType: rate.vehicleType } },
        update: {
          hourlyRatePaise: rate.hourlyRatePaise,
          dailyCapPaise: rate.dailyCapPaise,
        },
        create: {
          lotId,
          vehicleType: rate.vehicleType,
          hourlyRatePaise: rate.hourlyRatePaise,
          dailyCapPaise: rate.dailyCapPaise,
        },
      });
      results.push(updated);
    }

    await tx.activityLog.create({
      data: {
        lotId,
        actorId: ownerId,
        action: 'RATES_UPDATED',
        entityType: 'LOT',
        entityId: lotId,
        details: { rates: input.rates },
      },
    });

    return results;
  });
}

export async function listAttendants(lotId: string, ownerId: string) {
  await assertLotOwner(lotId, ownerId);
  const rows = await prisma.lotAttendant.findMany({
    where: { lotId },
    include: {
      attendant: {
        select: { id: true, name: true, email: true, phone: true, createdAt: true },
      },
    },
  });
  return rows.map((r) => r.attendant);
}

export async function createAndAssignAttendant(
  lotId: string,
  ownerId: string,
  input: CreateAttendantInput,
) {
  await assertLotOwner(lotId, ownerId);

  const existingUser = await prisma.user.findUnique({ where: { email: input.email } });
  if (existingUser) {
    if (existingUser.role !== 'ATTENDANT') {
      throw new ConflictError('A non-attendant user with this email already exists');
    }
    const existingAssignment = await prisma.lotAttendant.findUnique({
      where: { lotId_attendantId: { lotId, attendantId: existingUser.id } },
    });
    if (existingAssignment) {
      throw new ConflictError('Attendant is already assigned to this lot');
    }
    await prisma.lotAttendant.create({
      data: { lotId, attendantId: existingUser.id },
    });
    return {
      id: existingUser.id,
      name: existingUser.name,
      email: existingUser.email,
      phone: existingUser.phone,
    };
  }

  const passwordHash = await argon2.hash(input.password);
  return prisma.$transaction(async (tx) => {
    const attendant = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        phone: input.phone ?? null,
        role: 'ATTENDANT',
      },
    });
    await tx.lotAttendant.create({
      data: { lotId, attendantId: attendant.id },
    });
    return {
      id: attendant.id,
      name: attendant.name,
      email: attendant.email,
      phone: attendant.phone,
    };
  });
}

export async function removeAttendant(lotId: string, attendantId: string, ownerId: string) {
  await assertLotOwner(lotId, ownerId);
  const existing = await prisma.lotAttendant.findUnique({
    where: { lotId_attendantId: { lotId, attendantId } },
  });
  if (!existing) throw new NotFoundError('Attendant assignment not found');

  await prisma.lotAttendant.delete({
    where: { lotId_attendantId: { lotId, attendantId } },
  });
  return { removed: true };
}
