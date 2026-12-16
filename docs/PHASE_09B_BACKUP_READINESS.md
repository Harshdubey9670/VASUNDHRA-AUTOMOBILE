# AutoDesk DMS — Phase 09B MongoDB Atlas Backup Readiness Report

**Evaluation Date:** 2026-12-16 (IST)  
**Baseline Commit:** `9fe664b1732f6362aafe8067d3868e7241ba83c4` (`main`)  
**Atlas Backup & PITR Status:** **`BLOCKED`** _(Awaiting owner billing authorization & dedicated M10+ Atlas staging cluster creation.)_

---

## 1. Verified Atlas Backup Policy Specification (`ap-south-1` M10)

| Backup Parameter            | Verified Atlas Specification / Target                                                                                                                     | Status                                |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| **Backup Type**             | Atlas **Continuous Cloud Backup** (automated snapshots + continuous oplog stream)                                                                         | **`BLOCKED`** _(Not provisioned yet)_ |
| **PITR Eligibility**        | Requires **M10+ Dedicated** cluster (M0 = none; Flex = daily snapshots without PITR)                                                                      | Confirmed in Atlas pricing docs       |
| **Target Retention Policy** | Continuous oplog window `>= 7 days`; daily snapshots retained `30 days`; monthly snapshots `12 months` (extend statutory retention per CA sign-off)       | Planned                               |
| **Backup Storage Pricing**  | `~$0.20 / GB-month` across stored snapshots + oplog (region `ap-south-1` rate may vary slightly)                                                          | Estimated                             |
| **Target RPO / RTO**        | Target RPO `<= 5 minutes` (PITR); Target RTO `<= 60 minutes` — **not yet measured against Atlas**                                                         | **`NOT TESTED`**                      |
| **Restore Isolation Rule**  | Always restore via Atlas Point-in-Time Restore to a **separate isolated staging recovery target**; never overwrite active staging or production databases | Mandatory Policy                      |

---

## 2. Local Automated Restore Drill Baseline (Not Cloud PITR)

- Executed cleanly via `npm run verify:restore-drill` (`mongodump` + `mongorestore` on isolated synthetic local databases):
  - Dump `108 ms`, Restore `3,344 ms` (`total: 3,452 ms`)
  - 13/13 collection counts matched, indexes intact, and financial equations (`saleGrandTotal = amountPaidAtSale + waivedAmount + balanceAmount`, `SUM(Installment.remainingAmount) === outstandingAmount`, audit logs) verified.
- Explicitly classified as **Local Standalone Verification Only**; does **not** verify Atlas Cloud Backup oplog capture, IAM restore permissions, or Atlas PITR recovery time.

---

## 3. Unblock Procedure for Real Atlas PITR Acceptance

1. Provision M10 dedicated staging cluster in AWS `ap-south-1` with **Continuous Cloud Backup & PITR** enabled.
2. Confirm snapshot + oplog capture are active in Atlas Console (verify retention window and alerts).
3. Seed synthetic staging dataset, record `T0` UTC timestamp and expected balances/audit counts.
4. Execute Atlas **Point-in-Time Restore** to an isolated staging recovery cluster/database.
5. Verify restored collection counts, all 19 model indexes, financial invariants, audit logs, and measure actual RPO/RTO wall-clock time.
