# AutoDesk — Dealership Management System (DMS)

**Branch: Sultanpur, Uttar Pradesh, India**

AutoDesk is a production-oriented Dealership Management System engineered specifically for auto-rickshaw and e-rickshaw dealerships in India. It is built as a TypeScript monorepo with an Express backend, React/Vite web application, MongoDB Atlas database integration, Zod schema validation, S3-compatible private document storage, and an enterprise-grade Authentication & Role-Based Access Control (RBAC) foundation.

---

## Architecture Overview

```
autodesk/
├── apps/
│   └── web/                   # Frontend React + TypeScript + Vite + Tailwind CSS
├── services/
│   └── api/                   # Backend Express + Node.js + TypeScript + Mongoose
├── packages/
│   ├── shared-types/          # Canonical models (API, User roles, Sessions, Permissions, Vehicles, Customers)
│   └── validation/            # Zod validation schemas (Auth, Passwords, Indian Phone, Aadhaar, PAN)
├── .env.example               # Root environment configuration template (no secrets)
├── package.json               # Root monorepo workspace configuration
├── tsconfig.base.json         # Strict base TypeScript compiler options
└── DEVELOPMENT_STATUS.md      # Live development status, test results & audit log
```

### Business Scope

- **Dealership Branch**: Sultanpur, Uttar Pradesh (single branch configuration).
- **Authorized User Tiers**: 2–3 active users:
  - `ADMIN` / Dealership Owner
  - `MANAGER` / Branch Manager
  - `STAFF` / Sales Executive
- **Vehicle Scope**: Auto-Rickshaws & E-Rickshaws (Electric, CNG, Petrol, Diesel).
- **Core Operations**: Digital customer onboarding, KYC document verification (Aadhaar, PAN), inventory tracking, sales invoicing, down payments, and installment (EMI) recording.
- **Device Support**: Fully responsive across mobile, tablet, and desktop viewports.

---

## Security & Authentication Architecture (Module 01)

1. **Password Security (Argon2id)**:
   - Passwords hashed using Argon2id (`memoryCost: 64MB`, `timeCost: 3`, `parallelism: 1` in production).
   - Enforces minimum 8 characters with at least one uppercase letter, one lowercase letter, one digit, and one special symbol.
   - Constant-time verification defeat timing side-channel attacks.
   - Never logged or returned in database queries (`select: false`).

2. **Session Security & Refresh Token Rotation**:
   - Short-lived JWT Access Tokens (15-minute expiration) transported via `HttpOnly` cookie and in-memory Bearer token with single-flight automatic refresh deduplication.
   - Opaque cryptographically random Refresh Tokens (64-character hex) stored as SHA-256 hashes in MongoDB. Raw tokens are never persisted.
   - Transported via secure `HttpOnly`, `SameSite`, and `Secure` cookies. Auth tokens are never stored in `localStorage`.
   - **Token Family Reuse Detection**: If an old rotated refresh token is presented, the system detects a token reuse attack and revokes the **entire token family** immediately.

3. **CSRF Protection**:
   - Double-submit CSRF cookie pattern (`autodesk_csrf`) requiring `X-CSRF-Token` header on state-changing browser requests (`POST`, `PUT`, `PATCH`, `DELETE`).

4. **Progressive Account Lockout & Rate Limiting**:
   - 5 failed login attempts trigger a 15-minute lockout.
   - 10 failed login attempts trigger an account lock (`LOCKED` status) requiring administrator unlocking.
   - IP rate limiting on login (10 requests per 15 minutes) and password reset endpoints.

5. **Single-Use Password Reset**:
   - Single-use, 15-minute expiring reset tokens stored as SHA-256 hashes.
   - Generic responses prevent account enumeration.
   - Resetting password invalidates all active sessions across all devices.

6. **Centralized Role-Based Access Control (RBAC)**:
   - Server-side policy matrix mapping roles (`ADMIN`, `MANAGER`, `STAFF`) to granular permissions (`users:read`, `users:manage`, `audit:read`, `inventory:write`, etc.).
   - Last active `ADMIN` cannot be deactivated, locked, or have their role altered.
   - Normal user creation cannot assign `ADMIN` role.

7. **Sensitive Data Redaction**:
   - Aadhaar numbers masked to `XXXX-XXXX-1234`.
   - PAN numbers masked to `XXXXX1234X`.
   - Passwords, Bearer tokens, secrets, and raw document payloads are automatically scrubbed from all logs.

