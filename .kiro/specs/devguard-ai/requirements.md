# Requirements Document

## Introduction

DevGuard AI is an automated GitHub Pull Request security and code quality reviewer
designed as a portfolio-grade application for SDE internship candidates. It
integrates GitHub OAuth, GitHub Webhooks, and Google Gemini API to deliver
real-time, structured security and quality feedback directly on pull requests,
while surfacing review history and severity analytics through a Next.js dashboard.

The system targets individual developers or small teams who want automated,
AI-powered PR reviews without configuring a full CI/CD pipeline. It demonstrates
production-level concerns — HMAC signature verification, Redis deduplication,
rate limiting, structured LLM output, and audit logging — in a coherent, deployable
application.

## Glossary

| Term | Definition |
|---|---|
| **DevGuard AI** | The full application described in this document |
| **Dashboard** | The Next.js front-end served via App Router |
| **Backend** | The Node.js / Express.js API server |
| **Reviewer** | The subsystem that sends PR diffs to Gemini and posts review comments |
| **GitHub App / OAuth App** | The GitHub OAuth application used to authenticate users |
| **Connected Repository** | A GitHub repository the authenticated user has registered with DevGuard AI |
| **Webhook** | An HTTP POST sent by GitHub to `/api/webhooks/github` when a PR event occurs |
| **Delivery ID** | The unique `X-GitHub-Delivery` header value GitHub attaches to every webhook POST |
| **PR Diff** | The unified diff text returned by the GitHub Commits API for a pull request |
| **Review Comment** | A GitHub PR-level comment posted by DevGuard AI via the GitHub REST API |
| **Audit Log** | A MongoDB document recording the inputs, outputs, and metadata of one review run |
| **Severity** | A classification of an individual finding: `critical`, `high`, `medium`, `low`, or `info` |
| **Finding** | A single security vulnerability, anti-pattern, or edge-case item returned by Gemini |
| **Structured Schema** | The JSON schema passed to Gemini as a function-calling contract to constrain its output |
| **Redis** | In-memory data store used for webhook deduplication, rate limiting, and caching |
| **Mongoose** | The ODM library used to model MongoDB documents in the Backend |
| **HMAC SHA-256** | The keyed hash algorithm GitHub uses to sign webhook payloads |
| **Rate Limit** | A per-repository cap on how many Gemini review calls can be made in a time window |
| **Severity Breakdown** | An aggregate count of findings grouped by Severity for a repository or time range |

---

## Requirements

### Requirement 1: GitHub OAuth Authentication

**User Story:** As a developer, I want to sign in with my GitHub account so that DevGuard AI can act on my behalf to access repositories and post review comments.

#### Acceptance Criteria

1.1 WHEN a user visits the Dashboard and clicks "Sign in with GitHub", THE DevGuard AI system SHALL redirect the user to GitHub's OAuth authorization page with the required scopes (`repo`, `read:user`).

1.2 WHEN GitHub redirects back to the OAuth callback URL with a valid authorization code, THE DevGuard AI system SHALL exchange the code for an access token, create or update the user record in MongoDB, and establish an authenticated session.

1.3 IF the GitHub OAuth callback returns an error parameter, THEN THE DevGuard AI system SHALL redirect the user to the Dashboard login page and display a human-readable error message.

1.4 WHEN an authenticated user's session expires or the user clicks "Sign out", THE DevGuard AI system SHALL invalidate the session and redirect the user to the login page.

1.5 WHILE a user is not authenticated, THE DevGuard AI system SHALL restrict access to all Dashboard routes except the login page and return HTTP 401 for all protected API endpoints.

---

### Requirement 2: Repository Connection

**User Story:** As an authenticated developer, I want to connect my GitHub repositories so that DevGuard AI can receive webhook events and perform automated reviews on their pull requests.

#### Acceptance Criteria

2.1 WHEN an authenticated user opens the "Connect Repository" flow, THE DevGuard AI system SHALL list all GitHub repositories accessible to the user's OAuth token.

2.2 WHEN an authenticated user selects a repository and clicks "Connect", THE DevGuard AI system SHALL register a webhook on that repository via the GitHub REST API and persist a repository configuration document in MongoDB containing the repository ID, full name, webhook ID, and owner user reference.

2.3 IF the GitHub API returns an error during webhook registration (e.g., insufficient permissions or repository not found), THEN THE DevGuard AI system SHALL display the GitHub error message to the user and leave the repository unconnected.

2.4 WHEN an authenticated user clicks "Disconnect" on a connected repository, THE DevGuard AI system SHALL delete the GitHub webhook via the API, remove the repository configuration from MongoDB, and reflect the disconnected state in the Dashboard immediately.

