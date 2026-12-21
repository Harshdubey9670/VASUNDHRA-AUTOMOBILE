import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { User } from '../models/user.model.js';
import { Session } from '../models/session.model.js';
import { Customer } from '../models/customer.model.js';
import { CustomerDocument } from '../models/customerDocument.model.js';
import { Supplier } from '../models/supplier.model.js';
import { VehicleModel } from '../models/vehicleModel.model.js';
import { PurchaseEntry } from '../models/purchaseEntry.model.js';
import { VehicleInventory } from '../models/vehicleInventory.model.js';
import { TaxRule } from '../models/taxRule.model.js';
import { Sale } from '../models/sale.model.js';
import { InstallmentPlan } from '../models/installmentPlan.model.js';
import { Installment } from '../models/installment.model.js';
import { Payment } from '../models/payment.model.js';
import { PaymentAllocation } from '../models/paymentAllocation.model.js';
import { FinancialAudit } from '../models/financialAudit.model.js';
import { AuditLog } from '../models/auditLog.model.js';
import { VaultDocument } from '../models/vaultDocument.model.js';
import { StockMovement } from '../models/stockMovement.model.js';
import { SchedulerLock } from '../models/schedulerLock.model.js';
import { Counter } from '../models/counter.model.js';
import { PasswordService } from '../services/password.service.js';
import { addPeriodsToDate, round2 } from '../modules/finance/installment.service.js';

const execFileAsync = promisify(execFile);

/**
 * Matches the 19 core collections audited in `CORE_COLLECTIONS_FOR_INDEX_AUDIT`.
 */
export const EXPECTED_CORE_COLLECTION_KEYS = [
  'users',
  'sessions',
  'customers',
  'customerdocuments',
  'suppliers',
  'vehiclemodels',
  'purchaseentries',
  'vehicleinventories',
  'sales',
  'installmentplans',
  'installments',
  'payments',
  'paymentallocations',
  'financialaudits',
  'auditlogs',
  'vaultdocuments',
  'stockmovements',
  'schedulerlocks',
  'counters',
] as const;

export interface RestoreDrillFailure {
  category: 'COLLECTION_PARITY' | 'INDEX_PARITY' | 'FINANCIAL_CALCULATION' | 'AUDIT_INTEGRITY';
  target: string;
  message: string;
  expected?: unknown;
  actual?: unknown;
}

export interface SaleFinancialCheckInput {
  saleCode: string;
  grandTotal: number;
  financedInterestAmount?: number;
  amountPaidAtSale: number;
  waivedAmount?: number;
  balanceAmount: number;
}

export interface PlanFinancialCheckInput {
  planCode: string;
  saleCode: string;
  interestMethod: string;
  principalAmount: number;
  totalInterestAmount: number;
  totalPayableAmount: number;
  amountCollected: number;
  outstandingAmount: number;
  installmentRemainingSum: number;
}

export interface FinancialReconciliationInput {
  sales: SaleFinancialCheckInput[];
  plans: PlanFinancialCheckInput[];
  completedPaymentsNetSum: number;
  expectedCompletedPaymentsNetSum?: number;
  reversedPaymentCount: number;
  expectedReversedPaymentCount?: number;
  financialAuditCount: number;
  expectedFinancialAuditCount?: number;
  auditLogCount: number;
  expectedAuditLogCount?: number;
  vaultChecksumsMatch: boolean;
}

export interface FinancialReconciliationSummary {
  totalSaleGrandTotal: number;
  totalSaleFinancedInterest: number;
  totalSaleLiability: number;
  totalSaleAmountPaidAtSale: number;
  totalSaleWaivedAmount: number;
  totalSaleBalanceAmount: number;
  totalPlanPayableAmount: number;
  totalPlanAmountCollected: number;
  totalPlanOutstandingAmount: number;
  sumActiveInstallmentRemaining: number;
  completedPaymentNetSum: number;
  reversedPaymentCount: number;
  zeroInterestSaleVerified: boolean;
  interestBearingSaleVerified: boolean;
  waivedDistinctFromCashCollected: boolean;
  outstandingMatchesInstallments: boolean;
  saleLiabilityEquationVerified: boolean;
  auditCountsIntact: boolean;
  failures: RestoreDrillFailure[];
}

export interface RestoreDrillReport {
  timestamp: string;
  topology: string;
  sourceDbName: string;
  restoreDbName: string;
  dumpDurationMs: number;
  restoreDurationMs: number;
  totalDrillDurationMs: number;
  expectedCoreCollectionsVerified: number;
  sourceCounts: Record<string, number>;
  restoredCounts: Record<string, number>;
  countsMatch: boolean;
  sourceIndexCounts: Record<string, number>;
  restoredIndexCounts: Record<string, number>;
  criticalIndexesVerified: Record<string, boolean>;
  indexParityMatch: boolean;
  financialReconciliation: FinancialReconciliationSummary;
  failures: RestoreDrillFailure[];
  s3DrillStatus: 'PASS' | 'BLOCKED';
  s3DrillNotes: string;
  passed: boolean;
}

export function assertIsolatedDrillUri(baseMongoUri: string): void {
  let parsed: URL;
  try {
    parsed = new URL(baseMongoUri);
  } catch {
    throw new Error('Invalid MongoDB URI provided for restore drill.');
  }

  const dbName = parsed.pathname.replace(/^\/+/, '').toLowerCase();
  if (
    /(?:^|[/_-])prod(?:uction)?(?:$|[?&/_-])/i.test(baseMongoUri) ||
    dbName === 'autodesk_prod' ||
    dbName === 'autodesk_staging'
  ) {
    throw new Error(
      `Refusing to run restore drill against protected database URI (target db="${dbName || 'unset'}").`,
    );
  }
}

function replaceDbInUri(baseUri: string, dbName: string): string {
  const url = new URL(baseUri);
  url.pathname = `/${dbName}`;
  return url.toString();
}

/**
 * Evaluates Phase 10 financial consistency invariants across both zero-interest and
 * interest-bearing (`financedInterestAmount > 0`) sales and installment plans.
 */
