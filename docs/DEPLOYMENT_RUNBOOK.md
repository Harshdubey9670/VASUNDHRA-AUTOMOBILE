# AutoDesk DMS — Staging & Production Deployment Runbook

**Branch / Dealership:** Sultanpur, Uttar Pradesh, India  
**Scope:** Single-branch Auto-Rickshaw & E-Rickshaw Dealership (Admin, Manager, Staff)  
**Verified Baseline Commit (Phase 07B):** `d669ccb6e1d6f25f74749c85613516825b926bbf`

---

## 1. Purpose & Safety Rules

This runbook documents how to provision and validate a **dedicated Staging environment** before any **Production** rollout of AutoDesk.

Mandatory safeguards:

- Maintain strictly **separate** databases, storage buckets, API secrets, and credentials between `staging` and `production`.
- Never place secrets, `MONGODB_URI` connection strings, S3 access keys, SMTP passwords, or customer PII in `.git`, logs, or documentation.
- Never load live dealership customer records or KYC documents into `staging`.
- Always confirm backup/PITR and restore drills pass in `staging` before authorizing `production` traffic.

---

## 2. Infrastructure Provisioning Checklists

### A. MongoDB Atlas (Staging & Production)

1. **Cluster Topology:** M10+ (or Atlas replica-set / M0+ _verified_ multi-doc transaction-capable deployment; standalone `mongod` is rejected in `production` by `startApplication()`).
2. **TLS:** Required (`mongodb+srv://...` or TLS-enforced URI).
3. **Database Isolation:** Use separate database names and separate Atlas projects/clusters where possible (`autodesk_staging` vs `autodesk_prod`).
4. **Least-Privilege Database User & Index Audit Policy:**
   - Application runtime & `npm run verify:staging` require only `readWrite` strictly on the single target database (`autodesk_staging` or `autodesk_prod`) — never `atlasAdmin`, `dbAdminAnyDatabase`, or `clusterAdmin`.
   - `verify:staging` executes `auditCoreIndexesReadOnly()`, which only calls read-only `collection.indexes()` and compares against Mongoose schema definitions without calling `createIndexes()`, `syncIndexes()`, or `dropIndex()`.
   - Any missing or mismatched indexes reported by `auditCoreIndexesReadOnly()` must be applied separately using an explicitly authorized migration account (e.g., scoped `dbAdmin` on the target database), never by elevating the runtime `readWrite` user.
5. **Test Environment Isolation:** `npm test` enforces `NODE_ENV=test` and `APP_ENV=test` via `cross-env`, `vitest.config.ts`, and `loadApiEnvironment()`, skipping `.env` in test mode so `APP_ENV=staging` in a local `.env` cannot leak into test runs.
6. **Network Access:** Restrict Atlas IP Access List strictly to staging/production compute egress IPs or VPC peering/PrivateLink (`0.0.0.0/0` forbidden).
7. **Health Endpoints:**
   - Liveness: `GET /health/live` → returns `200` independently of DB state.
   - Readiness: `GET /health/ready` → returns `200` only when MongoDB is connected, replica-set transactions are supported (`production`), scheduler (if enabled) is running, and email config is valid (`production`).

### B. Private Object Storage (`s3`, `r2`, or `minio`)

AutoDesk uses the unified `S3CompatibleStorageService` (`services/api/src/storage/s3Storage.ts`).

1. **Public Access Block:** Enable `Block all public access` at bucket and account level; no public read/write ACLs or bucket policies.
2. **Server-Side Encryption:**
   - AWS S3: `STORAGE_SSE_MODE=AES256` (SSE-S3) or `STORAGE_SSE_MODE=aws:kms` with `STORAGE_KMS_KEY_ID`.
   - Cloudflare R2: default encryption-at-rest + `STORAGE_ENDPOINT=https://<account_id>.r2.cloudflarestorage.com`, `STORAGE_REGION=auto`.
   - MinIO: KMS/SSE-S3 configured on server, `STORAGE_FORCE_PATH_STYLE=true`.
