import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { User } from '../models/user.model.js';
import { Customer } from '../models/customer.model.js';
import { VehicleModel } from '../models/vehicleModel.model.js';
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
import { PasswordService } from '../services/password.service.js';
import { round2 } from '../modules/finance/installment.service.js';

const execFileAsync = promisify(execFile);

export interface RestoreDrillReport {
  timestamp: string;
  topology: string;
  sourceDbName: string;
  restoreDbName: string;
  dumpDurationMs: number;
  restoreDurationMs: number;
  totalDrillDurationMs: number;
  sourceCounts: Record<string, number>;
  restoredCounts: Record<string, number>;
  countsMatch: boolean;
  indexVerification: Record<string, number>;
  financialReconciliation: {
    saleGrandTotal: number;
    saleAmountPaidAtSale: number;
    saleWaivedAmount: number;
    saleBalanceAmount: number;
    planTotalPayableAmount: number;
    planAmountCollected: number;
    planOutstandingAmount: number;
    sumActiveInstallmentRemaining: number;
    completedPaymentNetSum: number;
    reversedPaymentCount: number;
    waivedDistinctFromCashCollected: boolean;
    outstandingMatchesInstallments: boolean;
    auditCountsIntact: boolean;
  };
  s3DrillStatus: 'PASS' | 'BLOCKED';
  s3DrillNotes: string;
  passed: boolean;
}

function replaceDbInUri(baseUri: string, dbName: string): string {
  const url = new URL(baseUri);
  url.pathname = `/${dbName}`;
  return url.toString();
}

