import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { requireAuth } from '../middleware/requireAuth';
import { Repository } from '../models/Repository';
import { AuditLog } from '../models/AuditLog';

// Ensure the session type augmentation is loaded.
import type {} from '../types/session';

const router = Router();

/** All five severity levels the schema defines, in display order. */
const SEVERITY_LEVELS = ['critical', 'high', 'medium', 'low', 'info'] as const;

/**
 * GET /api/analytics/:repoId/severity  (protected)
 *
 * Returns the cumulative count of findings per severity level across all
 * reviewed PRs for the specified repository. All five levels are always
 * present in the response — missing levels are zero-filled.
 *
 * Requirement: 9.2
 */
router.get(
  '/:repoId/severity',
  requireAuth,
  async (req: Request, res: Response): Promise<void> => {
    const repoId = req.params.repoId as string;

    if (!Types.ObjectId.isValid(repoId)) {
      res.status(400).json({ error: 'Invalid repoId' });
      return;
    }

    try {
      const repository = await Repository.findById(repoId).lean();
      if (!repository) {
        res.status(404).json({ error: 'Repository not found' });
        return;
      }

      // Ensure the requesting user owns this repository.
      if (repository.owner.toString() !== req.session.userId) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      // Aggregation: unwind embedded findings array, group by severity.
      const rows = await AuditLog.aggregate<{ _id: string; count: number }>([
        { $match: { repoFullName: repository.fullName } },
        { $unwind: '$findings' },
        { $group: { _id: '$findings.severity', count: { $sum: 1 } } },
      ]);

      // Build a lookup map then zero-fill to guarantee all five levels.
      const countMap = new Map(rows.map((r) => [r._id, r.count]));
      const result = Object.fromEntries(
        SEVERITY_LEVELS.map((level) => [level, countMap.get(level) ?? 0])
      ) as Record<(typeof SEVERITY_LEVELS)[number], number>;

      res.json(result);
    } catch (err) {
      console.error('[analytics] GET /:repoId/severity error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

export default router;
