# AutoDesk DMS — Phase 09A Infrastructure Planning & Cost Assessment

**Date:** 2026-12-15 (IST)  
**Target Deployment:** Single-Branch Dealership (Sultanpur, Uttar Pradesh, India — Auto & E-Rickshaw DMS)  
**Baseline Commit:** `a4cdb74d8587cd0cfc511a9695b637c82e984cff`  
**Status:** **Plan Complete — Zero Paid Resources Provisioned Yet (Awaiting Explicit Owner Authorization)**

> **Cost Note:** Provider list prices below reflect documented USD rates observed in 2026. Indicative INR conversions use an illustrative baseline of **₹85 / USD** strictly as a planning estimate; actual billing depends on USD/INR FX rates, card/bank conversion charges, Indian GST on digital services (`18%`), usage volume, and chosen AWS/GCP/Render region (e.g., `ap-south-1` Mumbai).

---

## 1. Component-by-Component Evaluation & Provider Recommendations

### A. Database — MongoDB Atlas

Required capabilities: replica-set/sharded ACID transaction support (`verifyReplicaSetSupport()`), TLS connections, least-privilege DB user, restricted IP allowlist/PrivateLink, automated backups + Point-in-Time Recovery (PITR), and separate `autodesk_staging` database.

| Atlas Tier                                                      | Documented Price (USD)                                                            | Estimated Cost (INR/mo)                          | ACID Transactions                                  | Snapshots & PITR Support                                         | Staging / Prod Suitability                                                                  |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| **M0 (Free)**                                                   | `$0` (512 MB cap)                                                                 | `₹0`                                             | Yes (shared ops throttles)                         | No snapshots, **No PITR** (`mongodump` only)                     | Dev / ephemeral transaction smoke only; fails PITR requirement                              |
| **Flex** _(replaces M2/M5)_                                     | `~$0.011/hr` (~`$8` base, capped at **`$30/mo`**)                                 | `~₹680–₹2,550/mo`                                | Yes (~500 ops/sec shared cap)                      | Daily snapshots only; **No PITR**                                | Low-cost staging UI/QA when PITR is not under test; **insufficient for PITR recovery gate** |
| **M10 Dedicated** _(Recommended for Staging PITR & Production)_ | Starts `~$0.08/hr` (**`~$57–$60/mo`** base compute + storage/oplog backup add-on) | `~₹4,850–₹5,100/mo` base (+ PITR backup storage) | Full dedicated OLTP replica set (2 GB RAM, 2 vCPU) | **Continuous Cloud Backup + PITR included as configurable tier** | **Recommended minimum tier that satisfies BOTH ACID transactions AND Continuous PITR**      |

- **Cost Optimization Note:** Because dedicated M10 is billed hourly (`~$0.08/hr`), staging can optionally spin up an ephemeral M10 during Phase 09B/09F verification windows (`~$2–$4` for a weekend verification window) or use **M10** continuously for production while using Flex/paused M10 outside active staging sprints.

---

### B. Private Object Storage — AWS S3 vs. Cloudflare R2 vs. MinIO

Required capabilities: S3 API compatibility with `S3CompatibleStorageService`, strict private bucket blocking public reads, server-side encryption, versioning + noncurrent retention lifecycle, zero-trust IAM credentials.

| Criterion                     | **AWS S3 (`ap-south-1` Mumbai)** _(Recommended)_                                                      | **Cloudflare R2**                                                               | **Self-Hosted MinIO**                                    |
| ----------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------- |
| **Standard Storage Pricing**  | `$0.023/GB-mo` (quoted US-East benchmark; ap-south-1 slightly varies)                                 | `$0.015/GB-mo` _(scheduled `$0.0185/GB-mo` on Jan 1, 2027)_; `10 GB` free tier  | VPS/Disk cost only                                       |
| **Request Pricing**           | `~$5.00/1M` PUT/LIST; `~$0.40/1M` GET                                                                 | `$4.50/1M` Class A; `$0.36/1M` Class B                                          | `$0` API fees                                            |
| **Download / Egress Pricing** | `$0.09/GB` internet egress (after 100 GB AWS free tier allowance; free to CloudFront/same-region EC2) | **`$0.00/GB`** (Zero egress)                                                    | Host bandwidth dependent                                 |
| **Encryption**                | **SSE-S3 (`AES256`) & SSE-KMS (`aws:kms`) + CloudTrail audit**                                        | Encryption at rest by default; custom key support more limited than AWS IAM/KMS | Server-side SSE requires self-managed KMS (KES/Vault)    |
| **Versioning & Lifecycle**    | Mature native Bucket Versioning, Object Lock (WORM), Glacier Deep Archive (`$0.00099/GB-mo`)          | Basic object versioning + lifecycle rules; lacks full S3 Object Lock parity     | Requires self-managed erasure coding + backups           |
| **Operational Complexity**    | Low (managed IAM, Mumbai region near UP branch)                                                       | Very Low                                                                        | High (must patch, secure, back up, monitor MinIO itself) |