---

## RBAC Permission Matrix

| Permission                          | ADMIN (Owner) | MANAGER  |  STAFF   |
| ----------------------------------- | :-----------: | :------: | :------: |
| `users:read`                        |      ✅       |    ❌    |    ❌    |
| `users:create` (Manager/Staff only) |      ✅       |    ❌    |    ❌    |
| `users:manage` (Status & Role)      |      ✅       |    ❌    |    ❌    |
| `sessions:manage`                   |      ✅       | ✅ (Own) | ✅ (Own) |
| `audit:read`                        |      ✅       |    ❌    |    ❌    |
| `inventory:read`                    |      ✅       |    ✅    |    ✅    |
| `inventory:write`                   |      ✅       |    ✅    |    ❌    |
| `suppliers:read`                    |      ✅       |    ✅    |    ✅    |
| `suppliers:write`                   |      ✅       |    ✅    |    ❌    |
| `vehicle-models:read`               |      ✅       |    ✅    |    ✅    |
| `vehicle-models:write`              |      ✅       |    ✅    |    ❌    |
| `purchases:read`                    |      ✅       |    ✅    |    ✅    |
| `purchases:write`                   |      ✅       |    ✅    |    ❌    |
| `vehicle-documents:read`            |      ✅       |    ✅    |    ✅    |
| `vehicle-documents:write`           |      ✅       |    ✅    |    ❌    |
| `customers:read`                    |      ✅       |    ✅    |    ✅    |
| `customers:write`                   |      ✅       |    ✅    |    ✅    |
| `customers:archive`                 |      ✅       |    ❌    |    ❌    |
| `customers:kyc:review`              |      ✅       |    ✅    |    ❌    |
| `sales:read`                        |      ✅       |    ✅    |    ✅    |
| `sales:write`                       |      ✅       |    ✅    |    ❌    |
| `documents:read`                    |      ✅       |    ✅    |    ✅    |
| `documents:upload`                  |      ✅       |    ✅    |    ✅    |
| `documents:review`                  |      ✅       |    ✅    |    ❌    |
| `documents:delete`                  |      ✅       |    ❌    |    ❌    |
| `financing:read`                    |      ✅       |    ✅    |    ✅    |
| `financing:create` / `activate`     |      ✅       |    ✅    |    ❌    |
| `financing:restructure`             |      ✅       |    ❌    |    ❌    |
| `installments:read`                 |      ✅       |    ✅    |    ✅    |
| `installments:waive`                |      ✅       |    ❌    |    ❌    |
| `payments:read` / `collect`         |      ✅       |    ✅    |    ✅    |
| `payments:receipt:download`         |      ✅       |    ✅    |    ✅    |
| `payments:reverse`                  |      ✅       |    ❌    |    ❌    |
| `finance:reports`                   |      ✅       |    ✅    |    ❌    |
| `finance:adjust` / `audit:read`     |      ✅       |    ❌    |    ❌    |

---

## API Endpoints Reference

### Authentication (`/api/v1/auth`)

| Method   | Endpoint               | Access                       | Description                                                    |
| -------- | ---------------------- | ---------------------------- | -------------------------------------------------------------- |
| `POST`   | `/setup/first-owner`   | Public (Protected by secret) | One-time first owner bootstrap (disabled once an admin exists) |
| `POST`   | `/login`               | Public (Rate Limited)        | Authenticate user, set HttpOnly refresh & CSRF cookies         |
| `POST`   | `/refresh`             | Public / Cookie              | Rotate refresh token and issue new access token                |
| `POST`   | `/logout`              | Authenticated                | Revoke session and clear authentication cookies                |
| `GET`    | `/me`                  | Authenticated                | Get current authenticated user profile                         |
| `POST`   | `/change-password`     | Authenticated (CSRF)         | Change password and invalidate other device sessions           |
| `POST`   | `/forgot-password`     | Public (Rate Limited)        | Request single-use password reset link/token                   |
| `POST`   | `/reset-password`      | Public (Rate Limited)        | Reset password with token, revoking all active sessions        |
| `GET`    | `/sessions`            | Authenticated                | List all active sessions for current user                      |
| `DELETE` | `/sessions/:sessionId` | Authenticated (CSRF)         | Revoke a specific active device session                        |

### User Management (`/api/v1/users`) — ADMIN Only

