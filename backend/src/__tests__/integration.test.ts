/**
 * Integration tests: Supertest + MongoMemoryServer + ioredis-mock
 * Requirements: 3.4, 5.4, 7.1, 1.5
 */

// ─── Environment setup (must happen before any imports that read env) ───────
process.env.GITHUB_WEBHOOK_SECRET = 'test-secret';
process.env.SESSION_SECRET = 'test-session-secret';
process.env.GEMINI_API_KEY = 'test-key';
// These are needed by validateEnv() in src/index.ts
process.env.GITHUB_CLIENT_ID = 'test-client-id';
process.env.GITHUB_CLIENT_SECRET = 'test-client-secret';
process.env.GITHUB_CALLBACK_URL = 'http://localhost:3001/api/auth/github/callback';
process.env.MONGODB_URI = 'will-be-replaced';
process.env.REDIS_URL = 'redis://localhost:6379';

// ─── Redis mock (must come before any module that imports redisClient) ──────
import RedisMock from 'ioredis-mock';

const mockRedis = new RedisMock();

jest.mock('../config/redis', () => ({
  redisClient: mockRedis,
}));

// ─── GitHub and Gemini service mocks ────────────────────────────────────────
jest.mock('../services/GitHubService');
jest.mock('../services/GeminiService');

// ─── Remaining imports ───────────────────────────────────────────────────────
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import * as os from 'node:os';
import supertest from 'supertest';
import crypto from 'crypto';
import express from 'express';
import session from 'express-session';
import { json as expressJson } from 'express';

import { verifySignature } from '../middleware/verifySignature';
import { deduplicateDelivery } from '../middleware/deduplicateDelivery';
import { User } from '../models/User';
import { Repository } from '../models/Repository';
import { AuditLog } from '../models/AuditLog';
import { GitHubService } from '../services/GitHubService';
import { GeminiService } from '../services/GeminiService';
import { requireAuth } from '../middleware/requireAuth';
import logsRouter from '../routes/logs';

import '../types/session';

const mockFetchDiff = GitHubService.fetchDiff as jest.MockedFunction<typeof GitHubService.fetchDiff>;
const mockPostComment = GitHubService.postComment as jest.MockedFunction<typeof GitHubService.postComment>;
const mockAnalyzeDiff = GeminiService.analyzeDiff as jest.MockedFunction<typeof GeminiService.analyzeDiff>;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function signBody(body: string | Buffer, secret: string): string {
  const buf = typeof body === 'string' ? Buffer.from(body) : body;
  const hex = crypto.createHmac('sha256', secret).update(buf).digest('hex');
  return `sha256=${hex}`;
}

const WEBHOOK_SECRET = process.env.GITHUB_WEBHOOK_SECRET!;

// ─── Test application factory ─────────────────────────────────────────────────

function buildApp() {
  const app = express();

  app.use(
    session({
      secret: process.env.SESSION_SECRET!,
      resave: false,
      saveUninitialized: false,
      cookie: { httpOnly: true, secure: false, sameSite: 'strict' },
    })
  );

  // Webhook route
  const webhookRouter = express.Router();
  webhookRouter.post(
    '/',
    verifySignature,
    // After verifySignature reads the stream, re-push the buffered body
    // so that express.json() can parse it
    (req, _res, next) => {
      if (req.rawBody) {
        try {
          req.body = JSON.parse(req.rawBody.toString('utf-8')) as unknown;
        } catch {
          req.body = {};
        }
      }
      next();
    },
    deduplicateDelivery,
    async (req, res) => {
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

      const repoFullName: string = req.body.repository?.full_name;
      const owner: string = req.body.repository?.owner?.login;
      const repo: string = req.body.repository?.name;
      const pullNumber: number = req.body.pull_request?.number;
      const prTitle: string = req.body.pull_request?.title;
      const headSha: string = req.body.pull_request?.head?.sha;
      const deliveryId = req.headers['x-github-delivery'] as string;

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

      const { ReviewerService } = await import('../services/ReviewerService');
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

  app.use('/api/webhooks', webhookRouter);
  app.use(expressJson());
  app.use('/api/logs', logsRouter);

  return app;
}

// ─── Shared webhook body factory ─────────────────────────────────────────────

function makeWebhookBody(opts: {
  repoFullName: string;
  deliveryId: string;
  action?: string;
}) {
  return {
    action: opts.action ?? 'opened',
    repository: {
      full_name: opts.repoFullName,
      name: opts.repoFullName.split('/')[1],
      owner: { login: opts.repoFullName.split('/')[0] },
    },
    pull_request: {
      number: 1,
      title: 'Test PR',
      head: { sha: 'abc123' },
    },
  };
}

// ─── Test suite ───────────────────────────────────────────────────────────────

let mongod: MongoMemoryServer;
let app: express.Application;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  process.env.MONGODB_URI = uri;
  // Pass the os adapter explicitly to work around Jest's vm context blocking dynamic imports
  // See: https://github.com/Automattic/mongoose/issues/16596
  await mongoose.connect(uri, { runtimeAdapters: { os } } as Parameters<typeof mongoose.connect>[1]);
  app = buildApp();
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  // Clear all collections
  await User.deleteMany({});
  await Repository.deleteMany({});
  await AuditLog.deleteMany({});
  await mockRedis.flushall();
  jest.clearAllMocks();

  // Default mocks
  mockFetchDiff.mockResolvedValue('diff text');
  mockAnalyzeDiff.mockResolvedValue([]);
  mockPostComment.mockResolvedValue({
    id: 1,
    html_url: 'http://example.com',
    body: '',
    created_at: '',
    updated_at: '',
  });
});

