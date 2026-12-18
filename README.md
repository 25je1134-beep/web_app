# DevGuard AI

**AI-Powered GitHub Pull Request Reviewer**

DevGuard AI reviews pull requests as they arrive, verifies GitHub webhook
signatures, analyzes code changes, and posts actionable findings back to the
pull request. Review history and repository analytics are available in a
Next.js dashboard.

## Engineering highlights

- **Event-driven reviews:** GitHub pull request webhooks trigger reviews for
  opened and synchronized pull requests. HMAC SHA-256 verification uses the
  original request bytes before JSON parsing.
- **Reliable processing:** Redis supports webhook delivery idempotency and
  review rate limiting.
- **Structured AI analysis:** Gemini 3.5 Flash-Lite returns schema-constrained
  JSON findings from static analysis of changed code for security and
  code-quality issues.
- **Full review lifecycle:** The backend fetches pull request diffs, posts
  review comments to GitHub, and stores review records in MongoDB.
- **Analytics dashboard:** A Next.js interface displays repository status,
  review history, and findings.

## Architecture

```mermaid
flowchart LR
    GH[GitHub PR Webhook] --> API[Express API<br/>HMAC SHA-256 verification]
    API --> Redis[(Redis<br/>Idempotency and rate limits)]
    API --> Diff[GitHub Diff API]
    Diff --> Gemini[Gemini AI<br/>Structured JSON analysis]
    Gemini --> Comment[GitHub PR Comment]
    Gemini --> Mongo[(MongoDB<br/>Review history)]
    Mongo --> Dashboard[Next.js Analytics Dashboard]
```

## Tech stack

| Area | Technology |
| --- | --- |
| Web dashboard | Next.js |
| Language | TypeScript |
| Styling | Tailwind CSS |
| API and webhook processing | Node.js / Express |
| Review and repository data | MongoDB Atlas |
| Idempotency and rate limiting | Upstash Redis |
| AI analysis | Google Gemini API |
| Source control integration | GitHub OAuth & Webhooks |

## Local setup

### Prerequisites

- Node.js 20+ and npm
- A MongoDB database (local MongoDB or MongoDB Atlas)
- A Redis instance (local Redis or Upstash)
- A GitHub OAuth App
- A Google Gemini API key
- A public HTTPS tunnel URL when testing GitHub webhooks locally

### Configure environment

From the repository root, copy the example files:

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env.local
```

Fill in `backend/.env` with your GitHub OAuth credentials, Gemini API key,
MongoDB URI, Redis URL, and a long random `SESSION_SECRET`. Set
`GITHUB_WEBHOOK_SECRET` to the same secret configured for the GitHub webhook.
The checked-in defaults use local MongoDB and Redis addresses.

Set `WEBHOOK_PUBLIC_URL` to the public base URL of your HTTPS tunnel so GitHub
can reach your local backend. The backend registers the
`/api/webhooks/github` endpoint automatically. Configure
`GITHUB_CALLBACK_URL` to match the callback URL in your GitHub OAuth App.
`GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`.

`frontend/.env.local` defaults to `http://localhost:3001` for the backend API;
change `NEXT_PUBLIC_API_URL` if your backend uses a different address.

### Install and run

In one terminal:

```powershell
Set-Location backend
npm install
npm run dev
```

In a second terminal:

```powershell
Set-Location frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to use the dashboard. The
backend listens on port `3001` by default.

Run backend tests with:

```powershell
Set-Location backend
npm test
```
