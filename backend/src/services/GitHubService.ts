/**
 * GitHubService.ts
 *
 * Thin, typed wrapper around the GitHub REST API calls DevGuard AI needs.
 * Uses the Node 18+ built-in `fetch` — no extra HTTP library required.
 *
 * Requirements: 2.1, 2.2, 2.4, 4.1, 6.1
 */

// ---------------------------------------------------------------------------
// Error type
// ---------------------------------------------------------------------------

/** Thrown whenever GitHub returns a non-success HTTP status. */
export class GitHubApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Shared types
// ---------------------------------------------------------------------------

/** Minimal owner sub-object returned by the repos list endpoint. */
export interface GitHubRepoOwner {
  login: string;
  id: number;
  avatar_url: string;
}

/** Permission flags the authenticated user has on a repository. */
export interface GitHubRepoPermissions {
  admin: boolean;
  push: boolean;
  pull: boolean;
}

/** A single entry from `GET /user/repos`. */
export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  owner: GitHubRepoOwner;
  permissions?: GitHubRepoPermissions;
  html_url: string;
  description: string | null;
  default_branch: string;
}

/** Webhook config block returned by GitHub. */
interface WebhookConfig {
  url: string;
  content_type: string;
  insecure_ssl: string;
}

/** A webhook object returned by GitHub. */
export interface GitHubWebhook {
  id: number;
  name: string;
  active: boolean;
  events: string[];
  config: WebhookConfig;
  created_at: string;
  updated_at: string;
}

/** A PR review comment returned by GitHub. */
export interface GitHubComment {
  id: number;
  html_url: string;
  body: string;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Default headers sent with every GitHub API request. */
function githubHeaders(token: string, accept = 'application/vnd.github+json'): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    Accept: accept,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'DevGuard-AI/1.0',
  };
}

/**
 * Reads the GitHub error response body and returns a human-readable message.
 * Falls back to the HTTP status text when the body is unparseable.
 */
async function extractErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string };
    return body.message ?? res.statusText;
  } catch {
    return res.statusText;
  }
}

// ---------------------------------------------------------------------------
// Service methods
// ---------------------------------------------------------------------------

/**
 * List all GitHub repositories accessible to the authenticated user.
 *
 * Requirement: 2.1
 */
async function listUserRepos(token: string): Promise<GitHubRepo[]> {
  const url = 'https://api.github.com/user/repos?per_page=100';

  const res = await fetch(url, {
    headers: githubHeaders(token),
  });

  if (!res.ok) {
    const message = await extractErrorMessage(res);
    throw new GitHubApiError(res.status, message);
  }

  return res.json() as Promise<GitHubRepo[]>;
}

/**
 * Register a webhook on a GitHub repository.
 *
 * The webhook URL is based on `process.env.WEBHOOK_PUBLIC_URL`; the expected
 * endpoint path is appended unless it is already present.
 *
 * Requirement: 2.2
 */
async function createWebhook(
  owner: string,
  repo: string,
  token: string,
  secret: string
): Promise<GitHubWebhook> {
  const webhookUrl = process.env.WEBHOOK_PUBLIC_URL;
  if (!webhookUrl) {
    throw new Error('WEBHOOK_PUBLIC_URL environment variable is not set');
  }

  const webhookBaseUrl = webhookUrl
    .replace(/\/+$/, '')
    .replace(/\/api\/webhooks\/github$/, '');
  const endpointUrl = `${webhookBaseUrl}/api/webhooks/github`;
  const url = `https://api.github.com/repos/${owner}/${repo}/hooks`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      ...githubHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'web',
      active: true,
      events: ['pull_request'],
      config: {
        url: endpointUrl,
        content_type: 'json',
        secret,
      },
    }),
  });

  if (!res.ok) {
    const message = await extractErrorMessage(res);
    throw new GitHubApiError(res.status, message);
  }

  return res.json() as Promise<GitHubWebhook>;
}

/**
 * Delete an existing webhook from a GitHub repository.
 *
 * Requirement: 2.4
 */
async function deleteWebhook(
  owner: string,
  repo: string,
  hookId: number,
  token: string
): Promise<void> {
  const url = `https://api.github.com/repos/${owner}/${repo}/hooks/${hookId}`;

  const res = await fetch(url, {
    method: 'DELETE',
    headers: githubHeaders(token),
  });

  // GitHub returns 204 No Content on success.
  if (res.status !== 204) {
    const message = await extractErrorMessage(res);
    throw new GitHubApiError(res.status, message);
  }
}

/**
 * Fetch the unified diff for a pull request.
 *
 * Requirement: 4.1
 */
async function fetchDiff(
  owner: string,
  repo: string,
  pullNumber: number,
  token: string
): Promise<string> {
  const url = `https://api.github.com/repos/${owner}/${repo}/pulls/${pullNumber}`;

  const res = await fetch(url, {
    headers: githubHeaders(token, 'application/vnd.github.diff'),
  });

  if (!res.ok) {
    const message = await extractErrorMessage(res);
    throw new GitHubApiError(res.status, message);
  }

  return res.text();
}

/**
 * Post a review comment on a GitHub pull request issue thread.
 *
 * Requirement: 6.1
 */
async function postComment(
  owner: string,
  repo: string,
  pullNumber: number,
  body: string,
  token: string
): Promise<GitHubComment> {
  const url = `https://api.github.com/repos/${owner}/${repo}/issues/${pullNumber}/comments`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      ...githubHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ body }),
  });

  if (!res.ok) {
    const message = await extractErrorMessage(res);
    throw new GitHubApiError(res.status, message);
  }

  return res.json() as Promise<GitHubComment>;
}

// ---------------------------------------------------------------------------
// Named export
// ---------------------------------------------------------------------------

export const GitHubService = {
  listUserRepos,
  createWebhook,
  deleteWebhook,
  fetchDiff,
  postComment,
} as const;
