# AutoDesk DMS — Stage 07C Staging Verification Report

**Verification Date:** 2026-12-15 (IST)  
**Target Branch / Commit Verified:** `main` (`d669ccb6e1d6f25f74749c85613516825b926bbf` + Phase 07C index fix)  
**Verified Infrastructure Scope:** Local Development Environment (macOS host, local standalone MongoDB on `localhost:27017`, `/opt/homebrew/bin/mongodump` & `mongorestore`, Node/Vitest/Playwright). Cloud Staging Accounts (MongoDB Atlas, AWS S3/R2/MinIO, SMTP/SES) were **NOT provisioned**.

> **Strict Reporting Standard:** Results below classify every item accurately as `PASS`, `FAIL`, `BLOCKED`, or `NOT TESTED`. No live cloud verification was fabricated or substituted with mocks.

---

## 1. Real Infrastructure Verification Matrix (`verify:staging`)

Executed: `npm run verify:staging`

| Area                             | Check                                                                                                     | Status    | Measured Result / Blocker Reason                                                                                                                                                                                                                           |
| -------------------------------- | --------------------------------------------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **MongoDB**                      | Live connection & ping latency                                                                            | `PASS`    | Connected cleanly to local MongoDB; ping latency `8 ms`.                                                                                                                                                                                                   |
| **MongoDB**                      | Replica-set / `mongos` transaction topology                                                               | `FAIL`    | Connected instance is `standalone` (`supported: false`). Real Atlas replica set or `mongos` is required for production ACID transactions.                                                                                                                  |
| **MongoDB**                      | Multi-document transaction commit & deliberate rollback                                                   | `BLOCKED` | Blocked in live `verify:staging` because local `mongodump` daemon is `standalone`. (Transaction helper fallback & `withTransaction` unit logic verified in Jest/Vitest; real MongoDB replica-set transaction rollback awaits Atlas staging cluster.)       |
| **MongoDB**                      | Core unique & compound `syncIndexes()` parity                                                             | `PASS`    | Caught and fixed a genuine bug in `VehicleInventory` (`sparse: true` mixed with `partialFilterExpression` on `engineNumber`/`motorNumber`); `syncIndexes()` now succeeds across `Sale`, `VehicleInventory`, `Installment`, `Session`, and `SchedulerLock`. |
| **Object Storage (S3/R2/MinIO)** | `HeadBucket`, SSE-S3/KMS upload, SHA-256 check, presigned download, private bucket denial, delete cleanup | `BLOCKED` | `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`, and `STORAGE_ENDPOINT` are unconfigured; S3 upload/download remains `BLOCKED` until real staging bucket credentials are supplied.                                                                    |
| **Email Provider (SMTP/SES)**    | Transport connectivity, sender verification, controlled test reset email delivery                         | `BLOCKED` | `EMAIL_PROVIDER` is `'test'` (no staging SMTP/SES credentials or verified sending domain configured).                                                                                                                                                      |
| **Scheduler**                    | Distributed `SchedulerLock` mutual exclusion & `SchedulerExecution` telemetry                             | `PASS`    | Verified live against MongoDB: `acquiredA=true`, `concurrentBlockedB=true`, execution saved `SUCCESS`. (Multi-node network deployment against cloud Atlas replica set remains pending cloud deployment.)                                                   |
| **Legal & GST Config**           | Verified legal entity name, registered address, real GSTIN (`TaxService.isDealershipLegalConfigured()`)   | `BLOCKED` | `DEALERSHIP_LEGAL_NAME`, `DEALERSHIP_ADDRESS`, and `DEALERSHIP_GSTIN` are not populated with verified owner/CA values.                                                                                                                                     |

---

## 2. Backup & Isolated Restoration Drill (`verify:restore-drill`)

Executed: `npm run verify:restore-drill`

- **Source / Target:** Isolated synthetic databases `autodesk_drill_src_9237eb6c` → dumped cleanly → restored via `mongorestore` into `autodesk_drill_restore_9237eb6c` (dropped after verification).
- **Measured Timings:**
  - `mongodump` duration: **`108 ms`**
  - `mongorestore` duration: **`3,344 ms`**
  - Total dump + restore elapsed: **`3,452 ms`**
- **Verified Parity & Financial Reconciliation:**
  - Collection count parity across all 13 models: **`100% match`** (`countsMatch: true`).
  - Index counts verified on restored target: `sales: 11`, `installments: 9`, `payments: 12`, `vaultdocuments: 12`.
  - Financial mathematical invariants verified post-restore:
    - `saleGrandTotal = 150000`, `amountPaidAtSale = 85000`, `waivedAmount = 40000`, `balanceAmount = 25000`
    - `SUM(Installment.remainingAmount) === 25000 === InstallmentPlan.outstandingAmount`
    - `reversedPaymentCount = 1` intact, `waivedAmount` distinct from collected cash
    - `FinancialAudit` (`2` rows), `AuditLog` (`1` row), and `VaultDocument` SHA-256 checksum intact.
- **Cloud Backup Status:**
  - **Atlas Continuous Backup / PITR Restore Drill:** **`BLOCKED`** (requires MongoDB Atlas staging cluster).
  - **S3 Object Versioning Restore Drill:** **`BLOCKED`** (requires staging S3/R2/MinIO bucket & credentials).

---

## 3. Dealership Legal & CA / GST Review Worksheet

| Requirement                                                                                    | Owner / Reviewer                | Status    | Notes                                                                                  |
| ---------------------------------------------------------------------------------------------- | ------------------------------- | --------- | -------------------------------------------------------------------------------------- |
| Dealership Registered Legal Name (`DEALERSHIP_LEGAL_NAME`)                                     | Dealership Owner (Sultanpur)    | `BLOCKED` | Pending written owner confirmation.                                                    |
| Registered Showroom Address & Pincode (`DEALERSHIP_ADDRESS`)                                   | Dealership Owner                | `BLOCKED` | Pending confirmation.                                                                  |
| Verified Active GSTIN (`DEALERSHIP_GSTIN`)                                                     | Dealership Owner / GST Portal   | `BLOCKED` | Placeholder `09AAECV1234F1Z5` explicitly blocked in production.                        |
| Vehicle Classification & HSN Mapping (`8703` vs applicable subheadings for Auto vs E-Rickshaw) | Qualified CA / GST Practitioner | `BLOCKED` | Must review before enabling live invoicing.                                            |
| Intra-state CGST/SGST (`09` UP) vs Inter-state IGST & Inclusive/Exclusive calculations         | Qualified CA / GST Practitioner | `BLOCKED` | Requires formal CA sign-off date & signature.                                          |
| Tax Invoice Sequence, Cancellation / Credit-Note Policy                                        | Qualified CA / GST Practitioner | `BLOCKED` | Confirm whether financial-year prefix reset is required alongside `INV-YYYYMMDD-XXXX`. |

---

## 4. Defect Found & Remediated During Stage 07C Verification

- **Database Index Specification Defect (`VehicleInventory`):** Running strict `VehicleInventory.syncIndexes()` against live MongoDB revealed that `engineNumber_1` and `motorNumber_1` combined `sparse: true` with `partialFilterExpression`, which MongoDB rejects (`cannot mix "partialFilterExpression" and "sparse" options`). Removed `sparse: true` in [vehicleInventory.model.ts](../services/api/src/models/vehicleInventory.model.ts) so partial unique indexes build cleanly on non-empty string identifiers.
