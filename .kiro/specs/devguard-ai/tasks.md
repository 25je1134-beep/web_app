# Implementation Plan: DevGuard AI

## Overview

Implement DevGuard AI in 17 top-level groups, working from infrastructure outward to the UI. Each group is broken into leaf subtasks that map one-to-one with files or testable units. The backend webhook pipeline (groups 1–13) must be complete and passing before the Next.js dashboard (groups 14–17) is started.

## Tasks

- [x] 1. Project scaffolding and configuration
  - [ ] 1.1. Initialise the Backend as a Node.js / TypeScript project: `npm init`, install Express, Mongoose, ioredis, express-session, connect-mongo, cors, dotenv, and their `@types`
    _Requirements: 11.1_
  - [ ] 1.2. Initialise the Frontend as a Next.js 14 TypeScript project with Tailwind CSS using `create-next-app`
    _Requirements: 8.1_
  - [ ] 1.3. Create `.env.example` files in both projects listing every required environment variable with placeholder values
    _Requirements: 11.1, 11.2_
  - [ ] 1.4. Implement the Backend startup env-validation check: collect missing variable names and call `process.exit(1)` with a descriptive message
    _Requirements: 11.2_
  - [ ] 1.5. Wire up the MongoDB connection helper (connect on startup, log success/error) and the Redis client singleton using `ioredis`
    _Requirements: 7.1_
  - [ ] 1.6. Configure `express-session` with `connect-mongo` store, `httpOnly: true`, `secure: true` in production, `sameSite: 'strict'`, and `SESSION_SECRET`
    _Requirements: 11.4_
  - [ ] 1.7. Configure the CORS middleware to allow requests only from the configured Dashboard origin
    _Requirements: 11.3_

- [ ] 2. Data models
  - [ ] 2.1. Define the `User` Mongoose schema (`githubId`, `login`, `avatarUrl`, `accessToken`, timestamps) with a unique index on `githubId`
    _Requirements: 1.2_
  - [ ] 2.2. Define the `Repository` Mongoose schema (`owner` ref, `githubRepoId`, `fullName`, `webhookId`, `lastReviewedAt`) with indexes on `owner` and unique on `fullName`
    _Requirements: 2.2_
  - [ ] 2.3. Define the `AuditLog` Mongoose schema with the embedded `Finding` sub-schema, compound index on `{ repoFullName, createdAt: -1 }`, and unique index on `deliveryId`
    _Requirements: 7.1_

- [ ] 3. Backend middleware
  - [ ] 3.1. Implement `verifySignature` middleware: capture raw body buffer before `express.json()`, compute `sha256=<hex>` HMAC, compare using `crypto.timingSafeEqual`, return 401 on failure
    _Requirements: 3.1, 3.2_
  - [ ] 3.2. Implement `deduplicateDelivery` middleware: read `X-GitHub-Delivery`, run Redis `SET NX EX 86400`, return 200 immediately if the key already existed
    _Requirements: 3.3, 3.4, 3.5_
  - [ ] 3.3. Implement `requireAuth` middleware: check `req.session.userId`, return 401 JSON if absent
    _Requirements: 1.5_

- [ ] 4. GitHub OAuth and auth routes
  - [ ] 4.1. Implement `GET /api/auth/github`: build the GitHub OAuth URL with `repo` and `read:user` scopes and redirect
    _Requirements: 1.1_
  - [ ] 4.2. Implement `GET /api/auth/github/callback`: exchange code for token, upsert User in MongoDB, set session, redirect to `/dashboard`; on error param redirect to `/` with error message
    _Requirements: 1.2, 1.3_
  - [ ] 4.3. Implement `POST /api/auth/logout`: destroy session and redirect to `/`
    _Requirements: 1.4_
  - [ ] 4.4. Implement `GET /api/auth/me` (protected): return `{ login, avatarUrl }` for the session user
    _Requirements: 1.5_

- [ ] 5. `GitHubService`
  - [ ] 5.1. Implement `listUserRepos(token)`: `GET /user/repos?per_page=100`
    _Requirements: 2.1_
  - [ ] 5.2. Implement `createWebhook(owner, repo, token, secret)`: POST to `/repos/{owner}/{repo}/hooks` with `pull_request` event and the webhook secret
    _Requirements: 2.2_
  - [ ] 5.3. Implement `deleteWebhook(owner, repo, hookId, token)`: DELETE `/repos/{owner}/{repo}/hooks/{id}`
    _Requirements: 2.4_
  - [ ] 5.4. Implement `fetchDiff(owner, repo, pullNumber, token)`: GET pull request with `Accept: application/vnd.github.diff`, return diff string
    _Requirements: 4.1_
  - [ ] 5.5. Implement `postComment(owner, repo, pullNumber, body, token)`: POST to `/repos/{owner}/{repo}/issues/{pull_number}/comments`
    _Requirements: 6.1_

