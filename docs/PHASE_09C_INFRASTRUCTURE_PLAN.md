# AutoDesk DMS — Phase 09C Staging Infrastructure Provisioning Plan

**Date:** 2026-12-17 (IST)  
**Branch / Verified Code Baseline:** `main` (`8500f5ef116d569b0cd51e1c9606b393d82d5f3e`)  
**Phase 09B Status:** MongoDB staging verified (`6 PASS`, `0 FAIL`, `3 BLOCKED` — `autodesk_staging_app_v2` `readWrite@autodesk_staging`, IPv4 TLS `3/3`, commit/rollback transactions, 19-model read-only index audit, scheduler lock).  
**Phase 09C Scope:** Reconciled provisioning plan and architecture selection for Private Document Storage, Email Delivery, Atlas Backup/PITR Strategy, Static-IP Compute, and Dealership Legal/GST Configuration.  
**Execution Guard:** Planning deliverable only — zero paid resources provisioned, zero credentials entered, zero `.env` edits, and zero application code modified.

> **Cost & Currency Baseline:** Verified provider unit rates are separated from planning estimates in [PHASE_09C_COST_ESTIMATE.md](./PHASE_09C_COST_ESTIMATE.md). Indicative INR figures use a planning FX rate of **`₹85 / USD`**; actual billing depends on bank/FX rates and Indian **`18%` GST** where applicable.

---

## 1. Workstream 1 — Private Document Storage

### Existing Codebase Compatibility ([s3Storage.ts](file:///Users/harshdubey123/Downloads/Vasundhra/services/api/src/storage/s3Storage.ts))

- AutoDesk uses `S3CompatibleStorageService` (`@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`).
- Supported `STORAGE_PROVIDER` values: `'s3' | 'r2' | 'minio'` (`'local'` is rejected by `validateConfiguration()`).
- Server-mediated upload flow: Express `multer` + magic-byte validation (`fileValidation.ts`) + server SHA-256 checksum -> `PutObjectCommand` with server-generated `storageKey`.
- Download flow: authenticated and RBAC/IDOR-checked Express route generates short-lived presigned URLs (`STORAGE_PRESIGN_EXPIRY_SECONDS`, bounded `60–3600s`, default `900s`) with attachment disposition.
- Encryption enforcement:
  - `STORAGE_SSE_MODE='AES256'` or `'aws:kms'` (with `STORAGE_KMS_KEY_ID`) is supported; `'none'` is rejected for `'s3'` in `NODE_ENV=production`.
  - When `provider === 's3'`, `uploadFile()` checks returned `ServerSideEncryption` metadata and deletes the object immediately on mismatch.
  - When `provider === 'r2'`, `s3Storage.ts` explicitly rejects `aws:kms` and maps region `'ap-south-1'` to `'auto'`.

### Provider Comparison

| Criterion                        | **AWS S3 (`ap-south-1` Mumbai)** _(Recommended)_                                                            | **Cloudflare R2**                                                                                                                                | **Self-Hosted MinIO**                                           |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| **Verified Provider Rates**      | `$0.025/GB-mo` (first 50 TB); `~$0.0055/1k` PUT/COPY/POST/LIST; `~$0.00057/1k` GET                          | `$0.015/GB-mo` _(scheduled `$0.0185/GB-mo` Jan 1, 2027)_; `$4.50/1M` Class A; `$0.36/1M` Class B; **`10 GB` + 1M Class A + 10M Class B free/mo** | VPS/block disk cost only; `$0` API fees                         |
| **Internet Egress Pricing**      | First `100 GB/mo` AWS account-wide free; then `~$0.1093/GB` in `ap-south-1` (free S3 ↔ EC2 in `ap-south-1`) | **`$0.00/GB`**                                                                                                                                   | Host VPS bandwidth cap / overages                               |
| **Private Bucket Controls**      | Account & bucket **Block All Public Access** + bucket-scoped IAM policy                                     | Private bucket (no public `r2.dev`/custom domain) + scoped R2 token                                                                              | Firewall/reverse-proxy + operator-managed access policies       |
| **Encryption (Transit & Rest)**  | TLS 1.2+ in transit; native **SSE-S3 (`AES256`)** and **SSE-KMS (`aws:kms`)** + header verification         | TLS 1.2+ in transit; Cloudflare-managed encryption at rest (`aws:kms` unsupported)                                                               | TLS via reverse proxy; SSE requires self-hosted KMS (KES/Vault) |
| **Presigned URLs**               | Native AWS SDK v3 `getSignedUrl`                                                                            | S3-compatible presigned URLs via R2 endpoint                                                                                                     | S3-compatible with `STORAGE_FORCE_PATH_STYLE=true`              |
| **Versioning & Recovery**        | Native Bucket Versioning + Lifecycle rules (noncurrent expiry, Glacier tiers, Object Lock)                  | Object Versioning + Lifecycle rules                                                                                                              | Self-managed erasure coding & disk backups                      |
| **India-Region & Data Location** | **Explicit `ap-south-1` (Mumbai)** — keeps stored objects physically hosted in India                        | Global/APAC placement hints (no single-city India statutory pinning guarantee)                                                                   | Depends on VPS provider region                                  |
| **Operational Overhead**         | Very Low (managed; shares AWS account with SES)                                                             | Very Low                                                                                                                                         | High (OS/MinIO patching, TLS, monitoring, backups)              |

