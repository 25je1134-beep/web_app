import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { requireAuth } from '../middleware/requireAuth';
import { Repository } from '../models/Repository';
import { User } from '../models/User';
import { GitHubService, GitHubApiError } from '../services/GitHubService';

// Ensure the session type augmentation is loaded.
import type {} from '../types/session';

const router = Router();

/**
 * GET /api/repos/available
 *
 * Lists repositories accessible to the authenticated GitHub user.
 */
router.get('/available', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await User.findById(req.session.userId);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const repos = await GitHubService.listUserRepos(user.accessToken);
    res.json(repos);
  } catch (err) {
    if (err instanceof GitHubApiError) {
      res.status(422).json({ error: err.message });
      return;
    }

    console.error('[repos] GET /available error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/repos  (protected)
 *
 * Returns all repositories registered by the authenticated user.
 *
 * Requirement: 2.5
 */
router.get('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const repos = await Repository.find({
      owner: new Types.ObjectId(req.session.userId),
    })
      .lean()
      .select('_id fullName githubRepoId webhookId lastReviewedAt createdAt');

    res.json(repos);
  } catch (err) {
    console.error('[repos] GET / error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/repos  (protected)
 *
 * Registers a GitHub webhook for the given repository and saves it to MongoDB.
 *
 * Body: { owner: string, repo: string, githubRepoId: number }
 *
 * Requirements: 2.2, 2.3
 */
router.post('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const { owner, repo, githubRepoId } = req.body as {
    owner?: string;
    repo?: string;
    githubRepoId?: number;
  };

  if (!owner || !repo || githubRepoId === undefined) {
    res.status(400).json({ error: 'owner, repo, and githubRepoId are required' });
    return;
  }

  try {
    const user = await User.findById(req.session.userId);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    let webhook;
    try {
      webhook = await GitHubService.createWebhook(
        owner,
        repo,
        user.accessToken,
        process.env.GITHUB_WEBHOOK_SECRET!
      );
    } catch (err) {
      if (err instanceof GitHubApiError) {
        res.status(422).json({ error: err.message });
        return;
      }
      throw err;
    }

    const repository = new Repository({
      owner: new Types.ObjectId(req.session.userId),
      githubRepoId,
      fullName: `${owner}/${repo}`,
      webhookId: webhook.id,
      lastReviewedAt: null,
    });

    await repository.save();

    res.status(201).json(repository);
  } catch (err) {
    console.error('[repos] POST / error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * DELETE /api/repos/:repoId  (protected)
 *
 * Removes the webhook from GitHub and deletes the repository record from MongoDB.
 *
 * Requirement: 2.4
 */
router.delete('/:repoId', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const { repoId } = req.params;

  try {
    const repository = await Repository.findById(repoId);
    if (!repository) {
      res.status(404).json({ error: 'Repository not found' });
      return;
    }

    if (repository.owner.toString() !== req.session.userId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const user = await User.findById(req.session.userId);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const [repoOwner, repoName] = repository.fullName.split('/');

    try {
      await GitHubService.deleteWebhook(repoOwner, repoName, repository.webhookId, user.accessToken);
    } catch (err) {
      if (err instanceof GitHubApiError && err.status === 404) {
        // Webhook already removed from GitHub — proceed with local deletion.
      } else {
        throw err;
      }
    }

    await repository.deleteOne();

    res.status(204).send();
  } catch (err) {
    console.error('[repos] DELETE /:repoId error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
