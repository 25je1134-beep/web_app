import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { requireAuth } from '../middleware/requireAuth';
import { Repository } from '../models/Repository';
import { AuditLog } from '../models/AuditLog';

// Ensure the session type augmentation is loaded.
import '../types/session';

const router = Router();

/**
 * GET /api/logs/:repoId  (protected)
 *
 * Returns paginated AuditLog entries for a connected repository.
 *
 * Query params:
 *   page  – 1-based page number (default: 1)
 *   limit – documents per page (default: 20, max: 100)
 *
 * Requirement: 7.3
 */
router.get(
  '/:repoId',
  requireAuth,
  async (req: Request, res: Response): Promise<void> => {
    const repoId = req.params.repoId as string;

    // Validate that repoId is a well-formed ObjectId before hitting the DB.
    if (!Types.ObjectId.isValid(repoId)) {
      res.status(400).json({ error: 'Invalid repoId' });
      return;
    }

    // Parse and clamp pagination params.
    const rawPage = parseInt(req.query.page as string, 10);
    const rawLimit = parseInt(req.query.limit as string, 10);
    const page = rawPage > 0 ? rawPage : 1;
    const limit = rawLimit > 0 ? Math.min(rawLimit, 100) : 20;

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

      const filter = { repoFullName: repository.fullName };
      const [data, total] = await Promise.all([
        AuditLog.find(filter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        AuditLog.countDocuments(filter),
      ]);

      res.json({ data, total, page, limit });
    } catch (err) {
      console.error('[logs] GET /:repoId error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

export default router;