| Method  | Endpoint      | Access       | Description                                                          |
| ------- | ------------- | ------------ | -------------------------------------------------------------------- |
| `GET`   | `/`           | ADMIN        | List dealership users with search & pagination                       |
| `GET`   | `/:id`        | ADMIN        | Get single user details                                              |
| `POST`  | `/`           | ADMIN (CSRF) | Create a MANAGER or STAFF account                                    |
| `PATCH` | `/:id`        | ADMIN (CSRF) | Update staff profile (name, phone, branch)                           |
| `PATCH` | `/:id/status` | ADMIN (CSRF) | Update status (`ACTIVE`, `INACTIVE`, `LOCKED`) with last-admin guard |
| `PATCH` | `/:id/role`   | ADMIN (CSRF) | Update staff role (`MANAGER`, `STAFF`) with last-admin guard         |

### Customer Registry & Document Management (`/api/v1/customers`)

| Method   | Endpoint                                      | Access                 | Description                                                                     |
| -------- | --------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------- |
| `GET`    | `/`                                           | All Staff              | List active customers with search, category & KYC filters, and pagination       |
| `POST`   | `/`                                           | All Staff (CSRF)       | Register new customer with server-generated unique code and duplicate detection |
| `GET`    | `/:id`                                        | All Staff              | Get full customer profile with address, KYC state, and document history         |
| `PATCH`  | `/:id`                                        | All Staff (CSRF)       | Update customer contact and address details                                     |
| `PATCH`  | `/:id/archive`                                | ADMIN (CSRF)           | Soft archive customer record                                                    |
| `PATCH`  | `/:id/kyc-status`                             | ADMIN / MANAGER (CSRF) | Update customer KYC status (requires remarks on rejection)                      |
| `POST`   | `/:customerId/documents`                      | All Staff (CSRF)       | Upload identity document (PDF, PNG, JPEG up to 5MB) to private encrypted S3     |
| `GET`    | `/:customerId/documents`                      | All Staff              | List uploaded identity documents for customer                                   |
| `GET`    | `/:customerId/documents/:documentId`          | All Staff              | Get single document metadata with IDOR protection                               |
| `GET`    | `/:customerId/documents/:documentId/download` | All Staff              | Generate short-lived presigned download URL (15-min expiry) with IDOR check     |
| `PATCH`  | `/:customerId/documents/:documentId/status`   | ADMIN / MANAGER (CSRF) | Verify, approve, or reject document (requires reason on rejection)              |
| `DELETE` | `/:customerId/documents/:documentId`          | ADMIN (CSRF)           | Delete identity document from storage and database                              |

### Supplier Management (`/api/v1/suppliers`)

| Method   | Endpoint      | Access                 | Description                                                                |
| -------- | ------------- | ---------------------- | -------------------------------------------------------------------------- |
| `GET`    | `/`           | All Staff              | List suppliers with text search, type filter, status filter and pagination |
| `POST`   | `/`           | ADMIN / MANAGER (CSRF) | Create supplier with code generation and duplicate phone/GSTIN detection   |
| `GET`    | `/:id`        | All Staff              | Get supplier details with live purchase & active stock aggregations        |
| `PATCH`  | `/:id`        | ADMIN / MANAGER (CSRF) | Update supplier contact, address, or GSTIN details                         |
| `PATCH`  | `/:id/status` | ADMIN / MANAGER (CSRF) | Update supplier status with deactivation guard                             |
| `DELETE` | `/:id`        | ADMIN (CSRF)           | Delete supplier (blocked if purchases or inventory are attached)           |

### Inventory & Vehicle Management (`/api/v1/inventory`)