### Recommendation & Compliance Caveats: **AWS S3 (`ap-south-1` Mumbai)**

- **Technical rationale:** Matches `s3Storage.ts` SSE verification parity (`AES256` / `aws:kms`), enforces `Block All Public Access`, provides native Bucket Versioning + Lifecycle rules, hosts objects in Mumbai (`ap-south-1`), and consolidates IAM/billing with AWS SES.
- **Compliance & Legal Notice (Important):**
  - **Mumbai-region hosting alone does NOT guarantee legal or regulatory compliance.**
  - Storing Indian customer KYC / Aadhaar / PAN documents and dealership financial records implicates Indian privacy, identity-document, and tax laws (including DPDP rules, UIDAI Aadhaar masking/storage restrictions, and GST/Income Tax record-keeping).
  - Any target retention assumption (e.g., retaining invoices/supporting records for 8 years or purging expired/rejected KYC scans) is an **unverified regulatory assumption** and requires formal review and sign-off by the dealership owner and qualified legal/CA advisors before production launch.
  - Access controls (RBAC, IDOR checks, `AuditLog` tracking, short-lived presigned downloads, non-public buckets, and server-side encryption) reduce unauthorized exposure risk, but operational retention, consent text, and Aadhaar masking policy remain owner/counsel responsibilities.

---

## 2. Workstream 2 — Email Delivery

### Existing Codebase Compatibility ([email.service.ts](file:///Users/harshdubey123/Downloads/Vasundhra/services/api/src/services/email.service.ts))

- Supports `EMAIL_PROVIDER='ses'` (`@aws-sdk/client-sesv2`) and `EMAIL_PROVIDER='smtp'` (`nodemailer`); rejects `'test'` in `NODE_ENV=production` and blocks `verify:staging` when `'test'` is active.
- Password-reset links target `${FRONTEND_URL || CORS_ORIGIN}/?view=reset-password&token=...` with 15-minute single-use hashed tokens, HTML-escaped rendering, and redacted logging.
- Delivery failure & retry policy (`EMAIL_TIMEOUT_MS=10000`, `EMAIL_MAX_RETRIES=2`, `200ms * attempt` backoff capped at `1000ms`) retries transient network/throttling errors (`ETIMEDOUT`, `ECONNRESET`, `ThrottlingException`, `TooManyRequestsException`, SMTP `421/429/450/451`, HTTP `429/5xx`) and fails safely (`503 EMAIL_DELIVERY_FAILED`) without pretending delivery succeeded.

### Provider Comparison

