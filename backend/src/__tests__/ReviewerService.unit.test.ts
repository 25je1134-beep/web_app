/**
 * Unit tests for ReviewerService
 * Requirements: 7.1, 7.2
 */

// Mock all external dependencies before importing ReviewerService
// Keep the real GitHubApiError class so instanceof checks work
jest.mock('../services/GitHubService', () => {
  const actual = jest.requireActual('../services/GitHubService') as typeof import('../services/GitHubService');
  return {
    ...actual,
    GitHubService: {
      fetchDiff: jest.fn(),
      postComment: jest.fn(),
      listUserRepos: jest.fn(),
      createWebhook: jest.fn(),
      deleteWebhook: jest.fn(),
    },
  };
});
jest.mock('../services/GeminiService');
jest.mock('../helpers/rateLimit');
jest.mock('../helpers/formatReviewComment');
jest.mock('../models/AuditLog');

import { ReviewerService } from '../services/ReviewerService';
import { GitHubService, GitHubApiError } from '../services/GitHubService';
import { GeminiService } from '../services/GeminiService';
import { checkRateLimit } from '../helpers/rateLimit';
import { formatReviewComment } from '../helpers/formatReviewComment';
import { AuditLog } from '../models/AuditLog';
import type { Finding } from '../services/GeminiService';

const mockFetchDiff = GitHubService.fetchDiff as jest.MockedFunction<typeof GitHubService.fetchDiff>;
const mockPostComment = GitHubService.postComment as jest.MockedFunction<typeof GitHubService.postComment>;
const mockAnalyzeDiff = GeminiService.analyzeDiff as jest.MockedFunction<typeof GeminiService.analyzeDiff>;
const mockCheckRateLimit = checkRateLimit as jest.MockedFunction<typeof checkRateLimit>;
const mockFormatReviewComment = formatReviewComment as jest.MockedFunction<typeof formatReviewComment>;
const mockAuditLogCreate = AuditLog.create as jest.MockedFunction<typeof AuditLog.create>;

const BASE_PAYLOAD = {
  owner: 'acme',
  repo: 'api',
  pullNumber: 1,
  prTitle: 'Add login',
  headSha: 'abc123',
  deliveryId: 'del-001',
  repoFullName: 'acme/api',
  token: 'gh-token',
};

const MOCK_FINDINGS: Finding[] = [
  {
    title: 'XSS in template',
    severity: 'high',
    category: 'security',
    file: 'src/view.ts',
    line: 10,
    description: 'Unsanitised output.',
    suggestion: 'Escape HTML.',
  },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockFormatReviewComment.mockReturnValue('## Review body');
  mockAuditLogCreate.mockResolvedValue(undefined as never);
});

describe('ReviewerService.run', () => {
  it('success path: creates AuditLog with status "success", correct findings, and null errorMessage', async () => {
    mockFetchDiff.mockResolvedValue('diff text');
    mockCheckRateLimit.mockResolvedValue(true);
    mockAnalyzeDiff.mockResolvedValue(MOCK_FINDINGS);
    mockPostComment.mockResolvedValue({
      id: 1,
      html_url: 'http://example.com',
      body: '...',
      created_at: '',
      updated_at: '',
    });

    await ReviewerService.run(BASE_PAYLOAD);

    expect(mockAuditLogCreate).toHaveBeenCalledTimes(1);
    const call = mockAuditLogCreate.mock.calls[0][0] as Record<string, unknown>;
    expect(call).toMatchObject({
      status: 'success',
      errorMessage: null,
      repoFullName: 'acme/api',
      prNumber: 1,
    });
    expect((call.findings as unknown[]).length).toBe(1);
  });

  it('partial path: creates AuditLog with status "partial" and non-null errorMessage when postComment fails', async () => {
    mockFetchDiff.mockResolvedValue('diff text');
    mockCheckRateLimit.mockResolvedValue(true);
    mockAnalyzeDiff.mockResolvedValue(MOCK_FINDINGS);
    mockPostComment.mockRejectedValue(new GitHubApiError(403, 'Forbidden'));

    await ReviewerService.run(BASE_PAYLOAD);

    expect(mockAuditLogCreate).toHaveBeenCalledTimes(1);
    const call = mockAuditLogCreate.mock.calls[0][0] as Record<string, unknown>;
    expect(call.status).toBe('partial');
    expect(typeof call.errorMessage).toBe('string');
    expect(call.errorMessage as string).toBeTruthy();
  });

  it('error path: creates AuditLog with status "error" when fetchDiff fails with GitHubApiError 404', async () => {
    mockFetchDiff.mockRejectedValue(new GitHubApiError(404, 'Not found'));

    await ReviewerService.run(BASE_PAYLOAD);

    expect(mockAuditLogCreate).toHaveBeenCalledTimes(1);
    const call = mockAuditLogCreate.mock.calls[0][0] as Record<string, unknown>;
    expect(call.status).toBe('error');
    expect(call.errorMessage as string).toContain('404');
    expect(call.findings as unknown[]).toEqual([]);
    // Should not call GeminiService or postComment
    expect(mockAnalyzeDiff).not.toHaveBeenCalled();
  });

  it('error path: creates AuditLog with status "error" and "rate limit exceeded" when rate limit exceeded', async () => {
    mockFetchDiff.mockResolvedValue('diff text');
    mockCheckRateLimit.mockResolvedValue(false);

    await ReviewerService.run(BASE_PAYLOAD);

    expect(mockAuditLogCreate).toHaveBeenCalledTimes(1);
    const call = mockAuditLogCreate.mock.calls[0][0] as Record<string, unknown>;
    expect(call.status).toBe('error');
    expect(call.errorMessage).toBe('rate limit exceeded');
    // Gemini should not have been called
    expect(mockAnalyzeDiff).not.toHaveBeenCalled();
  });
});
