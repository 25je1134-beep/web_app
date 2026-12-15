import { Request, Response, NextFunction } from 'express';

// Ensure the session type augmentation is loaded.
import '../types/session';

/**
 * Rejects unauthenticated requests with HTTP 401.
 *
 * Apply this middleware to all protected API routes. The OAuth callback sets
 * `req.session.userId` after a successful login; its absence means the user
 * either never authenticated or their session has expired.
 *
 * Requirement: 1.5
 */
export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.session.userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  next();
}
