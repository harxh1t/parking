import { describe, expect, it } from 'vitest';
import { loginSchema, paginationQuerySchema, registerSchema } from '../src/index.js';

describe('auth schemas', () => {
  it('validates and normalizes registration input', () => {
    const parsed = registerSchema.parse({
      email: '  Driver@Example.com ',
      password: 'Password123',
      name: 'Aarav Sharma',
      phone: '9876543210',
    });

    expect(parsed.email).toBe('driver@example.com');
    expect(parsed.name).toBe('Aarav Sharma');
  });

  it('rejects short password and invalid phone', () => {
    const res = registerSchema.safeParse({
      email: 'bad@example.com',
      password: '123',
      name: 'A',
      phone: '12345',
    });

    expect(res.success).toBe(false);
  });

  it('validates login input', () => {
    const parsed = loginSchema.parse({
      email: 'USER@TEST.COM',
      password: 'secret',
    });
    expect(parsed.email).toBe('user@test.com');
  });

  it('applies pagination defaults', () => {
    const parsed = paginationQuerySchema.parse({});
    expect(parsed).toEqual({ page: 1, limit: 20 });
  });
});