| Method   | Endpoint                                    | Access                 | Description                                                                   |
| -------- | ------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------- |
| `GET`    | `/dashboard`                                | All Staff              | Real-time inventory metrics, valuation, and aging buckets (MongoDB aggregate) |
| `GET`    | `/reports`                                  | All Staff              | Real-time inventory reports breakdown by make/model and supplier deliveries   |
| `GET`    | `/models`                                   | All Staff              | List master vehicle models with brand, type, and fuel filters                 |
| `POST`   | `/models`                                   | ADMIN / MANAGER (CSRF) | Add master vehicle catalogue model                                            |
| `GET`    | `/models/:id`                               | All Staff              | Get vehicle model specifications and linked stock count                       |
| `PATCH`  | `/models/:id`                               | ADMIN / MANAGER (CSRF) | Update vehicle model specifications                                           |
| `DELETE` | `/models/:id`                               | ADMIN (CSRF)           | Delete vehicle model (blocked if linked inventory units exist)                |
| `GET`    | `/purchases`                                | All Staff              | List purchase orders with status filters and search                           |
| `POST`   | `/purchases`                                | ADMIN / MANAGER (CSRF) | Create purchase order with duplicate invoice detection                        |
| `GET`    | `/purchases/:id`                            | All Staff              | Get purchase order details and received stock lines                           |
| `POST`   | `/purchases/:id/receive`                    | ADMIN / MANAGER (CSRF) | Receive units into stock with chassis, engine/motor numbers                   |
| `GET`    | `/stock`                                    | All Staff              | Search physical yard/showroom inventory by chassis, engine, motor, or status  |
| `POST`   | `/stock`                                    | ADMIN / MANAGER (CSRF) | Direct vehicle stock intake without purchase order                            |
| `GET`    | `/stock/:id`                                | All Staff              | Get individual vehicle unit profile, movement history, and documents          |
| `PATCH`  | `/stock/:id/status`                         | ADMIN / MANAGER (CSRF) | Transition vehicle stock status (`IN_STOCK`, `RESERVED`, `DAMAGED`, etc.)     |
| `POST`   | `/stock/:id/documents`                      | ADMIN / MANAGER (CSRF) | Upload vehicle documents (RC, Insurance, PUC, Photo) to encrypted S3          |
| `GET`    | `/stock/:id/documents/:documentId/download` | All Staff              | Generate short-lived presigned download URL for vehicle document              |
| `DELETE` | `/stock/:id/documents/:documentId`          | ADMIN (CSRF)           | Delete vehicle document from storage and database                             |

### Sales Management & GST Invoicing (`/api/v1/sales`)

| Method   | Endpoint                | Access                 | Description                                                                       |
| -------- | ----------------------- | ---------------------- | --------------------------------------------------------------------------------- |
| `GET`    | `/`                     | All Staff              | List sales with text search, type, payment, and status filters                    |
| `POST`   | `/`                     | All Staff (CSRF)       | Create draft sale (Full Payment or Down Payment + Installment proposal)           |
| `GET`    | `/dashboard`            | All Staff              | Real-time sales turnover, tax collected, and vehicle sales (MongoDB aggregate)    |
| `GET`    | `/customer-search`      | All Staff              | Search active customers for sale assignment                                       |
| `GET`    | `/available-vehicles`   | All Staff              | List in-stock physical rickshaws available for sale assignment                    |
| `POST`   | `/calculate-tax`        | All Staff              | Calculate intra-state/inter-state GST preview with itemized tax values            |
| `GET`    | `/tax-rules`            | All Staff              | List master tax rules and HSN configurations                                      |
| `POST`   | `/tax-rules`            | ADMIN (CSRF)           | Create dealership tax rule                                                        |
| `PATCH`  | `/tax-rules/:id`        | ADMIN (CSRF)           | Update dealership tax rule                                                        |
| `DELETE` | `/tax-rules/:id`        | ADMIN (CSRF)           | Soft-deactivate tax rule                                                          |
| `GET`    | `/:id`                  | All Staff              | Get full sale details with frozen customer, vehicle, dealer & tax snapshots       |
| `PATCH`  | `/:id`                  | All Staff (CSRF)       | Update draft sale details                                                         |
| `POST`   | `/:id/reserve`          | ADMIN / MANAGER (CSRF) | Reserve physical vehicle for sale with auto-expiry release timer                  |
| `POST`   | `/:id/confirm`          | ADMIN / MANAGER (CSRF) | Confirm sale, transition vehicle unit to `SOLD`, emit `StockMovement`             |
| `POST`   | `/:id/cancel`           | ADMIN / MANAGER (CSRF) | Cancel sale with reason; releases vehicle back to `IN_STOCK` (Admin if CONFIRMED) |
| `GET`    | `/:id/invoice/download` | All Staff              | Stream server-generated A4 Tax Invoice PDF (`pdfkit`) with authenticated access   |

### Financing, Installments & Payment Receipts (`/api/v1/financing`, `/installments`, `/payments`, `/finance`)

