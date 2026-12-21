# AutoDesk DMS — Phase 09C Owner Approval & Pre-Provisioning Checklist

**Date:** 2026-12-17 (IST)  
**Target Branch / Dealership:** Sultanpur, Uttar Pradesh, India (Single Branch, 2–3 Users)  
**Status:** **AWAITING EXPLICIT OWNER APPROVALS** _(Zero paid resources provisioned; zero AWS/Atlas/env changes made.)_

Please review [PHASE_09C_INFRASTRUCTURE_PLAN.md](./PHASE_09C_INFRASTRUCTURE_PLAN.md) and [PHASE_09C_COST_ESTIMATE.md](./PHASE_09C_COST_ESTIMATE.md). **No paid cloud infrastructure will be provisioned without explicit owner sign-off below.**

---

## A. Paid Cloud Infrastructure Approval

Select and approve the staging compute option and target spend limits (`₹85/USD` planning estimate; actual billing includes FX and `18%` GST):

- [ ] **Staging Tier Selection (choose one):**
  - [ ] **Option A — Minimum-Cost Staging (`1 GB` Compute):** AWS Lightsail `1 GB` (`ap-south-1`, `$7/mo` + free attached static IPv4) + Cloudflare Pages (`$0`) + AWS S3 staging + AWS SES staging → **`$7.15–$8.20/mo` (`~₹608–₹697/mo` pre-GST; `~₹717–₹822/mo` incl. GST)**.
  - [ ] **Option B — Recommended Staging (`2 GB` Compute, headroom for builds & dual-container lock QA):** AWS Lightsail `2 GB` (`ap-south-1`, `$12/mo` + free attached static IPv4) + Cloudflare Pages (`$0`) + AWS S3 staging + AWS SES staging → **`$12.15–$13.20/mo` (`~₹1,033–₹1,122/mo` pre-GST; `~₹1,219–₹1,324/mo` incl. GST)**.
- [ ] **Private Document Storage (`AWS S3 ap-south-1`):** Approve creating a strictly private staging bucket (`Block all public access`, `AES256` default encryption, Bucket Versioning, lifecycle policy).
- [ ] **Optional Encryption Choice (Production / Staging):**
  - [ ] Standard `STORAGE_SSE_MODE=AES256` (`$0` KMS key fee), **or**
  - [ ] Customer-managed `STORAGE_SSE_MODE=aws:kms` (`+$1.00–$1.50/mo` CMK fee).

---

## B. AWS Account & IAM Access

- [ ] **AWS Account (`ap-south-1` Billing Enabled):** Owner designates or creates the dealership AWS account with **root MFA enabled** and Indian/valid billing configured.
- [ ] **Provisioning & Runtime IAM Hygiene:**
  - [ ] Provisioning operator uses a scoped IAM admin/setup user (never root access keys).
  - [ ] Separate least-privilege IAM credentials will be generated strictly for:
    1. Staging S3 bucket (`s3:ListBucket` on bucket + `PutObject`/`GetObject`/`DeleteObject`/`HeadObject` on bucket objects only).
    2. Staging SES (`ses:SendEmail` / SMTP restricted to verified domain/identities).
  - [ ] All credentials are stored only in hosting secret manager / local untracked `.env` (never Git or chat).

---

## C. Domain & DNS Access

- [ ] **Domain Name Confirmed:** `[OWNER_TO_PROVIDE — e.g., dealership-domain.in]` (note `~$10–$18/yr` one-time if not yet registered).
- [ ] **DNS Access Ready (Cloudflare DNS / Registrar):** Owner confirms ability to add:
  - Staging subdomains (e.g., `staging.<domain>` -> Cloudflare Pages; `api-staging.<domain>` -> Lightsail static IPv4).
  - AWS SES DNS records: **3 Easy DKIM CNAMEs**, custom `MAIL FROM` **SPF TXT** (`v=spf1 include:amazonses.com ~all`), and **`_dmarc`** TXT policy.

---

## D. Approved Internal QA Email

- [ ] **Internal QA Test Inbox:** `[OWNER_TO_PROVIDE — internal non-customer inbox]`
  - Used exclusively for AWS SES Sandbox verification and `--test-recipient=<approved_qa_inbox>` password-reset smoke checks.
  - Real dealership customer emails are strictly prohibited in staging tests.