// Helper: insert a user and repository document, return both
async function seedRepoAndUser(repoFullName = 'acme/api') {
  const user = await User.create({
    githubId: 'u1',
    login: 'acme',
    avatarUrl: 'https://example.com/avatar.png',
    accessToken: 'gh-token',
  });
  const repoParts = repoFullName.split('/');
  const repository = await Repository.create({
    owner: user._id,
    githubRepoId: 1234,
    fullName: repoFullName,
    webhookId: 5678,
    lastReviewedAt: null,
  });
  return { user, repository };
}

// Helper: post a signed webhook
async function postWebhook(opts: {
  repoFullName: string;
  deliveryId: string;
  action?: string;
}) {
  const body = makeWebhookBody(opts);
  const bodyStr = JSON.stringify(body);
  const sig = signBody(bodyStr, WEBHOOK_SECRET);

  return supertest(app)
    .post('/api/webhooks')
    .set('Content-Type', 'application/json')
    .set('x-hub-signature-256', sig)
    .set('x-github-event', 'pull_request')
    .set('x-github-delivery', opts.deliveryId)
    .send(bodyStr);
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('Integration: full webhook pipeline', () => {
  it('full pipeline: valid signed webhook returns 200 and creates an AuditLog document', async () => {
    await seedRepoAndUser('acme/api');

    const res = await postWebhook({ repoFullName: 'acme/api', deliveryId: 'del-001' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');

    const count = await AuditLog.countDocuments({});
    expect(count).toBe(1);
  });

  it('deduplication: posting the same delivery ID twice creates only one AuditLog', async () => {
    await seedRepoAndUser('acme/api');

    await postWebhook({ repoFullName: 'acme/api', deliveryId: 'del-002' });
    await postWebhook({ repoFullName: 'acme/api', deliveryId: 'del-002' });

    const count = await AuditLog.countDocuments({});
    expect(count).toBe(1);
  });

  it('rate limit: 11th webhook creates an AuditLog with status "error" and "rate limit exceeded"', async () => {
    await seedRepoAndUser('acme/api');

    // Post 11 unique delivery IDs for the same repo
    for (let i = 1; i <= 11; i++) {
      await postWebhook({ repoFullName: 'acme/api', deliveryId: `del-rl-${i}` });
    }

    const logs = await AuditLog.find({}).sort({ createdAt: -1 }).lean();
    expect(logs.length).toBe(11);

    const errorLog = logs[0]; // most recent
    expect(errorLog.status).toBe('error');
    expect(errorLog.errorMessage).toBe('rate limit exceeded');
  });
});

describe('Integration: auth guard', () => {
  it('GET /api/logs/:repoId without a session returns 401', async () => {
    const fakeRepoId = new mongoose.Types.ObjectId().toString();
    const res = await supertest(app).get(`/api/logs/${fakeRepoId}`);
    expect(res.status).toBe(401);
  });
});