export async function runIsolatedRestoreDrill(
  baseMongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/autodesk_dev',
): Promise<RestoreDrillReport> {
  if (/(?:^|[/_-])prod(?:uction)?(?:$|[?&/_-])/i.test(baseMongoUri)) {
    throw new Error('Refusing to run restore drill against a URI referencing production.');
  }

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
    const CustomerSrc = srcConn.model('Customer', Customer.schema);
    const VehicleModelSrc = srcConn.model('VehicleModel', VehicleModel.schema);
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

    await Promise.all([
      UserSrc.syncIndexes(),
      CustomerSrc.syncIndexes(),
      VehicleInvSrc.syncIndexes(),
      SaleSrc.syncIndexes(),
      PlanSrc.syncIndexes(),
      InstallmentSrc.syncIndexes(),
      PaymentSrc.syncIndexes(),
      VaultSrc.syncIndexes(),
    ]);

    const adminUser = await UserSrc.create({
      name: 'Drill Admin',
      email: `drill.admin.${runId}@staging.example.invalid`,
      phone: '9876501111',
      passwordHash: await PasswordService.hashPassword('DrillPass123!'),
      role: 'ADMIN',
      status: 'ACTIVE',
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

    const veh = await VehicleInvSrc.create({
      vehicleCode: `VEH-DRILL-${runId}`,
      vehicleModelId: vModel._id,
      supplierId: new mongoose.Types.ObjectId(),
      chassisNumber: `CHSDRILL${runId.toUpperCase()}`,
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

    // Financials: 150,000 Sale total, 30,000 down payment, 120,000 financed (3 x 40,000)
    // Scenario: EMI #1 PAID (40,000), EMI #2 PARTIALLY_PAID (15,000 paid / 25,000 rem), EMI #3 WAIVED (40,000)
    // Plus 1 reversed payment (10,000 reversed) => Cash collected after down payment = 55,000, total paid = 85,000, waived = 40,000, balance = 25,000
    const sale = await SaleSrc.create({
      saleCode: `SALE-DRILL-${runId}`,
      invoiceNumber: `INV-DRILL-${runId}`,
      customerId: cust._id,
      vehicleInventoryId: veh._id,
      vehicleModelId: vModel._id,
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
      amountPaidAtSale: 85000,
      waivedAmount: 40000,
      balanceAmount: 25000,
      paymentStatus: 'PARTIALLY_PAID',
      paymentMode: 'CASH',
      customerSnapshot: {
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
      },
      vehicleSnapshot: {
        vehicleInventoryId: veh._id.toString(),
        stockCode: veh.vehicleCode,
        vehicleModelId: vModel._id.toString(),
        brand: vModel.brand,
        modelName: vModel.modelName,
        variant: vModel.variant || 'Base',
        vehicleType: vModel.vehicleType,
        fuelType: vModel.fuelType,
        colour: veh.colour,
        chassisNumber: veh.chassisNumber,
        manufacturingYear: 2026,
      },
      dealershipSnapshot: {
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
      },
      taxRuleSnapshot: {
        ruleName: 'Drill EV 5%',
        hsnCode: '8703',
        taxRate: 5,
        cgstRate: 2.5,
        sgstRate: 2.5,
        igstRate: 0,
        isInterState: false,
        pricingMode: 'TAX_INCLUSIVE',
      },
      createdBy: adminUser._id,
      updatedBy: adminUser._id,
    });

    const plan = await PlanSrc.create({
      saleId: sale._id,
      customerId: cust._id,
      planCode: `PLAN-DRILL-${runId}`,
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

    const [ins1, ins2, ins3] = await InstallmentSrc.create([
      {
        installmentPlanId: plan._id,
        saleId: sale._id,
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
        installmentPlanId: plan._id,
        saleId: sale._id,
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
        installmentPlanId: plan._id,
        saleId: sale._id,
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

    const completedPay = await PaymentSrc.create({
      paymentCode: `PAY-DRILL-1-${runId}`,
      receiptNumber: `RCPT-DRILL-1-${runId}`,
      saleId: sale._id,
      installmentPlanId: plan._id,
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

    await PaymentSrc.create({
      paymentCode: `PAY-DRILL-REV-${runId}`,
      receiptNumber: `RCPT-DRILL-REV-${runId}`,
      saleId: sale._id,
      installmentPlanId: plan._id,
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
        paymentId: completedPay._id,
        installmentId: ins1!._id,
        installmentPlanId: plan._id,
        allocatedAmount: 40000,
        allocatedBy: adminUser._id,
      },
      {
        paymentId: completedPay._id,
        installmentId: ins2!._id,
        installmentPlanId: plan._id,
        allocatedAmount: 15000,
        allocatedBy: adminUser._id,
      },
    ]);

    await FinAuditSrc.create([
      {
        action: 'PAYMENT_COLLECT',
        entityType: 'PAYMENT',
        entityId: completedPay._id.toString(),
        saleId: sale._id,
        customerId: cust._id,
        newValues: { paymentAmount: 55000, receiptNumber: completedPay.receiptNumber },
        performedBy: adminUser._id,
      },
      {
        action: 'INSTALLMENT_WAIVE',
        entityType: 'INSTALLMENT',
        entityId: ins3!._id.toString(),
        saleId: sale._id,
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
      targetEntityId: sale._id.toString(),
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
      saleId: sale._id,
    });

    const sourceCounts: Record<string, number> = {
      users: await UserSrc.countDocuments(),
      customers: await CustomerSrc.countDocuments(),
      vehiclemodels: await VehicleModelSrc.countDocuments(),
      vehicleinventories: await VehicleInvSrc.countDocuments(),
      taxrules: await TaxRuleSrc.countDocuments(),
      sales: await SaleSrc.countDocuments(),
      installmentplans: await PlanSrc.countDocuments(),
      installments: await InstallmentSrc.countDocuments(),
      payments: await PaymentSrc.countDocuments(),
      paymentallocations: await AllocSrc.countDocuments(),
      financialaudits: await FinAuditSrc.countDocuments(),
      auditlogs: await AuditSrc.countDocuments(),
      vaultdocuments: await VaultSrc.countDocuments(),
    };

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

    // Inspect and reconcile restored isolated database
    const dstConn = await mongoose
      .createConnection(restoreUri, { serverSelectionTimeoutMS: 5000 })
      .asPromise();

    try {
      const UserDst = dstConn.model('User', User.schema);
      const CustDst = dstConn.model('Customer', Customer.schema);
      const ModelDst = dstConn.model('VehicleModel', VehicleModel.schema);
      const VehDst = dstConn.model('VehicleInventory', VehicleInventory.schema);
      const TaxDst = dstConn.model('TaxRule', TaxRule.schema);
      const SaleDst = dstConn.model('Sale', Sale.schema);
      const PlanDst = dstConn.model('InstallmentPlan', InstallmentPlan.schema);
      const InsDst = dstConn.model('Installment', Installment.schema);
      const PayDst = dstConn.model('Payment', Payment.schema);
      const AllocDst = dstConn.model('PaymentAllocation', PaymentAllocation.schema);
      const FinAuditDst = dstConn.model('FinancialAudit', FinancialAudit.schema);
      const AuditDst = dstConn.model('AuditLog', AuditLog.schema);
      const VaultDst = dstConn.model('VaultDocument', VaultDocument.schema);

      const restoredCounts: Record<string, number> = {
        users: await UserDst.countDocuments(),
        customers: await CustDst.countDocuments(),
        vehiclemodels: await ModelDst.countDocuments(),
        vehicleinventories: await VehDst.countDocuments(),
        taxrules: await TaxDst.countDocuments(),
        sales: await SaleDst.countDocuments(),
        installmentplans: await PlanDst.countDocuments(),
        installments: await InsDst.countDocuments(),
        payments: await PayDst.countDocuments(),
        paymentallocations: await AllocDst.countDocuments(),
        financialaudits: await FinAuditDst.countDocuments(),
        auditlogs: await AuditDst.countDocuments(),
        vaultdocuments: await VaultDst.countDocuments(),
      };

      const countsMatch = Object.keys(sourceCounts).every(
        (k) => sourceCounts[k] === restoredCounts[k],
      );

      const indexVerification: Record<string, number> = {
        sales: (await SaleDst.collection.indexes()).length,
        installments: (await InsDst.collection.indexes()).length,
        payments: (await PayDst.collection.indexes()).length,
        vaultdocuments: (await VaultDst.collection.indexes()).length,
      };

      const restoredSale = await SaleDst.findOne().lean();
      const restoredPlan = await PlanDst.findOne().lean();
      const restoredInstallments = await InsDst.find().lean();
      const restoredPayments = await PayDst.find().lean();
      const restoredVault = await VaultDst.findOne().lean();

      const sumActiveInstallmentRemaining = round2(
        restoredInstallments.reduce((acc, i) => acc + (i.remainingAmount || 0), 0),
      );
      const completedPaymentNetSum = round2(
        restoredPayments
          .filter((p) => p.paymentStatus === 'COMPLETED')
          .reduce((acc, p) => acc + p.paymentAmount, 0),
      );
      const reversedPaymentCount = restoredPayments.filter(
        (p) => p.paymentStatus === 'REVERSED',
      ).length;

      const outstandingMatchesInstallments = Boolean(
        restoredPlan &&
        restoredSale &&
        round2(restoredPlan.outstandingAmount) === sumActiveInstallmentRemaining &&
        round2(restoredSale.balanceAmount) === sumActiveInstallmentRemaining,
      );

      const waivedDistinctFromCashCollected = Boolean(
        restoredSale &&
        restoredSale.waivedAmount === 40000 &&
        restoredSale.amountPaidAtSale === 85000 &&
        round2(
          restoredSale.amountPaidAtSale +
            (restoredSale.waivedAmount || 0) +
            restoredSale.balanceAmount,
        ) === restoredSale.grandTotal,
      );

      const auditCountsIntact =
        restoredCounts.financialaudits === 2 &&
        restoredCounts.auditlogs === 1 &&
        restoredVault?.checksum === docChecksum;

      const passed =
        countsMatch &&
        outstandingMatchesInstallments &&
        waivedDistinctFromCashCollected &&
        auditCountsIntact &&
        reversedPaymentCount === 1;

      return {
        timestamp: new Date().toISOString(),
        topology,
        sourceDbName,
        restoreDbName,
        dumpDurationMs,
        restoreDurationMs,
        totalDrillDurationMs,
        sourceCounts,
        restoredCounts,
        countsMatch,
        indexVerification,
        financialReconciliation: {
          saleGrandTotal: restoredSale?.grandTotal ?? 0,
          saleAmountPaidAtSale: restoredSale?.amountPaidAtSale ?? 0,
          saleWaivedAmount: restoredSale?.waivedAmount ?? 0,
          saleBalanceAmount: restoredSale?.balanceAmount ?? 0,
          planTotalPayableAmount: restoredPlan?.totalPayableAmount ?? 0,
          planAmountCollected: restoredPlan?.amountCollected ?? 0,
          planOutstandingAmount: restoredPlan?.outstandingAmount ?? 0,
          sumActiveInstallmentRemaining,
          completedPaymentNetSum,
          reversedPaymentCount,
          waivedDistinctFromCashCollected,
          outstandingMatchesInstallments,
          auditCountsIntact,
        },
        s3DrillStatus: 'BLOCKED',
        s3DrillNotes:
          'S3/R2/MinIO bucket credentials are not configured in this environment; S3 object version restore drill remains BLOCKED pending Phase 07C credentials.',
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
