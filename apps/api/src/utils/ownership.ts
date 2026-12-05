import type { Role } from '@smart-parking/shared';
import { prisma } from '../db/prisma.js';
import { ForbiddenError, NotFoundError } from './errors.js';

export async function assertLotOwner(lotId: string, ownerId: string) {
  const lot = await prisma.lot.findUnique({ where: { id: lotId } });
  if (!lot) throw new NotFoundError('Parking lot not found');
  if (lot.ownerId !== ownerId) {
    throw new ForbiddenError('You do not own this parking lot');
  }
  return lot;
}

export async function assertLotAccess(lotId: string, userId: string, role: Role) {
  const lot = await prisma.lot.findUnique({ where: { id: lotId } });
  if (!lot) throw new NotFoundError('Parking lot not found');

  if (role === 'ADMIN') {
    if (lot.ownerId !== userId) {
      throw new ForbiddenError('You do not own this parking lot');
    }
    return lot;
  }

  if (role === 'ATTENDANT') {
    const assignment = await prisma.lotAttendant.findUnique({
      where: { lotId_attendantId: { lotId, attendantId: userId } },
    });
    if (!assignment) {
      throw new ForbiddenError('You are not assigned to this parking lot');
    }
    return lot;
  }

  throw new ForbiddenError('Insufficient permissions for lot access');
}
