import path from 'node:path';
import dotenv from 'dotenv';
import argon2 from 'argon2';
import { PrismaClient, Role, VehicleType } from '@prisma/client';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const prisma = new PrismaClient();

function buildBaySlots(prefix: string, count: number) {
  const types: VehicleType[] = [
    VehicleType.FOUR_WHEELER,
    VehicleType.FOUR_WHEELER,
    VehicleType.FOUR_WHEELER,
    VehicleType.TWO_WHEELER,
    VehicleType.TWO_WHEELER,
    VehicleType.EV,
    VehicleType.FOUR_WHEELER,
    VehicleType.HEAVY,
  ];
  return Array.from({ length: count }, (_, idx) => ({
    code: `${prefix}-${String(idx + 1).padStart(2, '0')}`,
    vehicleType: types[idx % types.length]!,
  }));
}

async function main() {
  const adminPasswordHash = await argon2.hash('Admin@1234');
  const attendantPasswordHash = await argon2.hash('Attendant@1234');
  const driverPasswordHash = await argon2.hash('Driver@1234');

  const admin = await prisma.user.upsert({
    where: { email: 'admin@smartpark.in' },
    update: {},
    create: {
      email: 'admin@smartpark.in',
      passwordHash: adminPasswordHash,
      name: 'Rajesh Verma',
      phone: '9876543210',
      role: Role.ADMIN,
    },
  });

  const attendant = await prisma.user.upsert({
    where: { email: 'attendant@smartpark.in' },
    update: {},
    create: {
      email: 'attendant@smartpark.in',
      passwordHash: attendantPasswordHash,
      name: 'Suresh Nair',
      phone: '9876543211',
      role: Role.ATTENDANT,
    },
  });

  const driver = await prisma.user.upsert({
    where: { email: 'driver@smartpark.in' },
    update: {},
    create: {
      email: 'driver@smartpark.in',
      passwordHash: driverPasswordHash,
      name: 'Aarav Sharma',
      phone: '9876543212',
      role: Role.DRIVER,
    },
  });

  await prisma.vehicle.upsert({
    where: {
      userId_plateNumber: { userId: driver.id, plateNumber: 'KA01AB1234' },
    },
    update: {},
    create: {
      userId: driver.id,
      plateNumber: 'KA01AB1234',
      type: VehicleType.FOUR_WHEELER,
      label: 'City Hatchback',
    },
  });

  await prisma.vehicle.upsert({
    where: {
      userId_plateNumber: { userId: driver.id, plateNumber: 'KA05EV9999' },
    },
    update: {},
    create: {
      userId: driver.id,
      plateNumber: 'KA05EV9999',
      type: VehicleType.EV,
      label: 'EV Scooter',
    },
  });

  const lotsToSeed = [
    {
      name: 'MG Road Central Plaza',
      area: 'MG Road',
      address: '42 MG Road, Bengaluru, Karnataka 560001',
      twoWheeler: 2000,
      fourWheeler: 5000,
      ev: 4000,
      heavy: 10000,
      floors: [
        { name: 'Ground Deck', levelOrder: 0, prefix: 'G', count: 16 },
        { name: 'Basement 1', levelOrder: 1, prefix: 'B1', count: 12 },
      ],
    },
    {
      name: 'Indiranagar 100ft Hub',
      area: 'Indiranagar',
      address: '100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru 560038',
      twoWheeler: 2500,
      fourWheeler: 6000,
      ev: 4500,
      heavy: 12000,
      floors: [
        { name: 'Deck A', levelOrder: 0, prefix: 'A', count: 16 },
        { name: 'Deck B', levelOrder: 1, prefix: 'B', count: 16 },
      ],
    },
    {
      name: 'Koramangala Tech Park',
      area: 'Koramangala',
      address: '80 Feet Road, 4th Block, Koramangala, Bengaluru 560034',
      twoWheeler: 2000,
      fourWheeler: 5000,
      ev: 3500,
      heavy: 9000,
      floors: [
        { name: 'Level 1', levelOrder: 0, prefix: 'L1', count: 16 },
        { name: 'Level 2', levelOrder: 1, prefix: 'L2', count: 12 },
      ],
    },
    {
      name: 'Whitefield Metro Park & Ride',
      area: 'Whitefield',
      address: 'ITPL Main Road, Near Kadugodi Metro, Whitefield, Bengaluru 560066',
      twoWheeler: 1500,
      fourWheeler: 4000,
      ev: 3000,
      heavy: 8000,
      floors: [
        { name: 'North Bay', levelOrder: 0, prefix: 'N', count: 16 },
        { name: 'South Bay', levelOrder: 1, prefix: 'S', count: 16 },
      ],
    },
    {
      name: 'Kempegowda Terminal Lot',
      area: 'Majestic',
      address: 'Tank Bund Road, Majestic Bus & Rail Hub, Bengaluru 560009',
      twoWheeler: 2000,
      fourWheeler: 4500,
      ev: 4000,
      heavy: 11000,
      floors: [
        { name: 'Upper Deck', levelOrder: 0, prefix: 'U', count: 16 },
        { name: 'Lower Deck', levelOrder: 1, prefix: 'D', count: 16 },
      ],
    },
  ];

  for (const cfg of lotsToSeed) {
    const existingLot = await prisma.lot.findFirst({
      where: { ownerId: admin.id, name: cfg.name },
    });

    if (!existingLot) {
      const lot = await prisma.lot.create({
        data: {
          ownerId: admin.id,
          name: cfg.name,
          area: cfg.area,
          address: cfg.address,
          attendants: {
            create: { attendantId: attendant.id },
          },
          rateRules: {
            create: [
              {
                vehicleType: VehicleType.TWO_WHEELER,
                hourlyRatePaise: cfg.twoWheeler,
                dailyCapPaise: cfg.twoWheeler * 6,
              },
              {
                vehicleType: VehicleType.FOUR_WHEELER,
                hourlyRatePaise: cfg.fourWheeler,
                dailyCapPaise: cfg.fourWheeler * 6,
              },
              {
                vehicleType: VehicleType.EV,
                hourlyRatePaise: cfg.ev,
                dailyCapPaise: cfg.ev * 6,
              },
              {
                vehicleType: VehicleType.HEAVY,
                hourlyRatePaise: cfg.heavy,
                dailyCapPaise: cfg.heavy * 6,
              },
            ],
          },
          floors: {
            create: cfg.floors.map((f) => ({
              name: f.name,
              levelOrder: f.levelOrder,
              slots: {
                create: buildBaySlots(f.prefix, f.count),
              },
            })),
          },
        },
      });
      console.log(`Seeded lot: ${lot.name} (${lot.id})`);
    }
  }

  console.log('Seed completed (5 lots):');
  console.log('  Admin:     admin@smartpark.in / Admin@1234');
  console.log('  Attendant: attendant@smartpark.in / Attendant@1234');
  console.log('  Driver:    driver@smartpark.in / Driver@1234');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