export function evaluateRestoreFinancialReconciliation(
  input: FinancialReconciliationInput,
): FinancialReconciliationSummary {
  const failures: RestoreDrillFailure[] = [];

  let totalSaleGrandTotal = 0;
  let totalSaleFinancedInterest = 0;
  let totalSaleLiability = 0;
  let totalSaleAmountPaidAtSale = 0;
  let totalSaleWaivedAmount = 0;
  let totalSaleBalanceAmount = 0;
  let saleLiabilityEquationVerified = true;
  let zeroInterestSaleVerified = false;
  let interestBearingSaleVerified = false;

  const saleMap = new Map<string, SaleFinancialCheckInput>();
  for (const sale of input.sales) {
    saleMap.set(sale.saleCode, sale);
    const financedInterest = round2(sale.financedInterestAmount || 0);
    const waived = round2(sale.waivedAmount || 0);
    const liability = round2(sale.grandTotal + financedInterest);
    const accounted = round2(sale.amountPaidAtSale + waived + sale.balanceAmount);

    totalSaleGrandTotal = round2(totalSaleGrandTotal + sale.grandTotal);
    totalSaleFinancedInterest = round2(totalSaleFinancedInterest + financedInterest);
    totalSaleLiability = round2(totalSaleLiability + liability);
    totalSaleAmountPaidAtSale = round2(totalSaleAmountPaidAtSale + sale.amountPaidAtSale);
    totalSaleWaivedAmount = round2(totalSaleWaivedAmount + waived);
    totalSaleBalanceAmount = round2(totalSaleBalanceAmount + sale.balanceAmount);

    if (accounted !== liability) {
      saleLiabilityEquationVerified = false;
      failures.push({
        category: 'FINANCIAL_CALCULATION',
        target: `sales:${sale.saleCode}`,
        message: `Sale liability equation mismatch: amountPaidAtSale (${sale.amountPaidAtSale}) + waivedAmount (${waived}) + balanceAmount (${sale.balanceAmount}) !== grandTotal (${sale.grandTotal}) + financedInterestAmount (${financedInterest}).`,
        expected: liability,
        actual: accounted,
      });
    }
  }

  let totalPlanPayableAmount = 0;
  let totalPlanAmountCollected = 0;
  let totalPlanOutstandingAmount = 0;
  let sumActiveInstallmentRemaining = 0;
  let outstandingMatchesInstallments = input.plans.length > 0;

  for (const plan of input.plans) {
    const expectedPayable = round2(plan.principalAmount + plan.totalInterestAmount);
    totalPlanPayableAmount = round2(totalPlanPayableAmount + plan.totalPayableAmount);
    totalPlanAmountCollected = round2(totalPlanAmountCollected + plan.amountCollected);
    totalPlanOutstandingAmount = round2(totalPlanOutstandingAmount + plan.outstandingAmount);
    sumActiveInstallmentRemaining = round2(
      sumActiveInstallmentRemaining + plan.installmentRemainingSum,
    );

    if (round2(plan.totalPayableAmount) !== expectedPayable) {
      failures.push({
        category: 'FINANCIAL_CALCULATION',
        target: `installmentplans:${plan.planCode}`,
        message: `Plan totalPayableAmount mismatch: principalAmount (${plan.principalAmount}) + totalInterestAmount (${plan.totalInterestAmount}) !== totalPayableAmount (${plan.totalPayableAmount}).`,
        expected: expectedPayable,
        actual: round2(plan.totalPayableAmount),
      });
    }

    if (round2(plan.outstandingAmount) !== round2(plan.installmentRemainingSum)) {
      outstandingMatchesInstallments = false;
      failures.push({
        category: 'FINANCIAL_CALCULATION',
        target: `installments:${plan.planCode}`,
        message: `Installment remainingAmount sum (${plan.installmentRemainingSum}) does not equal InstallmentPlan.outstandingAmount (${plan.outstandingAmount}).`,
        expected: round2(plan.outstandingAmount),
        actual: round2(plan.installmentRemainingSum),
      });
    }

    const linkedSale = saleMap.get(plan.saleCode);
    if (!linkedSale) {
      failures.push({
        category: 'FINANCIAL_CALCULATION',
        target: `installmentplans:${plan.planCode}`,
        message: `Linked sale ${plan.saleCode} missing from restored sales collection.`,
      });
      continue;
    }

    const saleFinancedInterest = round2(linkedSale.financedInterestAmount || 0);
    if (round2(plan.totalInterestAmount) !== saleFinancedInterest) {
      failures.push({
        category: 'FINANCIAL_CALCULATION',
        target: `sales:${linkedSale.saleCode}`,
        message: `Sale.financedInterestAmount (${saleFinancedInterest}) does not match InstallmentPlan.totalInterestAmount (${plan.totalInterestAmount}).`,
        expected: round2(plan.totalInterestAmount),
        actual: saleFinancedInterest,
      });
    } else if (plan.interestMethod === 'ZERO_INTEREST') {
      if (
        saleFinancedInterest === 0 &&
        round2(linkedSale.balanceAmount) === round2(plan.outstandingAmount)
      ) {
        zeroInterestSaleVerified = true;
      } else {
        failures.push({
          category: 'FINANCIAL_CALCULATION',
          target: `sales:${linkedSale.saleCode}`,
          message: `Zero-interest sale balance (${linkedSale.balanceAmount}) or financedInterestAmount (${saleFinancedInterest}) failed reconciliation against plan (${plan.outstandingAmount}).`,
          expected: round2(plan.outstandingAmount),
          actual: round2(linkedSale.balanceAmount),
        });
      }
    } else if (saleFinancedInterest > 0) {
      if (round2(linkedSale.balanceAmount) === round2(plan.outstandingAmount)) {
        interestBearingSaleVerified = true;
      } else {
        failures.push({
          category: 'FINANCIAL_CALCULATION',
          target: `sales:${linkedSale.saleCode}`,
          message: `Interest-bearing sale balance (${linkedSale.balanceAmount}) does not match plan outstandingAmount (${plan.outstandingAmount}).`,
          expected: round2(plan.outstandingAmount),
          actual: round2(linkedSale.balanceAmount),
        });
      }
    }
  }

  if (
    input.expectedCompletedPaymentsNetSum !== undefined &&
    round2(input.completedPaymentsNetSum) !== round2(input.expectedCompletedPaymentsNetSum)
  ) {
    failures.push({
      category: 'FINANCIAL_CALCULATION',
      target: 'payments:completedSum',
      message: 'Restored completed payments sum does not match expected cash collected.',
      expected: round2(input.expectedCompletedPaymentsNetSum),
      actual: round2(input.completedPaymentsNetSum),
    });
  }

  if (
    input.expectedReversedPaymentCount !== undefined &&
    input.reversedPaymentCount !== input.expectedReversedPaymentCount
  ) {
    failures.push({
      category: 'FINANCIAL_CALCULATION',
      target: 'payments:reversedCount',
      message: 'Restored reversed payment count mismatch.',
      expected: input.expectedReversedPaymentCount,
      actual: input.reversedPaymentCount,
    });
  }

  const waivedDistinctFromCashCollected =
    totalSaleWaivedAmount > 0 &&
    round2(input.completedPaymentsNetSum) === round2(totalPlanAmountCollected) &&
    round2(totalSaleAmountPaidAtSale + totalSaleWaivedAmount + totalSaleBalanceAmount) ===
      totalSaleLiability;

  if (totalSaleWaivedAmount > 0 && !waivedDistinctFromCashCollected) {
    failures.push({
      category: 'FINANCIAL_CALCULATION',
      target: 'payments:waiverSeparation',
      message: 'Waived amount leaked into cash collected or broke sale liability balance.',
      expected: totalSaleLiability,
      actual: round2(totalSaleAmountPaidAtSale + totalSaleWaivedAmount + totalSaleBalanceAmount),
    });
  }

  const auditCountsMatch =
    (input.expectedFinancialAuditCount === undefined ||
      input.financialAuditCount === input.expectedFinancialAuditCount) &&
    (input.expectedAuditLogCount === undefined ||
      input.auditLogCount === input.expectedAuditLogCount) &&
    input.vaultChecksumsMatch;

  if (!auditCountsMatch) {
    failures.push({
      category: 'AUDIT_INTEGRITY',
      target: 'financialaudits/auditlogs/vaultdocuments',
      message:
        'Audit trail record counts or VaultDocument SHA-256 checksum failed post-restore check.',
      expected: {
        financialAuditCount: input.expectedFinancialAuditCount,
        auditLogCount: input.expectedAuditLogCount,
        vaultChecksumsMatch: true,
      },
      actual: {
        financialAuditCount: input.financialAuditCount,
        auditLogCount: input.auditLogCount,
        vaultChecksumsMatch: input.vaultChecksumsMatch,
      },
    });
  }

  return {
    totalSaleGrandTotal,
    totalSaleFinancedInterest,
    totalSaleLiability,
    totalSaleAmountPaidAtSale,
    totalSaleWaivedAmount,
    totalSaleBalanceAmount,
    totalPlanPayableAmount,
    totalPlanAmountCollected,
    totalPlanOutstandingAmount,
    sumActiveInstallmentRemaining,
    completedPaymentNetSum: round2(input.completedPaymentsNetSum),
    reversedPaymentCount: input.reversedPaymentCount,
    zeroInterestSaleVerified,
    interestBearingSaleVerified,
    waivedDistinctFromCashCollected,
    outstandingMatchesInstallments,
    saleLiabilityEquationVerified,
    auditCountsIntact: auditCountsMatch,
    failures,
  };
}

