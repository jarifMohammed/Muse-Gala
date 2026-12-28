# Muse Gala — Multi-Sided Luxury Dress Rental Marketplace

[![CI](https://github.com/jarifMohammed/Muse-Gala/actions/workflows/ci.yml/badge.svg)](https://github.com/jarifMohammed/Muse-Gala/actions/workflows/ci.yml)

> **NDA & Portfolio Note:** This README summarizes the engineering architecture, trade-offs, and technical decisions visible in this repository without disclosing private credentials, customer PII, revenue metrics, or confidential business operations.

## Problem Statement

Peer-to-peer luxury fashion rental creates coordination problems that standard single-vendor e-commerce does not face:

1. **Duplicate Charges & Unreliable Webhooks:** Retried checkout submissions or out-of-order Stripe webhook deliveries can double-charge renters or leave booking/payment states out of sync.
2. **Multi-Lender Fulfillment & SLA Enforcement:** A single garment design (`MasterDress`) can be fulfilled by multiple independent lenders. When a lender misses their response window or rejects a booking, the order must automatically fail over to the next cheapest eligible lender without double-allocating or pinging lenders overnight.
3. **Marketplace Onboarding State Drift:** Stripe Connect onboarding webhooks can arrive partially populated or out of order, risking premature payout eligibility.
4. **Cross-Portal Operational Consistency:** Customers, lenders, and operations admins each need tailored workflows backed by a single source of truth, real-time messaging, and strict RBAC data isolation.

---

## Architecture Overview

```mermaid
flowchart LR
    subgraph Clients["Next.js 14 + TypeScript Frontends"]
        W["Customer Website\n(muse_gala_website)"]
        L["Lender Portal\n(muse_gala_lender_dashboard)"]
        A["Admin Dashboard\n(muse_gala_admin_dashboard)"]
    end

    subgraph API["Node.js / Express Backend (muse-gala-backend)"]
        MW["Security & Tracing\nHelmet, CORS allowlist,\nmongoSanitize, Rate Limit, X-Request-Id"]
        WH["Raw-Body Stripe Webhooks\n/api/v1/webhook/main\n/api/v1/webhook/connected"]
        SVC["Domain Services\nBooking, SLA Reallocation,\nPayments, KYC, Disputes"]
        WS["Socket.IO\nPersonal + Chat Rooms"]
        CRON["Scheduled Jobs\nSLA Worker, Return Reminders,\nOverdue Escalation"]
    end

    subgraph Data["Persistence & External Services"]
        DB[("MongoDB\n(Mongoose + Transactions)")]
        STR["Stripe Connect\nCheckout, SetupIntent, Identity"]
        MED["Cloudinary\nMedia Storage"]
        EM["Resend / Nodemailer\nTransactional Email"]
    end

    Clients --> MW --> SVC
    Clients <--> WS
    STR --> WH --> SVC
    SVC --> DB
    SVC --> STR
    SVC --> MED
    SVC --> EM
    CRON --> SVC
```

---

## Key Engineering Decisions

### 1. Stripe Checkout Idempotency Keys & Pending Payment Reuse
In `muse-gala-backend/src/entities/Payment/Booking/payment.service.js`, checkout session creation looks up an existing `Pending` payment for the booking before creating a new record and passes `idempotencyKey: payment._id.toString()` to `stripe.checkout.sessions.create`. Repeated checkout clicks return the same Stripe session rather than creating duplicate payment intents.

### 2. Raw-Body Webhook Verification & Idempotent Connected-Account Reconciliation
- Webhook routes (`/api/v1/webhook/main` and `/api/v1/webhook/connected`) are mounted **before** `express.json()` using `express.raw()` so HMAC signature validation via `stripe.webhooks.constructEvent` operates on the exact byte payload.
- In `accountWebhook.js`, connected-account handlers (`account.updated`, `capability.updated`) deliberately **pull fresh state** via `stripe.accounts.retrieve(stripeAccountId)` and overwrite onboarding flags idempotently rather than trusting potentially partial or stale webhook event snapshots. `stripeOnboardingCompleted` flips to `true` only when both `charges_enabled` and `payouts_enabled` are true.

### 3. Transactional Lender Reallocation & Post-Commit Notification Boundary
`reallocateBookingService` wraps lender history archival, attempt-limit enforcement (max 5 attempts), next-cheapest eligible lender selection, and SLA timestamp recalculation inside a **MongoDB multi-document transaction** (`mongoose.startSession()` / `startTransaction()`).

- **Current boundary:** Lender notification emails are dispatched asynchronously *after* `commitTransaction()` so slow or failing email API calls never hold database locks or roll back a valid reallocation.
- **Known trade-off / Next evolution (Transactional Outbox):** Best-effort post-commit email dispatch leaves a narrow dual-write window if the process crashes between commit and email send. Introducing a **Transactional Outbox** collection written inside the same MongoDB transaction (drained by an idempotent background worker/queue) would close that gap and provide guaranteed at-least-once notification delivery.

### 4. Timezone-Aware Quiet-Hours SLA Engine
`src/lib/slaCalculator.js` computes lender response windows dynamically based on proximity to the event date:
- **≥ 7 days out:** 12-hour SLA (quiet hours paused)
- **3–6 days out:** 6-hour SLA (quiet hours paused)
- **< 3 days out:** 3-hour SLA (quiet hours bypassed for urgent fulfillment)

Quiet hours (`21:00–08:00`) are evaluated in `Australia/Sydney` using `date-fns-tz` so AEST/AEDT daylight saving transitions are handled accurately. The reminder timestamp is computed at the exact 50% midpoint of the adjusted window.

### 5. Defense-in-Depth & Operational Readiness
- Security middleware: `helmet`, strict origin CORS allowlist, `express-mongo-sanitize`, `xss-clean`, global and Swagger-specific rate limiters, and HTTP Basic Auth on `/api-docs`.
- Observability: `X-Request-Id` correlation headers, per-request duration and heap-usage structured logs via Winston with daily log rotation.
- Reliability: Graceful `SIGTERM`/`SIGINT` shutdown draining HTTP connections before closing Mongoose, with a 10-second hard timeout guard.
- Role-scoped filtering: `createFilter` strips unauthorized `lenderId`/`customerId` query overrides for `LENDER` and `USER` roles.

---

## Repository Structure

| Path | Stack | Responsibility |
| --- | --- | --- |
| `muse-gala-backend` | Node.js (ESM), Express 4, MongoDB/Mongoose, Stripe Connect, Socket.IO, node-cron | Core REST API, webhooks, real-time chat, SLA & escalation workers |
| `muse_gala_website` | Next.js 14, TypeScript, Tailwind CSS, TanStack Query, Zustand, NextAuth v5 | Customer storefront, search, booking, checkout, SEO/canonical metadata |
| `muse_gala_lender_dashboard` | Next.js 14, TypeScript, MUI + Radix UI, TanStack Query, Socket.IO client | Lender inventory, Stripe Connect onboarding, booking fulfillment |
| `muse_gala_admin_dashboard` | Next.js 14, TypeScript, TanStack Table, Recharts, Dependency Cruiser | Operations, catalog review, disputes, promo codes, CMS |

---

## Engineering Role & Scope

End-to-end full-stack engineering across the monorepo (NDA-safe summary):
- Designed and maintained backend booking, payment, Stripe Connect webhook, KYC, dispute, and SLA reallocation workflows.
- Implemented canonical SEO tags, dynamic slugs, and timezone enforcement across the platform.
- Established webhook signature verification tests, payment idempotency tests, SLA/pricing/RBAC unit tests, and GitHub Actions CI.

---

## Testing & CI

Backend unit and webhook verification tests run on Node's built-in `node:test` runner without requiring live MongoDB or Stripe credentials. GitHub Actions (`.github/workflows/ci.yml`) runs the suite on every push and pull request to `main`.

```bash
cd muse-gala-backend
npm ci
npm test
```

Test coverage highlights:
- `tests/paymentService.test.js` — pending payment reuse, duplicate-payment rejection, Stripe `idempotencyKey` assertion
- `tests/stripeWebhook.test.js` — real HMAC raw-body signature verification via `stripe.webhooks.generateTestHeaderString` for both main and connected-account endpoints
- `tests/slaCalculator.test.js` — SLA tier selection, Sydney AEST/AEDT quiet-hours skipping, midpoint reminder invariant
- `tests/priceUtils.test.js` — 4-day vs 8-day pricing, fee breakdown, commission rounding invariant
- `tests/pagination.test.js` — RBAC filter isolation against `lenderId`/`customerId` spoofing and pagination boundaries

---

## License

No open-source license is attached to this repository. All rights remain with their respective owners unless explicitly licensed otherwise.