3. **Bucket Versioning & Lifecycle:** Enable bucket versioning and configure retention/noncurrent expiry rules (see [BACKUP_AND_RECOVERY_RUNBOOK.md](./BACKUP_AND_RECOVERY_RUNBOOK.md)).
4. **IAM Permissions:** Dedicated IAM user/role scoped exclusively to `arn:aws:s3:::<bucket>` (`s3:ListBucket` / `HeadBucket`) and `arn:aws:s3:::<bucket>/*` (`PutObject`, `GetObject`, `DeleteObject`, `HeadObject`).
5. **CORS:** Currently all uploads flow via the authenticated Express API (`multer` → magic-byte validation → server upload) and downloads issue short-lived presigned URLs (`900s`). Restrict CORS on bucket if direct browser access is ever added.

### C. Production / Staging Email Provider (`smtp` or `ses`)

1. **Provider Selection:** Set `EMAIL_PROVIDER=smtp` or `EMAIL_PROVIDER=ses`. (`EMAIL_PROVIDER=test` is explicitly rejected in `production`.)
2. **Sender Identity:** Set `EMAIL_FROM` (e.g., `AutoDesk Dealership <no-reply@verified-domain.in>`).
3. **DNS Authentication (Required before staging/production cutover):**
   - **SPF:** TXT record authorizing exact SMTP/SES sending infrastructure (`v=spf1 include:amazonses.com ~all` or provider SPF include).
   - **DKIM:** CNAME/TXT DKIM keys verified at DNS registrar and provider console.
   - **DMARC:** Configure `_dmarc.<domain>` TXT record (`v=DMARC1; p=quarantine; rua=mailto:...`, migrating to `p=reject` after verification).
4. **Security & Redaction:** Never log raw reset tokens or complete reset URLs. Set `FRONTEND_URL` to exact HTTPS origin (`https://dms.your-dealership.in`) so email links open `/?view=reset-password&token=...`.
5. **Test Restriction:** Restrict staging email tests to an approved internal test inbox via `--test-recipient=<approved_inbox>`. Never target real customers.

### D. Environment & Secret Hardening Checklist

Verify all of the following in secret manager before starting API:

- `NODE_ENV=production` (for staging parity & production)
- `MONGODB_URI`: TLS-enabled replica-set URI (never local standalone)
- `JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `COOKIE_SECRET`, `OWNER_BOOTSTRAP_SECRET`: distinct, cryptographically random, **>= 32 characters**, matching zero development placeholders
- `TRUST_PROXY`: set strictly to actual reverse proxy hop count (e.g., `1`) or trusted CIDR/loopback (open `true` rejected)
- `SCHEDULER_ENABLED=true`, `SCHEDULER_TIMEZONE=Asia/Kolkata`, `SCHEDULER_OVERDUE_INTERVAL_MS=3600000`, `SCHEDULER_RESERVATION_INTERVAL_MS=900000`, `SCHEDULER_LOCK_TTL_MS=300000`
- `DEALERSHIP_LEGAL_NAME`, `DEALERSHIP_ADDRESS`, `DEALERSHIP_STATE`, `DEALERSHIP_STATE_CODE`, `DEALERSHIP_GSTIN`: verified real dealership legal values (live GST invoicing blocks placeholders in `production`)

---

## 3. Executable Staging Verification Commands

Run these commands in staging (never against production):

```bash
# 1. Build packages and API
npm run build

# 2. Run automated live staging infrastructure checks (MongoDB, S3, Scheduler, Legal)
npm run verify:staging -- --strict

# 3. Run single controlled email delivery probe to an approved test inbox
npm run verify:staging -- --strict --test-recipient=staging-qa@example.invalid

# 4. Run isolated database dump + restore + financial consistency drill
npm run verify:restore-drill
```

Verify API readiness after deployment:

```bash
curl -fsS https://<staging-api-host>/health/live
curl -fsS https://<staging-api-host>/health/ready
```
