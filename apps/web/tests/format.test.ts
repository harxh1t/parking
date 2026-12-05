import { describe, expect, it } from 'vitest';
import { formatIstDateTime, formatPaiseToInr } from '../src/lib/format';

describe('format helpers', () => {
  it('formats paise to INR currency string', () => {
    expect(formatPaiseToInr(5000)).toBe('₹50');
    expect(formatPaiseToInr(12550)).toBe('₹125.50');
  });

  it('formats UTC ISO timestamp in Asia/Kolkata', () => {
    // 2026-12-05T10:00:00.000Z is 3:30 pm IST
    const formatted = formatIstDateTime('2026-12-05T10:00:00.000Z');
    expect(formatted).toContain('2026');
    expect(formatted.toLowerCase()).toContain('3:30');
  });
});
