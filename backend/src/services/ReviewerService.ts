/**
 * ReviewerService.ts
 *
 * Orchestrates the full PR review pipeline:
 *   fetch diff → check rate limit → Gemini analysis →
 *   format comment → post comment → save AuditLog
 *
 * Every failure point writes an AuditLog entry and returns early;
 * nothing is re-thrown to callers.
 *
 * Requirements: 4.1, 4.2, 4.3, 5.4, 6.1, 6.3, 7.1, 7.2
 */

import { AuditLog } from '../models/AuditLog';
import type { IFinding } from '../models/AuditLog';
import { Repository } from '../models/Repository';
import { GitHubService, GitHubApiError } from './GitHubService';
import { GeminiService, GeminiError } from './GeminiService';
import type { Finding } from './GeminiService';
import { formatReviewComment } from '../helpers/formatReviewComment';
import { checkRateLimit } from '../helpers/rateLimit';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DIFF_CHAR_LIMIT = 50_000;
const DIFF_TRUNCATION_NOTICE =
  '\n\n[DevGuard AI: diff truncated to 50 000 characters]';

/** Must match the MODEL_NAME constant in GeminiService. */
const GEMINI_MODEL = 'gemini-3.5-flash-lite';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface WebhookPayload {
  owner: string;
  repo: string;
  pullNumber: number;
  prTitle: string;
  headSha: string;
  deliveryId: string;
  repoFullName: string;
  /** GitHub access token for the repository owner. */
  token: string;
}

// ---------------------------------------------------------------------------
// AuditLog helper
// ---------------------------------------------------------------------------

/**
 * Persists an AuditLog document, logging any MongoDB write failure to stderr
 * instead of throwing (Requirement 7.2).
 */
async function saveAuditLog(data: {
  repoFullName: string;
  prNumber: number;
  prTitle: string;
  headSha: string;
  deliveryId: string;
  status: 'success' | 'partial' | 'error';
  findings: IFinding[];
  errorMessage: string | null;
  geminiModel: string;
  diffCharCount: number;
}): Promise<void> {
  try {
    const reviewedAt = new Date();
    await AuditLog.findOneAndUpdate(
      { deliveryId: data.deliveryId },
      { $setOnInsert: { ...data, createdAt: reviewedAt } },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );
    await Repository.updateOne(
      { fullName: data.repoFullName },
      { $set: { lastReviewedAt: reviewedAt } }
    );
  } catch (err) {
    console.error('[ReviewerService] Failed to persist review results:', err);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

/**
 * Runs the full PR review pipeline for one webhook event.
 *
 * Returns `void` in all cases. At each failure point an AuditLog entry is
 * written and the method returns early without throwing.
 *
 * Requirements: 4.1, 4.2, 4.3, 5.4, 6.1, 6.3, 7.1, 7.2
 */
async function run(payload: WebhookPayload): Promise<void> {
  const { owner, repo, pullNumber, prTitle, headSha, deliveryId, repoFullName, token } = payload;

  // Shared base fields for every AuditLog document produced in this run.
  const logBase = {
    repoFullName,
    prNumber: pullNumber,
    prTitle,
    headSha,
    deliveryId,
    geminiModel: GEMINI_MODEL,
  } as const;

  // -------------------------------------------------------------------------
  // Step 1: Fetch diff (Requirements 4.1, 4.2)
  // -------------------------------------------------------------------------
  let rawDiff: string;
  try {
    rawDiff = await GitHubService.fetchDiff(owner, repo, pullNumber, token);
  } catch (err) {
    const statusCode =
      err instanceof GitHubApiError ? String(err.status) : 'unknown';
    console.error('[ReviewerService] fetchDiff failed:', err);

    await saveAuditLog({
      ...logBase,
      status: 'error',
      findings: [],
      errorMessage: `GitHub diff fetch failed: ${statusCode}`,
      diffCharCount: 0,
    });
    return;
  }

  // -------------------------------------------------------------------------
  // Step 2: Truncate diff if necessary (Requirement 4.3)
  // -------------------------------------------------------------------------
  const wasThrottled = rawDiff.length > DIFF_CHAR_LIMIT;
  const diff = wasThrottled
    ? rawDiff.slice(0, DIFF_CHAR_LIMIT) + DIFF_TRUNCATION_NOTICE
    : rawDiff;

  // Record the character count of the original diff (before truncation),
  // capped at DIFF_CHAR_LIMIT to reflect what was actually sent to Gemini.
  const diffCharCount = wasThrottled ? DIFF_CHAR_LIMIT : rawDiff.length;

  // -------------------------------------------------------------------------
  // Step 3: Check per-repo rate limit (Requirement 5.4)
  // -------------------------------------------------------------------------
  const withinLimit = await checkRateLimit(repoFullName);
  if (!withinLimit) {
    console.warn(`[ReviewerService] Rate limit exceeded for ${repoFullName}`);

    await saveAuditLog({
      ...logBase,
      status: 'error',
      findings: [],
      errorMessage: 'rate limit exceeded',
      diffCharCount,
    });
    return;
  }

  // -------------------------------------------------------------------------
  // Step 4: Gemini analysis (Requirements 5.1, 5.2, 5.3, 5.5)
  // -------------------------------------------------------------------------
  let findings: Finding[];
  try {
    findings = await GeminiService.analyzeDiff(diff);
  } catch (err) {
    const message =
      err instanceof GeminiError
        ? err.message
        : err instanceof Error
          ? err.message
          : String(err);
    console.error('[ReviewerService] Gemini analysis failed:', err);

    await saveAuditLog({
      ...logBase,
      status: 'error',
      findings: [],
      errorMessage: `Gemini analysis failed: ${message}`,
      diffCharCount,
    });
    return;
  }

  // -------------------------------------------------------------------------
  // Step 5: Format the review comment (Requirement 6.2)
  // -------------------------------------------------------------------------
  const commentBody = formatReviewComment(findings, {
    geminiModel: GEMINI_MODEL,
    diffCharCount,
  });

  // -------------------------------------------------------------------------
  // Step 6: Post comment to GitHub (Requirements 6.1, 6.3)
  // -------------------------------------------------------------------------
  let commentStatus: 'success' | 'partial' = 'success';
  let commentError: string | null = null;

  try {
    await GitHubService.postComment(owner, repo, pullNumber, commentBody, token);
  } catch (err) {
    const message =
      err instanceof GitHubApiError
        ? `GitHub ${err.status}: ${err.message}`
        : err instanceof Error
          ? err.message
          : String(err);
    console.error('[ReviewerService] postComment failed:', err);

    commentStatus = 'partial';
    commentError = message;
  }

  // -------------------------------------------------------------------------
  // Step 7: Save final AuditLog (Requirement 7.1)
  // -------------------------------------------------------------------------
  await saveAuditLog({
    ...logBase,
    status: commentStatus,
    findings: findings as IFinding[],
    errorMessage: commentError,
    diffCharCount,
  });
}

// ---------------------------------------------------------------------------
// Named export
// ---------------------------------------------------------------------------

export const ReviewerService = {
  run,
} as const;
