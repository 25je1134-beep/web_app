# Design Document

## Overview

DevGuard AI is a two-process application: a **Next.js 14 App Router** front-end (Dashboard) and a **Node.js / Express.js** back-end (Backend). The two processes communicate over a private REST API secured by a shared session cookie. GitHub drives the system through two channels: OAuth for user authentication and Webhooks for PR event delivery. Google Gemini provides the AI analysis via its function-calling / structured-output API.

The key design philosophy is **simplicity with production correctness**. Every subsystem is a plain function or Express middleware — no event buses, no queues, no microservices. Redis is used only for two narrow purposes (webhook deduplication and per-repository rate limiting), keeping operational complexity low while demonstrating real-world safety patterns.

---

## Key Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Session mechanism | `express-session` + `connect-mongo` (MongoDB session store), HTTP-only signed cookie | No JWT rotation complexity; sessions are server-side so the GitHub token never touches the client |
| Webhook processing | Synchronous within the Express request handler | Keeps the lifecycle simple; GitHub expects a response within 10 s, and Gemini latency is typically < 5 s |
| Gemini integration | `@google/generative-ai` SDK with `responseSchema` (JSON mode) | Guarantees structured output without prompt-only hacks |
| Diff size cap | 50 000 characters, hard truncate + notice | Avoids Gemini context-window errors on large PRs |
| Rate limiting | Redis `INCR` + `EXPIRE` sliding counter, 10 calls / repo / hour | Simple, accurate, no external library required |
| Dashboard data fetching | Next.js Server Components + `fetch` to Backend API | No client-side state manager needed for read-heavy pages |
| Status log | REST polling endpoint `/api/status/recent` | Simpler than SSE; sufficient for a portfolio MVP |
| Severity chart | Recharts `BarChart` (client component) | Lightweight, well-documented, no D3 complexity |
| ORM | Mongoose | Familiar to Node.js audience; schema validation at the model layer |

---

## Architecture

```mermaid
flowchart TD
    subgraph Client["Browser"]
        D[Next.js Dashboard\nApp Router]
    end

    subgraph Backend["Express Backend :3001"]
        A[Auth Router\n/api/auth]
        R[Repos Router\n/api/repos]
        W[Webhook Handler\n/api/webhooks/github]
        L[Audit Log Router\n/api/logs]
        S[Status Router\n/api/status/recent]
        RV[Reviewer Service]
    end

    subgraph External
        GH[GitHub API\nOAuth + REST]
        GM[Google Gemini API]
    end

    subgraph Storage
        MG[(MongoDB)]
        RD[(Redis)]
    end

    D -- session cookie --> A
    D -- session cookie --> R
    D -- session cookie --> L
    D -- session cookie --> S
    GH -- webhook POST --> W
    W --> RD
    W --> RV
    RV --> GH
    RV --> GM
    RV --> MG
    A --> GH
    A --> MG
    R --> GH
    R --> MG
    L --> MG
    S --> MG
```

### Request Flows

**OAuth login:**
1. Dashboard redirects browser to `GET /api/auth/github` → Backend redirects to GitHub.
2. GitHub redirects to `GET /api/auth/github/callback` → Backend exchanges code, upserts User in MongoDB, sets session cookie, redirects to Dashboard `/dashboard`.

**Webhook review pipeline:**
1. GitHub POSTs to `POST /api/webhooks/github`.
2. `verifySignature` middleware checks HMAC SHA-256.
3. `deduplicateDelivery` middleware checks/sets Redis key.
4. Event router filters for `pull_request` + `opened`/`synchronize`.
5. `ReviewerService.run()` fetches diff → calls Gemini → posts GitHub comment → saves Audit Log.
6. Handler returns HTTP 200 to GitHub.

---

## Components and Interfaces

### Backend

#### `src/middleware/verifySignature.ts`
Reads raw body buffer (registered before `express.json()`), computes `sha256=<hex>` using `crypto.timingSafeEqual`, rejects with 401 on mismatch.