| Method  | Endpoint                           | Access                 | Description                                                                  |
| ------- | ---------------------------------- | ---------------------- | ---------------------------------------------------------------------------- |
| `GET`   | `/financing`                       | All Staff              | List financing plans with search, status & frequency filters                 |
| `POST`  | `/financing`                       | ADMIN / MANAGER (CSRF) | Create draft financing plan with deterministic interest & principal math     |
| `GET`   | `/financing/:id`                   | All Staff              | Get full financing plan details, schedule, recent payments & restructure log |
| `PATCH` | `/financing/:id/activate`          | ADMIN / MANAGER (CSRF) | Activate draft plan and generate calendar-safe installment schedule          |
| `POST`  | `/financing/:id/restructure`       | ADMIN (CSRF)           | Restructure active plan tenure/rate with mandatory reason and audit entry    |
| `GET`   | `/installments` / `/overdue`       | All Staff              | List installments or filter overdue installments                             |
| `PATCH` | `/installments/:id/waive`          | ADMIN (CSRF)           | Waive installment remaining balance with mandatory audit reason              |
| `GET`   | `/payments`                        | All Staff              | List payment ledger with mode, purpose, date & status filters                |
| `POST`  | `/payments`                        | All Staff (CSRF)       | Collect payment with idempotency key & FIFO overdue-first allocation         |
| `POST`  | `/payments/:id/reverse`            | ADMIN (CSRF)           | Reverse completed payment and atomically restore installment & sale balances |
| `GET`   | `/payments/:id/receipt/download`   | All Staff              | Stream server-generated A4 Payment Receipt PDF (`pdfkit`)                    |
| `GET`   | `/finance/dashboard`               | ADMIN / MANAGER        | Live MongoDB aggregation portfolio KPIs & collection breakdown               |
| `GET`   | `/finance/daily-collections`       | ADMIN / MANAGER        | Date-range daily Cash / UPI / Bank / Cheque collection report                |
| `GET`   | `/finance/overdue-report`          | ADMIN / MANAGER        | Overdue installment recovery report with customer contact details            |
| `POST`  | `/finance/scheduler/overdue-check` | ADMIN (CSRF)           | Run idempotent overdue installment & plan status synchronization job         |

### Centralized Document Vault (Module 06B)

| Method   | Endpoint                        | Auth / Access            | Description                                                              |
| -------- | ------------------------------- | ------------------------ | ------------------------------------------------------------------------ |
| `GET`    | `/vault/documents/summary`      | All Staff                | Live KPI summary across Central Vault, Customer KYC & Vehicle documents  |
| `GET`    | `/vault/documents`              | All Staff                | Unified search, category/status/source/date/archive filters & pagination |
| `POST`   | `/vault/documents`              | All Staff (CSRF)         | Encrypted S3 upload with magic-byte check, SHA-256 deduplication & links |
| `GET`    | `/vault/documents/:id`          | All Staff (IDOR-guarded) | Document metadata detail & full review history across unified sources    |
| `GET`    | `/vault/documents/:id/download` | All Staff (IDOR-guarded) | Short-lived signed S3 download URL (excludes archived documents)         |
| `PATCH`  | `/vault/documents/:id/status`   | ADMIN / MANAGER (CSRF)   | Review decision (`UNDER_REVIEW`, `APPROVED`, `REJECTED`, `EXPIRED`)      |
| `PATCH`  | `/vault/documents/:id/archive`  | ADMIN / MANAGER (CSRF)   | Soft-archive document without deleting underlying record                 |
| `PATCH`  | `/vault/documents/:id/restore`  | ADMIN / MANAGER (CSRF)   | Restore previously archived document                                     |
| `DELETE` | `/vault/documents/:id`          | ADMIN (CSRF)             | Permanently delete database record and encrypted S3 object               |

### Centralized Document Vault (Module 06B)

| Method   | Endpoint                        | Auth / Access            | Description                                                              |
| -------- | ------------------------------- | ------------------------ | ------------------------------------------------------------------------ |
| `GET`    | `/vault/documents/summary`      | All Staff                | Live KPI summary across Central Vault, Customer KYC & Vehicle documents  |
| `GET`    | `/vault/documents`              | All Staff                | Unified search, category/status/source/date/archive filters & pagination |
| `POST`   | `/vault/documents`              | All Staff (CSRF)         | Encrypted S3 upload with magic-byte check, SHA-256 deduplication & links |
| `GET`    | `/vault/documents/:id`          | All Staff (IDOR-guarded) | Document metadata detail & full review history across unified sources    |
| `GET`    | `/vault/documents/:id/download` | All Staff (IDOR-guarded) | Short-lived signed S3 download URL (excludes archived documents)         |
| `PATCH`  | `/vault/documents/:id/status`   | ADMIN / MANAGER (CSRF)   | Review decision (`UNDER_REVIEW`, `APPROVED`, `REJECTED`, `EXPIRED`)      |
| `PATCH`  | `/vault/documents/:id/archive`  | ADMIN / MANAGER (CSRF)   | Soft-archive document without deleting underlying record                 |
| `PATCH`  | `/vault/documents/:id/restore`  | ADMIN / MANAGER (CSRF)   | Restore previously archived document                                     |
| `DELETE` | `/vault/documents/:id`          | ADMIN (CSRF)             | Permanently delete database record and encrypted S3 object               |