- [ ] 6. Repository routes
  - [ ] 6.1. Implement `GET /api/repos` (protected): query `Repository` by `owner`, return array with `lastReviewedAt`
    _Requirements: 2.5_
  - [ ] 6.2. Implement `POST /api/repos` (protected): call `GitHubService.createWebhook`, save `Repository`, return 201; on GitHub error return 422 with the error message
    _Requirements: 2.2, 2.3_
  - [ ] 6.3. Implement `DELETE /api/repos/:repoId` (protected): call `GitHubService.deleteWebhook`, delete `Repository`, return 204
    _Requirements: 2.4_

- [ ] 7. `GeminiService`
  - [ ] 7.1. Implement `analyzeDiff(diff)`: call `@google/generative-ai` with the system prompt, diff as user content, and the `responseSchema`; parse and return `Finding[]`
    _Requirements: 5.1, 5.2_
  - [ ] 7.2. Add the retry wrapper: on 5xx or JSON parse failure, wait 2 seconds and retry once; on second failure throw a typed `GeminiError`
    _Requirements: 5.3, 5.5_
  - [ ] 7.3. Implement `validateFindings(raw)`: check each object against required fields and enum values, throw on any invalid item
    _Requirements: 5.2_

- [ ] 8. Per-repository rate limit helper
  - [ ] 8.1. Implement `checkRateLimit(repoFullName)`: Redis `INCR devguard:rl:{repoFullName}`, set `EXPIRE 3600` on the first increment, return `false` when counter exceeds 10
    _Requirements: 5.4_

- [ ] 9. Review comment formatter
  - [ ] 9.1. Implement `formatReviewComment(findings, meta)`: produce the Markdown body with summary line, one `<details>` block per finding, and the footer
    _Requirements: 6.2_
  - [ ] 9.2. Handle the empty-findings case: return the "✅ No issues found" short comment
    _Requirements: 6.4_

- [ ] 10. `ReviewerService`
  - [ ] 10.1. Implement `ReviewerService.run(payload)`: orchestrate fetch diff → check rate limit → Gemini analysis → format comment → post comment → save AuditLog; write an error AuditLog entry and return early at each failure point
    _Requirements: 4.1, 4.2, 4.3, 5.4, 6.1, 6.3, 7.1, 7.2_

- [ ] 11. Webhook route
  - [ ] 11.1. Register `verifySignature` and `deduplicateDelivery` on `POST /api/webhooks/github` before `express.json()`
    _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_
  - [ ] 11.2. Implement the event router: return 200 for non-`pull_request` or non-`opened`/`synchronize` events; otherwise call `ReviewerService.run()` and return 200
    _Requirements: 3.6, 4.1_

- [ ] 12. Audit log, analytics, and status routes
  - [ ] 12.1. Implement `GET /api/logs/:repoId` (protected): query `AuditLog` sorted `createdAt: -1` with `page`/`limit` pagination (default 20, max 100)
    _Requirements: 7.3_
  - [ ] 12.2. Implement `GET /api/analytics/:repoId/severity` (protected): MongoDB aggregation pipeline that unwinds findings and groups by severity, zero-fills missing levels
    _Requirements: 9.2_
  - [ ] 12.3. Implement `GET /api/status/recent` (protected): return the 20 most recent AuditLog documents across all repos owned by the session user
    _Requirements: 10.1, 10.2_

- [ ] 13. Backend tests
  - [ ] 13.1. Write unit tests for `verifySignature`: valid signature passes, tampered body returns 401, missing header returns 401
    _Requirements: 3.1, 3.2_
  - [ ] 13.2. Write property-based tests for `verifySignature` using `fast-check` (1 000 iterations): sign-then-verify always passes; mutated body always fails; different secret always fails
    _Requirements: 3.1, 3.2_
  - [ ] 13.3. Write unit tests for `deduplicateDelivery` using `ioredis-mock`: first delivery proceeds, second returns 200
    _Requirements: 3.3, 3.4, 3.5_
  - [ ] 13.4. Write unit tests for `GeminiService` with mocked SDK: valid schema passes, malformed JSON triggers retry, second failure throws `GeminiError`
    _Requirements: 5.2, 5.3, 5.5_
  - [ ] 13.5. Write property-based tests for `validateFindings` using `fast-check` (1 000 iterations): valid objects pass; objects missing any required field or containing invalid enum values are rejected
    _Requirements: 5.2, 5.3_
  - [ ] 13.6. Write snapshot tests for `formatReviewComment`: multi-finding body matches snapshot; empty-findings body matches snapshot
    _Requirements: 6.2, 6.4_
  - [ ] 13.7. Write unit tests for `ReviewerService` with mocked `GitHubService` and `GeminiService`: assert AuditLog shape for success, partial (comment fails), and error (diff fetch fails)
    _Requirements: 7.1, 7.2_
  - [ ] 13.8. Write integration tests with Supertest + `mongodb-memory-server` + `ioredis-mock`: full pipeline creates AuditLog; duplicate delivery creates no new entry; 11th rate-limit call creates error entry; protected route without session returns 401
    _Requirements: 3.4, 5.4, 7.1, 1.5_

