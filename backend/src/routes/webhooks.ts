/**
 * webhooks.ts
 *
 * Mounts the GitHub webhook endpoint at POST /.
 *
 * Middleware order is critical:
 *   1. verifySignature  — streams and buffers the raw body, verifies HMAC SHA-256
 *   2. express.json()   — parses the already-buffered body
 *   3. deduplicateDelivery — checks Redis for the X-GitHub-Delivery header
 *
 * verifySignature MUST precede express.json() so the raw bytes are still on
 * the stream when it reads them.
 *
 * Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 4.1
 */

import { Router, Request, Response, json as expressJson } from 'express';
import { verifySignature } from '../middleware/verifySignature';
import { deduplicateDelivery } from '../middleware/deduplicateDelivery';
import { Repository } from '../models/Repository';
import { User } from '../models/User';
import { ReviewerService } from '../services/ReviewerService';

const router = Router();

router.post(
  '/',
  verifySignature,
  expressJson(),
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

export default router;
