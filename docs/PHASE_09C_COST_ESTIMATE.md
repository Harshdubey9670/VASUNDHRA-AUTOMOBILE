# AutoDesk DMS — Phase 09C Reconciled Cost Assessment

**Date:** 2026-12-17 (IST)  
**Target Region:** Mumbai, India (`ap-south-1` AWS / `asia-south1` GCP)  
**FX Planning Rate:** **`₹85 / USD`** _(planning estimate only; actual invoices reflect bank/card FX rates plus Indian **`18%` GST** where applicable)_

> **Reporting Standard:** **Section 1** lists verified provider unit rates. **Sections 2–6** show component-level planning arithmetic using explicit workload assumptions; totals in Sections 3–6 are **planning estimates**, not guaranteed provider quotes.

---

## 1. Verified Provider Unit Rates

| Provider / Service                     | Verified Published Rate                                                                                                                                 | Key Billing / Quota Rules                                                                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **MongoDB Atlas `M0`**                 | **`$0/month`**                                                                                                                                          | Shared, `512 MB` storage cap, no automated snapshots, no PITR                                                                                                            |
| **MongoDB Atlas `Flex`**               | **`$0.011/hr`** (~`$8/mo` base, capped at **`$30/mo`**)                                                                                                 | Shared, `5 GB` storage, daily snapshots only (no continuous PITR)                                                                                                        |
| **MongoDB Atlas `M10` (`ap-south-1`)** | **`~$0.08/hr`** (`~$57–$60/mo` 24/7 compute) + `~$0.14–$0.20/GB-mo` backup storage (+ `$0.10/GB-mo` over `10 GB` SSD)                                   | Dedicated `2 GB RAM`, `2 vCPU`, `10 GB` SSD included; supports **Continuous Backup + PITR**                                                                              |
| **AWS S3 Standard (`ap-south-1`)**     | **`$0.025/GB-mo`** (first `50 TB`); PUT/COPY/POST/LIST `~$0.0055/1k`; GET `~$0.00057/1k`; Egress first `100 GB/mo` AWS free tier, then `~$0.1093/GB`    | Same-region S3 ↔ EC2 transfer in `ap-south-1` is free                                                                                                                    |
| **Cloudflare R2**                      | `$0.015/GB-mo` _(scheduled `$0.0185/GB-mo` Jan 1, 2027)_; Class A `$4.50/1M`; Class B `$0.36/1M`; **`$0.00/GB` egress**                                 | Free tier: `10 GB-mo`, `1M` Class A, `10M` Class B/mo                                                                                                                    |
| **AWS SES (`ap-south-1`)**             | **`$0.10 / 1,000` outbound emails**; `$0.12/GB` attachments                                                                                             | Starts in Sandbox (`200 emails/24h`); Essentials plan `$0.16 / 1,000`                                                                                                    |
| **AWS Lightsail (`ap-south-1` Linux)** | **`$5/mo`** (`0.5 GB` RAM, `500 GB` transfer), **`$7/mo`** (`1 GB` RAM, `1 TB` transfer), **`$12/mo`** (`2 GB` RAM, `1.5 TB` transfer), **LB `$18/mo`** | Mumbai half-transfer allowance applies; **Static IPv4 is `$0` while attached** (`$0.005/hr` / `~$3.60/mo` if unattached); AISPL bills Indian accounts in INR + `18%` GST |
| **Cloudflare Pages**                   | **`$0/month`** (Free plan)                                                                                                                              | Static Vite hosting + HTTPS CDN                                                                                                                                          |
| **Google Cloud NAT (`asia-south1`)**   | Gateway `$0.0014/hr` (`<= 32` VMs) + `$0.045/GiB` processed + **`$0.005/hr`** (`~$3.65/mo`) per static IPv4                                             | Paired with Cloud Run `--min-instances=2 --no-cpu-throttling`                                                                                                            |
| **Railway Pro**                        | **`$20/month`** workspace base (includes `$20` resource credit; static outbound IPv4 `$0` extra, shared multi-tenant pool)                              | Usage above `$20` metered                                                                                                                                                |
| **Render Pro + Dedicated IPs**         | **`$25/mo`** Pro + **`$100/mo`** per dedicated static IPv4 set + `$7/mo` Starter instance                                                               | Excluded due to `$100/mo` dedicated IP cost                                                                                                                              |

---

## 2. Dealership Workload Planning Assumptions