#### `src/middleware/deduplicateDelivery.ts`
Reads `X-GitHub-Delivery` header. Issues `SET NX EX 86400` to Redis. Returns 200 immediately if key already existed.

#### `src/middleware/requireAuth.ts`
Checks `req.session.userId`. Returns 401 JSON if absent. Used on all non-webhook API routes.

#### `src/services/ReviewerService.ts`
Single public method: `run(payload: WebhookPayload): Promise<void>`

Internal steps:
1. `fetchDiff(owner, repo, pullNumber, token)` — GitHub REST, `Accept: application/vnd.github.diff`
2. `checkRateLimit(repoFullName)` — Redis `INCR` / `EXPIRE`
3. `analyzeWithGemini(diff, prMeta)` — Gemini SDK, structured schema, one retry
4. `postReviewComment(owner, repo, pullNumber, findings, token)` — formats Markdown, calls GitHub REST
5. `saveAuditLog(data)` — Mongoose `AuditLog.create()`

#### `src/services/GeminiService.ts`
Wraps `@google/generative-ai`. Accepts a diff string, returns `Finding[]`. Uses `generationConfig.responseSchema` to enforce the finding schema. Implements one retry with 2-second delay on 5xx or parse failure.

**Finding schema passed to Gemini:**
```json
{
  "type": "array",
  "items": {
    "type": "object",
    "properties": {
      "title":       { "type": "string" },
      "severity":    { "type": "string", "enum": ["critical","high","medium","low","info"] },
      "category":    { "type": "string", "enum": ["security","quality","edge-case","performance","other"] },
      "file":        { "type": "string" },
      "line":        { "type": ["number","null"] },
      "description": { "type": "string" },
      "suggestion":  { "type": "string" }
    },
    "required": ["title","severity","category","file","description","suggestion"]
  }
}
```

#### `src/services/GitHubService.ts`
Thin wrapper around GitHub REST:
- `listUserRepos(token)` → `GET /user/repos`
- `createWebhook(owner, repo, token, secret)` → `POST /repos/{owner}/{repo}/hooks`
- `deleteWebhook(owner, repo, hookId, token)` → `DELETE /repos/{owner}/{repo}/hooks/{id}`
- `fetchDiff(owner, repo, pullNumber, token)` → `GET /repos/{owner}/{repo}/pulls/{pull_number}` with diff accept header
- `postComment(owner, repo, pullNumber, body, token)` → `POST /repos/{owner}/{repo}/issues/{pull_number}/comments`

#### Express Routers

| File | Prefix | Routes |
|---|---|---|
| `src/routes/auth.ts` | `/api/auth` | `GET /github`, `GET /github/callback`, `POST /logout`, `GET /me` |
| `src/routes/repos.ts` | `/api/repos` | `GET /`, `POST /`, `DELETE /:repoId` |
| `src/routes/webhooks.ts` | `/api/webhooks` | `POST /github` |
| `src/routes/logs.ts` | `/api/logs` | `GET /:repoId?page&limit` |
| `src/routes/analytics.ts` | `/api/analytics` | `GET /:repoId/severity` |
| `src/routes/status.ts` | `/api/status` | `GET /recent` |

---

### Frontend (Next.js App Router)

#### Route structure

```
app/
  layout.tsx              # Root layout, session provider
  page.tsx                # Login page (redirects authenticated users)
  dashboard/
    layout.tsx            # Auth guard (server component, redirects to / if no session)
    page.tsx              # Repository list + connect flow
    repos/
      [repoId]/
        page.tsx          # PR review history (paginated)
        analytics/
          page.tsx        # Severity breakdown chart
    status/
      page.tsx            # Status log (refresh button)
```

#### Key components

