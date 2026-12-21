import type {
  CustomerListReportItem,
  CustomerOutstandingReportItem,
  PaymentRegisterReportItem,
  SalesRegisterReportItem,
} from '@autodesk/shared-types';
import type { ReportQueryInput } from '@autodesk/validation';
import { Customer } from '../../models/customer.model.js';
import { Sale } from '../../models/sale.model.js';
import { Payment } from '../../models/payment.model.js';
import { InstallmentPlan } from '../../models/installmentPlan.model.js';
import { Installment } from '../../models/installment.model.js';
import { AuditService } from '../../services/audit.service.js';
import { escapeCsvCell, escapeRegex } from '../audit/securityAudit.service.js';
import { round2 } from './installment.service.js';
import { PaymentService } from './payment.service.js';

interface ExportAuditMeta {
  ipAddress?: string;
  userAgent?: string;
}

function parseStartDate(raw: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00.000Z`) : new Date(raw);
}

function parseEndDate(raw: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T23:59:59.999Z`) : new Date(raw);
}

function makeTimestampStamp(): string {
  const now = new Date();
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
}

export class ReportService {
  /**
   * 1. Customer List Report with financial rollups (excluding archived customers and cancelled sales)
   */
  public static async getCustomerListReport(
    query: ReportQueryInput,
  ): Promise<CustomerListReportItem[]> {
    const filter: Record<string, unknown> = { isArchived: { $ne: true } };

    if (query.customerType) filter.customerType = query.customerType;
    if (query.kycStatus) filter.kycStatus = query.kycStatus;
    if (query.fromDate || query.toDate) {
      filter.createdAt = {};
      if (query.fromDate)
        (filter.createdAt as Record<string, unknown>).$gte = parseStartDate(query.fromDate);
      if (query.toDate)
        (filter.createdAt as Record<string, unknown>).$lte = parseEndDate(query.toDate);
    }

    if (query.search) {
      const regex = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [
        { fullName: regex },
        { customerCode: regex },
        { primaryPhone: regex },
        { alternatePhone: regex },
        { 'address.city': regex },
        { 'address.pincode': regex },
      ];
    }

    const safeLimit = Math.min(Math.max(Number(query.limit) || 500, 1), 2000);
    const customers = await Customer.find(filter)
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .select(
        '_id customerCode fullName customerType primaryPhone address.city address.state address.pincode kycStatus createdAt',
      )
      .lean();

    if (customers.length === 0) return [];

    const customerIds = customers.map((c) => c._id);
    const salesAgg = await Sale.aggregate([
      {
        $match: {
          customerId: { $in: customerIds },
          saleStatus: { $ne: 'CANCELLED' },
        },
      },
      {
        $group: {
          _id: '$customerId',
          salesCount: { $sum: 1 },
          totalPurchased: {
            $sum: { $add: ['$grandTotal', { $ifNull: ['$financedInterestAmount', 0] }] },
          },
          totalPaid: { $sum: '$amountPaidAtSale' },
          totalWaived: { $sum: { $ifNull: ['$waivedAmount', 0] } },
          totalOutstanding: { $sum: '$balanceAmount' },
        },
      },
    ]);

    const aggMap = new Map(salesAgg.map((row) => [row._id.toString(), row]));

    return customers.map((c) => {
      const agg = aggMap.get(c._id.toString());
      return {
        customerId: c._id.toString(),
        customerCode: c.customerCode,
        fullName: c.fullName,
        customerType: c.customerType,
        primaryPhone: c.primaryPhone,
        city: c.address?.city || '',
        state: c.address?.state || '',
        pincode: c.address?.pincode || '',
        kycStatus: c.kycStatus,
        registeredAt: new Date(c.createdAt).toISOString(),
        salesCount: agg?.salesCount || 0,
        totalPurchased: round2(agg?.totalPurchased || 0),
        totalPaid: round2(agg?.totalPaid || 0),
        totalWaived: round2(agg?.totalWaived || 0),
        totalOutstanding: round2(agg?.totalOutstanding || 0),
      };
    });
  }