- Single branch (Sultanpur, UP), `2–3` concurrent staff (`ADMIN`, `MANAGER`, `STAFF`).
- Database volume `< 2 GB` in year 1 (within M0 `512 MB` for synthetic staging and M10 `10 GB` included disk for production).
- S3 object volume: `< 2 GB` synthetic docs in staging; `5–20 GB` KYC/vehicle/invoice PDFs (`<= 5 MB`/file) in production year 1; `< 50,000` requests/mo and `< 20 GB/mo` egress (inside AWS `100 GB/mo` free tier).
- SES volume: `< 200` test emails/mo in staging; `< 1,000` transactional/password-reset emails/mo (`< 100 MB` attachments) in production.

---

## 3. Reconciled Monthly Staging Estimates (Recurring)

### Option A — Minimum-Cost Staging (`1 GB` Compute)

| Component                          | Configuration                                                                           | Est. USD/mo          | Est. INR/mo (@ ₹85) |
| ---------------------------------- | --------------------------------------------------------------------------------------- | -------------------- | ------------------- |
| **MongoDB Atlas Staging**          | Existing **Atlas `M0` Free**                                                            | `$0.00`              | `₹0`                |
| **API Compute (`services/api`)**   | **AWS Lightsail `1 GB` RAM (`ap-south-1`)** + attached static IPv4 (`$0`) + Caddy HTTPS | `$7.00`              | `₹595`              |
| **Web Hosting (`apps/web`)**       | **Cloudflare Pages** (Free)                                                             | `$0.00`              | `₹0`                |
| **Private Storage (`ap-south-1`)** | **AWS S3** staging bucket (`< 2 GB`, AES256, versioning)                                | `$0.10–$1.00`        | `₹9–₹85`            |
| **Email (`ap-south-1`)**           | **AWS SES** (`< 200` QA emails/mo)                                                      | `$0.05–$0.20`        | `₹4–₹17`            |
| **Total (Pre-GST)**                | `7.00 + 0.10 + 0.05` to `7.00 + 1.00 + 0.20`                                            | **`$7.15–$8.20/mo`** | **`₹608–₹697/mo`**  |
| **Total (Incl. `18%` GST)**        | `Pre-GST × 1.18`                                                                        | **`$8.44–$9.68/mo`** | **`₹717–₹822/mo`**  |

### Option B — Recommended Staging (`2 GB` Compute for Dual-Container & Build Headroom)

| Component                          | Configuration                                                                           | Est. USD/mo            | Est. INR/mo (@ ₹85)    |
| ---------------------------------- | --------------------------------------------------------------------------------------- | ---------------------- | ---------------------- |
| **MongoDB Atlas Staging**          | Existing **Atlas `M0` Free**                                                            | `$0.00`                | `₹0`                   |
| **API Compute (`services/api`)**   | **AWS Lightsail `2 GB` RAM (`ap-south-1`)** + attached static IPv4 (`$0`) + Caddy HTTPS | `$12.00`               | `₹1,020`               |
| **Web Hosting (`apps/web`)**       | **Cloudflare Pages** (Free)                                                             | `$0.00`                | `₹0`                   |
| **Private Storage (`ap-south-1`)** | **AWS S3** staging bucket (`< 2 GB`, AES256, versioning)                                | `$0.10–$1.00`          | `₹9–₹85`               |
| **Email (`ap-south-1`)**           | **AWS SES** (`< 200` QA emails/mo)                                                      | `$0.05–$0.20`          | `₹4–₹17`               |
| **Total (Pre-GST)**                | `12.00 + 0.10 + 0.05` to `12.00 + 1.00 + 0.20`                                          | **`$12.15–$13.20/mo`** | **`₹1,033–₹1,122/mo`** |
| **Total (Incl. `18%` GST)**        | `Pre-GST × 1.18`                                                                        | **`$14.34–$15.58/mo`** | **`₹1,219–₹1,324/mo`** |

---

## 4. Reconciled Monthly Production-Ready Architecture Estimate (Recurring)