- **Selected Provider:** **AWS S3 (`ap-south-1` Mumbai)** for production & compliance-heavy KYC/GST vault storage (`AES256` or `aws:kms`, native versioning, Glacier archival aligned with 8-year statutory records, single AWS IAM + SES account consolidation).
- **Strong Alternative:** **Cloudflare R2** if internet download egress grows large or budget prioritizes `$0` egress + `10 GB` free tier (note existing codebase already supports `'r2'` via `STORAGE_ENDPOINT` + `STORAGE_REGION=auto`, though `SSE-KMS` header enforcement must stay `AES256` / Cloudflare default rather than `aws:kms`).
- **Estimated Dealership Cost (e.g., 5–20 GB KYC/Vehicle PDFs + versioning):** **`~$1–$3/month` (`~₹85–₹255/month`)**.

---

### C. Production Email — AWS SES vs. Third-Party SMTP Relay

Required capabilities: high deliverability for password-reset tokens, custom domain SPF/DKIM/DMARC authentication, TLS transport, minimal ops overhead.

| Factor                       | **AWS SES (`ap-south-1` / `us-east-1`)** _(Recommended)_                                                                                                       | **Managed SMTP Relay** (e.g., Postmark / Resend / Brevo)                    |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Documented Pricing**       | **Pay-as-you-go:** `$0.10 / 1,000 emails` (À la carte) or **`$0.16 / 1,000`** (Essentials plan); `$0.12/GB` attachments                                        | Typically `$0–$15/mo` free/starter plans for low volume (100–10k emails/mo) |
| **Sending Limits & Sandbox** | New accounts start in **SES Sandbox** (`200 emails/24h`, `1 email/sec`, verified recipients only); production access must be requested cleanly via AWS Console | Immediate transactional quota after domain verification                     |
| **SPF / DKIM / DMARC**       | Built-in **Easy DKIM** (3 CNAME records), custom `MAIL FROM` SPF, `_dmarc` TXT enforcement; bounce <5%, complaint <0.1% required                               | Provided via DNS CNAME/TXT setup                                            |
| **App Integration**          | Already supported natively via both `@aws-sdk/client-sesv2` (`EMAIL_PROVIDER=ses`) AND SES SMTP relay (`EMAIL_PROVIDER=smtp`)                                  | Supported cleanly via `EMAIL_PROVIDER=smtp`                                 |

- **Selected Provider:** **AWS SES** (`EMAIL_PROVIDER=ses` via IAM or `EMAIL_PROVIDER=smtp` via SES SMTP credentials), unified in the same AWS Mumbai account as S3. For an internal team of 2–3 dealership users (`< 500 emails/month`), SES cost is effectively **`< $1/month` (`< ₹85/month`)**.
- **Alternative:** Dedicated transactional SMTP relay (e.g., Postmark/Resend) if AWS SES sandbox exit request is delayed.

---

### D. Hosting — API (2 Instances) + Web Frontend + Background Scheduler

Required capabilities: **at least 2 API replicas** running continuously for distributed `SchedulerLock` verification & HA, TLS/HTTPS, secret env vars, HTTP `/health/ready` & `/health/live` probes, zero-downtime deployment rollback, log access, plus static Vite hosting without exposing API/DB secrets.

