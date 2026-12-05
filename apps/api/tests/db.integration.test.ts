import net from 'node:net';
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/smart_parking';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-minimum-32-chars-long';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-minimum-32-chars-long';
process.env.QR_SIGNING_SECRET = 'test-qr-signing-secret-min-32-chars';

async function isPostgresReachable(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port: 5432 });
    socket.setTimeout(500);
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

const pgUp = await isPostgresReachable();

describe.runIf(pgUp)('PostgreSQL integration: concurrency, webhooks, QR reuse', () => {
  let app: Express;
  let driverToken = '';
  let attendantToken = '';
  let lotId = '';
  let slotId = '';
  let vehicleId = '';

  beforeAll(async () => {
    const { createApp } = await import('../src/app.js');
    const { prisma } = await import('../src/db/prisma.js');
    app = createApp();

    const driverLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'driver@smartpark.in',
      password: 'Driver@1234',
    });
    driverToken = driverLogin.body.data.accessToken;

    const attendantLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'attendant@smartpark.in',
      password: 'Attendant@1234',
    });
    attendantToken = attendantLogin.body.data.accessToken;

    const lot = await prisma.lot.findFirst({
      include: { floors: { include: { slots: true } } },
    });
    lotId = lot!.id;
    slotId = lot!.floors[0]!.slots.find((s) => s.vehicleType === 'FOUR_WHEELER')!.id;

    const vehicle = await prisma.vehicle.findFirst({
      where: { type: 'FOUR_WHEELER' },
    });
    vehicleId = vehicle!.id;

    // Clean up any leftover active bookings from interrupted test runs
    await prisma.booking.deleteMany({
      where: { slotId, status: { in: ['PENDING_PAYMENT', 'RESERVED', 'CHECKED_IN', 'OVERSTAYED'] } },
    });
  });

  afterAll(async () => {
    const { prisma } = await import('../src/db/prisma.js');
    await prisma.$disconnect();
  });

  it('prevents overlapping concurrent bookings via PostgreSQL exclusion constraint', async () => {
    const startTime = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const endTime = new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString();

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${driverToken}`)
        .send({ lotId, slotId, vehicleId, startTime, endTime }),
      request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${driverToken}`)
        .send({ lotId, slotId, vehicleId, startTime, endTime }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const createdId = r1.status === 201 ? r1.body.data.id : r2.body.data.id;
    await request(app)
      .post(`/api/v1/bookings/${createdId}/cancel`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ reason: 'Test cleanup' });
  });

  it('handles duplicate Razorpay webhooks idempotently and rejects QR reuse', async () => {
    const startTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();
    const endTime = new Date(Date.now() + 62 * 60 * 1000).toISOString();

    const bookingRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ lotId, slotId, vehicleId, startTime, endTime });
    expect(bookingRes.status).toBe(201);
    const bookingId = bookingRes.body.data.id as string;

    const orderRes = await request(app)
      .post('/api/v1/payments/orders')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ bookingId, purpose: 'BOOKING', idempotencyKey: `idem_${crypto.randomUUID()}` });
    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.data.payment.providerOrderId as string;

    const webhookBody = {
      event: 'payment.captured',
      payload: { payment: { entity: { id: `pay_${Date.now()}`, order_id: orderId } } },
    };

    const w1 = await request(app).post('/api/v1/payments/webhooks/razorpay').send(webhookBody);
    const w2 = await request(app).post('/api/v1/payments/webhooks/razorpay').send(webhookBody);
    expect(w1.status).toBe(200);
    expect(w2.status).toBe(200);

    const detailRes = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${driverToken}`);
    const qrToken = detailRes.body.data.qrToken as string;

    // Entry once -> 200, twice -> 409
    const entry1 = await request(app)
      .post('/api/v1/gate/scan-entry')
      .set('Authorization', `Bearer ${attendantToken}`)
      .send({ lotId, qrToken });
    const entry2 = await request(app)
      .post('/api/v1/gate/scan-entry')
      .set('Authorization', `Bearer ${attendantToken}`)
      .send({ lotId, qrToken });
    expect(entry1.status).toBe(200);
    expect(entry2.status).toBe(409);

    // Exit once -> 200, twice -> 409
    const exit1 = await request(app)
      .post('/api/v1/gate/scan-exit')
      .set('Authorization', `Bearer ${attendantToken}`)
      .send({ lotId, qrToken });
    const exit2 = await request(app)
      .post('/api/v1/gate/scan-exit')
      .set('Authorization', `Bearer ${attendantToken}`)
      .send({ lotId, qrToken });
    expect(exit1.status).toBe(200);
    expect(exit2.status).toBe(409);
  });
});
