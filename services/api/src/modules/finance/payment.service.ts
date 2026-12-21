import mongoose from 'mongoose';
import { Payment } from '../../models/payment.model.js';
import { PaymentAllocation } from '../../models/paymentAllocation.model.js';
import { InstallmentPlan } from '../../models/installmentPlan.model.js';
import { Installment, type IInstallment } from '../../models/installment.model.js';
import { Sale } from '../../models/sale.model.js';
import { Customer } from '../../models/customer.model.js';
import { FinancialAudit } from '../../models/financialAudit.model.js';
import { withTransaction } from '../../utils/transaction.js';
import { allocateNextSequenceCode } from '../../utils/sequenceGenerator.js';
import { round2 } from './installment.service.js';
import { BadRequestError, NotFoundError } from '../../utils/apiError.js';
import { logger } from '../../utils/logger.js';
import type {
  PaymentSummary,
  PaymentDetail,
  FinancialDashboardSummary,
  DailyCollectionReportItem,
  OverdueInstallmentReportItem,
} from '@autodesk/shared-types';
import type { PaymentCreateInput, PaymentQueryInput } from '@autodesk/validation';

function parseInclusiveEndDate(raw: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T23:59:59.999Z`) : new Date(raw);
}

export class PaymentService {
  /**
   * Generates a unique collision-resistant payment code PAY-YYYYMMDD-XXXX in Asia/Kolkata IST.
   */
  public static async generatePaymentCode(): Promise<string> {
    return allocateNextSequenceCode('PAY');
  }

  /**
   * Generates a unique collision-resistant receipt number RCPT-YYYYMMDD-XXXX in Asia/Kolkata IST.
   */
  public static async generateReceiptNumber(): Promise<string> {
    return allocateNextSequenceCode('RCPT');
  }

  /**
   * Collect a payment with atomic allocations across installment schedule and sale reconciliation
   */
  public static async collectPayment(
    input: PaymentCreateInput,
    userId: string,
  ): Promise<PaymentDetail> {
    // Idempotency protection: check if payment with identical key exists
    if (input.idempotencyKey) {
      const existing = await Payment.findOne({ idempotencyKey: input.idempotencyKey });
      if (existing) {
        logger.info(`Idempotent payment request detected for key: ${input.idempotencyKey}`);
        return this.getPaymentById(existing._id.toString());
      }
    }

    return withTransaction(async (session) => {
      const sale = await Sale.findById(input.saleId).session(session || null);
      if (!sale) {
        throw new NotFoundError('Sale not found');
      }

      if (sale.saleStatus === 'CANCELLED') {
        throw new BadRequestError('Cannot collect payment for a cancelled sale');
      }

      const customerId = sale.customerId;
      const paymentAmount = round2(input.paymentAmount);

      // Check if financing plan exists (active, overdue, or draft)
      const plan = await InstallmentPlan.findOne({
        saleId: sale._id,
        planStatus: { $in: ['ACTIVE', 'OVERDUE', 'DRAFT'] },
      }).session(session || null);

      if (sale.balanceAmount <= 0 && (!plan || plan.outstandingAmount <= 0)) {
        throw new BadRequestError('This sale and its financing plan have already been fully paid.');
      }

      let isUnfinancedDownPaymentSettlement = false;

      if (plan && plan.planStatus === 'DRAFT') {
        const uncollectedDownPayment = Math.max(
          0,
          round2(
            sale.grandTotal -
              (sale.amountPaidAtSale || 0) -
              (sale.waivedAmount || 0) -
              plan.principalAmount,
          ),
        );
        if (input.paymentPurpose !== 'DOWN_PAYMENT' || uncollectedDownPayment <= 0) {
          throw new BadRequestError(
            `Financing plan (${plan.planCode}) is currently in DRAFT status. Activate the financing plan before collecting installment payments.`,
          );
        }
        if (paymentAmount > uncollectedDownPayment) {
          throw new BadRequestError(
            `Payment amount (₹${paymentAmount}) exceeds remaining uncollected down payment (₹${uncollectedDownPayment}) for DRAFT plan.`,
          );
        }
        isUnfinancedDownPaymentSettlement = true;
      } else if (plan) {
        const uncollectedDownPayment = Math.max(
          0,
          round2(sale.balanceAmount - plan.outstandingAmount),
        );
        if (input.paymentPurpose === 'DOWN_PAYMENT' && uncollectedDownPayment > 0) {
          if (paymentAmount > uncollectedDownPayment) {
            throw new BadRequestError(
              `Down payment amount (₹${paymentAmount}) exceeds remaining uncollected down payment (₹${uncollectedDownPayment}).`,
            );
          }
          isUnfinancedDownPaymentSettlement = true;
        } else if (paymentAmount > plan.outstandingAmount) {
          throw new BadRequestError(
            `Payment amount (₹${paymentAmount}) exceeds total outstanding balance (₹${plan.outstandingAmount}).`,
          );
        }
      } else if (paymentAmount > sale.balanceAmount) {
        throw new BadRequestError(
          `Payment amount (₹${paymentAmount}) exceeds total outstanding balance (₹${sale.balanceAmount}).`,
        );
      }

      if (input.targetInstallmentIds && input.targetInstallmentIds.length > 0) {
        if (!plan || plan.planStatus === 'DRAFT' || isUnfinancedDownPaymentSettlement) {
          throw new BadRequestError(
            'Target installment IDs require an active or overdue financing plan installment payment.',
          );
        }
        if (new Set(input.targetInstallmentIds).size !== input.targetInstallmentIds.length) {
          throw new BadRequestError('Duplicate installment IDs are not permitted.');
        }
      }

      let remainingToAllocate = paymentAmount;
      const allocationsToInsert: Array<{
        paymentId: mongoose.Types.ObjectId;
        installmentId: mongoose.Types.ObjectId;
        installmentPlanId: mongoose.Types.ObjectId;
        allocatedAmount: number;
        allocationDate: Date;
        allocatedBy: mongoose.Types.ObjectId;
      }> = [];

      let installments: IInstallment[] = [];
      const shouldAllocateToPlan = Boolean(
        plan && plan.planStatus !== 'DRAFT' && !isUnfinancedDownPaymentSettlement,
      );

      if (shouldAllocateToPlan && plan) {
        if (input.targetInstallmentIds && input.targetInstallmentIds.length > 0) {
          const requestedObjectIds = input.targetInstallmentIds.map(
            (id) => new mongoose.Types.ObjectId(id),
          );
          installments = await Installment.find({
            _id: { $in: requestedObjectIds },
            installmentPlanId: plan._id,
            saleId: sale._id,
            customerId,
            remainingAmount: { $gt: 0 },
            installmentStatus: { $nin: ['PAID', 'WAIVED'] },
          })
            .sort({ dueDate: 1, installmentNumber: 1 })
            .session(session || null);

          if (installments.length !== requestedObjectIds.length) {
            throw new BadRequestError(
              'One or more targeted installments do not belong to this financing plan/customer or are already settled/waived.',
            );
          }
        } else {
          installments = await Installment.find({
            installmentPlanId: plan._id,
            saleId: sale._id,
            customerId,
            remainingAmount: { $gt: 0 },
            installmentStatus: { $nin: ['PAID', 'WAIVED'] },
          })
            .sort({ dueDate: 1, installmentNumber: 1 })
            .session(session || null);
        }
      }

      const paymentCode = await this.generatePaymentCode();
      const receiptNumber = await this.generateReceiptNumber();
      const paymentId = new mongoose.Types.ObjectId();

      if (shouldAllocateToPlan && plan) {
        for (const ins of installments) {
          if (remainingToAllocate <= 0) break;

          const allocAmount = Math.min(remainingToAllocate, ins.remainingAmount);
          ins.amountPaid = round2(ins.amountPaid + allocAmount);
          ins.remainingAmount = Math.max(0, round2(ins.remainingAmount - allocAmount));

          if (ins.remainingAmount === 0) {
            ins.installmentStatus = 'PAID';
            ins.paidAt = new Date();
          } else {
            ins.installmentStatus = 'PARTIALLY_PAID';
          }

          await ins.save({ session: session || undefined });

          allocationsToInsert.push({
            paymentId,
            installmentId: ins._id as mongoose.Types.ObjectId,
            installmentPlanId: plan._id as mongoose.Types.ObjectId,
            allocatedAmount: allocAmount,
            allocationDate: input.paymentDate ? new Date(input.paymentDate) : new Date(),
            allocatedBy: new mongoose.Types.ObjectId(userId),
          });

          remainingToAllocate = round2(remainingToAllocate - allocAmount);
        }

        const totalAllocated = round2(paymentAmount - remainingToAllocate);
        plan.amountCollected = round2(plan.amountCollected + totalAllocated);
        plan.outstandingAmount = Math.max(0, round2(plan.outstandingAmount - totalAllocated));

        if (plan.outstandingAmount === 0) {
          plan.planStatus = 'COMPLETED';
        } else {
          // If all overdue installments are settled, return status to ACTIVE
          const overdueCount = await Installment.countDocuments({
            installmentPlanId: plan._id,
            installmentStatus: 'OVERDUE',
          }).session(session || null);

          if (overdueCount === 0 && plan.planStatus === 'OVERDUE') {
            plan.planStatus = 'ACTIVE';
          }
        }

        await plan.save({ session: session || undefined });
      }

      if (allocationsToInsert.length > 0) {
        await PaymentAllocation.insertMany(allocationsToInsert, { session: session || undefined });
      }

      // Reconcile Sale financial balances using canonical total liability (grandTotal + financedInterestAmount)
      const previousBalance = sale.balanceAmount;
      const totalSaleLiability = round2(sale.grandTotal + (sale.financedInterestAmount || 0));
      sale.amountPaidAtSale = round2(sale.amountPaidAtSale + paymentAmount);
      sale.balanceAmount = Math.max(
        0,
        round2(totalSaleLiability - sale.amountPaidAtSale - (sale.waivedAmount || 0)),
      );
      if (sale.balanceAmount === 0) {
        sale.paymentStatus = 'PAID';
      } else {
        sale.paymentStatus = 'PARTIALLY_PAID';
      }
      await sale.save({ session: session || undefined });

      // Create Payment document
      const allocatedAmount = shouldAllocateToPlan
        ? round2(paymentAmount - remainingToAllocate)
        : 0;
      const unallocatedAmount = shouldAllocateToPlan ? round2(remainingToAllocate) : paymentAmount;

      const payment = await Payment.create(
        [
          {
            _id: paymentId,
            paymentCode,
            receiptNumber,
            idempotencyKey: input.idempotencyKey,
            saleId: sale._id,
            installmentPlanId: plan?._id,
            customerId,
            paymentAmount,
            paymentDate: input.paymentDate ? new Date(input.paymentDate) : new Date(),
            paymentMethod: input.paymentMethod,
            transactionReference: input.transactionReference,
            paymentStatus: 'COMPLETED',
            paymentPurpose: input.paymentPurpose || 'INSTALLMENT',
            allocatedAmount,
            unallocatedAmount,
            notes: input.notes,
            collectedBy: new mongoose.Types.ObjectId(userId),
          },
        ],
        { session: session || undefined },
      );

      const createdPayment = payment[0];
      if (!createdPayment) {
        throw new BadRequestError('Failed to record payment');
      }

      // Financial Audit Log
      await FinancialAudit.create(
        [
          {
            action: 'PAYMENT_COLLECT',
            entityType: 'PAYMENT',
            entityId: createdPayment._id.toString(),
            saleId: sale._id,
            customerId,
            previousValues: { balanceAmount: previousBalance },
            newValues: {
              paymentAmount,
              receiptNumber,
              balanceAmount: sale.balanceAmount,
              paymentMethod: input.paymentMethod,
            },
            reason: input.notes || 'Payment collected at dealership',
            performedBy: new mongoose.Types.ObjectId(userId),
            timestamp: new Date(),
          },
        ],
        { session: session || undefined },
      );

      return this.getPaymentById(createdPayment._id.toString());
    });
  }

  /**
   * Reverse a completed payment with rollback of allocations and balance restorations (Admin only)
   */
  public static async reversePayment(
    paymentId: string,
    reason: string,
    userId: string,
  ): Promise<PaymentDetail> {
    return withTransaction(async (session) => {
      const payment = await Payment.findById(paymentId).session(session || null);
      if (!payment) {
        throw new NotFoundError('Payment record not found');
      }

      if (payment.paymentStatus !== 'COMPLETED') {
        throw new BadRequestError(`Cannot reverse a payment in '${payment.paymentStatus}' status`);
      }

      const sale = await Sale.findById(payment.saleId).session(session || null);
      if (!sale) {
        throw new NotFoundError('Linked sale not found');
      }

      // Revert allocations from installments
      const allocations = await PaymentAllocation.find({ paymentId: payment._id }).session(
        session || null,
      );

      for (const alloc of allocations) {
        const ins = await Installment.findById(alloc.installmentId).session(session || null);
        if (ins) {
          ins.amountPaid = Math.max(0, round2(ins.amountPaid - alloc.allocatedAmount));
          ins.remainingAmount = round2(ins.remainingAmount + alloc.allocatedAmount);

          if (ins.amountPaid === 0) {
            ins.paidAt = undefined;
            ins.installmentStatus = ins.dueDate < new Date() ? 'OVERDUE' : 'UPCOMING';
          } else {
            ins.installmentStatus = 'PARTIALLY_PAID';
          }
          await ins.save({ session: session || undefined });
        }
      }

      // Revert InstallmentPlan balances & status
      if (payment.installmentPlanId) {
        const plan = await InstallmentPlan.findById(payment.installmentPlanId).session(
          session || null,
        );
        if (plan) {
          plan.amountCollected = Math.max(
            0,
            round2(plan.amountCollected - payment.allocatedAmount),
          );
          plan.outstandingAmount = round2(plan.outstandingAmount + payment.allocatedAmount);
          if (plan.outstandingAmount > 0) {
            const overdueExists = await Installment.exists({
              installmentPlanId: plan._id,
              installmentStatus: 'OVERDUE',
              remainingAmount: { $gt: 0 },
            }).session(session || null);
            plan.planStatus = overdueExists ? 'OVERDUE' : 'ACTIVE';
          }
          await plan.save({ session: session || undefined });
        }
      }

      // Revert Sale balances using canonical total liability (grandTotal + financedInterestAmount)
      const previousSaleBalance = sale.balanceAmount;
      const totalSaleLiability = round2(sale.grandTotal + (sale.financedInterestAmount || 0));
      sale.amountPaidAtSale = Math.max(0, round2(sale.amountPaidAtSale - payment.paymentAmount));
      sale.balanceAmount = Math.max(
        0,
        round2(totalSaleLiability - sale.amountPaidAtSale - (sale.waivedAmount || 0)),
      );
      if (sale.balanceAmount >= totalSaleLiability && (sale.waivedAmount || 0) === 0) {
        sale.paymentStatus = 'UNPAID';
      } else if (sale.balanceAmount === 0) {
        sale.paymentStatus = 'PAID';
      } else if (sale.amountPaidAtSale > 0 || (sale.waivedAmount || 0) > 0) {
        sale.paymentStatus = 'PARTIALLY_PAID';
      } else {
        sale.paymentStatus = 'UNPAID';
      }
      await sale.save({ session: session || undefined });

      // Mark payment as REVERSED
      payment.paymentStatus = 'REVERSED';
      payment.reversedAt = new Date();
      payment.reversedBy = new mongoose.Types.ObjectId(userId);
      payment.reversalReason = reason;
      await payment.save({ session: session || undefined });

      // Financial Audit
      await FinancialAudit.create(
        [
          {
            action: 'PAYMENT_REVERSE',
            entityType: 'PAYMENT',
            entityId: payment._id.toString(),
            saleId: sale._id,
            customerId: payment.customerId,
            previousValues: {
              paymentStatus: 'COMPLETED',
              balanceAmount: previousSaleBalance,
            },
            newValues: { paymentStatus: 'REVERSED', balanceAmount: sale.balanceAmount },
            reason,
            performedBy: new mongoose.Types.ObjectId(userId),
            timestamp: new Date(),
          },
        ],
        { session: session || undefined },
      );

      return this.getPaymentById(payment._id.toString());
    });
  }

  /**
   * Get single payment detail with allocations, sale info, and collector names
   */
  public static async getPaymentById(id: string): Promise<PaymentDetail> {
    const payment = await Payment.findById(id)
      .populate('customerId', 'fullName primaryPhone customerCode')
      .populate('saleId', 'saleCode invoiceNumber grandTotal balanceAmount vehicleSnapshot')
      .populate('installmentPlanId', 'planCode')
      .populate('collectedBy', 'name')
      .populate('verifiedBy', 'name')
      .populate('reversedBy', 'name');

    if (!payment) {
      throw new NotFoundError('Payment record not found');
    }

    const allocations = await PaymentAllocation.find({ paymentId: payment._id })
      .populate('installmentId', 'installmentNumber')
      .populate('allocatedBy', 'name')
      .lean();

    const customer = payment.customerId as unknown as {
      fullName?: string;
      primaryPhone?: string;
      customerCode?: string;
    };

    const sale = payment.saleId as unknown as {
      saleCode?: string;
      invoiceNumber?: string;
      grandTotal?: number;
      balanceAmount?: number;
      vehicleSnapshot?: { modelName?: string; chassisNumber?: string };
    };

    const plan = payment.installmentPlanId as unknown as { planCode?: string } | undefined;
    const collectedBy = payment.collectedBy as unknown as { name?: string };
    const verifiedBy = payment.verifiedBy as unknown as { name?: string } | undefined;
    const reversedBy = payment.reversedBy as unknown as { name?: string } | undefined;

    return payment.toDetail({
      customerName: customer?.fullName,
      customerPhone: customer?.primaryPhone,
      saleCode: sale?.saleCode,
      planCode: plan?.planCode,
      saleInvoiceNumber: sale?.invoiceNumber,
      vehicleModelName: sale?.vehicleSnapshot?.modelName || 'Rickshaw Unit',
      chassisNumber: sale?.vehicleSnapshot?.chassisNumber || '',
      collectedByName: collectedBy?.name,
      verifiedByName: verifiedBy?.name,
      reversedByName: reversedBy?.name,
      allocations: allocations.map((a) => {
        const ins = a.installmentId as unknown as { installmentNumber?: number };
        const user = a.allocatedBy as unknown as { fullName?: string };
        return {
          id: a._id.toString(),
          paymentId: a.paymentId.toString(),
          installmentId:
            (a.installmentId as unknown as { _id: mongoose.Types.ObjectId })._id?.toString() ||
            a.installmentId.toString(),
          installmentNumber: ins?.installmentNumber || 0,
          allocatedAmount: a.allocatedAmount,
          allocationDate: a.allocationDate.toISOString(),
          allocatedBy: {
            id:
              (a.allocatedBy as unknown as { _id: mongoose.Types.ObjectId })._id?.toString() ||
              a.allocatedBy.toString(),
            name: user?.fullName || 'Staff',
          },
        };
      }),
    });
  }

  /**
   * List payments with filters and pagination
   */
  public static async getPayments(query: PaymentQueryInput): Promise<{
    payments: PaymentSummary[];
    meta: { total: number; page: number; limit: number; totalPages: number };
  }> {
    const filter: Record<string, unknown> = {};

    if (query.customerId) filter.customerId = new mongoose.Types.ObjectId(query.customerId);
    if (query.saleId) filter.saleId = new mongoose.Types.ObjectId(query.saleId);
    if (query.installmentPlanId)
      filter.installmentPlanId = new mongoose.Types.ObjectId(query.installmentPlanId);
    if (query.paymentMethod) filter.paymentMethod = query.paymentMethod;
    if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
    if (query.paymentPurpose) filter.paymentPurpose = query.paymentPurpose;

    if (query.fromDate || query.toDate) {
      filter.paymentDate = filter.paymentDate || {};
      if (query.fromDate)
        (filter.paymentDate as Record<string, unknown>).$gte = new Date(query.fromDate);
      if (query.toDate)
        (filter.paymentDate as Record<string, unknown>).$lte = parseInclusiveEndDate(query.toDate);
    }

    if (query.search) {
      const searchRegex = new RegExp(query.search.trim(), 'i');
      const matchingCustomers = await Customer.find({
        $or: [{ fullName: searchRegex }, { primaryPhone: searchRegex }],
      }).select('_id');
      const customerIds = matchingCustomers.map((c) => c._id);

      filter.$or = [
        { paymentCode: searchRegex },
        { receiptNumber: searchRegex },
        { customerId: { $in: customerIds } },
      ];
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [payments, total] = await Promise.all([
      Payment.find(filter)
        .populate('customerId', 'fullName primaryPhone')
        .populate('saleId', 'saleCode')
        .populate('installmentPlanId', 'planCode')
        .populate('collectedBy', 'name')
        .sort({ [query.sortBy || 'createdAt']: query.sortOrder === 'asc' ? 1 : -1 })
        .skip(skip)
        .limit(limit),
      Payment.countDocuments(filter),
    ]);

    return {
      payments: payments.map((p) => p.toSummary()),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  /**
   * Real-time financial dashboard KPIs computed via MongoDB aggregation (Zero mock data, zero double counting)
   */
  public static async getFinancialDashboard(): Promise<FinancialDashboardSummary> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const firstOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const next30Days = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const activePlanIds = await InstallmentPlan.find({
      planStatus: { $in: ['ACTIVE', 'OVERDUE'] },
    })
      .select('_id')
      .lean();
    const activeIds = activePlanIds.map((p) => p._id);

    const [paymentAgg, reversedAgg, planAgg, overdueAgg, upcomingAgg, salesAgg, recentPayments] =
      await Promise.all([
        Payment.aggregate([
          { $match: { paymentStatus: 'COMPLETED' } },
          {
            $group: {
              _id: null,
              totalCollections: { $sum: '$paymentAmount' },
              cashTotal: {
                $sum: { $cond: [{ $eq: ['$paymentMethod', 'CASH'] }, '$paymentAmount', 0] },
              },
              upiTotal: {
                $sum: { $cond: [{ $eq: ['$paymentMethod', 'UPI'] }, '$paymentAmount', 0] },
              },
              bankTotal: {
                $sum: {
                  $cond: [{ $eq: ['$paymentMethod', 'BANK_TRANSFER'] }, '$paymentAmount', 0],
                },
              },
              chequeTotal: {
                $sum: { $cond: [{ $eq: ['$paymentMethod', 'CHEQUE'] }, '$paymentAmount', 0] },
              },
              downPaymentTotal: {
                $sum: {
                  $cond: [{ $eq: ['$paymentPurpose', 'DOWN_PAYMENT'] }, '$paymentAmount', 0],
                },
              },
              installmentTotal: {
                $sum: { $cond: [{ $eq: ['$paymentPurpose', 'INSTALLMENT'] }, '$paymentAmount', 0] },
              },
              partialTotal: {
                $sum: {
                  $cond: [{ $eq: ['$paymentPurpose', 'PARTIAL_PAYMENT'] }, '$paymentAmount', 0],
                },
              },
              settlementTotal: {
                $sum: {
                  $cond: [{ $eq: ['$paymentPurpose', 'FULL_SETTLEMENT'] }, '$paymentAmount', 0],
                },
              },
              otherTotal: {
                $sum: { $cond: [{ $eq: ['$paymentPurpose', 'OTHER'] }, '$paymentAmount', 0] },
              },
              todayTotal: {
                $sum: { $cond: [{ $gte: ['$paymentDate', today] }, '$paymentAmount', 0] },
              },
              monthTotal: {
                $sum: { $cond: [{ $gte: ['$paymentDate', firstOfMonth] }, '$paymentAmount', 0] },
              },
            },
          },
        ]),

        Payment.aggregate([
          { $match: { paymentStatus: 'REVERSED' } },
          {
            $group: {
              _id: null,
              totalReversed: { $sum: '$paymentAmount' },
              count: { $sum: 1 },
            },
          },
        ]),

        InstallmentPlan.aggregate([
          {
            $group: {
              _id: '$planStatus',
              count: { $sum: 1 },
              totalPrincipal: { $sum: '$principalAmount' },
              totalOutstanding: { $sum: '$outstandingAmount' },
            },
          },
        ]),

        activeIds.length > 0
          ? Installment.aggregate([
              {
                $match: {
                  installmentPlanId: { $in: activeIds },
                  dueDate: { $lt: new Date() },
                  remainingAmount: { $gt: 0 },
                  installmentStatus: { $nin: ['PAID', 'WAIVED'] },
                },
              },
              {
                $group: {
                  _id: null,
                  totalOverdue: { $sum: '$remainingAmount' },
                },
              },
            ])
          : Promise.resolve([]),

        activeIds.length > 0
          ? Installment.aggregate([
              {
                $match: {
                  installmentPlanId: { $in: activeIds },
                  dueDate: { $gte: today, $lte: next30Days },
                  remainingAmount: { $gt: 0 },
                  installmentStatus: { $nin: ['PAID', 'WAIVED'] },
                },
              },
              {
                $group: {
                  _id: null,
                  upcomingCount: { $sum: 1 },
                  upcomingAmount: { $sum: '$remainingAmount' },
                },
              },
            ])
          : Promise.resolve([]),

        Sale.aggregate([
          { $match: { saleStatus: { $ne: 'CANCELLED' } } },
          {
            $group: {
              _id: null,
              totalWaived: { $sum: { $ifNull: ['$waivedAmount', 0] } },
              totalConfirmedBalance: {
                $sum: {
                  $cond: [{ $eq: ['$saleStatus', 'CONFIRMED'] }, '$balanceAmount', 0],
                },
              },
            },
          },
        ]),

        Payment.find({ paymentStatus: 'COMPLETED' })
          .populate('customerId', 'fullName primaryPhone')
          .populate('saleId', 'saleCode')
          .sort({ paymentDate: -1 })
          .limit(5),
      ]);

    const pSummary = paymentAgg[0] || {};
    const revSummary = reversedAgg[0] || {};
    const oSummary = overdueAgg[0] || {};
    const upSummary = upcomingAgg[0] || {};
    const sSummary = salesAgg[0] || {};

    let totalFinanced = 0;
    let totalPlanOutstanding = 0;
    let activePlans = 0;
    let completedPlans = 0;
    let overduePlans = 0;
    let draftPlans = 0;
    let cancelledPlans = 0;

    for (const p of planAgg) {
      if (p._id === 'DRAFT') {
        draftPlans += p.count || 0;
        continue;
      }
      if (p._id === 'CANCELLED') {
        cancelledPlans += p.count || 0;
        continue;
      }
      totalFinanced += p.totalPrincipal || 0;
      if (p._id === 'ACTIVE' || p._id === 'OVERDUE') {
        totalPlanOutstanding += p.totalOutstanding || 0;
      }
      if (p._id === 'ACTIVE') activePlans += p.count || 0;
      if (p._id === 'COMPLETED') completedPlans += p.count || 0;
      if (p._id === 'OVERDUE') overduePlans += p.count || 0;
    }

    // Compute exact remaining principal vs remaining interest strictly from unpaid installments of ACTIVE/OVERDUE plans
    let outstandingPrincipal = 0;
    let outstandingInterest = 0;

    if (activeIds.length > 0) {
      const unpaidInstallments = await Installment.find({
        installmentPlanId: { $in: activeIds },
        remainingAmount: { $gt: 0 },
        installmentStatus: { $nin: ['PAID', 'WAIVED'] },
      })
        .select('principalDue interestDue amountPaid remainingAmount')
        .lean();

      for (const ins of unpaidInstallments) {
        const principalPaid = Math.min(ins.principalDue || 0, ins.amountPaid || 0);
        const remPrincipal = Math.min(
          ins.remainingAmount || 0,
          Math.max(0, round2((ins.principalDue || 0) - principalPaid)),
        );
        const remInterest = Math.max(0, round2((ins.remainingAmount || 0) - remPrincipal));
        outstandingPrincipal = round2(outstandingPrincipal + remPrincipal);
        outstandingInterest = round2(outstandingInterest + remInterest);
      }
    }

    const totalEmiPayableOutstanding = round2(totalPlanOutstanding);

    return {
      totalFinancedAmount: round2(totalFinanced),
      totalDownPaymentsCollected: round2(pSummary.downPaymentTotal || 0),
      totalInstallmentCollections: round2(pSummary.installmentTotal || 0),
      totalOutstandingPrincipal: round2(outstandingPrincipal),
      totalOutstandingInterest: round2(outstandingInterest),
      totalEmiPayableOutstanding,
      totalCashCollected: round2(pSummary.totalCollections || 0),
      totalWaivedAmount: round2(sSummary.totalWaived || 0),
      totalReversedAmount: round2(revSummary.totalReversed || 0),
      totalReversedPaymentsCount: revSummary.count || 0,
      totalSalesOutstanding: round2(sSummary.totalConfirmedBalance || 0),
      upcomingInstallmentsCount: upSummary.upcomingCount || 0,
      upcomingInstallmentsAmount: round2(upSummary.upcomingAmount || 0),
      totalCollectionsToday: round2(pSummary.todayTotal || 0),
      totalCollectionsThisMonth: round2(pSummary.monthTotal || 0),
      overdueInstallmentAmount: round2(oSummary.totalOverdue || 0),
      activeFinancingPlansCount: activePlans,
      completedFinancingPlansCount: completedPlans,
      overdueFinancingPlansCount: overduePlans,
      draftFinancingPlansCount: draftPlans,
      cancelledFinancingPlansCount: cancelledPlans,
      collectionsByMethod: {
        cash: round2(pSummary.cashTotal || 0),
        upi: round2(pSummary.upiTotal || 0),
        bankTransfer: round2(pSummary.bankTotal || 0),
        cheque: round2(pSummary.chequeTotal || 0),
      },
      collectionsByPurpose: {
        downPayment: round2(pSummary.downPaymentTotal || 0),
        installment: round2(pSummary.installmentTotal || 0),
        partialPayment: round2(pSummary.partialTotal || 0),
        fullSettlement: round2(pSummary.settlementTotal || 0),
        other: round2(pSummary.otherTotal || 0),
      },
      recentPayments: recentPayments.map((p) => p.toSummary()),
    };
  }

  /**
   * Daily collections report over a date range
   */
  public static async getDailyCollectionsReport(
    fromDate?: string,
    toDate?: string,
  ): Promise<DailyCollectionReportItem[]> {
    const start = fromDate ? new Date(fromDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const end = toDate ? parseInclusiveEndDate(toDate) : new Date();

    const agg = await Payment.aggregate([
      {
        $match: {
          paymentStatus: 'COMPLETED',
          paymentDate: { $gte: start, $lte: end },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$paymentDate' } },
          totalAmount: { $sum: '$paymentAmount' },
          cashAmount: {
            $sum: { $cond: [{ $eq: ['$paymentMethod', 'CASH'] }, '$paymentAmount', 0] },
          },
          upiAmount: { $sum: { $cond: [{ $eq: ['$paymentMethod', 'UPI'] }, '$paymentAmount', 0] } },
          bankAmount: {
            $sum: { $cond: [{ $eq: ['$paymentMethod', 'BANK_TRANSFER'] }, '$paymentAmount', 0] },
          },
          chequeAmount: {
            $sum: { $cond: [{ $eq: ['$paymentMethod', 'CHEQUE'] }, '$paymentAmount', 0] },
          },
          paymentCount: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    return agg.map((item) => ({
      date: item._id,
      totalAmount: round2(item.totalAmount),
      cashAmount: round2(item.cashAmount),
      upiAmount: round2(item.upiAmount),
      bankAmount: round2(item.bankAmount),
      chequeAmount: round2(item.chequeAmount),
      paymentCount: item.paymentCount,
    }));
  }

  /**
   * Overdue installments report
   */
  public static async getOverdueReport(limit = 500): Promise<OverdueInstallmentReportItem[]> {
    const safeLimit = Math.min(Math.max(Number(limit) || 500, 1), 2000);
    const activePlanIds = await InstallmentPlan.find({
      planStatus: { $in: ['ACTIVE', 'OVERDUE'] },
    })
      .select('_id')
      .lean();
    if (activePlanIds.length === 0) return [];

    const overdueInstallments = await Installment.find({
      installmentPlanId: { $in: activePlanIds.map((p) => p._id) },
      dueDate: { $lt: new Date() },
      remainingAmount: { $gt: 0 },
      installmentStatus: { $nin: ['PAID', 'WAIVED'] },
    })
      .populate('customerId', 'fullName primaryPhone')
      .populate('installmentPlanId', 'planCode')
      .populate('saleId', 'saleCode')
      .sort({ dueDate: 1 })
      .limit(safeLimit);

    const now = new Date().getTime();

    return overdueInstallments.map((ins) => {
      const customer = ins.customerId as unknown as {
        _id?: mongoose.Types.ObjectId;
        fullName?: string;
        primaryPhone?: string;
      };
      const plan = ins.installmentPlanId as unknown as {
        _id?: mongoose.Types.ObjectId;
        planCode?: string;
      };
      const sale = ins.saleId as unknown as { _id?: mongoose.Types.ObjectId; saleCode?: string };
      const daysOverdue = Math.max(
        0,
        Math.floor((now - ins.dueDate.getTime()) / (1000 * 60 * 60 * 24)),
      );

      return {
        installmentId: ins._id.toString(),
        installmentNumber: ins.installmentNumber,
        planId: (plan?._id || ins.installmentPlanId).toString(),
        planCode: plan?.planCode || '',
        saleId: (sale?._id || ins.saleId).toString(),
        saleCode: sale?.saleCode || '',
        customerId: (customer?._id || ins.customerId).toString(),
        customerName: customer?.fullName || 'Customer',
        customerPhone: customer?.primaryPhone || '',
        dueDate: ins.dueDate.toISOString(),
        totalDue: ins.totalDue,
        amountPaid: ins.amountPaid,
        remainingAmount: ins.remainingAmount,
        daysOverdue,
      };
    });
  }

  /**
   * Idempotent migration / reconciliation of legacy sales initial payments
   */
  public static async reconcileLegacySales(
    systemUserId: string,
  ): Promise<{ reconciledCount: number }> {
    const salesToReconcile = await Sale.find({
      saleStatus: 'CONFIRMED',
      amountPaidAtSale: { $gt: 0 },
    });

    let count = 0;
    for (const sale of salesToReconcile) {
      const existingPayment = await Payment.findOne({
        saleId: sale._id,
        paymentStatus: 'COMPLETED',
      });

      if (!existingPayment) {
        const paymentCode = await this.generatePaymentCode();
        const receiptNumber = await this.generateReceiptNumber();

        const purpose =
          sale.balanceAmount === 0
            ? 'FULL_SETTLEMENT'
            : sale.downPaymentAmount > 0
              ? 'DOWN_PAYMENT'
              : 'PARTIAL_PAYMENT';

        await Payment.create({
          paymentCode,
          receiptNumber,
          saleId: sale._id,
          customerId: sale.customerId,
          paymentAmount: sale.amountPaidAtSale,
          paymentDate: sale.invoiceDate || sale.createdAt,
          paymentMethod:
            (sale.paymentMode as unknown as 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE') || 'CASH',
          transactionReference: sale.paymentReference,
          paymentStatus: 'COMPLETED',
          paymentPurpose: purpose,
          allocatedAmount: 0,
          unallocatedAmount: sale.amountPaidAtSale,
          notes: 'Idempotent opening balance reconciliation from confirmed sale invoice',
          collectedBy: new mongoose.Types.ObjectId(systemUserId),
        });
        count++;
      }
    }

    if (count > 0) {
      logger.info(`Reconciled ${count} legacy sales into financial payments ledger`);
    }

    return { reconciledCount: count };
  }
}