| Option                                                                                                               | Multi-Instance API Support (2 Always-On Replicas)                                                                                                    | Quoted / Estimated Monthly Cost                                                               | Health Check & Rollback                                                           | Assessment                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Cloudflare Pages / Vercel (Static Web) + Render Web Service (2 Starter Instances)** _(Recommended for simplicity)_ | Render Pro Workspace (`$25/mo` base) + 2 x Starter API instances (`$7/mo` each = `$14/mo` for 512MB RAM / 0.5 vCPU) + Free Static CDN for `apps/web` | **`~$39/mo`** (`~₹3,315/mo`) _(plus Render Standard upgrade if >512MB RAM needed: `~$75/mo`)_ | Native HTTP `/health/ready` probe, Git-click rollback, HTTPS & custom env secrets | Predictable flat pricing; clean separation between static CDN and private API replicas                                             |
| **Google Cloud Run (`--min-instances 2`) + Static Web Hosting** _(Lowest Pay-As-You-Go)_                             | `min-instances 2` forces two warm Express containers; pay per vCPU/RAM second                                                                        | **`~$20–$35/mo`** (`~₹1,700–₹2,975/mo`) after free-tier request allowance                     | HTTP readiness/liveness probes, revision traffic rollback                         | Lowest metered idle cost; note Cloud Run background intervals only tick reliably with CPU always allocated (`--no-cpu-throttling`) |
| **Railway (Pro + 2 Replicas)**                                                                                       | Plan credit + metered CPU/RAM per replica                                                                                                            | **`~$30–$55/mo`** (`~₹2,550–₹4,675/mo`)                                                       | Native HTTP health check + instant deployment rollback                            | Fast developer UX, metered variance                                                                                                |

- **Important Operational Constraint (`Cloud Run` vs `Render` / Always-On VM):** AutoDesk runs internal `setInterval` background jobs inside `SchedulerCoordinator`. On **Google Cloud Run**, CPU is throttled between requests by default unless `--no-cpu-throttling` (instance-based billing) is enabled! Always-on containers (e.g. **Render** paid instances or **Cloud Run always-allocated CPU**) are strictly required so `SchedulerCoordinator` sweeps execute reliably on schedule.
- **Recommended Hosting Architecture:**
  - **Frontend (`apps/web`):** Build static Vite bundle (`npm run build --workspace=@autodesk/web`) on **Cloudflare Pages / Render Static Site** (`$0/mo` starter static hosting; zero backend secrets in bundle; `VITE_API_BASE_URL=https://api-staging.<domain>/api/v1`).
  - **Backend API (`services/api`):** **2 always-on Render Starter/Standard instances** (or 2 container replicas on Railway / Cloud Run with always-on CPU) behind managed HTTPS reverse proxy (`TRUST_PROXY=1`), probing `/health/ready` before routing traffic.

---

## 2. Consolidated Monthly Cost Estimate (Single Staging / Production Stack)

| Component                                    | Recommended Tier                                                                  | Monthly Estimate (USD) | Monthly Estimate (INR @ ~₹85/USD) | Notes / Uncertainties                                                                    |
| -------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------- | --------------------------------- | ---------------------------------------------------------------------------------------- |
| **MongoDB Atlas**                            | Dedicated `M10` + Continuous PITR                                                 | `~$57–$65/mo`          | `~₹4,850–₹5,525/mo`               | PITR backup GB grows modestly with write history; Flex (`$8–$30`) lacks PITR             |
| **AWS S3 (`ap-south-1`)**                    | Private Bucket + Versioning + AES256                                              | `~$1–$3/mo`            | `~₹85–₹255/mo`                    | Assumes `<20 GB` docs/year & low egress                                                  |
| **AWS SES**                                  | Production Access + Easy DKIM                                                     | `< $1/mo`              | `< ₹85/mo`                        | Subject to AWS Sandbox exit approval                                                     |
| **Hosting (`apps/web` + 2x `services/api`)** | Static CDN (`$0`) + Render (`$25` Pro + `2x $7` Starter) _or_ Always-On Cloud Run | `~$35–$45/mo`          | `~₹2,975–₹3,825/mo`               | Exact Cloud Run always-on CPU / Render workspace fees vary by region & RAM tier          |
| **Custom Domain & DNS**                      | Existing `.in` / `.com` registrar + Cloudflare DNS (`$0` free tier)               | `~$1–$2/mo` amortized  | `~₹85–₹170/mo`                    | Annual domain renewal (~₹800–₹1,200/yr)                                                  |
| **Estimated Combined Total**                 | **Full Staging / Single Prod Stack**                                              | **`~$95–$116/mo`**     | **`~₹8,075–₹9,860/mo`**           | _Excludes 18% GST & staging-vs-prod duplication unless staging uses ephemeral M10/Flex._ |