2.5 THE DevGuard AI system SHALL display all connected repositories for the authenticated user on the Dashboard, showing repository full name, connection status, and the timestamp of the last processed PR review.

---

### Requirement 3: Webhook Reception and Verification

**User Story:** As a system operator, I want every incoming GitHub webhook to be verified for authenticity and deduplicated so that only legitimate, non-duplicate events trigger a review.

#### Acceptance Criteria

3.1 WHEN the Backend receives a POST to `/api/webhooks/github`, THE DevGuard AI system SHALL compute the HMAC SHA-256 signature of the raw request body using the configured webhook secret and compare it to the `X-Hub-Signature-256` header using a constant-time comparison.

3.2 IF the signature comparison fails or the `X-Hub-Signature-256` header is absent, THEN THE DevGuard AI system SHALL return HTTP 401 and not process the event further.

3.3 WHEN the Backend receives a webhook POST with a valid signature, THE DevGuard AI system SHALL check whether the `X-GitHub-Delivery` value already exists as a key in Redis.

3.4 IF the `X-GitHub-Delivery` value already exists in Redis, THEN THE DevGuard AI system SHALL return HTTP 200 and not process the event further.

3.5 WHEN the `X-GitHub-Delivery` value does not exist in Redis, THE DevGuard AI system SHALL store the value in Redis with a TTL of 24 hours and proceed to event routing.

3.6 WHEN the event type is not `pull_request` or the action is not `opened` or `synchronize`, THE DevGuard AI system SHALL return HTTP 200 and take no further action.

---

### Requirement 4: PR Diff Retrieval

**User Story:** As the system, I want to fetch the complete unified diff for a pull request so that the Reviewer has the full code change context needed to generate accurate findings.

#### Acceptance Criteria

4.1 WHEN a `pull_request` webhook event with action `opened` or `synchronize` passes verification, THE DevGuard AI system SHALL retrieve the PR diff by calling the GitHub REST API with `Accept: application/vnd.github.diff` for the relevant pull request number and repository.

4.2 IF the GitHub API returns a non-200 status when fetching the diff, THEN THE DevGuard AI system SHALL record an error entry in the Audit Log with the HTTP status code and not invoke the Gemini API.

4.3 WHEN the retrieved diff exceeds 50,000 characters, THE DevGuard AI system SHALL truncate the diff to the first 50,000 characters and append a truncation notice before passing it to the Reviewer.

---

### Requirement 5: AI-Powered PR Analysis via Gemini

**User Story:** As a developer, I want the system to automatically analyze each PR diff using Google Gemini and return structured findings so that I receive consistent, machine-readable security and quality feedback.

#### Acceptance Criteria

5.1 WHEN the Backend sends a PR diff to the Gemini API, THE DevGuard AI system SHALL include a system prompt defining the reviewer role and a Structured Schema that constrains Gemini output to a JSON array of findings, where each finding contains: `title` (string), `severity` (`critical` | `high` | `medium` | `low` | `info`), `category` (`security` | `quality` | `edge-case` | `performance` | `other`), `file` (string), `line` (number or null), `description` (string), and `suggestion` (string).

5.2 WHEN Gemini returns a valid structured response, THE DevGuard AI system SHALL parse the JSON array and validate that each finding conforms to the schema before passing findings downstream.

5.3 IF Gemini returns a malformed response or a response that fails schema validation, THEN THE DevGuard AI system SHALL retry the request once and, if the retry also fails, record an error in the Audit Log and skip posting a review comment.

5.4 WHILE processing a PR diff for a repository, THE DevGuard AI system SHALL enforce a per-repository rate limit of 10 Gemini API calls per hour using Redis, returning an error entry in the Audit Log and skipping the review when the limit is exceeded.

5.5 IF the Gemini API returns a network error or HTTP 5xx status, THEN THE DevGuard AI system SHALL retry the request once with a 2-second delay and record the final outcome in the Audit Log.

---

### Requirement 6: Review Comment Posting

**User Story:** As a developer, I want the AI findings posted directly on my GitHub PR as a formatted comment so that I can read and act on feedback without leaving GitHub.

#### Acceptance Criteria

6.1 WHEN the Reviewer produces a valid findings array, THE DevGuard AI system SHALL post a single PR review comment to the GitHub REST API (`POST /repos/{owner}/{repo}/issues/{pull_number}/comments`) using the authenticated installation token.

6.2 THE DevGuard AI system SHALL format the review comment as a Markdown document that includes: a header identifying the comment as generated by DevGuard AI, a summary line with total finding count and counts per severity level, and a collapsible section per finding showing title, severity badge, category, file, line (if available), description, and suggestion.

6.3 IF the GitHub API returns a non-200 status when posting the review comment, THEN THE DevGuard AI system SHALL record the HTTP status and response body in the Audit Log and not retry automatically.