| Component | Type | Purpose |
|---|---|---|
| `RepoList` | Server Component | Fetches connected repos from `/api/repos`, renders cards |
| `ConnectRepoModal` | Client Component | Lists GitHub repos, POST to `/api/repos` on connect |
| `ReviewHistoryTable` | Server Component | Paginated Audit Log entries for a repo |
| `FindingDrawer` | Client Component | Slide-over panel showing full finding detail |
| `SeverityChart` | Client Component | Recharts `BarChart` driven by `/api/analytics/:repoId/severity` |
| `StatusLogTable` | Client Component | Renders `/api/status/recent` response, Refresh button triggers re-fetch |
| `SeverityBadge` | Client Component | Colour-coded pill: critical=red, high=orange, medium=yellow, low=blue, info=gray |

---

## Data Models

### `User`
```typescript
{
  _id: ObjectId,
  githubId: string,          // GitHub numeric user ID
  login: string,             // GitHub username
  avatarUrl: string,
  accessToken: string,       // encrypted at rest (AES-256-GCM via env key)
  createdAt: Date,
  updatedAt: Date
}
```
Index: `{ githubId: 1 }` unique.

### `Repository`
```typescript
{
  _id: ObjectId,
  owner: ObjectId,           // ref User
  githubRepoId: number,
  fullName: string,          // "owner/repo"
  webhookId: number,         // GitHub webhook ID for deletion
  lastReviewedAt: Date | null,
  createdAt: Date
}
```
Index: `{ owner: 1 }`, `{ fullName: 1 }` unique.

### `AuditLog`
```typescript
{
  _id: ObjectId,
  repoFullName: string,
  prNumber: number,
  prTitle: string,
  headSha: string,
  deliveryId: string,
  status: 'success' | 'partial' | 'error',
  findings: Finding[],       // embedded array
  errorMessage: string | null,
  geminiModel: string,
  diffCharCount: number,
  createdAt: Date
}
```
Indexes: `{ repoFullName: 1, createdAt: -1 }`, `{ deliveryId: 1 }` unique.

### `Finding` (embedded in AuditLog)
```typescript
{
  title: string,
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info',
  category: 'security' | 'quality' | 'edge-case' | 'performance' | 'other',
  file: string,
  line: number | null,
  description: string,
  suggestion: string
}
```

---

## Review Comment Format

The Markdown body posted to GitHub follows this template:

```markdown
## 🛡️ DevGuard AI Review

**Found N issue(s):** 🔴 C critical · 🟠 H high · 🟡 M medium · 🔵 L low · ⚪ I info

---

<details>
<summary>🔴 [CRITICAL] SQL Injection in userQuery · `src/db.js:42`</summary>

**Category:** security  
**File:** `src/db.js` · **Line:** 42  

**Description:** User input is concatenated directly into the SQL string…  

**Suggestion:** Use parameterized queries via `db.query('SELECT … WHERE id = ?', [userId])`.

</details>

<!-- repeated per finding -->

---
*Generated by [DevGuard AI](https://github.com) · gemini-3.5-flash-lite · 2 847 chars reviewed*
```

When the findings array is empty:
```markdown
## 🛡️ DevGuard AI Review

✅ No issues found in this pull request.
```

---

## Error Handling

| Scenario | Behaviour |
|---|---|
| Missing `X-Hub-Signature-256` | 401, no processing |
| Signature mismatch | 401, no processing |
| Duplicate delivery ID | 200, no processing |
| Non-PR event or non-open/sync action | 200, no processing |
| GitHub diff fetch fails (non-200) | AuditLog status=`error`, errorMessage=HTTP status, no Gemini call |
| Diff > 50 000 chars | Truncate + append notice, continue |
| Rate limit exceeded (> 10/repo/hr) | AuditLog status=`error`, errorMessage="rate limit exceeded", no Gemini call, 200 to GitHub |
| Gemini returns malformed JSON | Retry once; on second failure: AuditLog status=`error`, no comment posted |
| Gemini 5xx / network error | 2-second delay, retry once; AuditLog records final outcome |
| GitHub comment POST fails | AuditLog status=`partial`, errorMessage=GitHub response body |
| MongoDB write fails | Log error to stderr; return 500 to GitHub (GitHub will retry with the same delivery ID, which will be deduplicated) |
| Missing env vars on startup | `process.exit(1)` with list of missing variable names |