| Criterion                            | **AWS SES (`ap-south-1` Mumbai)** _(Recommended)_                                                                                                                   | **Managed SMTP Relay** (Postmark / Resend / Brevo)                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **Verified Pricing**                 | **`$0.10 / 1,000` outbound emails**; `$0.12/GB` attachments                                                                                                         | `$0–$15/mo` free/starter tiers (typically 100–10,000 emails/mo)                     |
| **Domain & DNS Auth**                | Easy DKIM (3 CNAME records), custom `MAIL FROM` SPF (`include:amazonses.com`), `_dmarc` TXT                                                                         | Guided DKIM CNAME + SPF include + `_dmarc` TXT                                      |
| **Sender Identity & Env Separation** | Separate staging vs production sender identities/subdomains (e.g., `no-reply@staging.<domain>` vs `no-reply@dms.<domain>`) + `--test-recipient=<approved_qa_inbox>` | Separate project/API keys and sender subdomains                                     |
| **Sandbox Gate**                     | New AWS SES accounts begin in **Sandbox** (`200 emails/24h`, verified recipients only); production access requires an AWS Console approval request                  | Immediate sending after domain verification (subject to provider anti-abuse review) |
| **App Integration**                  | Native `EMAIL_PROVIDER=ses` (`@aws-sdk/client-sesv2`) or SES SMTP (`EMAIL_PROVIDER=smtp`)                                                                           | `EMAIL_PROVIDER=smtp`                                                               |

### Recommendation: **AWS SES (`ap-south-1`)**

- Consolidates billing/IAM with S3 in `ap-south-1` and keeps estimated email spend `< $1/month` (`< ₹85/mo` pre-GST) for 2–3 internal users (`< 500` emails/mo). Never send staging test emails to real dealership customers.

---

## 3. Workstream 3 — Atlas Backup and PITR

### Cluster Tier Assessment (`ap-south-1` Mumbai)

| Atlas Tier                        | Verified Provider Rate                                                                               | Backup & PITR Capability                                      | Assessment                                                                                 |
| --------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **M0 (Free)** _(Current Staging)_ | `$0/mo` (`512 MB` storage, shared)                                                                   | **No automated snapshots; no PITR** (manual `mongodump` only) | Adequate for initial Phase 09B/09C staging integration; **cannot satisfy PITR acceptance** |
| **Flex**                          | `$0.011/hr` (~`$8/mo` base, capped at `$30/mo`, `5 GB` storage)                                      | Daily snapshots only; **no continuous PITR**                  | Low-cost QA option if PITR is deferred; insufficient for PITR acceptance                   |
| **M10 Dedicated**                 | `~$0.08/hr` (`~$57–$60/mo` 24/7 compute, `10 GB` SSD included) + `~$0.14–$0.20/GB-mo` backup storage | **Continuous Cloud Backup + Point-in-Time Recovery (PITR)**   | **Minimum tier** supporting both dedicated OLTP isolation and Continuous PITR              |

### Retention, Restore Drill & Staging Upgrade Decision

