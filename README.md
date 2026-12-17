# LendLoop — Neighborhood Tool-Lending Board

> **Borrow what you need. Lend what you don't.**

A full-stack neighborhood tool-lending application built with **Next.js (App Router)**, **TypeScript**, **Clerk**, **Convex**, and **n8n** workflow automation.

---

## Architecture

- **Frontend (`src/app/`):**
  - `/` — Public read-only catalog showing tool `name` and `category` only (zero owner PII), with a Clerk `"Sign in to lend or borrow"` entry point.
  - `/dashboard` — Authenticated workspace with category-filtered browsing, borrow date-range requests, `My Listings` CRUD, `My Requests`, `Incoming Requests` (approve/decline/mark returned), `Admin` moderation panel, and recent automation activity badges (e.g. `Reminder sent 2 days ago`).
- **Backend (`convex/`):**
  - `schema.ts` — Tables for `users`, `tools`, `loans`, and `automationLogs`.
  - `rbac.ts` — Server-side authorization helpers (`requireUser`, `requireAdmin`) enforced inside every Convex query/mutation.
  - `hmac.ts` — Web Crypto `HMAC-SHA256` signing and constant-time verification with a 5-minute timestamp replay window.
  - `http.ts` — Signed HTTP endpoints (`GET /api/overdue-loans`, `POST /api/reminder-status`) for n8n integration.
- **Automation (`n8n/workflows/` + `docker-compose.yml`):**
  1. `1-request-notification.json` — Verifies incoming HMAC-signed Convex webhooks and sends minimized notifications.
  2. `2-overdue-reminders.json` — Daily scheduled workflow fetching overdue loans, sending reminders, and writing back status idempotently.
  3. `3-error-handler.json` — Dedicated n8n Error Trigger workflow so failed executions are surfaced visibly and never fail silently.

---

## Local Setup

### 1. Prerequisites
- Node.js 20+
- Docker & Docker Compose (for self-hosted n8n)
- Clerk account + Convex project

### 2. Environment Variables
Copy `.env.example` to `.env.local` (for Next.js) and `.env` (for Docker Compose):
```bash
cp .env.example .env.local
cp .env.example .env
```
Fill in:
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_JWT_ISSUER_DOMAIN`
- `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL`, `CONVEX_SITE_URL`
- `N8N_WEBHOOK_SECRET` (generate with `openssl rand -hex 32`)
- `N8N_REQUEST_WEBHOOK_URL` (e.g. `http://localhost:5678/webhook/lendloop-request`)
- `LENDLOOP_ADMIN_EMAILS` (comma-separated admin emails)

Also set `CLERK_JWT_ISSUER_DOMAIN`, `N8N_WEBHOOK_SECRET`, `N8N_REQUEST_WEBHOOK_URL`, and `LENDLOOP_ADMIN_EMAILS` in your Convex deployment environment variables (`npx convex env set ...`).

### 3. Install & Run
```bash
npm install
npx convex dev        # Terminal 1: sync Convex schema & functions
npm run dev           # Terminal 2: start Next.js on http://localhost:3000
docker compose up -d  # Terminal 3: start n8n on http://localhost:5678
```
In n8n (`http://localhost:5678`), import the three JSON files from `n8n/workflows/` and activate them.

---

## Security & Data-Minimization Decisions

1. **Server-Side RBAC in Convex:** UI tabs hide admin/owner actions for convenience, but all permissions are strictly enforced in Convex mutations/queries (`convex/rbac.ts`, `convex/tools.ts`, `convex/loans.ts`, `convex/users.ts`):
   - `user` can edit/delete only their own listings and approve/decline/return only loans on their own tools.
   - `admin` can remove any listing, view all loans, and toggle `Trusted Lender` status.
2. **Bidirectional HMAC-SHA256 + Replay Protection:** Every webhook from Convex to n8n and every HTTP call from n8n to Convex includes `x-lendloop-timestamp` and `x-lendloop-signature` (`sha256=...`), verified with constant-time comparison and a 5-minute clock-skew window.
3. **Data Minimization:**
   - The public `listPublicTools` query returns only `{ _id, name, category }`.
   - Webhook notifications and `GET /api/overdue-loans` omit user email addresses and internal auth IDs, sending only display names, tool name, dates, and status.
4. **Idempotent Write-Backs & Zero Silent Failures:**
   - `POST /api/reminder-status` requires an `idempotencyKey` (`${loanId}:overdue:${todayIso}`) indexed in `automationLogs` so retries never create duplicate records.
   - Webhook failures in Convex are recorded in `automationLogs` (`status: "failed"`), and n8n workflows attach `retryOnFail` + `3-error-handler.json`.
5. **No Secrets in Code or Exported JSON:** All secrets are injected via environment variables.

---

## What I Would Change for Production

- **TLS & Private Networking:** Terminate HTTPS in front of n8n (e.g. reverse proxy / managed n8n) and use a dedicated secret manager (AWS Secrets Manager / Doppler) with periodic key rotation.
- **Email/Slack Delivery:** Replace the mock/console notification node in `n8n/workflows/` with a real transactional provider (Resend / Postmark / Slack) using n8n encrypted credentials.
- **Observability & Alerting:** Forward Convex and n8n error-handler events to Sentry or Datadog with PagerDuty/Slack alerting on repeated webhook failures.
- **Rate Limiting & Pagination:** Add cursor-based pagination on `tools` and `loans` queries and rate limiting on HTTP endpoints.