| Component                                               | Configuration                                                                                                                                                                                                                                                                                               | Est. USD/mo             | Est. INR/mo (@ ₹85)     |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ----------------------- |
| **MongoDB Atlas Production**                            | **Dedicated `M10` (`ap-south-1`)** (`~$58` base) + **Continuous Backup & PITR** (`~$0–$7` snapshot/oplog storage)                                                                                                                                                                                           | `$58.00–$65.00`         | `₹4,930–₹5,525`         |
| **Production API Compute (`2` Replicas + Static IPv4)** | **Compute Option 1 (Low bound — Managed Containers):** Cloud Run `asia-south1` (`2` warm instances, always-allocated CPU) + Cloud NAT static IPv4 (`~$25.00–$36.00/mo` est.)<br>**Compute Option 2 (High bound — Fixed VMs):** `2x` Lightsail `2 GB` (`$24.00`) + Lightsail LB (`$18.00`) = **`$42.00/mo`** | `$25.00–$42.00`         | `₹2,125–₹3,570`         |
| **Web Hosting (`apps/web`)**                            | **Cloudflare Pages** (Free)                                                                                                                                                                                                                                                                                 | `$0.00`                 | `₹0`                    |
| **Private Storage (`ap-south-1`)**                      | **AWS S3** Production Bucket (`5–20 GB` docs, versioning, AES256)                                                                                                                                                                                                                                           | `$1.00–$3.00`           | `₹85–₹255`              |
| **Email (`ap-south-1`)**                                | **AWS SES** Production Access (`< 1,000` emails/mo)                                                                                                                                                                                                                                                         | `$0.05–$0.50`           | `₹4–₹43`                |
| **Core Production Total (Pre-GST)**                     | `58.00+25.00+1.00+0.05` to `65.00+42.00+3.00+0.50`                                                                                                                                                                                                                                                          | **`$84.05–$110.50/mo`** | **`₹7,144–₹9,393/mo`**  |
| **Core Production Total (Incl. `18%` GST)**             | `Pre-GST × 1.18`                                                                                                                                                                                                                                                                                            | **`$99.18–$130.39/mo`** | **`₹8,430–₹11,084/mo`** |

---

## 5. Optional Services (Add Only If Authorized)

| Optional Item                          | Purpose                                                                                   | Est. USD/mo   | Est. INR/mo (Pre-GST) |
| -------------------------------------- | ----------------------------------------------------------------------------------------- | ------------- | --------------------- |
| **Custom Domain (Amortized)**          | `.in` / `.com` domain registration (~`₹1,000–₹1,500/yr`) + Cloudflare DNS (`$0`)          | `$1.00–$1.50` | `₹85–₹128`            |
| **AWS KMS Customer-Managed Key (CMK)** | If `STORAGE_SSE_MODE=aws:kms` is selected over free `AES256` (`$1/key/mo` + API requests) | `$1.00–$1.50` | `₹85–₹128`            |
| **AWS CloudWatch / Uptime Monitoring** | External uptime ping + structured log retention beyond basic container logs               | `$0.00–$3.00` | `₹0–₹255`             |

---

## 6. One-Time Migration, PITR Restore Drill & Testing Costs

### Atlas `M10` PITR Restore Drill: **1 Cluster vs. 2 Simultaneously Running Clusters**

Atlas PITR requires restoring into a **separate isolated recovery-target cluster** rather than overwriting the active cluster in place.

| Drill Scenario                                                                                    | Component Arithmetic (Planning Estimate)                                                                                                                             | Subtotal (USD)    | Subtotal (INR @ ₹85) | Incl. `18%` GST (INR) |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | -------------------- | --------------------- |
| **1 Cluster Only (Baseline Seed / Snapshot Window — No Concurrent Restore Target)**               | Primary staging `M10`: `48 hrs × $0.08/hr = $3.84` + `~1–2 GB` backup/oplog storage (`$0.20–$0.40`)                                                                  | **`$4.04–$4.24`** | **`₹343–₹360`**      | **`₹405–₹425`**       |
| **2 Clusters Simultaneously (Required for Isolated PITR Restore Drill — `4 hr` Recovery Target)** | Primary `M10` (`48 hrs × $0.08 = $3.84`) + Separate isolated recovery `M10` (`4 hrs × $0.08 = $0.32`) + backup/oplog (`$0.20–$0.40`) + misc transfer (`$0.00–$0.10`) | **`$4.36–$4.66`** | **`₹371–₹396`**      | **`₹438–₹467`**       |
| **2 Clusters Simultaneously (`24 hr` Recovery Target Inspection Window)**                         | Primary `M10` (`48 hrs = $3.84`) + Separate isolated recovery `M10` (`24 hrs × $0.08 = $1.92`) + backup/oplog (`$0.20–$0.40`) + misc transfer (`$0.00–$0.25`)        | **`$5.96–$6.41`** | **`₹507–₹545`**      | **`₹598–₹643`**       |

### Other One-Time Setup / Testing Costs

| One-Time Item                                  | Notes                                                 | Est. USD        | Est. INR (Pre-GST) |
| ---------------------------------------------- | ----------------------------------------------------- | --------------- | ------------------ |
| **Domain Registration (Year 1 Upfront)**       | If dealership does not already own a domain           | `$10.00–$18.00` | `₹850–₹1,530`      |
| **Initial S3 & SES Verification Probes**       | Synthetic `< 1 KB` PDF probe + 1–5 QA reset emails    | `< $0.10`       | `< ₹9`             |
| **Data Migration (`M0` → `M10` Staging/Prod)** | Staging uses synthetic data (`$0`); prod starts clean | `$0.00`         | `₹0`               |
