import { describe, expect, it } from 'vitest';
import { isValidCron, nextCronFireTime } from '../src/utils/cron';

describe('cron helpers', () => {
  it('accepts valid 5-field cron expressions', () => {
    expect(isValidCron('*/5 * * * *')).toBe(true);
    expect(isValidCron('0 9 * * MON-FRI')).toBe(true);
  });

  it('rejects garbage expressions', () => {
    expect(isValidCron('not a cron')).toBe(false);
    expect(isValidCron('99 99 99 99 99')).toBe(false);
  });

  it('computes the next fire time strictly after the reference date', () => {
    const from = new Date('2026-01-01T00:00:00Z');
    const next = nextCronFireTime('0 0 * * *', from, 'UTC'); // daily at midnight
    expect(next.getTime()).toBeGreaterThan(from.getTime());
    expect(next.toISOString()).toBe('2026-01-02T00:00:00.000Z');
  });
});