/**
 * Verifies source-vs-restored collection parity and non-empty seeded state across all
 * expected collections, naming any failing collection explicitly.
 */
export function verifyCollectionParity(
  sourceCounts: Record<string, number>,
  restoredCounts: Record<string, number>,
  expectedCollections: ReadonlyArray<string> = EXPECTED_CORE_COLLECTION_KEYS,
): RestoreDrillFailure[] {
  const failures: RestoreDrillFailure[] = [];

  for (const col of expectedCollections) {
    if (!(col in sourceCounts) || sourceCounts[col]! <= 0) {
      failures.push({
        category: 'COLLECTION_PARITY',
        target: col,
        message: `Expected collection "${col}" was missing or empty in drill source dataset.`,
        expected: '>= 1',
        actual: sourceCounts[col] ?? 'missing',
      });
    }
    if (sourceCounts[col] !== restoredCounts[col]) {
      failures.push({
        category: 'COLLECTION_PARITY',
        target: col,
        message: `Restored count mismatch for collection "${col}".`,
        expected: sourceCounts[col],
        actual: restoredCounts[col],
      });
    }
  }

  return failures;
}

function hasIndexMatching(
  indexes: Array<Record<string, unknown>>,
  expectedKeys: Record<string, unknown>,
  options?: { unique?: boolean; hasTtl?: boolean; hasPartialFilter?: boolean },
): boolean {
  return indexes.some((idx) => {
    const keyObj = (idx.key as Record<string, unknown>) || {};
    const keysMatch =
      Object.keys(expectedKeys).length === Object.keys(keyObj).length &&
      Object.entries(expectedKeys).every(([k, v]) => keyObj[k] === v);
    if (!keysMatch) return false;
    if (options?.unique !== undefined && Boolean(idx.unique) !== options.unique) return false;
    if (options?.hasTtl && typeof idx.expireAfterSeconds !== 'number') return false;
    if (options?.hasPartialFilter && idx.partialFilterExpression === undefined) return false;
    return true;
  });
}