  public static async exportCustomerListCsv(
    query: ReportQueryInput,
    actorUserId: string,
    reqMeta: ExportAuditMeta,
  ): Promise<{ csv: string; filename: string; rowCount: number }> {
    const rows = await this.getCustomerListReport({ ...query, limit: 2000 });
    const headers = [
      'Customer ID',
      'Full Name',
      'Type',
      'Phone',
      'City',
      'State',
      'PIN Code',
      'KYC Status',
      'Registered Date',
      'Active Sales',
      'Total Payable (INR)',
      'Total Paid (INR)',
      'Total Waived (INR)',
      'Outstanding Balance (INR)',
    ];

    const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];
    for (const r of rows) {
      lines.push(
        [
          escapeCsvCell(r.customerCode),
          escapeCsvCell(r.fullName),
          escapeCsvCell(r.customerType),
          escapeCsvCell(r.primaryPhone),
          escapeCsvCell(r.city),
          escapeCsvCell(r.state),
          escapeCsvCell(r.pincode),
          escapeCsvCell(r.kycStatus),
          escapeCsvCell(r.registeredAt.slice(0, 10)),
          escapeCsvCell(r.salesCount),
          escapeCsvCell(r.totalPurchased),
          escapeCsvCell(r.totalPaid),
          escapeCsvCell(r.totalWaived),
          escapeCsvCell(r.totalOutstanding),
        ].join(','),
      );
    }

    const filename = `autodesk-customer-list-${makeTimestampStamp()}.csv`;
    await AuditService.record({
      action: 'REPORT_EXPORT',
      status: 'SUCCESS',
      performedByUserId: actorUserId,
      targetEntity: 'Report',
      targetEntityId: filename,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: { reportType: 'CUSTOMER_LIST', exportedRows: rows.length },
    });