---

## E. Atlas `M10` / PITR Testing

- [ ] **Initial Staging Database (`M0` Free, `$0/mo`):** Confirm keeping the current Atlas `M0` cluster (`autodesk-staging`) while building and verifying S3, SES, and static-IP compute integration.
- [ ] **Ephemeral `M10` PITR Restore Drill Authorization:** Approve the one-time, time-boxed 2-cluster PITR restore drill (`48h` primary `M10` + `4–24h` isolated recovery-target `M10`, **`~$4.36–$6.41` = `~₹371–₹545` pre-GST / `~₹438–₹643` incl. GST**).
- [ ] **Atlas M10 Backup Policy Confirmation:** Approve target PITR retention (`>= 7 days` oplog, `30 days` daily snapshots, `12 months` monthly) subject to CA/legal retention verification.

---

## F. Old `atlasAdmin` Account Cleanup

- [ ] **Remove Temporary `atlasAdmin` User in Atlas:** Owner confirms deleting the old overprivileged `atlasAdmin` database user from Project `AutoDesk-Staging` now that `autodesk_staging_app_v2` (`readWrite@autodesk_staging`) passed all Phase 09B MongoDB checks.

---

## G. Dealership Legal, GST & Regulatory Information

Exact owner and qualified professional inputs are required before issuing live invoices or confirming statutory data-retention periods (`TaxService.isDealershipLegalConfigured()` blocks placeholders):

### G1. Owner-Supplied Registered Details

- [ ] `DEALERSHIP_LEGAL_NAME`: `[OWNER_TO_PROVIDE — exact GST-registered legal entity name]`
- [ ] `DEALERSHIP_TRADE_NAME`: `[OWNER_TO_PROVIDE]`
- [ ] `DEALERSHIP_ADDRESS`: `[OWNER_TO_PROVIDE — full registered Sultanpur address]`
- [ ] `DEALERSHIP_CITY` / `DEALERSHIP_PINCODE`: `[OWNER_TO_PROVIDE — Sultanpur / 6-digit PIN]`
- [ ] `DEALERSHIP_PHONE` / `DEALERSHIP_EMAIL`: `[OWNER_TO_PROVIDE]`
- [ ] `DEALERSHIP_GSTIN`: `[OWNER_TO_PROVIDE — 15-char active GSTIN; never 09AAECV1234F1Z5]`

### G2. Qualified CA & Legal / Compliance Sign-Off

- [ ] **HSN Codes & GST Rates:** `[CA_TO_VERIFY]` — Auto-Rickshaw vs E-Rickshaw HSN subheadings & CGST/SGST (`09` UP) vs IGST rates.
- [ ] **Pricing Mode & Rounding:** `[CA_TO_VERIFY]` — `TAX_INCLUSIVE` vs `TAX_EXCLUSIVE` and rounding rules.
- [ ] **Invoice Sequence & Credit Notes:** `[CA_TO_VERIFY]` — Financial-year invoice numbering & cancellation/credit-note handling.
- [ ] **KYC / Aadhaar / PAN & Statutory Retention Policy:** `[CA_AND_LEGAL_TO_VERIFY]` — Confirm DPDP/UIDAI masking/consent/storage compliance (recognizing Mumbai hosting alone does not establish legal compliance) and confirm exact statutory retention duration for invoices and KYC files.

---

## H. Production Launch Authorization (Separate Later Gate)

- [ ] **Production Monthly Budget Approval:** Approve full production-ready recurring architecture (**`~$84.05–$110.50/mo` = `~₹7,144–₹9,393/mo` pre-GST; `~₹8,430–₹11,084/mo` incl. `18%` GST**, excluding optional domain/KMS/monitoring) including `M10+` Dedicated Atlas with Continuous PITR and `2` always-on API replicas.
- [ ] **Final Go-Live Sign-Off:** Production deployment remains **`BLOCKED` (`NO-GO`)** until Phase 09C–09G staging acceptance, 2-instance scheduler check, S3/SES live tests, Atlas PITR restore drill, and Section G legal/CA approvals all pass.
