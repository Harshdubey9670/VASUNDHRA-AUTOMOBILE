# AutoDesk DMS — Phase 09B MongoDB Atlas Staging Provisioning, Security & Readiness Report

**Evaluation Date:** 2026-12-16 (IST)  
**Verified Baseline Commit:** `9fe664b1732f6362aafe8067d3868e7241ba83c4` (`main`)  
**Phase 09B Scope:** MongoDB Atlas Staging Provisioning, TLS/Auth/URI Isolation, Index Verification & Backup Readiness  
**Cloud Provisioning Status:** **`BLOCKED`** _(Owner Atlas billing authorization, Atlas account access, and `STAGING_MONGODB_URI` secret provisioning are unavailable.)_

---

## 1. Phase 09B.1 — Verified MongoDB Atlas Configuration & Pricing (`ap-south-1` AWS Mumbai)

| Parameter                         | Verified Specification                                                                                                                                                                                                                                           |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Provider & Cloud Region**       | MongoDB Atlas on **AWS Mumbai (`ap-south-1`)** (closest to Sultanpur, UP branch and co-located with AWS S3 / SES Mumbai)                                                                                                                                         |
| **Recommended Cluster Tier**      | **Dedicated `M10`** (2 GB RAM, 2 vCPU, 10 GB NVMe/SSD storage included) — minimum Atlas tier offering **both** dedicated replica-set OLTP transactions **and** Continuous Cloud Backup / PITR (Developer support typically included)                             |
| **Compute Base Cost**             | `~$0.08/hour` (~730 hrs/mo = **`~$57–$60 USD/mo`** / **`~₹4,845–₹5,100 INR/mo`** at ₹85/USD)                                                                                                                                                                     |
| **Continuous Backup / PITR Cost** | Snapshot + continuous oplog storage billed around **`~$0.20/GB-month`** for M10–M30 dedicated clusters (`~$1–$4/mo` for typical small dealership volume)                                                                                                         |
| **Network & Data Transfer**       | **Ingress:** Free. **Within `ap-south-1`:** Free for same-region AWS compute. **Outbound internet / cross-region:** Standard AWS Mumbai egress rates. **Control-plane traffic:** Minor heartbeat/agent/log billing applies outside North America (`ap-south-1`). |
| **PITR Eligibility & Retention**  | Supported exclusively on dedicated clusters (**M10+**); M0 (`$0`) has zero automated backups and Flex (`$8–$30/mo` cap) offers daily snapshots only without PITR.                                                                                                |
| **Estimated Monthly Total**       | **`~$60–$66 USD/month`** (**`~₹5,100–₹5,610 INR/month`** base indicative, excluding 18% GST and growth in oplog/egress)                                                                                                                                          |

---

## 2. Phase 09B.2 — Secure Provisioning Blueprint (`BLOCKED` Awaiting Owner Authorization)

Paid Atlas infrastructure was **not provisioned** in accordance with Phase 09B authorization rules. Remaining owner/ops provisioning steps:

1. Create dedicated Atlas staging project (isolated from any future production project).
2. Deploy **M10** 3-node replica set in **AWS `ap-south-1` (Mumbai)** with database `autodesk_staging`.
3. Enforce TLS connections (`mongodb+srv://...` without `tlsAllowInvalidCertificates` or `tlsInsecure`).
4. Configure Atlas **Network Access** IP allowlist strictly to staging API compute egress IPs or AWS VPC PrivateLink (`0.0.0.0/0` forbidden).
5. Create least-privilege database user (`readWrite@autodesk_staging` only).
6. Enable Continuous Cloud Backup / PITR and record non-secret project/cluster identifiers in staging inventory.
7. Store `STAGING_MONGODB_URI` solely inside the hosting secret manager (never commit to Git or paste in chat).

---

## 3. Phase 09B.3 — Application Connection Hardening (`PASS` Implemented & Tested)

Implemented and unit-verified directly in codebase:

