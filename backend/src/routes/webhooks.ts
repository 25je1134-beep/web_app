/**
 * webhooks.ts
 *
 * Mounts the GitHub webhook endpoint at POST /github.
 *
 * Middleware order is critical:
 *   1. express.raw()    — captures the exact request bytes
 *   2. verifySignature  — verifies HMAC SHA-256 over those bytes
 *   3. parseJsonBody    — parses the verified JSON payload
 *   4. deduplicateDelivery — checks Redis for the X-GitHub-Delivery header
 *
 * The raw parser must run before any JSON parser can consume or transform the
 * request body.
 *
 * Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 4.1
 */

import {
  Router,
  Request,
  Response,
  NextFunction,
  raw as expressRaw,
} from 'express';
import { verifySignature } from '../middleware/verifySignature';
import { deduplicateDelivery } from '../middleware/deduplicateDelivery';
import { redisClient } from '../config/redis';
import { Repository } from '../models/Repository';
import { User } from '../models/User';
import { ReviewerService } from '../services/ReviewerService';

const router = Router();

function parseJsonBody(
  req: Request,
  res: Response,
  next: (error?: unknown) => void
): void {
  const rawBody = req.rawBody;
  if (!rawBody) {
    res.status(400).json({ error: 'Missing request body' });
    return;
  }

  try {
    req.body = JSON.parse(rawBody.toString('utf-8')) as unknown;
  } catch {
    res.status(400).json({ error: 'Invalid JSON body' });
    return;
  }

  next();
}

router.post(
  '/github',
  expressRaw({ type: 'application/json', limit: '1mb' }),
  verifySignature,
  parseJsonBody,
  deduplicateDelivery,
  async (req: Request, res: Response): Promise<void> => {
    // -----------------------------------------------------------------------
    // Event filter (Requirement 3.6)
    // -----------------------------------------------------------------------
    const event = req.headers['x-github-event'] as string | undefined;
    if (event !== 'pull_request') {
      res.status(200).json({ status: 'ignored' });
      return;
    }

    const action: string | undefined = req.body?.action;
    if (action !== 'opened' && action !== 'synchronize') {
      res.status(200).json({ status: 'ignored' });
      return;
    }

    // -----------------------------------------------------------------------
    // Extract payload fields (Requirement 4.1)
    // -----------------------------------------------------------------------
    const owner: string = req.body.repository?.owner?.login;
    const repo: string = req.body.repository?.name;
    const repoFullName: string = req.body.repository?.full_name;
    const pullNumber: number = req.body.pull_request?.number;
    const prTitle: string = req.body.pull_request?.title;
    const headSha: string = req.body.pull_request?.head?.sha;
    const deliveryId = req.headers['x-github-delivery'] as string;

    // -----------------------------------------------------------------------
    // Look up the connected repository in MongoDB
    // -----------------------------------------------------------------------
    const repoDoc = await Repository.findOne({ fullName: repoFullName });
    if (!repoDoc) {
      res.status(200).json({ status: 'not_connected' });
      return;
    }

    const userDoc = await User.findById(repoDoc.owner);
    if (!userDoc) {
      res.status(200).json({ status: 'not_connected' });
      return;
    }

    // -----------------------------------------------------------------------
    // Run the review pipeline (Requirements 4.1, 6.1, 6.3, 7.1, 7.2)
    // -----------------------------------------------------------------------
    await ReviewerService.run({
      owner,
      repo,
      pullNumber,
      prTitle,
      headSha,
      deliveryId,
      repoFullName,
      token: userDoc.accessToken,
    });

    res.status(200).json({ status: 'ok' });
  }
);

router.use(
  async (
    err: unknown,
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const deliveryId = req.headers['x-github-delivery'];
    if (typeof deliveryId === 'string') {
      try {
        await redisClient.del(`devguard:delivery:${deliveryId}`);
      } catch (redisError) {
        console.error('[webhooks] Failed to release delivery lock:', redisError);
      }
    }

    console.error('[webhooks] Processing failed:', err);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
);

export default router;