---

## Testing Strategy

Property-based testing does not add value here because the core behavior is I/O orchestration with external APIs (GitHub, Gemini, MongoDB, Redis) rather than pure computation. The appropriate test strategy is:

**Unit tests** (Jest + `ts-jest`):
- `verifySignature` middleware: valid sig passes, tampered body fails, missing header fails, timing-safe comparison (no short-circuit on length mismatch).
- `deduplicateDelivery` middleware: first delivery proceeds, second delivery returns 200 immediately.
- `GeminiService`: mock SDK; valid schema passes, malformed JSON triggers retry, second failure records error.
- `ReviewerService`: mock `GitHubService` and `GeminiService`; assert correct Audit Log shape for success, partial, and error outcomes.
- Markdown formatter: snapshot test for a multi-finding body and an empty-findings body.

**Integration tests** (Supertest against in-process Express app, `mongodb-memory-server`, `ioredis-mock`):
- Full webhook pipeline: POST to `/api/webhooks/github` with valid signature → Audit Log created in MongoDB → GitHub comment mock called.
- Deduplication: second POST with same delivery ID → no additional Audit Log created.
- Rate limit: 11th call within an hour window → Audit Log error entry, no Gemini call.
- Auth middleware: protected route with no session → 401.

**E2E tests** (Playwright, optional):
- Login → connect repo → view empty dashboard → verify status log shows empty state.

---

## Correctness Properties

The two subsystems with algorithmic, non-trivial invariants that benefit from property-based testing are the **HMAC signature verifier** and the **Gemini response schema validator**.

### Property 1: Signature Verification Soundness

For any payload `body: Buffer` and secret `s: string`, signing `body` with `s` and immediately verifying with the same `s` always passes; verifying with any mutated body or different secret always fails.

**Validates: Requirements 3.1, 3.2**

```
∀ body, secret:
  verify(body, sign(body, secret), secret) === true

∀ body, secret, body' ≠ body:
  verify(body', sign(body, secret), secret) === false

∀ body, secret, secret' ≠ secret:
  verify(body, sign(body, secret), secret') === false
```

Library: `fast-check` (TypeScript). Minimum 1 000 iterations. Generator: arbitrary `Uint8Array` body, arbitrary non-empty string secret.

### Property 2: Finding Schema Validation Completeness

For any object returned by Gemini, the validator accepts it if and only if all required fields are present with conforming types; any missing required field or out-of-enum value is rejected.

**Validates: Requirements 5.2, 5.3**

```
∀ obj with all required fields and valid enum values:
  validateFinding(obj) === valid

∀ obj missing any required field OR containing an invalid enum value:
  validateFinding(obj) === invalid
```

Library: `fast-check`. Minimum 1 000 iterations. Generators: `fc.record` for valid findings, `fc.record` with one field dropped or one enum replaced with an arbitrary string for invalid findings.

---

## Environment Variables

| Variable | Used by | Purpose |
|---|---|---|
| `GITHUB_CLIENT_ID` | Backend | OAuth app client ID |
| `GITHUB_CLIENT_SECRET` | Backend | OAuth app client secret |
| `GITHUB_WEBHOOK_SECRET` | Backend | HMAC signing secret |
| `GEMINI_API_KEY` | Backend | Google Gemini API key |
| `MONGODB_URI` | Backend | MongoDB connection string |
| `REDIS_URL` | Backend | Redis connection string |
| `SESSION_SECRET` | Backend | `express-session` signing key |
| `NEXT_PUBLIC_API_URL` | Frontend | Backend base URL for `fetch` calls |
| `NEXTAUTH_URL` | Frontend | OAuth callback base URL (if using NextAuth) |
| `NODE_ENV` | Both | `development` / `production` |