### Security Audit Logs (Module 06C — ADMIN-only)

| Method | Endpoint                  | Auth / Access        | Description                                                             |
| ------ | ------------------------- | -------------------- | ----------------------------------------------------------------------- |
| `GET`  | `/audit/security/summary` | ADMIN (`audit:read`) | Live MongoDB aggregation KPIs & recent security-sensitive actions       |
| `GET`  | `/audit/security`         | ADMIN (`audit:read`) | Paginated, filterable, sortable, redacted security audit trail          |
| `GET`  | `/audit/security/:id`     | ADMIN (`audit:read`) | Single security audit record with safe actor details & redacted payload |
| `GET`  | `/audit/security/export`  | ADMIN (`audit:read`) | Formula-injection-safe CSV export with `AUDIT_LOG_EXPORT` audit trail   |

### Financial Audit Trail (Module 06D — ADMIN-only)

| Method | Endpoint                     | Auth / Access                | Description                                                                   |
| ------ | ---------------------------- | ---------------------------- | ----------------------------------------------------------------------------- |
| `GET`  | `/audit/financial/dashboard` | ADMIN (`finance:audit:read`) | Live MongoDB `$facet` audit KPIs, audited INR volumes & action/user/day stats |
| `GET`  | `/audit/financial`           | ADMIN (`finance:audit:read`) | Server-filtered, paginated financial audit trail with before/after diffs      |
| `GET`  | `/audit/financial/:id`       | ADMIN (`finance:audit:read`) | Single audit entry with hydrated sale/customer/plan references & field diffs  |
| `GET`  | `/audit/financial/export`    | ADMIN (`finance:audit:read`) | Formula-safe, redacted CSV export (max 2000 rows) audited non-recursively     |

---

## First Owner Initialization

Before any normal user accounts can be created, the initial dealership Owner (`ADMIN`) must be initialized using one of two methods:

### Method 1: Controlled CLI Command

```bash
npm run bootstrap:owner -- --name "Ramesh Kumar Verma" --email "owner@autodesk-sultanpur.in" --phone "9876543210" --password "AutoDesk@Sultanpur2026!" --branch "Sultanpur Central"
```

### Method 2: Protected Setup Endpoint / Web Portal

In the web application (`http://localhost:5173`), click **Run First Owner Setup** on the login page or call:

```bash
curl -X POST http://localhost:5000/api/v1/auth/setup/first-owner \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Ramesh Kumar Verma",
    "email": "owner@autodesk-sultanpur.in",
    "phone": "9876543210",
    "password": "AutoDesk@Sultanpur2026!",
    "setupSecret": "autodesk_owner_bootstrap_secret_sultanpur_2026",
    "branch": "Sultanpur Central"
  }'
```

_Note: Once an administrator exists, the bootstrap process is permanently sealed. Subsequent staff accounts must be created by the owner in the management console._

---

## Quickstart & Installation

```bash
# 1. Install all dependencies across workspaces
npm install

# 2. Configure Environment Variables
cp .env.example .env

# 3. Build Shared Packages and Applications
npm run build

# 4. Initialize Dealership Owner
npm run bootstrap:owner

# 5. Run Automated Verification Tests (221 Vitest tests across 28 suites)
npm test

# 6. Run Real Browser E2E Suite (Playwright Chrome)
npm run test:e2e

# 7. Start Development Servers (API: port 5000, Web: port 5173)
npm run dev
```

---

## Production Operations & Infrastructure Architecture (Phase 07B)

### 1. Automated Background Scheduler (`HIGH-05`)