6.4 WHEN the findings array is empty (no issues found), THE DevGuard AI system SHALL post a short "No issues found" confirmation comment to the PR.

---

### Requirement 7: Audit Logging

**User Story:** As a developer, I want every review run recorded in a database so that I can inspect past reviews, debug failures, and analyze trends over time.

#### Acceptance Criteria

7.1 WHEN a review run completes (successfully or with an error), THE DevGuard AI system SHALL create an Audit Log document in MongoDB containing: repository full name, PR number, PR title, head SHA, delivery ID, timestamp, status (`success` | `partial` | `error`), findings array (may be empty), error message (if applicable), Gemini model version used, and diff character count.

7.2 THE DevGuard AI system SHALL ensure that every Audit Log document is written within the same Backend request lifecycle that triggered the review, before the HTTP response is returned to GitHub.

7.3 WHEN queried via the Backend API, THE DevGuard AI system SHALL return Audit Log entries for a connected repository ordered by timestamp descending, with support for pagination using `page` and `limit` query parameters (default limit: 20, maximum: 100).

---

### Requirement 8: Dashboard PR Review History

**User Story:** As a developer, I want to browse the review history for each connected repository in the Dashboard so that I can track which PRs were reviewed and what issues were found.

#### Acceptance Criteria

8.1 WHEN an authenticated user selects a connected repository in the Dashboard, THE DevGuard AI system SHALL fetch and display a paginated list of Audit Log entries for that repository, showing PR number, PR title, review timestamp, status, and total finding count.

8.2 WHEN a user clicks on an Audit Log entry, THE DevGuard AI system SHALL display the full findings list for that review run, including each finding's title, severity, category, file, line, description, and suggestion.

8.3 WHILE the Dashboard is fetching Audit Log data from the Backend API, THE DevGuard AI system SHALL display a loading state and not show stale data from a previous repository selection.

8.4 IF the Backend API returns an error when fetching review history, THEN THE DevGuard AI system SHALL display an error message and a retry button in the Dashboard.

---

### Requirement 9: Dashboard Severity Breakdown Analytics

**User Story:** As a developer, I want to see aggregate severity counts for a connected repository so that I can quickly gauge the security posture of my codebase over time.

#### Acceptance Criteria

9.1 WHEN an authenticated user views a connected repository's analytics panel, THE DevGuard AI system SHALL display a Severity Breakdown chart showing the cumulative count of findings at each severity level (`critical`, `high`, `medium`, `low`, `info`) across all reviewed PRs.

9.2 THE DevGuard AI system SHALL compute the Severity Breakdown on the Backend via a MongoDB aggregation pipeline and return the result as a JSON object to the Dashboard.

9.3 WHEN no Audit Log entries exist for a repository, THE DevGuard AI system SHALL display zero counts for all severity levels rather than an empty or error state.

---

### Requirement 10: Dashboard Status Logs

**User Story:** As a developer, I want a status log view in the Dashboard so that I can check the processing outcome of recent webhook events and diagnose failures.

#### Acceptance Criteria

10.1 WHEN an authenticated user opens the status log view, THE DevGuard AI system SHALL return the 20 most recent Audit Log entries across all connected repositories via a GET request to `/api/status/recent`, ordered by timestamp descending.

10.2 THE DevGuard AI system SHALL include in each status log entry: repository full name, PR number, processing status (`success` | `partial` | `error`), timestamp, and a short error message when status is `error`.

10.3 WHEN an authenticated user clicks "Refresh" in the status log view, THE DevGuard AI system SHALL re-fetch the latest entries from the Backend and update the displayed list.

10.4 IF the Backend returns no entries, THE DevGuard AI system SHALL display an empty-state message indicating that no events have been processed yet.

---

### Requirement 11: Security and Configuration

**User Story:** As a system operator, I want all secrets managed via environment variables and sessions secured with standard cookies so that the application does not expose credentials or trust unverified data.

#### Acceptance Criteria

11.1 THE DevGuard AI system SHALL read all secrets (GitHub OAuth client secret, webhook secret, Gemini API key, MongoDB URI, Redis URL, session secret) exclusively from environment variables and SHALL NOT hard-code or commit any secret value.

11.2 WHEN the Backend starts, THE DevGuard AI system SHALL validate that all required environment variables are present and exit with a descriptive error message if any are missing.

11.3 THE DevGuard AI system SHALL enforce CORS on all API endpoints, allowing requests only from the configured Dashboard origin.

11.4 WHEN storing a user session after successful OAuth, THE DevGuard AI system SHALL issue a signed, HTTP-only cookie containing a session identifier and SHALL store the GitHub access token server-side in the session store, never in a client-accessible location.
