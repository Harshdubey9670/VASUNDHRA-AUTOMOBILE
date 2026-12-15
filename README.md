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

# 5. Run Automated Verification Tests (206 Vitest tests across 26 suites)
npm test

# 6. Run Real Browser E2E Suite (Playwright Chrome)
npm run test:e2e

# 7. Start Development Servers (API: port 5000, Web: port 5173)
npm run dev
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
- [x] **Phase 07A: Security & Financial Integrity Patch Sprint** (Complete & Verified — Production secrets, Session revocation, Payment isolation, Waiver/Restructure reconciliation, Transactional sales, Atomic IST counters, Proxy/Rate limits)
- [ ] **Phase 07B: Production Ops & External Provider Cutover** (Live S3/R2 bucket, SMTP/SES email, Automated IST cron runner & Atlas backup drill)
