# AutoDesk DMS — Backup & Disaster Recovery Runbook

**Last Updated:** 2026-12-15  
**Applicable Environment:** AutoDesk DMS (Sultanpur Branch)

---

## 1. Recovery Objectives (Target Policies)

| Asset                              | Backup Mechanism                                                                        | Retention Target                                                                                                                               | Target RPO                                     | Target RTO      |
| ---------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | --------------- |
| **MongoDB Atlas Cluster**          | Continuous Cloud Backup + PITR (Point-in-Time Recovery) + Automated Daily Snapshots     | Daily snapshots: 30 days; Monthly snapshots: 12 months (align statutory financial audit archive per CA guidance)                               | `<= 5 minutes` (with PITR enabled)             | `<= 60 minutes` |
| **Private Object Storage (S3/R2)** | Bucket Versioning + Cross-Region/Secondary Replication (optional) + Deletion Protection | Versioning enabled; retain noncurrent versions **>= 90 days**; financial & KYC archival retention >= **8 years** pending CA/legal confirmation | `Near 0` (immediate object write + versioning) | `<= 60 minutes` |
| **Encryption Keys (SSE-KMS)**      | Managed KMS key with deletion protection (`PendingWindowInDays >= 30`)                  | Key retained as long as encrypted backups exist                                                                                                | N/A                                            | N/A             |

---

## 2. MongoDB Atlas Backup Configuration & Verification Checklist

Do **not** assume Atlas PITR is enabled just because a cluster exists. Before production Go-Live:

1. Confirm cluster tier supports **Continuous Backup / PITR** (M10+ on Atlas; M0/M2/M5 free/shared tiers lack continuous PITR).
2. Enable **Continuous Cloud Backup (PITR)** and verify oplog backup window (`>= 7 days` recommended).
3. Restrict backup download/restore IAM/Atlas roles strictly to `Project Owner` / designated Ops Admin with MFA.
4. Configure Atlas alerts for `Backup snapshot failed` and `Oplog tailing delayed`.

---

## 3. Object Storage (S3 / R2 / MinIO) Backup Policy

1. Enable **Bucket Versioning** (`aws s3api put-bucket-versioning --versioning-configuration Status=Enabled`).
2. Configure **Lifecycle Policy**:
   - Never auto-expire active KYC (`customers/`), Vehicle (`vehicles/`), or Vault (`vault/`) financial documents before statutory Indian GST / tax audit retention (`8 years` standard guideline — confirm with CA).
   - Transition older noncurrent versions to Glacier/IA after `30–90 days` if cost-optimization is needed; permanently expire noncurrent deleted markers only after `>= 90 days` (unless permanently deleted via ADMIN purge workflow).
3. Restrict `s3:DeleteObjectVersion` and `s3:BypassGovernanceRetention` so application runtime keys cannot permanently erase versioned backups.

---

## 4. Isolated Restoration Drill Procedure

**Golden Rule:** NEVER restore backup data directly into a running production database or bucket. Always restore to an **isolated staging/recovery target**, verify checksums & financial balances, and promote safely only after sign-off.

### A. Automated Verification Script (`mongodump` / `mongorestore` Drill)

```bash
# Executes synthetic seed -> mongodump -> mongorestore to isolated DB -> verifies counts, indexes & financial reconciliation
npm run verify:restore-drill
```

### B. Atlas PITR Restore Drill Procedure (Required for Phase 07C Cloud Sign-Off)

1. Record exact UTC timestamp `T0` and capture collection counts (`Sale`, `InstallmentPlan`, `Installment`, `Payment`, `PaymentAllocation`, `FinancialAudit`, `AuditLog`, `VaultDocument`) + financial invariant totals from `staging`.
2. In MongoDB Atlas **Backup -> Restore**, select **Point-in-Time Restore** to timestamp `T0`.
3. Choose **Target Cluster / Database: Staging Isolated Restore Target** (NOT production).
4. Record restore start and finish wall-clock timestamps (`RTO`).
5. Run financial consistency & index verification queries against the restored target:
   - `SUM(Installment.remainingAmount) === InstallmentPlan.outstandingAmount` across active/overdue plans.
   - `Sale.amountPaidAtSale + Sale.waivedAmount + Sale.balanceAmount === Sale.grandTotal`.
   - `Sale.waivedAmount` never merged into `Payment` cash collected totals.
   - `Payment` status `'REVERSED'` rows preserve `reversalReason` and original `receiptNumber`.
   - `FinancialAudit` and `AuditLog` counts match pre-snapshot source counts.
   - `VaultDocument` SHA-256 checksums match restored S3 objects.

### C. Object Storage Restore Drill Procedure

1. Identify synthetic versioned test objects in staging bucket (`staging-drill/` prefix).
2. Simulate accidental delete (`DeleteObjectCommand` creates delete marker without purging version).
3. Restore prior `VersionId` into an isolated recovery prefix/bucket (`CopyObjectCommand` with `CopySource` referencing specific `VersionId`).
4. Compute SHA-256 of copied object and verify byte-for-byte match against source `VaultDocument.checksum`.
5. Confirm original live objects were not altered.

---

## 5. Observed Drill Execution (2026-12-15)

| Metric / Check                           | Measured Result                                                                                                                                                             | Status                            |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Drill Type Executed                      | Local isolated synthetic `mongodump` + `mongorestore` (`autodesk_drill_src_9237eb6c` → `autodesk_drill_restore_9237eb6c`)                                                   | **EXECUTED LOCALLY (Standalone)** |
| MongoDB Topology Observed                | `standalone` (local dev daemon)                                                                                                                                             | **NON-ATLAS / NOT REPLICA SET**   |
| Dump Duration                            | `108 ms`                                                                                                                                                                    | `PASS` (local synthetic dataset)  |
| Restore Duration                         | `3,344 ms` (`3.34s`)                                                                                                                                                        | `PASS` (local synthetic dataset)  |
| Total Dump + Restore Duration            | `3,452 ms`                                                                                                                                                                  | Measured                          |
| Collection Count Parity (13 collections) | `100% match` (`users:1, customers:1, sales:1, installmentplans:1, installments:3, payments:2, paymentallocations:2, financialaudits:2, auditlogs:1, vaultdocuments:1, ...`) | `PASS`                            |
| Restored Index Counts                    | `sales: 11`, `installments: 9`, `payments: 12`, `vaultdocuments: 12`                                                                                                        | `PASS`                            |
| Financial Reconciliation                 | `saleGrandTotal: 150000`, `amountPaidAtSale: 85000`, `waivedAmount: 40000`, `balanceAmount: 25000`, `SUM(Installment.remainingAmount) === 25000`, `reversedPaymentCount: 1` | `PASS`                            |
| MongoDB Atlas PITR Cloud Restore Drill   | Atlas staging cluster & PITR credentials not provisioned                                                                                                                    | **BLOCKED**                       |
| S3 Object Versioning & Restore Drill     | S3/R2/MinIO bucket credentials not configured                                                                                                                               | **BLOCKED**                       |