- [ ] 14. Next.js Dashboard — foundation
  - [ ] 14.1. Implement root `layout.tsx` and login `page.tsx`: "Sign in with GitHub" button linking to `/api/auth/github`; redirect to `/dashboard` when session cookie is present
    _Requirements: 1.1_
  - [ ] 14.2. Implement `dashboard/layout.tsx` auth guard as a Server Component: call `/api/auth/me`, redirect to `/` on 401
    _Requirements: 1.5_
  - [ ] 14.3. Implement `SeverityBadge` client component: colour-coded pill mapping severity to Tailwind classes
    _Requirements: 8.2_

- [ ] 15. Next.js Dashboard — repositories
  - [ ] 15.1. Implement `RepoList` Server Component: fetch `GET /api/repos`, render a card per repository with full name, status, and `lastReviewedAt`
    _Requirements: 2.5_
  - [ ] 15.2. Implement `ConnectRepoModal` Client Component: list accessible repos via Backend, POST selected repo, show GitHub error on failure
    _Requirements: 2.1, 2.2, 2.3_
  - [ ] 15.3. Add Disconnect button to each repo card: call `DELETE /api/repos/:repoId` and refresh list on success
    _Requirements: 2.4_

- [ ] 16. Next.js Dashboard — review history
  - [ ] 16.1. Implement `ReviewHistoryTable` Server Component: fetch `GET /api/logs/:repoId`, render paginated rows with PR number, title, timestamp, status badge, and finding count; show loading and error states
    _Requirements: 8.1, 8.3, 8.4_
  - [ ] 16.2. Implement `FindingDrawer` Client Component: open on row click, display all finding fields with `SeverityBadge`
    _Requirements: 8.2_

- [ ] 17. Next.js Dashboard — analytics and status
  - [ ] 17.1. Implement `SeverityChart` Client Component: fetch `GET /api/analytics/:repoId/severity`, render a Recharts `BarChart` with one bar per severity level including zero-count bars
    _Requirements: 9.1, 9.3_
  - [ ] 17.2. Implement `StatusLogTable` Client Component: fetch `GET /api/status/recent` on mount, render rows with repo, PR, status badge, timestamp, and error message; Refresh button re-fetches; show empty-state message when list is empty
    _Requirements: 10.1, 10.2, 10.3, 10.4_

## Notes

- Groups 1–13 form the backend and can be developed and tested independently of the frontend.
- Groups 14–17 require the backend to be running; use `NEXT_PUBLIC_API_URL=http://localhost:3001` during local development.
- Property-based tests in tasks 13.2 and 13.5 require `fast-check` as a dev dependency on the backend.
- The `mongodb-memory-server` and `ioredis-mock` packages are test-only dev dependencies; do not add them to production dependencies.
- Task 13.8 (integration tests) acts as the backend acceptance checkpoint before dashboard work begins.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3"] },
    { "id": 1, "tasks": ["1.4", "1.5", "1.6", "1.7"] },
    { "id": 2, "tasks": ["2.1", "2.2", "2.3"] },
    { "id": 3, "tasks": ["3.1", "3.2", "3.3", "4.1", "4.2", "4.3", "4.4"] },
    { "id": 4, "tasks": ["5.1", "5.2", "5.3", "5.4", "5.5"] },
    { "id": 5, "tasks": ["6.1", "6.2", "6.3", "7.1", "7.2", "7.3", "8.1", "9.1", "9.2"] },
    { "id": 6, "tasks": ["10.1"] },
    { "id": 7, "tasks": ["11.1", "11.2"] },
    { "id": 8, "tasks": ["12.1", "12.2", "12.3"] },
    { "id": 9, "tasks": ["13.1", "13.2", "13.3", "13.4", "13.5", "13.6", "13.7", "13.8"] },
    { "id": 10, "tasks": ["14.1", "14.2", "14.3"] },
    { "id": 11, "tasks": ["15.1", "15.2", "15.3"] },
    { "id": 12, "tasks": ["16.1", "16.2"] },
    { "id": 13, "tasks": ["17.1", "17.2"] }
  ]
}
```
