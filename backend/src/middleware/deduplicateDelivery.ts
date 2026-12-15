import { Request, Response, NextFunction } from 'express';
import { redisClient } from '../config/redis';

/**
 * Deduplicates GitHub webhook deliveries using a Redis key with a 24-hour TTL.
 *
 * - If `X-GitHub-Delivery` is absent, the request is passed through (the
 *   signature check already ran and GitHub always sends this header on real
 *   deliveries; absence just means a test/manual call).
 * - If the delivery ID already exists in Redis, responds with HTTP 200
 *   `{ status: 'duplicate' }` and stops further processing.
 * - Otherwise stores the key and calls `next()`.
 *
 * Requirements: 3.3, 3.4, 3.5
 */
export async function deduplicateDelivery(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const deliveryId = req.headers['x-github-delivery'] as string | undefined;

  // No delivery header — allow through (non-GitHub test call).
  if (!deliveryId) {
    next();
    return;
  }

  const redisKey = `devguard:delivery:${deliveryId}`;

  // SET key 1 NX EX 86400
  // Returns 'OK' if the key was newly set, null if it already existed.
  const result = await redisClient.set(redisKey, '1', 'EX', 86400, 'NX');

  if (result === null) {
    // Key already existed → duplicate delivery
    res.status(200).json({ status: 'duplicate' });
    return;
  }

  // Key freshly set → first time we see this delivery
  next();
}
