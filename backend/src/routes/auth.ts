import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/requireAuth';
import { User } from '../models/User';

// Ensure the session type augmentation is loaded.
import type {} from '../types/session';

const router = Router();
const dashboardOrigin = process.env.DASHBOARD_ORIGIN || 'http://localhost:3000';

/**
 * GET /api/auth/github
 *
 * Redirects the browser to GitHub's OAuth authorization page.
 * Requests the `repo` and `read:user` scopes needed to list repos,
 * install webhooks, and post PR review comments.
 *
 * Requirement: 1.1
 */
router.get('/github', (_req: Request, res: Response): void => {
  const clientId = process.env.GITHUB_CLIENT_ID!;
  const callbackUrl = process.env.GITHUB_CALLBACK_URL!;
  const scopes = 'repo read:user';

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    scope: scopes,
  });

  res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
});

/**
 * GET /api/auth/github/callback
 *
 * GitHub redirects here after the user authorizes (or denies) the OAuth app.
 *
 * Happy path:
 *   code → access token → GitHub user → upsert User in MongoDB → set session → /dashboard
 *
 * Error path:
 *   error param present → redirect to / with the error message as a query param
 *
 * Requirements: 1.2, 1.3
 */
router.get('/github/callback', async (req: Request, res: Response): Promise<void> => {
  const { code, error } = req.query as Record<string, string | undefined>;

  // GitHub returned an error (e.g. user denied access)
  if (error) {
    const params = new URLSearchParams({ error });
    res.redirect(`${dashboardOrigin}/?${params.toString()}`);
    return;
  }

  if (!code) {
    res.redirect(`${dashboardOrigin}/?error=missing_code`);
    return;
  }

  try {
    // 1. Exchange the authorization code for an access token
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID!,
        client_secret: process.env.GITHUB_CLIENT_SECRET!,
        code,
        redirect_uri: process.env.GITHUB_CALLBACK_URL!,
      }),
    });

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenData.access_token) {
      const msg = tokenData.error_description ?? tokenData.error ?? 'token_exchange_failed';
      const params = new URLSearchParams({ error: msg });
      res.redirect(`${dashboardOrigin}/?${params.toString()}`);
      return;
    }

    const accessToken = tokenData.access_token;

    // 2. Fetch the authenticated GitHub user
    const userRes = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });

    if (!userRes.ok) {
      const params = new URLSearchParams({ error: 'github_user_fetch_failed' });
      res.redirect(`${dashboardOrigin}/?${params.toString()}`);
      return;
    }

    const githubUser = (await userRes.json()) as {
      id: number;
      login: string;
      avatar_url: string;
    };

    // 3. Upsert the User document in MongoDB
    const user = await User.findOneAndUpdate(
      { githubId: String(githubUser.id) },
      {
        githubId: String(githubUser.id),
        login: githubUser.login,
        avatarUrl: githubUser.avatar_url,
        accessToken,
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    // 4. Set session and save before redirecting
    req.session.userId = String(user!._id);
    await new Promise<void>((resolve, reject) => {
      req.session.save((err) => (err ? reject(err) : resolve()));
    });

    res.redirect(`${dashboardOrigin}/dashboard`);
  } catch (err) {
    console.error('[auth] OAuth callback error:', err);
    res.redirect(`${dashboardOrigin}/?error=internal_error`);
  }
});

/**
 * POST /api/auth/logout
 *
 * Destroys the server-side session and clears the session cookie, then
 * redirects the user to the login page.
 *
 * Requirement: 1.4
 */
router.post('/logout', (req: Request, res: Response): void => {
  req.session.destroy((err) => {
    if (err) {
      console.error('[auth] Session destroy error:', err);
    }
    // Clear the cookie regardless of destroy outcome so the browser
    // does not retain a dangling session identifier.
    res.clearCookie('connect.sid');
    res.redirect(dashboardOrigin);
  });
});

/**
 * GET /api/auth/me  (protected)
 *
 * Returns the currently authenticated user's public profile fields.
 *
 * Requirement: 1.5
 */
router.get('/me', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await User.findById(req.session.userId).lean();

    if (!user) {
      // Session references a user that no longer exists in the DB.
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    res.json({ login: user.login, avatarUrl: user.avatarUrl });
  } catch (err) {
    console.error('[auth] /me error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
