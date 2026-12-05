import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

import type { Express } from 'express';

// Ensure test env vars are present before importing app
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/smart_parking';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-minimum-32-chars-long';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-minimum-32-chars-long';

let app: Express;

beforeAll(async () => {
  const { createApp } = await import('../src/app.js');
  const { authenticate, requireRole } = await import('../src/middleware/auth.js');
  const { sendSuccess } = await import('../src/utils/response.js');

  app = createApp();

  // Mount test-only RBAC route before error handler for middleware verification
  const express = await import('express');
  const testRouter = express.Router();
  testRouter.get('/admin-only', authenticate, requireRole('ADMIN'), (req, res) => {
    sendSuccess(res, { userId: req.user!.sub });
  });
  // Insert before errorHandler
  const stack = (app as unknown as { _router: { stack: unknown[] } })._router.stack;
  const errLayer = stack.pop();
  app.use('/api/v1/test-rbac', testRouter);
  if (errLayer) stack.push(errLayer);
});

describe('API health, validation, and RBAC middleware', () => {
  it('GET /api/v1/health returns ok', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
  });

  it('POST /api/v1/auth/register rejects invalid payload with 400 VALIDATION_ERROR', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'not-an-email',
      password: '123',
      name: 'A',
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /api/v1/auth/me returns 401 without bearer token', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('requireRole rejects DRIVER on ADMIN route with 403 FORBIDDEN', async () => {
    const token = jwt.sign(
      { sub: '11111111-1111-1111-1111-111111111111', role: 'DRIVER', email: 'd@test.com' },
      process.env.JWT_ACCESS_SECRET!,
      { expiresIn: '15m' },
    );
    const res = await request(app)
      .get('/api/v1/test-rbac/admin-only')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('requireRole allows ADMIN on ADMIN route with 200', async () => {
    const token = jwt.sign(
      { sub: '22222222-2222-2222-2222-222222222222', role: 'ADMIN', email: 'a@test.com' },
      process.env.JWT_ACCESS_SECRET!,
      { expiresIn: '15m' },
    );
    const res = await request(app)
      .get('/api/v1/test-rbac/admin-only')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.userId).toBe('22222222-2222-2222-2222-222222222222');
  });
});
