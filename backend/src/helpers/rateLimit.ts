import { redisClient } from '../config/redis';

const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_SECONDS = 3600;

/**
 * Checks and increments the per-repository rate limit counter.
 *
 * Uses the key pattern `devguard:rl:{repoFullName}` with a 1-hour sliding
 * window. On the first call within a window (INCR result === 1) the TTL is
 * set so the counter resets automatically after 3 600 seconds.
 *
 * @returns `true`  — the call is allowed (counter ≤ 10)
 * @returns `false` — the rate limit is exceeded (counter > 10)
 *
 * Validates: Requirement 5.4
 */
export async function checkRateLimit(repoFullName: string): Promise<boolean> {
  const key = `devguard:rl:${repoFullName}`;

  const count = await redisClient.incr(key);

  if (count === 1) {
    // First call in this window — set the expiry so the window resets after 1 hour.
    await redisClient.expire(key, RATE_LIMIT_WINDOW_SECONDS);
  }

  return count <= RATE_LIMIT_MAX;
}