- **Planning retention target:** Continuous PITR oplog window `>= 7 days`, daily snapshots `30 days`, monthly snapshots `12 months` (subject to owner/CA statutory retention review — see [PHASE_09B_BACKUP_READINESS.md](file:///Users/harshdubey123/Downloads/Vasundhra/docs/PHASE_09B_BACKUP_READINESS.md)).
- **Restore drill requirement:** Atlas PITR restores to a **separate isolated recovery-target cluster** (`autodesk-staging-restore`), never overwriting the live database, followed by verification of all 19 collection counts, indexes, financial invariants, and measured RPO/RTO.
- **Is upgrading staging immediately necessary?**
  - **No for initial Phase 09C/09D staging setup:** Keep `M0` (`$0`) while provisioning S3, SES, and static-IP compute and validating functional staging workflows (using `npm run verify:restore-drill` for logical checks).
  - **Yes before Final Staging Acceptance & Production Go-Live:** Execute a time-boxed **2-cluster ephemeral M10 PITR drill** (primary staging M10 + separate M10 recovery target; see Section 3 of [PHASE_09C_COST_ESTIMATE.md](./PHASE_09C_COST_ESTIMATE.md)) and deploy **M10+ Dedicated** for production.

---

## 4. Workstream 4 — Static Staging Compute

### Operational Requirements

1. **Dedicated Static Outbound IPv4 (`/32`):** Eliminates ISP CGNAT (`VSJISPL`) and DNS64/NAT64 (`RELIANCEJIO`) TLS Alert 80 issues (`STAGING_MONGO_IPV4_ONLY=true` is strictly a staging diagnostic setting and is prohibited in production).
2. **Always-On Runtime for `SchedulerCoordinator`:** In-process `setInterval` jobs (`OVERDUE_INSTALLMENTS_SWEEP`, `EXPIRED_RESERVATIONS_SWEEP`) with MongoDB `SchedulerLock` require non-throttled always-on processes.
3. **Multi-Instance Support (`2` API Replicas in Production / Pre-Prod Acceptance):** Required for HA and distributed lock verification.
4. **HTTPS/TLS, Secret Env Vars, `TRUST_PROXY=1`, `/health/ready`, Rollback:** Pure static Vite frontend (`apps/web`) separated from private Node API (`services/api`).

### Hosting Comparison (`apps/web` + `services/api`)

| Hosting Option                                                                                           | Static Outbound IPv4                                                                                           | Always-On & 2-Instance Scheduler Support                                                                     | Monthly Rate / Planning Estimate                                                            | Security, Logs & Rollback                                                            | Assessment                                                                               |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| **AWS Lightsail (`ap-south-1` Mumbai) + Cloudflare Pages (`$0`)** _(Staging Recommended)_                | **Free dedicated static IPv4** while attached (`$0.005/hr` / `~$3.60/mo` only if unattached)                   | Always-on VM (`1 GB` `$7/mo` minimum; `2 GB` `$12/mo` recommended for Docker/build + dual-container lock QA) | **`$7.00/mo`** (`1 GB`) or **`$12.00/mo`** (`2 GB`)                                         | Caddy/Nginx auto-HTTPS (`TRUST_PROXY=1`), systemd/Docker logs, tag/snapshot rollback | **Lowest-cost true `/32` Mumbai static IPv4** co-located with S3/SES/Atlas               |
| **Google Cloud Run (`asia-south1`) + Cloud NAT + Cloudflare Pages (`$0`)** _(Production Managed Option)_ | Dedicated static IPv4 via VPC Connector + **Cloud NAT** (`~$3.65/mo` IP + `$0.0014/hr` gateway + `$0.045/GiB`) | Native `--min-instances=2 --no-cpu-throttling`                                                               | **`~$25.00–$36.00/mo`** _(planning estimate for 2 warm low-traffic containers + Cloud NAT)_ | Managed HTTPS, Secret Manager, Cloud Logging, instant revision rollback              | Clean managed containers without OS patching                                             |
| **Railway Pro + Static Web**                                                                             | Static outbound IPv4 included in `$20/mo` Pro plan (**shared multi-tenant IP pool**)                           | Always-on services & multiple replicas                                                                       | **`$20.00/mo`** base (includes `$20` credits; `~$20–$40/mo` estimated)                      | Managed TLS, GUI env secrets, logs, instant rollback                                 | Convenient PaaS, but static IPs are multi-tenant shared and non-Mumbai latency is higher |
| **Render Pro + Dedicated Outbound IPs**                                                                  | Dedicated 3-IP static set requires Pro (`$25/mo`) + **`$100/mo` per IP set**                                   | Supports `2x` Starter (`$7` each)                                                                            | **`~$139.00/mo`** (`$25 + $100 + 2x$7`)                                                     | Managed TLS, `/health/ready`, Git rollback                                           | **Not cost-effective** due to `$100/mo` dedicated IP add-on                              |

### Reconciled Target Architectures (Aligned 1:1 with [PHASE_09C_COST_ESTIMATE.md](./PHASE_09C_COST_ESTIMATE.md))

1. **Minimum-Cost Staging Architecture (`$7.15–$8.20/mo` = `~₹608–₹697/mo` pre-GST):**
   - `apps/web`: **Cloudflare Pages** (`$0`)
   - `services/api`: **AWS Lightsail `1 GB` (`ap-south-1`, `$7.00/mo`)** + attached static IPv4 (`$0`) + Caddy HTTPS (`TRUST_PROXY=1`)
   - Database: Existing **Atlas `M0` (`$0`)** during initial integration
   - Storage & Email: **AWS S3 (`ap-south-1`, `~$0.10–$1.00/mo`)** + **AWS SES (`ap-south-1`, `~$0.05–$0.20/mo`)**
2. **Recommended Staging Architecture (`2 GB` Compute — `$12.15–$13.20/mo` = `~₹1,033–₹1,122/mo` pre-GST):**
   - Same as above, upgrading Lightsail to **`2 GB` (`$12.00/mo`)** for headroom during Docker builds, Playwright/staging smoke tests, and running 2 API containers (`5001`/`5002`) during multi-instance `SchedulerLock` acceptance.
   - _(Optional domain amortization if purchased specifically for staging: `+$1.00–$1.25/mo` / `~₹85–₹106/mo` pre-GST.)_
3. **Production-Ready Architecture (`$84.05–$110.50/mo` = `~₹7,144–₹9,393/mo` pre-GST, excluding optional domain/KMS):**
   - `apps/web`: **Cloudflare Pages** (`$0`)
   - `services/api`: `2` always-on API instances with static `/32` IPv4 egress — either **Cloud Run (`asia-south1`, `--min-instances=2 --no-cpu-throttling`) + Cloud NAT** (`~$25.00–$36.00/mo` est.) **or** **`2x` Lightsail `2 GB` (`$24`) + Lightsail Load Balancer (`$18`)** (`$42.00/mo`)
   - Database: **Atlas `M10` Dedicated (`ap-south-1`) + Continuous Backup / PITR** (`~$58.00–$65.00/mo` est.)
   - Storage & Email: **AWS S3 (`ap-south-1`, `~$1.00–$3.00/mo` est.)** + **AWS SES (`ap-south-1`, `~$0.05–$0.50/mo` est.)**
   - _(Optional domain `$1.00–$1.50/mo` and optional KMS CMK `~$1.00/mo` itemized separately in Cost Estimate.)_

---

## 5. Workstream 5 — Legal & GST Configuration Checklist

Per [tax.service.ts](file:///Users/harshdubey123/Downloads/Vasundhra/services/api/src/modules/sales/tax.service.ts#L15-L59), AutoDesk **blocks production GST invoice issuance** if `DEALERSHIP_LEGAL_NAME`, `DEALERSHIP_ADDRESS`, or `DEALERSHIP_GSTIN` is missing or matches placeholders (`Vasundhra Auto Enterprises`, `09AAECV1234F1Z5`, etc.).

| Config Key / Policy Item                                      | Owner / Reviewer                | Verification Requirement (No Invented Values)                                                                                           |
| ------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `DEALERSHIP_LEGAL_NAME`                                       | Dealership Owner                | `[OWNER_TO_PROVIDE]` — Exact GST-registered legal entity name                                                                           |
| `DEALERSHIP_TRADE_NAME`                                       | Dealership Owner                | `[OWNER_TO_PROVIDE]` — Showroom trade name                                                                                              |
| `DEALERSHIP_ADDRESS`, `DEALERSHIP_CITY`, `DEALERSHIP_PINCODE` | Dealership Owner                | `[OWNER_TO_PROVIDE]` — Registered Sultanpur address & 6-digit PIN                                                                       |
| `DEALERSHIP_STATE` / `DEALERSHIP_STATE_CODE`                  | Owner / CA                      | `[CA_TO_VERIFY]` — Confirm `Uttar Pradesh` / `09`                                                                                       |
| `DEALERSHIP_PHONE` / `DEALERSHIP_EMAIL`                       | Dealership Owner                | `[OWNER_TO_PROVIDE]` — Official invoice contact details                                                                                 |
| `DEALERSHIP_GSTIN`                                            | Owner / GST Portal              | `[OWNER_TO_PROVIDE]` — Active 15-char GSTIN matching `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$`                        |
| HSN Codes & GST Rates (`TaxRule`)                             | Qualified CA / GST Practitioner | `[CA_TO_VERIFY]` — Auto-Rickshaw vs E-Rickshaw HSN subheadings & CGST/SGST vs IGST rates                                                |
| Pricing Mode & Rounding                                       | Qualified CA / GST Practitioner | `[CA_TO_VERIFY]` — `TAX_INCLUSIVE` vs `TAX_EXCLUSIVE` showroom pricing & rounding                                                       |
| Invoice Numbering & Credit Notes                              | Qualified CA / GST Practitioner | `[CA_TO_VERIFY]` — Financial-year invoice numbering & cancellation/credit-note compliance                                               |
| Statutory Retention & KYC Masking Rules                       | Qualified CA / Legal Counsel    | `[CA_AND_LEGAL_TO_VERIFY]` — Confirm exact statutory retention years for GST/tax invoices & KYC/Aadhaar/PAN compliance under Indian law |
