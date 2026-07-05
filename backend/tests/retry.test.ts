import { describe, expect, it } from 'vitest';
import { computeBackoffMs, isExhausted } from '../src/utils/retry';

const noJitter = (overrides: Partial<Parameters<typeof computeBackoffMs>[1]> = {}) => ({
  strategy: 'FIXED' as const,
  baseDelayMs: 1000,
  maxDelayMs: 60000,
  jitter: false,
  ...overrides,
});

describe('computeBackoffMs', () => {
  it('FIXED returns the same delay regardless of attempt number', () => {
    const policy = noJitter({ strategy: 'FIXED' });
    expect(computeBackoffMs(1, policy)).toBe(1000);
    expect(computeBackoffMs(5, policy)).toBe(1000);
  });

  it('LINEAR scales delay proportionally with attempt number', () => {
    const policy = noJitter({ strategy: 'LINEAR' });
    expect(computeBackoffMs(1, policy)).toBe(1000);
    expect(computeBackoffMs(3, policy)).toBe(3000);
  });

  it('EXPONENTIAL doubles the delay each attempt', () => {
    const policy = noJitter({ strategy: 'EXPONENTIAL' });
    expect(computeBackoffMs(1, policy)).toBe(1000);
    expect(computeBackoffMs(2, policy)).toBe(2000);
    expect(computeBackoffMs(4, policy)).toBe(8000);
  });

  it('clamps to maxDelayMs so exponential backoff cannot grow unbounded', () => {
    const policy = noJitter({ strategy: 'EXPONENTIAL', maxDelayMs: 5000 });
    expect(computeBackoffMs(10, policy)).toBe(5000);
  });

  it('with jitter enabled, delay is within [0, computedDelay]', () => {
    const policy = noJitter({ strategy: 'EXPONENTIAL', jitter: true });
    for (let i = 0; i < 50; i++) {
      const delay = computeBackoffMs(3, policy);
      expect(delay).toBeGreaterThanOrEqual(0);
      expect(delay).toBeLessThanOrEqual(4000); // base*2^(3-1) = 4000
    }
  });

  it('rejects attempt < 1', () => {
    expect(() => computeBackoffMs(0, noJitter())).toThrow();
  });
});

describe('isExhausted', () => {
  it('is false while attempts remain', () => {
    expect(isExhausted(2, 5)).toBe(false);
  });
  it('is true once attemptCount reaches maxAttempts', () => {
    expect(isExhausted(5, 5)).toBe(true);
    expect(isExhausted(6, 5)).toBe(true);
  });
});