export async function runIsolatedRestoreDrill(
  baseMongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/autodesk_dev',
): Promise<RestoreDrillReport> {
  assertIsolatedDrillUri(baseMongoUri);

  const runId = crypto.randomBytes(4).toString('hex');
  const sourceDbName = `autodesk_drill_src_${runId}`;
  const restoreDbName = `autodesk_drill_restore_${runId}`;
  const sourceUri = replaceDbInUri(baseMongoUri, sourceDbName);
  const restoreUri = replaceDbInUri(baseMongoUri, restoreDbName);
  const dumpDir = await fs.mkdtemp(path.join(os.tmpdir(), `autodesk-drill-${runId}-`));

  let topology = 'unknown';

  const srcConn = await mongoose
    .createConnection(sourceUri, { serverSelectionTimeoutMS: 5000 })
    .asPromise();
  try {
    const admin = srcConn.db!.admin();
    const hello = await admin.command({ hello: 1 }).catch(() => admin.command({ isMaster: 1 }));
    topology = hello.msg === 'isdbgrid' ? 'sharded' : hello.setName ? 'replica_set' : 'standalone';

    const UserSrc = srcConn.model('User', User.schema);
    const SessionSrc = srcConn.model('Session', Session.schema);
    const CustomerSrc = srcConn.model('Customer', Customer.schema);
    const CustDocSrc = srcConn.model('CustomerDocument', CustomerDocument.schema);
    const SupplierSrc = srcConn.model('Supplier', Supplier.schema);
    const VehicleModelSrc = srcConn.model('VehicleModel', VehicleModel.schema);
    const PurchaseSrc = srcConn.model('PurchaseEntry', PurchaseEntry.schema);
    const VehicleInvSrc = srcConn.model('VehicleInventory', VehicleInventory.schema);
    const TaxRuleSrc = srcConn.model('TaxRule', TaxRule.schema);
    const SaleSrc = srcConn.model('Sale', Sale.schema);
    const PlanSrc = srcConn.model('InstallmentPlan', InstallmentPlan.schema);
    const InstallmentSrc = srcConn.model('Installment', Installment.schema);
    const PaymentSrc = srcConn.model('Payment', Payment.schema);
    const AllocSrc = srcConn.model('PaymentAllocation', PaymentAllocation.schema);
    const FinAuditSrc = srcConn.model('FinancialAudit', FinancialAudit.schema);
    const AuditSrc = srcConn.model('AuditLog', AuditLog.schema);
    const VaultSrc = srcConn.model('VaultDocument', VaultDocument.schema);
    const StockMoveSrc = srcConn.model('StockMovement', StockMovement.schema);
    const SchedLockSrc = srcConn.model('SchedulerLock', SchedulerLock.schema);
    const CounterSrc = srcConn.model('Counter', Counter.schema);

    interface DrillCollectionModel {
      syncIndexes(): Promise<unknown>;
      countDocuments(): Promise<number>;
      collection: {
        indexes(): Promise<Array<Record<string, unknown>>>;
      };
    }

    const srcModels: Record<string, DrillCollectionModel> = {
      users: UserSrc,
      sessions: SessionSrc,
      customers: CustomerSrc,
      customerdocuments: CustDocSrc,
      suppliers: SupplierSrc,
      vehiclemodels: VehicleModelSrc,
      purchaseentries: PurchaseSrc,
      vehicleinventories: VehicleInvSrc,
      sales: SaleSrc,
      installmentplans: PlanSrc,
      installments: InstallmentSrc,
      payments: PaymentSrc,
      paymentallocations: AllocSrc,
      financialaudits: FinAuditSrc,
      auditlogs: AuditSrc,
      vaultdocuments: VaultSrc,
      stockmovements: StockMoveSrc,
      schedulerlocks: SchedLockSrc,
      counters: CounterSrc,
      taxrules: TaxRuleSrc,
    };

    await Promise.all(Object.values(srcModels).map((m) => m.syncIndexes()));

    const adminUser = await UserSrc.create({
      name: 'Drill Admin',
      email: `drill.admin.${runId}@staging.example.invalid`,
      phone: '9876501111',
      passwordHash: await PasswordService.hashPassword('DrillPass123!'),
      role: 'ADMIN',
      status: 'ACTIVE',
    });

    await SessionSrc.create({
      userId: adminUser._id,
      tokenFamilyId: `fam-${runId}`,
      refreshTokenHash: crypto.createHash('sha256').update(`refresh-${runId}`).digest('hex'),
      userAgent: 'RestoreDrillAgent/1.0',
      ipAddress: '127.0.0.1',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    const cust = await CustomerSrc.create({
      customerCode: `CUST-DRILL-${runId}`,
      fullName: 'Synthetic Drill Customer',
      customerType: 'INDIVIDUAL',
      primaryPhone: '9876502222',
      address: { district: 'Sultanpur', state: 'Uttar Pradesh', pincode: '228001' },
      kycStatus: 'VERIFIED',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    const custDocChecksum = crypto
      .createHash('sha256')
      .update(Buffer.from('%PDF-1.4\n%CustKYC\n%%EOF'))
      .digest('hex');

    await CustDocSrc.create({
      customerId: cust._id,
      documentType: 'AADHAAR',
      originalFileName: 'drill-aadhaar.pdf',
      storageKey: `customers/staging-drill/${runId}-aadhaar.pdf`,
      mimeType: 'application/pdf',
      fileSize: 22,
      checksum: custDocChecksum,
      documentStatus: 'APPROVED',
      uploadedBy: adminUser._id,
      uploadedAt: new Date(),
    });

    const supplier = await SupplierSrc.create({
      supplierCode: `SUP-DRILL-${runId}`,
      supplierType: 'DISTRIBUTOR',
      companyName: 'Synthetic Sultanpur Motors',
      contactPerson: 'Drill Manager',
      phone: '9876503333',
      address: {
        addressLine: 'Civil Lines',
        city: 'Sultanpur',
        state: 'Uttar Pradesh',
        pincode: '228001',
      },
      city: 'Sultanpur',
      state: 'Uttar Pradesh',
      pincode: '228001',
      status: 'ACTIVE',
      createdBy: adminUser._id,
    });

    const vModel = await VehicleModelSrc.create({
      modelCode: `VM-DRILL-${runId}`,
      vehicleType: 'E_RICKSHAW',
      brand: 'Synthetic EV',
      modelName: 'Drill Deluxe',
      variant: 'Base',
      fuelType: 'ELECTRIC',
      status: 'ACTIVE',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    const purchase = await PurchaseSrc.create({
      purchaseCode: `PO-DRILL-${runId}`,
      supplierId: supplier._id,
      supplierInvoiceNumber: `SUPINV-${runId}`,
      invoiceDate: new Date(),
      receivedDate: new Date(),
      status: 'RECEIVED',
      vehicleItems: [
        {
          vehicleModelId: vModel._id,
          orderedQuantity: 2,
          receivedQuantity: 2,
          unitPurchasePrice: 120000,
          colour: 'Blue',
        },
      ],
      subtotal: 240000,
      transportCost: 0,
      otherCharges: 0,
      totalPurchaseCost: 240000,
      allowDuplicateInvoice: false,
      createdBy: adminUser._id,
      receivedBy: adminUser._id,
    });

    const veh1 = await VehicleInvSrc.create({
      vehicleCode: `VEH-DRILL-1-${runId}`,
      vehicleModelId: vModel._id,
      supplierId: supplier._id,
      purchaseEntryId: purchase._id,
      chassisNumber: `CHSDRILL1${runId.toUpperCase()}`,
      registrationNumber: `UP44DR${runId.slice(0, 4).toUpperCase()}`,
      colour: 'Blue',
      purchaseDate: new Date(),
      purchasePrice: 120000,
      landedCost: 120000,
      currentStatus: 'SOLD',
      receivedAt: new Date(),
      receivedBy: adminUser._id,
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    const veh2 = await VehicleInvSrc.create({
      vehicleCode: `VEH-DRILL-2-${runId}`,
      vehicleModelId: vModel._id,
      supplierId: supplier._id,
      purchaseEntryId: purchase._id,
      chassisNumber: `CHSDRILL2${runId.toUpperCase()}`,
      colour: 'Green',
      purchaseDate: new Date(),
      purchasePrice: 150000,
      landedCost: 150000,
      currentStatus: 'SOLD',
      receivedAt: new Date(),
      receivedBy: adminUser._id,
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    await StockMoveSrc.create({
      vehicleInventoryId: veh1._id,
      previousStatus: 'IN_STOCK',
      newStatus: 'SOLD',
      reason: 'Synthetic restore drill sale confirmation',
      changedBy: adminUser._id,
      timestamp: new Date(),
    });

    await SchedLockSrc.create({
      _id: 'OVERDUE_INSTALLMENTS_SWEEP',
      ownerInstanceId: `drill-node-${runId}`,
      acquiredAt: new Date(),
      lockedUntil: new Date(Date.now() + 60_000),
    });

    await CounterSrc.create({
      _id: `SALE-${runId}`,
      seq: 2,
    });

    await TaxRuleSrc.create({
      ruleName: 'Drill EV 5%',
      vehicleType: 'E_RICKSHAW',
      fuelType: 'ELECTRIC',
      hsnCode: '8703',
      taxRate: 5,
      cgstRate: 2.5,
      sgstRate: 2.5,
      igstRate: 5,
      pricingMode: 'TAX_INCLUSIVE',
      effectiveFrom: new Date('2025-01-01'),
      status: 'ACTIVE',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    const baseCustomerSnapshot = {
      customerId: cust._id.toString(),
      customerCode: cust.customerCode,
      fullName: cust.fullName,
      customerType: 'INDIVIDUAL',
      phone: cust.primaryPhone,
      addressLine: 'Civil Lines',
      city: 'Sultanpur',
      state: 'Uttar Pradesh',
      stateCode: '09',
      pincode: '228001',
    };

    const baseDealershipSnapshot = {
      legalName: 'Staging Drill Dealership',
      tradeName: 'AutoDesk Staging',
      address: 'Sultanpur, UP',
      city: 'Sultanpur',
      state: 'Uttar Pradesh',
      stateCode: '09',
      pincode: '228001',
      phone: '9876500000',
      email: 'staging@example.invalid',
      gstin: '09AAECV1234F1Z5',
    };

    const baseTaxRuleSnapshot = {
      ruleName: 'Drill EV 5%',
      hsnCode: '8703',
      taxRate: 5,
      cgstRate: 2.5,
      sgstRate: 2.5,
      igstRate: 0,
      isInterState: false,
      pricingMode: 'TAX_INCLUSIVE',
    };

    // Sale 1 (ZERO_INTEREST): grandTotal 150,000 + financedInterest 0 = 150,000
    // Paid 30,000 down + 55,000 EMIs = 85,000; Waived 40,000; Balance 25,000
    const sale1 = await SaleSrc.create({
      saleCode: `SALE-DRILL-Z-${runId}`,
      invoiceNumber: `INV-DRILL-Z-${runId}`,
      customerId: cust._id,
      vehicleInventoryId: veh1._id,
      vehicleModelId: vModel._id,
      supplierId: supplier._id,
      saleType: 'INSTALLMENT',
      saleStatus: 'CONFIRMED',
      invoiceDate: new Date(),
      vehiclePrice: 150000,
      discountAmount: 0,
      taxableAmount: 142857.14,
      cgstRate: 2.5,
      cgstAmount: 3571.43,
      sgstRate: 2.5,
      sgstAmount: 3571.43,
      igstRate: 0,
      igstAmount: 0,
      additionalCharges: 0,
      roundOff: 0,
      grandTotal: 150000,
      paymentPlan: 'DOWN_PAYMENT_INSTALLMENT',
      downPaymentAmount: 30000,
      financedInterestAmount: 0,
      amountPaidAtSale: 85000,
      waivedAmount: 40000,
      balanceAmount: 25000,
      paymentStatus: 'PARTIALLY_PAID',
      paymentMode: 'CASH',
      customerSnapshot: baseCustomerSnapshot,
      vehicleSnapshot: {
        vehicleInventoryId: veh1._id.toString(),
        stockCode: veh1.vehicleCode,
        vehicleModelId: vModel._id.toString(),
        brand: vModel.brand,
        modelName: vModel.modelName,
        variant: vModel.variant || 'Base',
        vehicleType: vModel.vehicleType,
        fuelType: vModel.fuelType,
        colour: veh1.colour,
        chassisNumber: veh1.chassisNumber,
        registrationNumber: veh1.registrationNumber,
        manufacturingYear: 2026,
      },
      dealershipSnapshot: baseDealershipSnapshot,
      taxRuleSnapshot: baseTaxRuleSnapshot,
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    const plan1 = await PlanSrc.create({
      saleId: sale1._id,
      customerId: cust._id,
      planCode: `PLAN-DRILL-Z-${runId}`,
      principalAmount: 120000,
      interestRateAnnualPercent: 0,
      interestMethod: 'ZERO_INTEREST',
      totalInterestAmount: 0,
      totalPayableAmount: 120000,
      downPaymentAmount: 30000,
      installmentCount: 3,
      installmentFrequency: 'MONTHLY',
      firstDueDate: new Date('2026-02-01T00:00:00.000+05:30'),
      lastDueDate: new Date('2026-04-01T00:00:00.000+05:30'),
      amountCollected: 55000,
      outstandingAmount: 25000,
      planStatus: 'ACTIVE',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    const [zIns1, zIns2, zIns3] = await InstallmentSrc.create([
      {
        installmentPlanId: plan1._id,
        saleId: sale1._id,
        customerId: cust._id,
        installmentNumber: 1,
        dueDate: new Date('2026-02-01'),
        principalDue: 40000,
        interestDue: 0,
        totalDue: 40000,
        amountPaid: 40000,
        remainingAmount: 0,
        installmentStatus: 'PAID',
        paidAt: new Date(),
      },
      {
        installmentPlanId: plan1._id,
        saleId: sale1._id,
        customerId: cust._id,
        installmentNumber: 2,
        dueDate: new Date('2026-03-01'),
        principalDue: 40000,
        interestDue: 0,
        totalDue: 40000,
        amountPaid: 15000,
        remainingAmount: 25000,
        installmentStatus: 'PARTIALLY_PAID',
      },
      {
        installmentPlanId: plan1._id,
        saleId: sale1._id,
        customerId: cust._id,
        installmentNumber: 3,
        dueDate: new Date('2026-04-01'),
        principalDue: 40000,
        interestDue: 0,
        totalDue: 40000,
        amountPaid: 0,
        remainingAmount: 0,
        installmentStatus: 'WAIVED',
        waiverReason: 'Synthetic recovery drill settlement waiver',
        waivedBy: adminUser._id,
        waivedAt: new Date(),
      },
    ]);

    // Sale 2 (FLAT_RATE with Phase 10 financedInterestAmount):
    // grandTotal 200,000 + financedInterestAmount 18,000 = 218,000 total liability
    // Down 50,000 + EMI 1 (14,000) = 64,000 paid; Balance 154,000 = plan.outstandingAmount
    const sale2 = await SaleSrc.create({
      saleCode: `SALE-DRILL-INT-${runId}`,
      invoiceNumber: `INV-DRILL-INT-${runId}`,
      customerId: cust._id,
      vehicleInventoryId: veh2._id,
      vehicleModelId: vModel._id,
      supplierId: supplier._id,
      saleType: 'INSTALLMENT',
      saleStatus: 'CONFIRMED',
      invoiceDate: new Date(),
      vehiclePrice: 200000,
      discountAmount: 0,
      taxableAmount: 190476.19,
      cgstRate: 2.5,
      cgstAmount: 4761.9,
      sgstRate: 2.5,
      sgstAmount: 4761.91,
      igstRate: 0,
      igstAmount: 0,
      additionalCharges: 0,
      roundOff: 0,
      grandTotal: 200000,
      paymentPlan: 'DOWN_PAYMENT_INSTALLMENT',
      downPaymentAmount: 50000,
      financedInterestAmount: 18000,
      amountPaidAtSale: 64000,
      waivedAmount: 0,
      balanceAmount: 154000,
      paymentStatus: 'PARTIALLY_PAID',
      paymentMode: 'UPI',
      customerSnapshot: baseCustomerSnapshot,
      vehicleSnapshot: {
        vehicleInventoryId: veh2._id.toString(),
        stockCode: veh2.vehicleCode,
        vehicleModelId: vModel._id.toString(),
        brand: vModel.brand,
        modelName: vModel.modelName,
        variant: vModel.variant || 'Base',
        vehicleType: vModel.vehicleType,
        fuelType: vModel.fuelType,
        colour: veh2.colour,
        chassisNumber: veh2.chassisNumber,
        manufacturingYear: 2026,
      },
      dealershipSnapshot: baseDealershipSnapshot,
      taxRuleSnapshot: baseTaxRuleSnapshot,
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    const plan2 = await PlanSrc.create({
      saleId: sale2._id,
      customerId: cust._id,
      planCode: `PLAN-DRILL-INT-${runId}`,
      principalAmount: 150000,
      interestRateAnnualPercent: 12,
      interestMethod: 'FLAT_RATE',
      totalInterestAmount: 18000,
      totalPayableAmount: 168000,
      downPaymentAmount: 50000,
      installmentCount: 12,
      installmentFrequency: 'MONTHLY',
      firstDueDate: new Date('2026-02-01T00:00:00.000+05:30'),
      lastDueDate: new Date('2027-01-01T00:00:00.000+05:30'),
      amountCollected: 14000,
      outstandingAmount: 154000,
      planStatus: 'ACTIVE',
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    const [intIns1] = await InstallmentSrc.create([
      {
        installmentPlanId: plan2._id,
        saleId: sale2._id,
        customerId: cust._id,
        installmentNumber: 1,
        dueDate: new Date('2026-02-01'),
        principalDue: 12500,
        interestDue: 1500,
        totalDue: 14000,
        amountPaid: 14000,
        remainingAmount: 0,
        installmentStatus: 'PAID',
        paidAt: new Date(),
      },
      ...Array.from({ length: 11 }, (_, idx) => ({
        installmentPlanId: plan2._id,
        saleId: sale2._id,
        customerId: cust._id,
        installmentNumber: idx + 2,
        dueDate: addPeriodsToDate(new Date('2026-02-01'), 'MONTHLY', idx + 1),
        principalDue: 12500,
        interestDue: 1500,
        totalDue: 14000,
        amountPaid: 0,
        remainingAmount: 14000,
        installmentStatus: 'UPCOMING',
      })),
    ]);

    const completedPay1 = await PaymentSrc.create({
      paymentCode: `PAY-DRILL-1-${runId}`,
      receiptNumber: `RCPT-DRILL-1-${runId}`,
      saleId: sale1._id,
      installmentPlanId: plan1._id,
      customerId: cust._id,
      paymentAmount: 55000,
      paymentDate: new Date(),
      paymentMethod: 'CASH',
      paymentStatus: 'COMPLETED',
      paymentPurpose: 'INSTALLMENT',
      allocatedAmount: 55000,
      unallocatedAmount: 0,
      collectedBy: adminUser._id,
    });

    const completedPay2 = await PaymentSrc.create({
      paymentCode: `PAY-DRILL-2-${runId}`,
      receiptNumber: `RCPT-DRILL-2-${runId}`,
      saleId: sale2._id,
      installmentPlanId: plan2._id,
      customerId: cust._id,
      paymentAmount: 14000,
      paymentDate: new Date(),
      paymentMethod: 'UPI',
      transactionReference: 'DRILL-UTR-INT-1',
      paymentStatus: 'COMPLETED',
      paymentPurpose: 'INSTALLMENT',
      allocatedAmount: 14000,
      unallocatedAmount: 0,
      collectedBy: adminUser._id,
    });

    await PaymentSrc.create({
      paymentCode: `PAY-DRILL-REV-${runId}`,
      receiptNumber: `RCPT-DRILL-REV-${runId}`,
      saleId: sale1._id,
      installmentPlanId: plan1._id,
      customerId: cust._id,
      paymentAmount: 10000,
      paymentDate: new Date(),
      paymentMethod: 'UPI',
      transactionReference: 'DRILL-UTR-REV-1',
      paymentStatus: 'REVERSED',
      paymentPurpose: 'INSTALLMENT',
      allocatedAmount: 0,
      unallocatedAmount: 0,
      reversalReason: 'Synthetic reversal test entry',
      reversedBy: adminUser._id,
      reversedAt: new Date(),
      collectedBy: adminUser._id,
    });

    await AllocSrc.create([
      {
        paymentId: completedPay1._id,
        installmentId: zIns1!._id,
        installmentPlanId: plan1._id,
        allocatedAmount: 40000,
        allocatedBy: adminUser._id,
      },
      {
        paymentId: completedPay1._id,
        installmentId: zIns2!._id,
        installmentPlanId: plan1._id,
        allocatedAmount: 15000,
        allocatedBy: adminUser._id,
      },
      {
        paymentId: completedPay2._id,
        installmentId: intIns1!._id,
        installmentPlanId: plan2._id,
        allocatedAmount: 14000,
        allocatedBy: adminUser._id,
      },
    ]);

    await FinAuditSrc.create([
      {
        action: 'PAYMENT_COLLECT',
        entityType: 'PAYMENT',
        entityId: completedPay1._id.toString(),
        saleId: sale1._id,
        customerId: cust._id,
        newValues: { paymentAmount: 55000, receiptNumber: completedPay1.receiptNumber },
        performedBy: adminUser._id,
      },
      {
        action: 'INSTALLMENT_WAIVE',
        entityType: 'INSTALLMENT',
        entityId: zIns3!._id.toString(),
        saleId: sale1._id,
        customerId: cust._id,
        previousValues: { remainingAmount: 40000, saleBalanceAmount: 65000 },
        newValues: { remainingAmount: 0, saleBalanceAmount: 25000, status: 'WAIVED' },
        reason: 'Synthetic recovery drill settlement waiver',
        performedBy: adminUser._id,
      },
    ]);

    await AuditSrc.create({
      action: 'SALE_CONFIRM',
      status: 'SUCCESS',
      performedByUserId: adminUser._id.toString(),
      targetEntity: 'Sale',
      targetEntityId: sale1._id.toString(),
    });

    const docChecksum = crypto
      .createHash('sha256')
      .update(Buffer.from('%PDF-1.4\n%%EOF'))
      .digest('hex');
    await VaultSrc.create({
      documentCode: `VDOC-DRILL-${runId}`,
      title: 'Staging Synthetic Agreement',
      category: 'BANK_AGREEMENT',
      status: 'APPROVED',
      originalFileName: 'agreement.pdf',
      storageKey: `vault/staging-drill/${runId}.pdf`,
      mimeType: 'application/pdf',
      fileSize: 16,
      checksum: docChecksum,
      uploadedBy: adminUser._id,
      customerId: cust._id,
      saleId: sale1._id,
    });

    const sourceCounts: Record<string, number> = {};
    const sourceIndexCounts: Record<string, number> = {};
    for (const [key, model] of Object.entries(srcModels)) {
      sourceCounts[key] = await model.countDocuments();
      sourceIndexCounts[key] = (await model.collection.indexes()).length;
    }

    const totalStart = Date.now();
    const dumpStart = Date.now();
    await execFileAsync('mongodump', [`--uri=${sourceUri}`, `--out=${dumpDir}`]);
    const dumpDurationMs = Date.now() - dumpStart;

    const restoreStart = Date.now();
    await execFileAsync('mongorestore', [
      `--uri=${restoreUri}`,
      '--drop',
      path.join(dumpDir, sourceDbName),
    ]);
    const restoreDurationMs = Date.now() - restoreStart;
    const totalDrillDurationMs = Date.now() - totalStart;

    const dstConn = await mongoose
      .createConnection(restoreUri, { serverSelectionTimeoutMS: 5000 })
      .asPromise();

    try {
      const dstNamedModels = {
        users: dstConn.model('User', User.schema),
        sessions: dstConn.model('Session', Session.schema),
        customers: dstConn.model('Customer', Customer.schema),
        customerdocuments: dstConn.model('CustomerDocument', CustomerDocument.schema),
        suppliers: dstConn.model('Supplier', Supplier.schema),
        vehiclemodels: dstConn.model('VehicleModel', VehicleModel.schema),
        purchaseentries: dstConn.model('PurchaseEntry', PurchaseEntry.schema),
        vehicleinventories: dstConn.model('VehicleInventory', VehicleInventory.schema),
        sales: dstConn.model('Sale', Sale.schema),
        installmentplans: dstConn.model('InstallmentPlan', InstallmentPlan.schema),
        installments: dstConn.model('Installment', Installment.schema),
        payments: dstConn.model('Payment', Payment.schema),
        paymentallocations: dstConn.model('PaymentAllocation', PaymentAllocation.schema),
        financialaudits: dstConn.model('FinancialAudit', FinancialAudit.schema),
        auditlogs: dstConn.model('AuditLog', AuditLog.schema),
        vaultdocuments: dstConn.model('VaultDocument', VaultDocument.schema),
        stockmovements: dstConn.model('StockMovement', StockMovement.schema),
        schedulerlocks: dstConn.model('SchedulerLock', SchedulerLock.schema),
        counters: dstConn.model('Counter', Counter.schema),
        taxrules: dstConn.model('TaxRule', TaxRule.schema),
      };
      const dstModels: Record<string, DrillCollectionModel> = dstNamedModels;

      const restoredCounts: Record<string, number> = {};
      const restoredIndexCounts: Record<string, number> = {};
      const restoredIndexesByCollection: Record<string, Array<Record<string, unknown>>> = {};

      for (const [key, model] of Object.entries(dstModels)) {
        restoredCounts[key] = await model.countDocuments();
        const indexes = await model.collection.indexes();
        restoredIndexCounts[key] = indexes.length;
        restoredIndexesByCollection[key] = indexes;
      }

      const parityFailures = verifyCollectionParity(sourceCounts, restoredCounts, [
        ...EXPECTED_CORE_COLLECTION_KEYS,
        'taxrules',
      ]);
      const countsMatch = parityFailures.length === 0;

      const indexFailures: RestoreDrillFailure[] = [];
      for (const col of [...EXPECTED_CORE_COLLECTION_KEYS, 'taxrules']) {
        if (sourceIndexCounts[col] !== restoredIndexCounts[col]) {
          indexFailures.push({
            category: 'INDEX_PARITY',
            target: col,
            message: `Restored index count mismatch on "${col}".`,
            expected: sourceIndexCounts[col],
            actual: restoredIndexCounts[col],
          });
        }
      }

      const criticalIndexesVerified: Record<string, boolean> = {
        'sales.vehicleInventoryId_partialUnique': hasIndexMatching(
          restoredIndexesByCollection.sales || [],
          { vehicleInventoryId: 1 },
          { unique: true, hasPartialFilter: true },
        ),
        'vehicleinventories.chassisNumber_unique': hasIndexMatching(
          restoredIndexesByCollection.vehicleinventories || [],
          { chassisNumber: 1 },
          { unique: true },
        ),
        'vehicleinventories.registrationNumber_partialUnique': hasIndexMatching(
          restoredIndexesByCollection.vehicleinventories || [],
          { registrationNumber: 1 },
          { unique: true, hasPartialFilter: true },
        ),
        'sessions.expiresAt_ttl': hasIndexMatching(
          restoredIndexesByCollection.sessions || [],
          { expiresAt: 1 },
          { hasTtl: true },
        ),
        'customers.customerCode_unique': hasIndexMatching(
          restoredIndexesByCollection.customers || [],
          { customerCode: 1 },
          { unique: true },
        ),
        'payments.receiptNumber_unique': hasIndexMatching(
          restoredIndexesByCollection.payments || [],
          { receiptNumber: 1 },
          { unique: true },
        ),
      };

      for (const [idxName, present] of Object.entries(criticalIndexesVerified)) {
        if (!present) {
          indexFailures.push({
            category: 'INDEX_PARITY',
            target: idxName,
            message: `Critical index "${idxName}" missing in restored database.`,
            expected: true,
            actual: false,
          });
        }
      }

      const indexParityMatch = indexFailures.length === 0;

      const restoredSales = await dstNamedModels.sales.find().lean();
      const restoredPlans = await dstNamedModels.installmentplans.find().lean();
      const restoredInstallments = await dstNamedModels.installments.find().lean();
      const restoredPayments = await dstNamedModels.payments.find().lean();
      const restoredVault = await dstNamedModels.vaultdocuments.findOne().lean();
      const restoredCustDoc = await dstNamedModels.customerdocuments.findOne().lean();

      const saleIdToCode = new Map(restoredSales.map((s) => [s._id.toString(), s.saleCode]));
      const planRemainingByPlanId = new Map<string, number>();
      for (const ins of restoredInstallments) {
        const pid = ins.installmentPlanId.toString();
        planRemainingByPlanId.set(
          pid,
          round2((planRemainingByPlanId.get(pid) || 0) + (ins.remainingAmount || 0)),
        );
      }

      const completedPaymentsNetSum = round2(
        restoredPayments
          .filter((p) => p.paymentStatus === 'COMPLETED')
          .reduce((acc, p) => acc + p.paymentAmount, 0),
      );
      const reversedPaymentCount = restoredPayments.filter(
        (p) => p.paymentStatus === 'REVERSED',
      ).length;

      const financialReconciliation = evaluateRestoreFinancialReconciliation({
        sales: restoredSales.map((s) => ({
          saleCode: s.saleCode,
          grandTotal: s.grandTotal,
          financedInterestAmount: s.financedInterestAmount || 0,
          amountPaidAtSale: s.amountPaidAtSale,
          waivedAmount: s.waivedAmount || 0,
          balanceAmount: s.balanceAmount,
        })),
        plans: restoredPlans.map((p) => ({
          planCode: p.planCode,
          saleCode: saleIdToCode.get(p.saleId.toString()) || '',
          interestMethod: p.interestMethod,
          principalAmount: p.principalAmount,
          totalInterestAmount: p.totalInterestAmount,
          totalPayableAmount: p.totalPayableAmount,
          amountCollected: p.amountCollected,
          outstandingAmount: p.outstandingAmount,
          installmentRemainingSum: planRemainingByPlanId.get(p._id.toString()) || 0,
        })),
        completedPaymentsNetSum,
        expectedCompletedPaymentsNetSum: 69000,
        reversedPaymentCount,
        expectedReversedPaymentCount: 1,
        financialAuditCount: restoredCounts.financialaudits ?? 0,
        expectedFinancialAuditCount: 2,
        auditLogCount: restoredCounts.auditlogs ?? 0,
        expectedAuditLogCount: 1,
        vaultChecksumsMatch:
          restoredVault?.checksum === docChecksum && restoredCustDoc?.checksum === custDocChecksum,
      });

      const failures = [...parityFailures, ...indexFailures, ...financialReconciliation.failures];
      const passed = failures.length === 0;

      return {
        timestamp: new Date().toISOString(),
        topology,
        sourceDbName,
        restoreDbName,
        dumpDurationMs,
        restoreDurationMs,
        totalDrillDurationMs,
        expectedCoreCollectionsVerified: EXPECTED_CORE_COLLECTION_KEYS.length,
        sourceCounts,
        restoredCounts,
        countsMatch,
        sourceIndexCounts,
        restoredIndexCounts,
        criticalIndexesVerified,
        indexParityMatch,
        financialReconciliation,
        failures,
        s3DrillStatus: 'BLOCKED',
        s3DrillNotes:
          'S3/R2/MinIO bucket credentials are not configured in this environment; S3 object version restore drill remains BLOCKED pending live staging bucket provisioning.',
        passed,
      };
    } finally {
      await dstConn.dropDatabase().catch(() => {});
      await dstConn.close().catch(() => {});
    }
  } finally {
    await srcConn.dropDatabase().catch(() => {});
    await srcConn.close().catch(() => {});
    await fs.rm(dumpDir, { recursive: true, force: true }).catch(() => {});
  }
}

const isEntryPoint = process.argv[1]?.includes('verifyBackupRestoreDrill');
if (isEntryPoint) {
  runIsolatedRestoreDrill()
    .then((report) => {
      console.info(JSON.stringify(report, null, 2));
      process.exit(report.passed ? 0 : 1);
    })
    .catch((err) => {
      console.error('Restore drill failed:', err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