- **Jobs Managed (`SchedulerCoordinator`)**:
  - `OVERDUE_INSTALLMENTS_SWEEP` (default `SCHEDULER_OVERDUE_INTERVAL_MS=3600000` = 1h): evaluates due dates strictly using `Asia/Kolkata` day bounds (`getIstDayBounds`) independent of host OS timezone (`TZ=UTC`), transitions eligible unpaid installments (`DUE`/`OVERDUE`) and `ACTIVE -> OVERDUE` plans idempotently while leaving `PAID`/`WAIVED` records intact.
  - `EXPIRED_RESERVATIONS_SWEEP` (default `SCHEDULER_RESERVATION_INTERVAL_MS=900000` = 15m): atomically releases expired `RESERVED` draft sales back to `DRAFT` / `IN_STOCK` inside `withTransaction`, preventing interference with confirmed or newer reservations.
- **Distributed Coordination & Recovery**:
  - Backed by MongoDB collection `SchedulerLock` with atomic `findOneAndUpdate` lease acquisition (`SCHEDULER_LOCK_TTL_MS=300000`) so multiple API replicas never execute the same sweep concurrently, while stale locks from crashed nodes automatically recover after lease expiry.
  - Every run records telemetry (`RUNNING` / `SUCCESS` / `FAILED`, duration, retry attempts, and masked `errorSummary`) in `SchedulerExecution`.
  - Disable explicitly with `SCHEDULER_ENABLED=false`; `/health/ready` reports real scheduler state (`running`, `disabled`, `stopped`, or `error`).

### 2. Production Email Delivery (`HIGH-06`)

- **Providers (`EMAIL_PROVIDER`)**: `smtp` (Nodemailer), `ses` (AWS SESv2), or `test` (non-production only; rejected by `envSchema` in production).
- **Required Production Settings**: `EMAIL_FROM`, plus `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` (for `smtp`) or `AWS_SES_REGION` (for `ses`), and `FRONTEND_URL` for reset links (`/?view=reset-password&token=...`).
- **Reliability & Security**: Hard timeouts (`EMAIL_TIMEOUT_MS=10000`), bounded transient retries (`EMAIL_MAX_RETRIES=2`) skipping permanent `535`/`EAUTH` rejections, redacted delivery logs (`resetToken`, query `?token=...`, and passwords never logged), and safe cleanup in `/auth/forgot-password` (returning `503 EMAIL_DELIVERY_FAILED` and removing the unused reset token if delivery fails).

### 3. MongoDB Startup Safety & Graceful Shutdown (`MEDIUM-01`)

- In `production`, `startApplication()` verifies initial MongoDB connectivity **and** replica-set/mongos transaction capability (`verifyReplicaSetSupport()`) before calling `app.listen(...)`.
- Health endpoints cleanly separate liveness (`GET /health/live`, `200` regardless of DB outage) from readiness (`GET /health/ready`, `503` if DB is disconnected or production transaction/scheduler/email checks fail) without exposing URIs or credentials.
- `SIGTERM` / `SIGINT` executes ordered teardown: stop scheduler & await in-flight jobs -> close HTTP listener -> disconnect MongoDB.

### 4. Frontend API Timeouts & Route Code Splitting (`MEDIUM-02`, `MEDIUM-04`)

- `apiFetch()` enforces a `30s` default `AbortController` timeout (`DEFAULT_API_TIMEOUT_MS`); PDF/CSV blob downloads (`authenticatedBlobFetch`) enforce `60s` (`DEFAULT_DOWNLOAD_TIMEOUT_MS`). Timeouts raise `ApiError` with `code='REQUEST_TIMEOUT'`.
- **Payment Timeout Safety**: Timed-out non-idempotent financial requests (`recordPaymentApi`, `reversePaymentApi`, `waiveInstallmentApi`, `reserveVehicleForSaleApi`, `confirmSaleApi`, `restructureFinancingPlanApi`) are **never** automatically retried. `CollectPaymentModal` surfaces a double-collection warning and a read-only **Verify Payment Status** check while retaining the same `idempotencyKey`.
- Route-level `React.lazy()` + `Suspense` splitting reduced initial Vite JS bundle from **696.32 kB** (`141.09 kB` gzip) to **234.43 kB** (`67.40 kB` gzip).

### 5. Dealership Legal & GST Configuration

Before live GST invoice generation in production, set all legal entity environment variables cleanly in your secret manager (placeholder defaults are rejected in production by `TaxService.getDefaultDealershipSnapshot()`):

