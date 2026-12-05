import type { CreateVehicleInput, PaginationQuery, UpdateVehicleInput } from '@smart-parking/shared';
import { prisma } from '../../db/prisma.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';

export async function listMyVehicles(userId: string, pagination: PaginationQuery) {
  const skip = (pagination.page - 1) * pagination.limit;
  const [items, total] = await Promise.all([
    prisma.vehicle.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      skip,
      take: pagination.limit,
    }),
    prisma.vehicle.count({ where: { userId } }),
  ]);
  return {
    items,
    meta: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / pagination.limit)),
    },
  };
}

export async function createVehicle(userId: string, input: CreateVehicleInput) {
  const existing = await prisma.vehicle.findUnique({
    where: { userId_plateNumber: { userId, plateNumber: input.plateNumber } },
  });
  if (existing) {
    throw new ConflictError('You have already registered this plate number');
  }

  return prisma.vehicle.create({
    data: {
      userId,
      plateNumber: input.plateNumber,
      type: input.type,
      label: input.label ?? null,
    },
  });
}

export async function updateVehicle(userId: string, vehicleId: string, input: UpdateVehicleInput) {
  const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
  if (!vehicle) throw new NotFoundError('Vehicle not found');
  if (vehicle.userId !== userId) throw new ForbiddenError('You do not own this vehicle');

  if (input.plateNumber && input.plateNumber !== vehicle.plateNumber) {
    const dup = await prisma.vehicle.findUnique({
      where: { userId_plateNumber: { userId, plateNumber: input.plateNumber } },
    });
    if (dup) throw new ConflictError('Plate number already exists in your vehicles');
  }

  return prisma.vehicle.update({
    where: { id: vehicleId },
    data: {
      ...(input.plateNumber !== undefined ? { plateNumber: input.plateNumber } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.label !== undefined ? { label: input.label } : {}),
    },
  });
}

export async function deleteVehicle(userId: string, vehicleId: string) {
  const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
  if (!vehicle) throw new NotFoundError('Vehicle not found');
  if (vehicle.userId !== userId) throw new ForbiddenError('You do not own this vehicle');

  await prisma.vehicle.delete({ where: { id: vehicleId } });
  return { deleted: true };
}