> **Uncertainty Disclaimer:** Pricing above reflects public provider documentation and indicative math only; regional `ap-south-1` Atlas M10 premiums, Render workspace seat changes, Indian GST (`18%`), and PITR snapshot GB accumulation can shift real invoices by ~15–25%.

---

## 3. Required Account Permissions & Provisioning Order

1. **Owner Authorization Gate (Manual):** Owner approves budget/billing on MongoDB Atlas, AWS Account (`ap-south-1`), DNS registrar, and Hosting provider.
2. **Step 1 — DNS & Domain:** Configure apex/subdomain (e.g., `staging.your-dealership.in`, `api-staging.your-dealership.in`).
3. **Step 2 — MongoDB Atlas Staging (`autodesk_staging`):** Provision M10+ replica set in `ap-south-1` Mumbai, enable TLS, enable Continuous Backup/PITR, add `readWrite` app user for `autodesk_staging`, restrict IP Allowlist.
4. **Step 3 — AWS S3 Private Staging Bucket:** Create `autodesk-staging-documents`, Block All Public Access, enable Versioning, set `AES256` default encryption + lifecycle rule, create least-privilege IAM key pair.
5. **Step 4 — AWS SES (`EMAIL_PROVIDER=ses` or `smtp`):** Verify domain, publish SPF/DKIM/DMARC DNS records, request Sandbox exit (or verify approved QA inbox for initial staging test).
6. **Step 5 — Deploy 2 Staging API Replicas + Static Web App:** Load secrets into hosting secret manager, configure `NODE_ENV=production`, `TRUST_PROXY=1`, `CORS_ORIGIN`, `FRONTEND_URL`, wait for `GET /health/ready === 200`.
7. **Step 6 — Execute Live Cloud Verification & Restore Drills:** Run `npm run verify:staging -- --strict --test-recipient=<approved_inbox>`, multi-instance scheduler concurrency verification, Atlas PITR isolated restore, and S3 version recovery.
8. **Step 7 — Legal & CA Review:** Obtain owner legal details (`DEALERSHIP_LEGAL_NAME`, `DEALERSHIP_ADDRESS`, `DEALERSHIP_GSTIN`) and formal CA/GST practitioner sign-off before Go-Live.

---

## 4. Required Environment Variables Checklist (Staging & Production Secret Manager)

- **Core:** `NODE_ENV=production`, `PORT`, `API_PREFIX=/api/v1`, `CORS_ORIGIN`, `FRONTEND_URL`, `TRUST_PROXY=1`
- **Database:** `MONGODB_URI` (Atlas SRV TLS string pointing to `autodesk_staging` / `autodesk_prod`)
- **Secrets (distinct >= 32 chars):** `JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `COOKIE_SECRET`, `OWNER_BOOTSTRAP_SECRET`
- **Storage:** `STORAGE_PROVIDER=s3`, `STORAGE_REGION=ap-south-1`, `STORAGE_BUCKET`, `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`, `STORAGE_SSE_MODE=AES256`, `STORAGE_PRESIGN_EXPIRY_SECONDS=900`
- **Email:** `EMAIL_PROVIDER=ses` (or `smtp`), `EMAIL_FROM`, `AWS_SES_REGION=ap-south-1` (plus `AWS_SES_*` or `SMTP_*` credentials), `EMAIL_TIMEOUT_MS=10000`, `EMAIL_MAX_RETRIES=2`
- **Scheduler:** `SCHEDULER_ENABLED=true`, `SCHEDULER_TIMEZONE=Asia/Kolkata`, `SCHEDULER_OVERDUE_INTERVAL_MS=3600000`, `SCHEDULER_RESERVATION_INTERVAL_MS=900000`, `SCHEDULER_LOCK_TTL_MS=300000`, `SCHEDULER_MAX_RETRIES=2`
- **Dealership Legal / GST:** `DEALERSHIP_LEGAL_NAME`, `DEALERSHIP_ADDRESS`, `DEALERSHIP_CITY`, `DEALERSHIP_STATE=Uttar Pradesh`, `DEALERSHIP_STATE_CODE=09`, `DEALERSHIP_PINCODE`, `DEALERSHIP_PHONE`, `DEALERSHIP_EMAIL`, `DEALERSHIP_GSTIN`