- `DEALERSHIP_LEGAL_NAME` — Legal registered entity name
- `DEALERSHIP_TRADE_NAME` — Showroom/trade name
- `DEALERSHIP_ADDRESS`, `DEALERSHIP_CITY`, `DEALERSHIP_STATE`, `DEALERSHIP_STATE_CODE` (`09`), `DEALERSHIP_PINCODE`
- `DEALERSHIP_GSTIN` — Validated 15-character Indian GSTIN
- `DEALERSHIP_PHONE`, `DEALERSHIP_EMAIL`

---

## Phase 07C–09 Operational Runbooks, Infrastructure Plan & Staging Verification

- [Deployment Runbook](./docs/DEPLOYMENT_RUNBOOK.md) — Staging & production provisioning checklists (Atlas TLS/RBAC, private S3/R2/MinIO encryption/versioning, SMTP/SES SPF/DKIM/DMARC, secret hardening)
- [Phase 09 Infrastructure Plan & Cost Assessment](./docs/PHASE_09_INFRASTRUCTURE_PLAN.md) — Verified Atlas M10+ / S3 vs R2 / SES vs SMTP / 2-instance hosting comparison (`~$95–$116/mo` / `~₹8,075–₹9,860/mo` indicative) & provisioning order (awaiting owner authorization)
- [Backup & Disaster Recovery Runbook](./docs/BACKUP_AND_RECOVERY_RUNBOOK.md) — RPO/RTO targets, retention guidelines, isolated restore drills, and financial verification procedures
- [Phase 09B Atlas Staging, Transactions & Backup Reports](./docs/PHASE_09B_ATLAS_STAGING_REPORT.md) — Verified `ap-south-1` Atlas M10+ specs/cost, `STAGING_MONGODB_URI` + TLS guardrails, 19-collection non-destructive index audit, and live Atlas blockers ([Transactions](./docs/PHASE_09B_TRANSACTION_VERIFICATION.md), [Backup Readiness](./docs/PHASE_09B_BACKUP_READINESS.md))
- [Phase 09 Disaster Recovery Report](./docs/PHASE_09_DISASTER_RECOVERY_REPORT.md) — Clear separation between local standalone restore drill (`3,452 ms`, `PASS`) and blocked cloud Atlas PITR / S3 version recovery
- [Staging Verification Report](./docs/STAGING_VERIFICATION_REPORT.md) — Actual measured infrastructure probe & local restore drill metrics
- [Staging Acceptance Report](./docs/STAGING_ACCEPTANCE_REPORT.md) — Formal Phase 08 / Phase 09 acceptance status (**NOT ACCEPTED / `BLOCKED`** awaiting cloud provisioning & credentials)
- [Production Go / No-Go Checklist](./docs/PRODUCTION_GO_NO_GO_CHECKLIST.md) — Formal release gates (**Current Verdict: `NO-GO`** pending Atlas/S3/SES verification & CA/GST approval)

```bash
# Run automated live staging infrastructure checks (MongoDB topology/rollback/indexes, S3 upload/SSE/presign/cleanup, SMTP/SES, Scheduler locks)
npm run verify:staging -- --strict

# Run isolated backup dump + restore + financial consistency drill
npm run verify:restore-drill
```

---

## Development Roadmap

- [x] **Phase 0: Project Audit & Foundation Layer** (Complete & Verified)
- [x] **Module 01: Authentication, Dealership Staff & RBAC** (Complete & Verified)
- [x] **Module 02: Customer Records & KYC Verification (Aadhaar / PAN)** (Complete & Verified)
- [x] **Module 03: Auto & E-Rickshaw Inventory Management** (Complete & Verified)
- [x] **Module 04: Sales Invoicing & Tax Calculation** (Complete & Verified)
- [x] **Module 05: Financing, Down Payments & Installments (EMI)** (Complete & Verified)
- [x] **Module 06: Encrypted Document Vault & Audit Logs** (Complete & Verified — Phases 06A–06D)
- [x] **Phase 07A: Security & Financial Integrity Patch Sprint** (Complete & Verified)
- [x] **Phase 07B: Production Operations, Automation & Infrastructure Readiness** (Complete & Verified — Automated IST scheduler, SMTP/SES email adapter, DB startup/readiness/shutdown hardening, Frontend API timeouts & Route code splitting)
- [ ] **Phase 07C–09**: Live Infrastructure Provisioning, Cloud Drills, Staging Acceptance & Legal/GST Sign-off (**Runbooks, Harness & Phase 09A Plan Complete; Phases 09B–09H `BLOCKED`** awaiting owner cloud authorization, staging secrets & CA/GST approval; Staging **`NOT ACCEPTED`**, Production **`NO-GO`**)
