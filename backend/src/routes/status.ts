import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { requireAuth } from '../middleware/requireAuth';
import { Repository } from '../models/Repository';
import { AuditLog } from '../models/AuditLog';

// Ensure the session type augmentation is loaded.
import type {} from '../types/session';

const router = Router();

/**
 * GET /api/status/recent  (protected)
 *
 * Returns the 20 most recent AuditLog entries across all repositories owned by
 * the authenticated user, ordered by timestamp descending.
 *
 * Each entry exposes: repoFullName, prNumber, status, createdAt, errorMessage.
 *
 * Requirements: 10.1, 10.2
 */
router.get(
  '/recent',
  requireAuth,
  async (req: Request, res: Response): Promise<void> => {
    try {
      // Collect fullNames for every repo owned by this user.
      const repos = await Repository.find({
        owner: new Types.ObjectId(req.session.userId),
      })
        .lean()
        .select('fullName');

      const fullNames = repos.map((r) => r.fullName);

      // If the user has no connected repos there can be no log entries.
      if (fullNames.length === 0) {
        res.json([]);
        return;
      }

      const entries = await AuditLog.find({ repoFullName: { $in: fullNames } })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean()
        .select('repoFullName prNumber status createdAt errorMessage');

      res.json(entries);
    } catch (err) {
      console.error('[status] GET /recent error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

export default router;
