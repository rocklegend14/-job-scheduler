export type RetryStrategy = 'FIXED' | 'LINEAR' | 'EXPONENTIAL';

export interface RetryPolicyConfig {
  strategy: RetryStrategy;
  baseDelayMs: number;
  maxDelayMs: number;
  jitter: boolean;
}

/**
 * Computes the delay before the next attempt, given how many attempts
 * have already been made (1 = this was the first attempt that just failed).
 *
 * FIXED:       baseDelay
 * LINEAR:      baseDelay * attempt
 * EXPONENTIAL: baseDelay * 2^(attempt-1)
 *
 * All strategies are clamped to maxDelayMs. Jitter (when enabled) applies
 * "full jitter" — a random value in [0, computedDelay] — which is the
 * approach AWS's architecture blog recommends to avoid thundering-herd
 * retries when many jobs fail at once (e.g. a downstream API outage).
 */
export function computeBackoffMs(attempt: number, policy: RetryPolicyConfig): number {
  if (attempt < 1) throw new Error('attempt must be >= 1');

  let delay: number;
  switch (policy.strategy) {
    case 'FIXED':
      delay = policy.baseDelayMs;
      break;
    case 'LINEAR':
      delay = policy.baseDelayMs * attempt;
      break;
    case 'EXPONENTIAL':
      delay = policy.baseDelayMs * Math.pow(2, attempt - 1);
      break;
    default:
      throw new Error(`Unknown retry strategy: ${policy.strategy}`);
  }

  delay = Math.min(delay, policy.maxDelayMs);

  if (policy.jitter) {
    delay = Math.floor(Math.random() * delay);
  }

  return delay;
}

/** True once attempt_count has reached (or exceeded) max_attempts. */
export function isExhausted(attemptCount: number, maxAttempts: number): boolean {
  return attemptCount >= maxAttempts;
}