- **`STAGING_MONGODB_URI` & `APP_ENV` Support** ([env.ts](file:///Users/harshdubey123/Downloads/Vasundhra/packages/validation/src/env.ts), [services/api/src/config/env.ts](file:///Users/harshdubey123/Downloads/Vasundhra/services/api/src/config/env.ts), [bootstrap.ts](file:///Users/harshdubey123/Downloads/Vasundhra/services/api/src/bootstrap.ts)):
  - Supports explicit `APP_ENV='staging'` resolving `STAGING_MONGODB_URI` safely while refusing any production DB URI (`looksLikeProductionUri()`).
  - Enforces strict production isolation: when `NODE_ENV='production'` and `APP_ENV!=='staging'`, `envSchema` and `resolveActiveMongoUri()` reject matching `STAGING_MONGODB_URI` or any staging cluster/DB reference (`looksLikeStagingUri()`).
- **Mandatory TLS Verification** ([connection.ts](file:///Users/harshdubey123/Downloads/Vasundhra/services/api/src/database/connection.ts)):
  - `isTlsSecureMongoUri()` rejects `tls=false`, `ssl=false`, `tlsAllowInvalidCertificates=true`, `tlsAllowinvalidHostnames=true`, and `tlsInsecure=true`, and requires `mongodb+srv://` or explicit `tls=true`/`ssl=true` in staging/production.
  - `dbConnection.connect()` enforces `tls: true, tlsAllowInvalidCertificates: false` in staging/production and bounds pooling/timeouts (`maxPoolSize: 10`, `minPoolSize: 2`, `serverSelectionTimeoutMS: 5000`, `connectTimeoutMS: 10000`, `socketTimeoutMS: 45000`).
- **Transaction & Readiness Gating**: `startApplication()` verifies DB connectivity and `verifyReplicaSetSupport()` prior to listening; `withTransaction()` refuses non-transactional fallback when `NODE_ENV === 'production'`; `/health/ready` returns `503` if DB disconnects or transaction support is missing.

---

## 4. Phase 09B.5 — Strictly Read-Only Index Audit & Test Isolation (`PASS` Locally / `NOT TESTED` Live Atlas)

### A. Strictly Read-Only Index Audit (`auditCoreIndexesReadOnly`)

Audited via `auditCoreIndexesReadOnly()` (strictly read-only `collection.indexes()` comparison against `schema.indexes()`, never calling `createIndexes()`, `syncIndexes()`, or `dropIndex()`) against the local test DB:

- **Privileges Required:** Compatible with a least-privilege `readWrite` application account on `autodesk_staging` (`atlasAdmin` is never required or permitted for application verification).
- **Migration Separation:** If missing or mismatched indexes are detected (or collections do not yet exist in a fresh staging database), the audit reports `migrationRequired: true` and lists missing, unexpected, and mismatched indexes so an explicitly authorized migration account (e.g., scoped `dbAdmin` on `autodesk_staging`) can apply index changes separately — without elevating the runtime `readWrite` account.
- **Zero drift or conflicts** across all **19** collections/models locally:
  `Users=4`, `Sessions=6`, `Customers=9`, `CustomerDocuments=7`, `Suppliers=7`, `VehicleModels=9`, `PurchaseEntries=7`, `VehicleInventories=12`, `Sales=11`, `InstallmentPlans=7`, `Installments=9`, `Payments=12`, `PaymentAllocations=5`, `FinancialAudits=13`, `SecurityAudits=11`, `VaultDocuments=12`, `StockMovements=4`, `SchedulerLocks=3`, `Counters=1`.
- Confirmed `VehicleInventory` partial unique index allows multiple units omitting `engineNumber` while raising `E11000` on duplicate non-empty `engineNumber` values.

### B. Test Environment Isolation

- `npm test` and workspace test scripts enforce `NODE_ENV=test` and `APP_ENV=test` cross-platform via `cross-env` (`package.json`, `services/api/package.json`, `apps/web/package.json`) and Vitest `test.env` (`services/api/vitest.config.ts`).
- `loadApiEnvironment()` in [services/api/src/config/env.ts](file:///Users/harshdubey123/Downloads/Vasundhra/services/api/src/config/env.ts) skips `.env` when `NODE_ENV === 'test'`, loads only `.env.test`, and keeps `APP_ENV='test'` and `mongodb://localhost:27017/autodesk_test` isolated even if `.env` sets `APP_ENV=staging`. Staging and production validation rules remain unchanged whenever `NODE_ENV !== 'test'`.

---

## 5. Verification Status Matrix (Strict Classification)

| Check                                                | Status                                                      | Evidence                                                                                                                                              |
| ---------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Atlas M10 `ap-south-1` cluster provisioning          | **`BLOCKED`**                                               | Awaiting owner billing approval & Atlas account access (`STAGING_MONGODB_URI` unset)                                                                  |
| Atlas TLS & certificate validation (`code + policy`) | **`PASS`** _(Code)_ / **`BLOCKED`** _(Live Atlas)_          | Code rejects TLS bypass (`phase09bAtlasReadiness.test.ts`); live Atlas handshake blocked                                                              |
| `STAGING_MONGODB_URI` / production isolation guard   | **`PASS`** _(Code + Tests)_                                 | Verified in [phase09bAtlasReadiness.test.ts](file:///Users/harshdubey123/Downloads/Vasundhra/services/api/src/tests/phase09bAtlasReadiness.test.ts)   |
| Atlas Network Allowlist & least-privilege DB user    | **`BLOCKED`**                                               | Requires provisioned Atlas staging project                                                                                                            |
| Atlas Replica-Set topology & live transactions       | **`FAIL`** _(Local `standalone`)_ / **`BLOCKED`** _(Atlas)_ | `verify:staging` reported `standalone` (`supported: false`) locally; Atlas staging URI not available                                                  |
| Non-destructive 19-collection index audit            | **`PASS`** _(Local MongoDB)_ / **`NOT TESTED`** _(Atlas)_   | `0` missing/unexpected/mismatched across 19 models via read-only `collection.indexes()` locally; live Atlas audit awaits least-privilege verification |
| Atlas Backup / PITR configuration & restore drill    | **`BLOCKED`**                                               | Continuous Backup/PITR verification awaits M10+ staging cluster                                                                                       |