    return { csv: lines.join('\r\n'), filename, rowCount: rows.length };
  }

  /**
   * 2. Vehicle Sales Register Report
   */
  public static async getSalesRegisterReport(
    query: ReportQueryInput,
  ): Promise<SalesRegisterReportItem[]> {
    const filter: Record<string, unknown> = {};

    if (query.saleStatus) {
      filter.saleStatus = query.saleStatus;
    } else {
      filter.saleStatus = { $ne: 'CANCELLED' };
    }
    if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
    if (query.vehicleType) filter['vehicleSnapshot.vehicleType'] = query.vehicleType;

    if (query.fromDate || query.toDate) {
      filter.invoiceDate = {};
      if (query.fromDate)
        (filter.invoiceDate as Record<string, unknown>).$gte = parseStartDate(query.fromDate);
      if (query.toDate)
        (filter.invoiceDate as Record<string, unknown>).$lte = parseEndDate(query.toDate);
    }

    if (query.search) {
      const regex = new RegExp(escapeRegex(query.search.trim()), 'i');
      filter.$or = [
        { saleCode: regex },
        { invoiceNumber: regex },
        { 'customerSnapshot.customerCode': regex },
        { 'customerSnapshot.fullName': regex },
        { 'customerSnapshot.phone': regex },
        { 'vehicleSnapshot.chassisNumber': regex },
        { 'vehicleSnapshot.registrationNumber': regex },
        { 'vehicleSnapshot.modelName': regex },
      ];
    }

    const safeLimit = Math.min(Math.max(Number(query.limit) || 500, 1), 2000);
    const sales = await Sale.find(filter)
      .sort({ invoiceDate: -1, createdAt: -1 })
      .limit(safeLimit)
      .lean();

    return sales.map((s) => {
      const totalTax = round2((s.cgstAmount || 0) + (s.sgstAmount || 0) + (s.igstAmount || 0));
      return {
        saleId: s._id.toString(),
        saleCode: s.saleCode,
        invoiceNumber: s.invoiceNumber,
        invoiceDate: new Date(s.invoiceDate).toISOString(),
        customerCode: s.customerSnapshot?.customerCode || '',
        customerName: s.customerSnapshot?.fullName || '',
        customerPhone: s.customerSnapshot?.phone || '',
        vehicleType: s.vehicleSnapshot?.vehicleType || 'E_RICKSHAW',
        vehicleModelName:
          `${s.vehicleSnapshot?.brand || ''} ${s.vehicleSnapshot?.modelName || ''}`.trim(),
        chassisNumber: s.vehicleSnapshot?.chassisNumber || '',
        registrationNumber: s.vehicleSnapshot?.registrationNumber,
        saleType: s.saleType,
        saleStatus: s.saleStatus,
        paymentStatus: s.paymentStatus,
        taxableAmount: round2(s.taxableAmount || 0),
        totalTax,
        grandTotal: round2(s.grandTotal || 0),
        financedInterestAmount: round2(s.financedInterestAmount || 0),
        downPaymentAmount: round2(s.downPaymentAmount || 0),
        amountPaidAtSale: round2(s.amountPaidAtSale || 0),
        waivedAmount: round2(s.waivedAmount || 0),
        balanceAmount: round2(s.balanceAmount || 0),
      };
    });
  }

  public static async exportSalesRegisterCsv(
    query: ReportQueryInput,
    actorUserId: string,
    reqMeta: ExportAuditMeta,
  ): Promise<{ csv: string; filename: string; rowCount: number }> {
    const rows = await this.getSalesRegisterReport({ ...query, limit: 2000 });
    const headers = [
      'Sale Code',
      'Invoice Number',
      'Invoice Date',
      'Customer ID',
      'Customer Name',
      'Phone',
      'Vehicle Type',
      'Model',
      'Chassis Number',
      'Registration Number',
      'Sale Type',
      'Sale Status',
      'Payment Status',
      'Taxable Amount (INR)',
      'GST Total (INR)',
      'Grand Total (INR)',
      'Financed Interest (INR)',
      'Down Payment (INR)',
      'Cash Paid (INR)',
      'Waived (INR)',
      'Outstanding Balance (INR)',
    ];

    const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];
    for (const r of rows) {
      lines.push(
        [
          escapeCsvCell(r.saleCode),
          escapeCsvCell(r.invoiceNumber || ''),
          escapeCsvCell(r.invoiceDate.slice(0, 10)),
          escapeCsvCell(r.customerCode),
          escapeCsvCell(r.customerName),
          escapeCsvCell(r.customerPhone),
          escapeCsvCell(r.vehicleType),
          escapeCsvCell(r.vehicleModelName),
          escapeCsvCell(r.chassisNumber),
          escapeCsvCell(r.registrationNumber || ''),
          escapeCsvCell(r.saleType),
          escapeCsvCell(r.saleStatus),
          escapeCsvCell(r.paymentStatus),
          escapeCsvCell(r.taxableAmount),
          escapeCsvCell(r.totalTax),
          escapeCsvCell(r.grandTotal),
          escapeCsvCell(r.financedInterestAmount),
          escapeCsvCell(r.downPaymentAmount),
          escapeCsvCell(r.amountPaidAtSale),
          escapeCsvCell(r.waivedAmount),
          escapeCsvCell(r.balanceAmount),
        ].join(','),
      );
    }

    const filename = `autodesk-sales-register-${makeTimestampStamp()}.csv`;
    await AuditService.record({
      action: 'REPORT_EXPORT',
      status: 'SUCCESS',
      performedByUserId: actorUserId,
      targetEntity: 'Report',
      targetEntityId: filename,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: { reportType: 'SALES_REGISTER', exportedRows: rows.length },
    });

    return { csv: lines.join('\r\n'), filename, rowCount: rows.length };
  }

  /**
   * 3. Payment Register Report
   */
  public static async getPaymentRegisterReport(
    query: ReportQueryInput,
  ): Promise<PaymentRegisterReportItem[]> {
    const filter: Record<string, unknown> = {};

    if (query.paymentMethod) filter.paymentMethod = query.paymentMethod;
    if (query.paymentTransactionStatus) filter.paymentStatus = query.paymentTransactionStatus;
    if (query.paymentPurpose) filter.paymentPurpose = query.paymentPurpose;

    if (query.fromDate || query.toDate) {
      filter.paymentDate = {};
      if (query.fromDate)
        (filter.paymentDate as Record<string, unknown>).$gte = parseStartDate(query.fromDate);
      if (query.toDate)
        (filter.paymentDate as Record<string, unknown>).$lte = parseEndDate(query.toDate);
    }

    if (query.search) {
      const regex = new RegExp(escapeRegex(query.search.trim()), 'i');
      const matchingCustomers = await Customer.find({
        $or: [{ fullName: regex }, { primaryPhone: regex }, { customerCode: regex }],
      })
        .select('_id')
        .lean();
      const customerIds = matchingCustomers.map((c) => c._id);

      filter.$or = [
        { paymentCode: regex },
        { receiptNumber: regex },
        { transactionReference: regex },
        ...(customerIds.length > 0 ? [{ customerId: { $in: customerIds } }] : []),
      ];
    }

    const safeLimit = Math.min(Math.max(Number(query.limit) || 500, 1), 2000);
    const payments = await Payment.find(filter)
      .populate('customerId', 'customerCode fullName primaryPhone')
      .populate('saleId', 'saleCode')
      .populate('installmentPlanId', 'planCode')
      .populate('collectedBy', 'name')
      .sort({ paymentDate: -1, createdAt: -1 })
      .limit(safeLimit)
      .lean();

    return payments.map((p) => {
      const cust = p.customerId as unknown as {
        customerCode?: string;
        fullName?: string;
        primaryPhone?: string;
      };
      const sale = p.saleId as unknown as { saleCode?: string };
      const plan = p.installmentPlanId as unknown as { planCode?: string };
      const collector = p.collectedBy as unknown as { name?: string };

      return {
        paymentId: p._id.toString(),
        paymentCode: p.paymentCode,
        receiptNumber: p.receiptNumber,
        paymentDate: new Date(p.paymentDate).toISOString(),
        customerCode: cust?.customerCode || '',
        customerName: cust?.fullName || 'Customer',
        customerPhone: cust?.primaryPhone || '',
        saleCode: sale?.saleCode || '',
        planCode: plan?.planCode,
        paymentMethod: p.paymentMethod,
        transactionReference: p.transactionReference,
        paymentPurpose: p.paymentPurpose,
        paymentAmount: round2(p.paymentAmount),
        allocatedAmount: round2(p.allocatedAmount),
        paymentStatus: p.paymentStatus,
        collectedByName: collector?.name || 'System',
      };
    });
  }

  public static async exportPaymentRegisterCsv(
    query: ReportQueryInput,
    actorUserId: string,
    reqMeta: ExportAuditMeta,
  ): Promise<{ csv: string; filename: string; rowCount: number }> {
    const rows = await this.getPaymentRegisterReport({ ...query, limit: 2000 });
    const headers = [
      'Payment Code',
      'Receipt Number',
      'Payment Date',
      'Customer ID',
      'Customer Name',
      'Phone',
      'Sale Code',
      'Plan Code',
      'Method',
      'Reference',
      'Purpose',
      'Amount (INR)',
      'Allocated (INR)',
      'Status',
      'Collected By',
    ];

    const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];
    for (const r of rows) {
      lines.push(
        [
          escapeCsvCell(r.paymentCode),
          escapeCsvCell(r.receiptNumber),
          escapeCsvCell(r.paymentDate.slice(0, 10)),
          escapeCsvCell(r.customerCode),
          escapeCsvCell(r.customerName),
          escapeCsvCell(r.customerPhone),
          escapeCsvCell(r.saleCode),
          escapeCsvCell(r.planCode || ''),
          escapeCsvCell(r.paymentMethod),
          escapeCsvCell(r.transactionReference || ''),
          escapeCsvCell(r.paymentPurpose),
          escapeCsvCell(r.paymentAmount),
          escapeCsvCell(r.allocatedAmount),
          escapeCsvCell(r.paymentStatus),
          escapeCsvCell(r.collectedByName),
        ].join(','),
      );
    }

    const filename = `autodesk-payment-register-${makeTimestampStamp()}.csv`;
    await AuditService.record({
      action: 'REPORT_EXPORT',
      status: 'SUCCESS',
      performedByUserId: actorUserId,
      targetEntity: 'Report',
      targetEntityId: filename,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: { reportType: 'PAYMENT_REGISTER', exportedRows: rows.length },
    });

    return { csv: lines.join('\r\n'), filename, rowCount: rows.length };
  }

  /**
   * 4. Customer-wise Outstanding & EMI Status Report
   */
  public static async getCustomerOutstandingReport(
    query: ReportQueryInput,
  ): Promise<CustomerOutstandingReportItem[]> {
    const customerFilter: Record<string, unknown> = { isArchived: { $ne: true } };
    if (query.search) {
      const regex = new RegExp(escapeRegex(query.search.trim()), 'i');
      customerFilter.$or = [
        { fullName: regex },
        { customerCode: regex },
        { primaryPhone: regex },
        { alternatePhone: regex },
      ];
    }

    const safeLimit = Math.min(Math.max(Number(query.limit) || 500, 1), 2000);
    const customers = await Customer.find(customerFilter)
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .select('_id customerCode fullName primaryPhone')
      .lean();

    if (customers.length === 0) return [];
    const customerIds = customers.map((c) => c._id);

    const [sales, plans, installments] = await Promise.all([
      Sale.find({
        customerId: { $in: customerIds },
        saleStatus: { $ne: 'CANCELLED' },
      })
        .select(
          'customerId saleStatus grandTotal financedInterestAmount amountPaidAtSale waivedAmount balanceAmount',
        )
        .lean(),
      InstallmentPlan.find({
        customerId: { $in: customerIds },
        planStatus: { $nin: ['DRAFT', 'CANCELLED'] },
      })
        .select('_id customerId planStatus')
        .lean(),
      Installment.find({
        customerId: { $in: customerIds },
      })
        .sort({ dueDate: 1, installmentNumber: 1 })
        .select('customerId installmentPlanId dueDate remainingAmount installmentStatus')
        .lean(),
    ]);

    const activePlanIdsByCustomer = new Map<string, Set<string>>();
    const activePlanCountByCustomer = new Map<string, { active: number; overdue: number }>();

    for (const p of plans) {
      const cid = p.customerId.toString();
      if (!activePlanIdsByCustomer.has(cid)) activePlanIdsByCustomer.set(cid, new Set());
      activePlanIdsByCustomer.get(cid)!.add(p._id.toString());

      if (!activePlanCountByCustomer.has(cid)) {
        activePlanCountByCustomer.set(cid, { active: 0, overdue: 0 });
      }
      const counts = activePlanCountByCustomer.get(cid)!;
      if (p.planStatus === 'ACTIVE') counts.active += 1;
      if (p.planStatus === 'OVERDUE') counts.overdue += 1;
    }

    const salesByCustomer = new Map<string, typeof sales>();
    for (const s of sales) {
      const cid = s.customerId.toString();
      if (!salesByCustomer.has(cid)) salesByCustomer.set(cid, []);
      salesByCustomer.get(cid)!.push(s);
    }

    const installmentsByCustomer = new Map<string, typeof installments>();
    for (const ins of installments) {
      const cid = ins.customerId.toString();
      if (!installmentsByCustomer.has(cid)) installmentsByCustomer.set(cid, []);
      installmentsByCustomer.get(cid)!.push(ins);
    }

    const nowMs = Date.now();
    const results: CustomerOutstandingReportItem[] = [];

    for (const c of customers) {
      const cid = c._id.toString();
      const custSales = salesByCustomer.get(cid) || [];
      if (custSales.length === 0) continue;

      const confirmedSalesCount = custSales.filter((s) => s.saleStatus === 'CONFIRMED').length;
      const totalSaleAmount = round2(custSales.reduce((acc, s) => acc + (s.grandTotal || 0), 0));
      const totalFinancedInterest = round2(
        custSales.reduce((acc, s) => acc + (s.financedInterestAmount || 0), 0),
      );
      const totalPayableWithInterest = round2(totalSaleAmount + totalFinancedInterest);
      const totalCashPaid = round2(
        custSales.reduce((acc, s) => acc + (s.amountPaidAtSale || 0), 0),
      );
      const totalWaived = round2(custSales.reduce((acc, s) => acc + (s.waivedAmount || 0), 0));
      const totalOutstandingBalance = round2(
        custSales.reduce((acc, s) => acc + (s.balanceAmount || 0), 0),
      );

      const planCounts = activePlanCountByCustomer.get(cid) || { active: 0, overdue: 0 };
      const validPlanSet = activePlanIdsByCustomer.get(cid) || new Set<string>();
      const custInstallments = (installmentsByCustomer.get(cid) || []).filter((ins) =>
        validPlanSet.has(ins.installmentPlanId.toString()),
      );

      let paidCount = 0;
      let pendingCount = 0;
      let overdueCount = 0;
      let nextEmiDueDate: string | undefined;
      let nextEmiAmount: number | undefined;

      for (const ins of custInstallments) {
        if (ins.installmentStatus === 'PAID' || ins.installmentStatus === 'WAIVED') {
          paidCount += 1;
        } else if (ins.remainingAmount > 0) {
          const isOverdue =
            ins.installmentStatus === 'OVERDUE' || new Date(ins.dueDate).getTime() < nowMs;
          if (isOverdue) overdueCount += 1;
          else pendingCount += 1;

          if (!nextEmiDueDate) {
            nextEmiDueDate = new Date(ins.dueDate).toISOString();
            nextEmiAmount = ins.remainingAmount;
          }
        }
      }

      let accountStatus: CustomerOutstandingReportItem['accountStatus'] = 'FULLY_PAID';
      if (overdueCount > 0 || planCounts.overdue > 0) {
        accountStatus = 'OVERDUE';
      } else if (planCounts.active > 0) {
        accountStatus = 'ACTIVE_EMI';
      } else if (totalOutstandingBalance > 0) {
        accountStatus = 'UNPAID_BALANCE';
      }

      if (
        query.accountStatus &&
        query.accountStatus !== 'ALL' &&
        accountStatus !== query.accountStatus
      ) {
        continue;
      }

      results.push({
        customerId: cid,
        customerCode: c.customerCode,
        fullName: c.fullName,
        primaryPhone: c.primaryPhone,
        confirmedSalesCount,
        activePlansCount: planCounts.active,
        overduePlansCount: planCounts.overdue,
        totalSaleAmount,
        totalFinancedInterest,
        totalPayableWithInterest,
        totalCashPaid,
        totalWaived,
        totalOutstandingBalance,
        installmentsPaidCount: paidCount,
        installmentsPendingCount: pendingCount,
        installmentsOverdueCount: overdueCount,
        nextEmiDueDate,
        nextEmiAmount,
        accountStatus,
      });
    }

    return results.sort((a, b) => b.totalOutstandingBalance - a.totalOutstandingBalance);
  }

  public static async exportCustomerOutstandingCsv(
    query: ReportQueryInput,
    actorUserId: string,
    reqMeta: ExportAuditMeta,
  ): Promise<{ csv: string; filename: string; rowCount: number }> {
    const rows = await this.getCustomerOutstandingReport({ ...query, limit: 2000 });
    const headers = [
      'Customer ID',
      'Full Name',
      'Phone',
      'Account Status',
      'Confirmed Sales',
      'Sale Amount (INR)',
      'Financed Interest (INR)',
      'Total Payable (INR)',
      'Cash Paid (INR)',
      'Waived (INR)',
      'Outstanding Balance (INR)',
      'EMIs Paid',
      'EMIs Pending',
      'EMIs Overdue',
      'Next EMI Due Date',
      'Next EMI Amount (INR)',
    ];

    const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];
    for (const r of rows) {
      lines.push(
        [
          escapeCsvCell(r.customerCode),
          escapeCsvCell(r.fullName),
          escapeCsvCell(r.primaryPhone),
          escapeCsvCell(r.accountStatus),
          escapeCsvCell(r.confirmedSalesCount),
          escapeCsvCell(r.totalSaleAmount),
          escapeCsvCell(r.totalFinancedInterest),
          escapeCsvCell(r.totalPayableWithInterest),
          escapeCsvCell(r.totalCashPaid),
          escapeCsvCell(r.totalWaived),
          escapeCsvCell(r.totalOutstandingBalance),
          escapeCsvCell(r.installmentsPaidCount),
          escapeCsvCell(r.installmentsPendingCount),
          escapeCsvCell(r.installmentsOverdueCount),
          escapeCsvCell(r.nextEmiDueDate ? r.nextEmiDueDate.slice(0, 10) : ''),
          escapeCsvCell(r.nextEmiAmount ?? ''),
        ].join(','),
      );
    }

    const filename = `autodesk-customer-outstanding-${makeTimestampStamp()}.csv`;
    await AuditService.record({
      action: 'REPORT_EXPORT',
      status: 'SUCCESS',
      performedByUserId: actorUserId,
      targetEntity: 'Report',
      targetEntityId: filename,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: {
        reportType: 'CUSTOMER_OUTSTANDING',
        accountStatus: query.accountStatus || 'ALL',
        exportedRows: rows.length,
      },
    });

    return { csv: lines.join('\r\n'), filename, rowCount: rows.length };
  }

  public static async exportDailyCollectionsCsv(
    fromDate: string | undefined,
    toDate: string | undefined,
    actorUserId: string,
    reqMeta: ExportAuditMeta,
  ): Promise<{ csv: string; filename: string; rowCount: number }> {
    const rows = await PaymentService.getDailyCollectionsReport(fromDate, toDate);
    const headers = [
      'Date',
      'Payment Count',
      'Cash (INR)',
      'UPI (INR)',
      'Bank Transfer (INR)',
      'Cheque (INR)',
      'Total Collections (INR)',
    ];

    const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];
    for (const r of rows) {
      lines.push(
        [
          escapeCsvCell(r.date),
          escapeCsvCell(r.paymentCount),
          escapeCsvCell(r.cashAmount),
          escapeCsvCell(r.upiAmount),
          escapeCsvCell(r.bankAmount),
          escapeCsvCell(r.chequeAmount),
          escapeCsvCell(r.totalAmount),
        ].join(','),
      );
    }

    const filename = `autodesk-daily-collections-${makeTimestampStamp()}.csv`;
    await AuditService.record({
      action: 'REPORT_EXPORT',
      status: 'SUCCESS',
      performedByUserId: actorUserId,
      targetEntity: 'Report',
      targetEntityId: filename,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: { reportType: 'DAILY_COLLECTIONS', fromDate, toDate, exportedRows: rows.length },
    });

    return { csv: lines.join('\r\n'), filename, rowCount: rows.length };
  }

  public static async exportOverdueReportCsv(
    actorUserId: string,
    reqMeta: ExportAuditMeta,
  ): Promise<{ csv: string; filename: string; rowCount: number }> {
    const rows = await PaymentService.getOverdueReport(2000);
    const headers = [
      'Customer Name',
      'Phone',
      'Plan Code',
      'Sale Code',
      'Installment #',
      'Due Date',
      'Days Overdue',
      'Total Due (INR)',
      'Paid (INR)',
      'Remaining (INR)',
    ];

    const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];
    for (const r of rows) {
      lines.push(
        [
          escapeCsvCell(r.customerName),
          escapeCsvCell(r.customerPhone),
          escapeCsvCell(r.planCode),
          escapeCsvCell(r.saleCode),
          escapeCsvCell(r.installmentNumber),
          escapeCsvCell(r.dueDate.slice(0, 10)),
          escapeCsvCell(r.daysOverdue),
          escapeCsvCell(r.totalDue),
          escapeCsvCell(r.amountPaid),
          escapeCsvCell(r.remainingAmount),
        ].join(','),
      );
    }

    const filename = `autodesk-overdue-emis-${makeTimestampStamp()}.csv`;
    await AuditService.record({
      action: 'REPORT_EXPORT',
      status: 'SUCCESS',
      performedByUserId: actorUserId,
      targetEntity: 'Report',
      targetEntityId: filename,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: { reportType: 'OVERDUE_EMIS', exportedRows: rows.length },
    });

    return { csv: lines.join('\r\n'), filename, rowCount: rows.length };
  }
}
