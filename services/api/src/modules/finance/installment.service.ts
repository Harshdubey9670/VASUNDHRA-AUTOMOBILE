import mongoose from 'mongoose';
import { InstallmentPlan } from '../../models/installmentPlan.model.js';
import { Installment } from '../../models/installment.model.js';
import { Sale } from '../../models/sale.model.js';
import { Customer } from '../../models/customer.model.js';
import { FinancialAudit } from '../../models/financialAudit.model.js';
import { withTransaction } from '../../utils/transaction.js';
import { allocateNextSequenceCode } from '../../utils/sequenceGenerator.js';
import { BadRequestError, NotFoundError, ConflictError } from '../../utils/apiError.js';
import { logger } from '../../utils/logger.js';
import type {
  InterestMethod,
  InstallmentFrequency,
  InstallmentPlanSummary,
  InstallmentPlanDetail,
  InstallmentSummary,
} from '@autodesk/shared-types';
import type {
  FinancingPlanCreateInput,
  FinancingPlanRestructureInput,
  FinancingPlanQueryInput,
  InstallmentQueryInput,
} from '@autodesk/validation';

export function round2(num: number): number {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Calculates calendar progression date safely handling month lengths
 */
export function addPeriodsToDate(
  baseDate: Date,
  frequency: InstallmentFrequency,
  periodIndex: number,
): Date {
  const result = new Date(baseDate);
  if (frequency === 'WEEKLY') {
    result.setDate(result.getDate() + periodIndex * 7);
  } else if (frequency === 'BIWEEKLY') {
    result.setDate(result.getDate() + periodIndex * 14);
  } else if (frequency === 'MONTHLY') {
    const originalDay = baseDate.getDate();
    result.setMonth(result.getMonth() + periodIndex);
    // If target month has fewer days than original day (e.g. Jan 31 -> Feb 28), set to last day of that month
    if (result.getDate() !== originalDay) {
      result.setDate(0); // Sets to last day of previous month
    }
  }
  return result;
}

export class InstallmentService {
  /**
   * Generates a unique collision-resistant plan code PLAN-YYYYMMDD-XXXX in Asia/Kolkata IST.
   */
  public static async generatePlanCode(): Promise<string> {
    return allocateNextSequenceCode('PLAN');
  }

  /**
   * Calculate interest and total payable amount based on method
   */
  public static calculateFinancingTerms(
    principal: number,
    rateAnnualPercent: number,
    method: InterestMethod,
    count: number,
    frequency: InstallmentFrequency,
  ): {
    totalInterest: number;
    totalPayable: number;
    installmentAmounts: Array<{ principal: number; interest: number; total: number }>;
  } {
    const p = round2(principal);
    const r = rateAnnualPercent;
    let totalInterest = 0;
    const installmentAmounts: Array<{ principal: number; interest: number; total: number }> = [];

    if (method === 'REDUCING_BALANCE' && r > 0) {
      let periodsPerYear = 12;
      if (frequency === 'WEEKLY') periodsPerYear = 52;
      if (frequency === 'BIWEEKLY') periodsPerYear = 26;
      const ratePerPeriod = r / 100 / periodsPerYear;
      const emi = round2(
        (p * ratePerPeriod * Math.pow(1 + ratePerPeriod, count)) /
          (Math.pow(1 + ratePerPeriod, count) - 1),
      );

      let remainingBalance = p;
      let runningInterest = 0;

      for (let i = 1; i <= count; i++) {
        const interestPart = round2(remainingBalance * ratePerPeriod);
        if (i === count) {
          const lastPrincipal = round2(remainingBalance);
          installmentAmounts.push({
            principal: lastPrincipal,
            interest: interestPart,
            total: round2(lastPrincipal + interestPart),
          });
          runningInterest = round2(runningInterest + interestPart);
        } else {
          let principalPart = round2(emi - interestPart);
          if (principalPart < 0) principalPart = 0;
          if (principalPart > remainingBalance) principalPart = round2(remainingBalance);
          remainingBalance = round2(remainingBalance - principalPart);
          runningInterest = round2(runningInterest + interestPart);
          installmentAmounts.push({
            principal: principalPart,
            interest: interestPart,
            total: round2(principalPart + interestPart),
          });
        }
      }

      totalInterest = runningInterest;
      const totalPayable = round2(p + totalInterest);
      return { totalInterest, totalPayable, installmentAmounts };
    }

    if (method === 'ZERO_INTEREST' || r <= 0) {
      totalInterest = 0;
    } else if (method === 'FLAT_RATE') {
      let timeYears = count / 12;
      if (frequency === 'WEEKLY') timeYears = count / 52;
      if (frequency === 'BIWEEKLY') timeYears = count / 26;
      totalInterest = round2(p * (r / 100) * timeYears);
    }

    const totalPayable = round2(p + totalInterest);

    // Calculate installment schedule lines with final installment absorbing remainder
    const basePrincipal = round2(p / count);
    const baseInterest = round2(totalInterest / count);

    let runningPrincipal = 0;
    let runningInterest = 0;

    for (let i = 1; i <= count; i++) {
      if (i === count) {
        // Absorb rounding differences in last installment
        const lastPrincipal = round2(p - runningPrincipal);
        const lastInterest = round2(totalInterest - runningInterest);
        installmentAmounts.push({
          principal: lastPrincipal,
          interest: lastInterest,
          total: round2(lastPrincipal + lastInterest),
        });
      } else {
        installmentAmounts.push({
          principal: basePrincipal,
          interest: baseInterest,
          total: round2(basePrincipal + baseInterest),
        });
        runningPrincipal = round2(runningPrincipal + basePrincipal);
        runningInterest = round2(runningInterest + baseInterest);
      }
    }

    return { totalInterest, totalPayable, installmentAmounts };
  }

  /**
   * Create financing plan (in DRAFT status) for a sale
   */
  public static async createFinancingPlan(
    input: FinancingPlanCreateInput,
    userId: string,
  ): Promise<InstallmentPlanDetail> {
    const sale = await Sale.findById(input.saleId);
    if (!sale) {
      throw new NotFoundError('Sale not found');
    }

    if (sale.saleStatus !== 'CONFIRMED' && sale.saleStatus !== 'DRAFT') {
      throw new BadRequestError(
        `Cannot finance sale in '${sale.saleStatus}' status. Sale must be DRAFT or CONFIRMED.`,
      );
    }

    // Check if active plan already exists for this sale
    const existingPlan = await InstallmentPlan.findOne({
      saleId: sale._id,
      planStatus: { $in: ['DRAFT', 'ACTIVE', 'OVERDUE'] },
    });
    if (existingPlan) {
      throw new ConflictError(
        `An active or draft financing plan (${existingPlan.planCode}) already exists for this sale.`,
      );
    }

    // Verify down payment and principal reconciliation against prior cash/waivers on the sale
    const alreadyPaidOnSale = round2(sale.amountPaidAtSale || 0);
    const alreadyWaivedOnSale = round2(sale.waivedAmount || 0);
    const remainingSalePrincipal = Math.max(
      0,
      round2(sale.grandTotal - alreadyPaidOnSale - alreadyWaivedOnSale),
    );

    if (remainingSalePrincipal <= 0) {
      throw new BadRequestError('This sale has no remaining principal balance to finance.');
    }

    const downPayment = round2(input.downPaymentAmount || 0);
    if (downPayment > sale.grandTotal) {
      throw new BadRequestError(
        'Down payment covers or exceeds the sale grand total. Financed principal must be positive.',
      );
    }

    if (alreadyPaidOnSale > 0 && downPayment < alreadyPaidOnSale) {
      throw new BadRequestError(
        `Down payment amount (₹${downPayment}) cannot be less than cash already paid on this sale (₹${alreadyPaidOnSale}).`,
      );
    }

    const principal = round2(sale.grandTotal - downPayment - alreadyWaivedOnSale);

    if (principal <= 0) {
      throw new BadRequestError(
        'Down payment covers or exceeds the sale grand total. Financed principal must be positive.',
      );
    }

    const { totalInterest, totalPayable } = this.calculateFinancingTerms(
      principal,
      input.interestRateAnnualPercent,
      input.interestMethod,
      input.installmentCount,
      input.installmentFrequency,
    );

    const firstDueDate = new Date(input.firstDueDate);
    const lastDueDate = addPeriodsToDate(
      firstDueDate,
      input.installmentFrequency,
      input.installmentCount - 1,
    );
    const planCode = await this.generatePlanCode();

    const plan = await InstallmentPlan.create({
      planCode,
      saleId: sale._id,
      customerId: sale.customerId,
      principalAmount: principal,
      interestRateAnnualPercent: input.interestRateAnnualPercent,
      interestMethod: input.interestMethod,
      totalInterestAmount: totalInterest,
      totalPayableAmount: totalPayable,
      downPaymentAmount: downPayment,
      installmentCount: input.installmentCount,
      installmentFrequency: input.installmentFrequency,
      firstDueDate,
      lastDueDate,
      amountCollected: 0,
      outstandingAmount: totalPayable,
      planStatus: 'DRAFT',
      notes: input.notes,
      createdBy: new mongoose.Types.ObjectId(userId),
      updatedBy: new mongoose.Types.ObjectId(userId),
    });

    await FinancialAudit.create({
      action: 'FINANCING_PLAN_CREATE',
      entityType: 'INSTALLMENT_PLAN',
      entityId: plan._id.toString(),
      saleId: sale._id,
      customerId: sale.customerId,
      newValues: {
        planCode: plan.planCode,
        principalAmount: plan.principalAmount,
        totalPayableAmount: plan.totalPayableAmount,
        installmentCount: plan.installmentCount,
      },
      performedBy: new mongoose.Types.ObjectId(userId),
      timestamp: new Date(),
    });

    return this.getPlanById(plan._id.toString());
  }

  /**
   * Activate financing plan: generates installment schedules and sets planStatus to ACTIVE
   */
  public static async activateFinancingPlan(
    planId: string,
    userId: string,
  ): Promise<InstallmentPlanDetail> {
    return withTransaction(async (session) => {
      const plan = await InstallmentPlan.findById(planId).session(session || null);
      if (!plan) {
        throw new NotFoundError('Financing plan not found');
      }

      if (plan.planStatus !== 'DRAFT') {
        throw new BadRequestError(`Plan is in '${plan.planStatus}' status and cannot be activated`);
      }

      const sale = await Sale.findById(plan.saleId).session(session || null);
      if (!sale) {
        throw new NotFoundError('Linked sale not found');
      }

      // Generate installment schedule
      const { installmentAmounts } = this.calculateFinancingTerms(
        plan.principalAmount,
        plan.interestRateAnnualPercent,
        plan.interestMethod,
        plan.installmentCount,
        plan.installmentFrequency,
      );

      const installmentsToInsert = [];
      for (let i = 0; i < plan.installmentCount; i++) {
        const dueDate = addPeriodsToDate(plan.firstDueDate, plan.installmentFrequency, i);
        const line = installmentAmounts[i];
        if (!line) continue;
        const { principal, interest, total } = line;

        installmentsToInsert.push({
          installmentPlanId: plan._id,
          saleId: plan.saleId,
          customerId: plan.customerId,
          installmentNumber: i + 1,
          dueDate,
          principalDue: principal,
          interestDue: interest,
          totalDue: total,
          amountPaid: 0,
          remainingAmount: total,
          installmentStatus: 'UPCOMING',
        });
      }

      await Installment.insertMany(installmentsToInsert, { session: session || undefined });

      plan.planStatus = 'ACTIVE';
      plan.updatedBy = new mongoose.Types.ObjectId(userId);
      await plan.save({ session: session || undefined });

      // Synchronize Sale total payable liability to include financed interest
      sale.financedInterestAmount = round2(
        (sale.financedInterestAmount || 0) + plan.totalInterestAmount,
      );
      const totalSaleLiability = round2(sale.grandTotal + sale.financedInterestAmount);
      sale.balanceAmount = Math.max(
        0,
        round2(totalSaleLiability - sale.amountPaidAtSale - (sale.waivedAmount || 0)),
      );
      if (sale.balanceAmount === 0) {
        sale.paymentStatus = 'PAID';
      } else if (sale.amountPaidAtSale > 0 || (sale.waivedAmount || 0) > 0) {
        sale.paymentStatus = 'PARTIALLY_PAID';
      } else {
        sale.paymentStatus = 'UNPAID';
      }
      await sale.save({ session: session || undefined });

      await FinancialAudit.create(
        [
          {
            action: 'FINANCING_PLAN_ACTIVATE',
            entityType: 'INSTALLMENT_PLAN',
            entityId: plan._id.toString(),
            saleId: plan.saleId,
            customerId: plan.customerId,
            newValues: {
              planStatus: 'ACTIVE',
              installmentsGenerated: plan.installmentCount,
            },
            performedBy: new mongoose.Types.ObjectId(userId),
            timestamp: new Date(),
          },
        ],
        { session: session || undefined },
      );

      logger.info(
        `Activated financing plan ${plan.planCode} with ${plan.installmentCount} installments`,
      );
      return this.getPlanById(plan._id.toString());
    });
  }

  /**
   * Restructure active financing plan: archives unpaid installments and generates new schedule
   */
  public static async restructurePlan(
    planId: string,
    input: FinancingPlanRestructureInput,
    userId: string,
  ): Promise<InstallmentPlanDetail> {
    return withTransaction(async (session) => {
      const plan = await InstallmentPlan.findById(planId).session(session || null);
      if (!plan) {
        throw new NotFoundError('Financing plan not found');
      }

      if (plan.planStatus !== 'ACTIVE' && plan.planStatus !== 'OVERDUE') {
        throw new BadRequestError(
          `Cannot restructure plan in '${plan.planStatus}' status. Must be ACTIVE or OVERDUE.`,
        );
      }

      const previousTerms = {
        principalAmount: plan.principalAmount,
        interestRateAnnualPercent: plan.interestRateAnnualPercent,
        interestMethod: plan.interestMethod,
        installmentCount: plan.installmentCount,
        installmentFrequency: plan.installmentFrequency,
        outstandingAmount: plan.outstandingAmount,
      };

      const newCount = input.newInstallmentCount || plan.installmentCount;
      const newRate =
        input.newInterestRateAnnualPercent !== undefined
          ? input.newInterestRateAnnualPercent
          : plan.interestRateAnnualPercent;
      const newMethod = input.newInterestMethod || plan.interestMethod;
      const newFrequency = input.newInstallmentFrequency || plan.installmentFrequency;
      const newFirstDate = input.newFirstDueDate ? new Date(input.newFirstDueDate) : new Date();

      // Delete only installments with zero amountPaid; retain PAID, WAIVED, and PARTIALLY_PAID history
      await Installment.deleteMany(
        {
          installmentPlanId: plan._id,
          amountPaid: 0,
        },
        { session: session || undefined },
      );

      // Account accurately for retained installments so partial balances are NEVER double-counted
      const retainedInstallments = await Installment.find({
        installmentPlanId: plan._id,
      })
        .sort({ installmentNumber: 1 })
        .session(session || null);

      const retainedUnpaid = round2(
        retainedInstallments.reduce((sum, ins) => sum + (ins.remainingAmount || 0), 0),
      );
      const principalToReamortize = round2(plan.outstandingAmount - retainedUnpaid);

      if (principalToReamortize <= 0) {
        throw new BadRequestError(
          'Remaining outstanding balance is already covered by existing partially paid installments.',
        );
      }

      const { totalInterest, totalPayable, installmentAmounts } = this.calculateFinancingTerms(
        principalToReamortize,
        newRate,
        newMethod,
        newCount,
        newFrequency,
      );

      const retainedCount = retainedInstallments.length;

      const newInstallments = [];
      for (let i = 0; i < newCount; i++) {
        const dueDate = addPeriodsToDate(newFirstDate, newFrequency, i);
        const line = installmentAmounts[i];
        if (!line) continue;
        const { principal, interest, total } = line;
        newInstallments.push({
          installmentPlanId: plan._id,
          saleId: plan.saleId,
          customerId: plan.customerId,
          installmentNumber: retainedCount + i + 1,
          dueDate,
          principalDue: principal,
          interestDue: interest,
          totalDue: total,
          amountPaid: 0,
          remainingAmount: total,
          installmentStatus: 'UPCOMING',
        });
      }

      await Installment.insertMany(newInstallments, { session: session || undefined });

      const updatedOutstanding = round2(retainedUnpaid + totalPayable);
      const newTerms = {
        principalAmount: principalToReamortize,
        retainedUnpaidAmount: retainedUnpaid,
        interestRateAnnualPercent: newRate,
        interestMethod: newMethod,
        installmentCount: newCount,
        installmentFrequency: newFrequency,
        outstandingAmount: updatedOutstanding,
      };

      plan.interestRateAnnualPercent = newRate;
      plan.interestMethod = newMethod;
      plan.installmentCount = retainedCount + newCount;
      plan.installmentFrequency = newFrequency;
      plan.totalPayableAmount = round2(plan.amountCollected + updatedOutstanding);
      plan.totalInterestAmount = round2(plan.totalInterestAmount + totalInterest);
      plan.outstandingAmount = updatedOutstanding;
      plan.planStatus = 'ACTIVE';
      plan.updatedBy = new mongoose.Types.ObjectId(userId);
      plan.restructureHistory.push({
        restructuredAt: new Date(),
        restructuredBy: new mongoose.Types.ObjectId(userId),
        reason: input.restructureReason,
        previousTerms,
        newTerms,
      });

      await plan.save({ session: session || undefined });

      // Reconcile parent Sale financed interest and remaining liability after restructuring
      const sale = await Sale.findById(plan.saleId).session(session || null);
      if (sale) {
        sale.financedInterestAmount = round2((sale.financedInterestAmount || 0) + totalInterest);
        const totalSaleLiability = round2(sale.grandTotal + sale.financedInterestAmount);
        sale.balanceAmount = Math.max(
          0,
          round2(totalSaleLiability - sale.amountPaidAtSale - (sale.waivedAmount || 0)),
        );
        if (sale.balanceAmount === 0) {
          sale.paymentStatus = 'PAID';
        } else if (sale.amountPaidAtSale > 0 || (sale.waivedAmount || 0) > 0) {
          sale.paymentStatus = 'PARTIALLY_PAID';
        } else {
          sale.paymentStatus = 'UNPAID';
        }
        await sale.save({ session: session || undefined });
      }

      await FinancialAudit.create(
        [
          {
            action: 'FINANCING_PLAN_RESTRUCTURE',
            entityType: 'INSTALLMENT_PLAN',
            entityId: plan._id.toString(),
            saleId: plan.saleId,
            customerId: plan.customerId,
            previousValues: previousTerms,
            newValues: newTerms,
            reason: input.restructureReason,
            performedBy: new mongoose.Types.ObjectId(userId),
            timestamp: new Date(),
          },
        ],
        { session: session || undefined },
      );

      return this.getPlanById(plan._id.toString());
    });
  }

  /**
   * Waive an individual installment (Admin only)
   */
  public static async waiveInstallment(
    installmentId: string,
    waiverReason: string,
    userId: string,
  ): Promise<InstallmentSummary> {
    return withTransaction(async (session) => {
      const installment = await Installment.findById(installmentId).session(session || null);
      if (!installment) {
        throw new NotFoundError('Installment not found');
      }

      if (installment.installmentStatus === 'PAID' || installment.installmentStatus === 'WAIVED') {
        throw new BadRequestError(
          `Cannot waive an installment that is already '${installment.installmentStatus}'`,
        );
      }

      const previousStatus = installment.installmentStatus;
      const waivedAmount = round2(installment.remainingAmount);
      if (waivedAmount <= 0) {
        throw new BadRequestError('Installment has no remaining balance to waive');
      }

      installment.installmentStatus = 'WAIVED';
      installment.remainingAmount = 0;
      installment.waiverReason = waiverReason;
      installment.waivedBy = new mongoose.Types.ObjectId(userId);
      installment.waivedAt = new Date();
      await installment.save({ session: session || undefined });

      // Deduct waived amount from plan outstanding balance
      const plan = await InstallmentPlan.findById(installment.installmentPlanId).session(
        session || null,
      );
      const prevPlanOutstanding = plan ? plan.outstandingAmount : 0;
      const prevPlanStatus = plan ? plan.planStatus : undefined;
      if (plan) {
        plan.outstandingAmount = Math.max(0, round2(plan.outstandingAmount - waivedAmount));
        if (plan.outstandingAmount === 0) {
          plan.planStatus = 'COMPLETED';
        } else if (plan.planStatus === 'OVERDUE') {
          const remainingOverdue = await Installment.countDocuments({
            installmentPlanId: plan._id,
            installmentStatus: 'OVERDUE',
            remainingAmount: { $gt: 0 },
          }).session(session || null);
          if (remainingOverdue === 0) {
            plan.planStatus = 'ACTIVE';
          }
        }
        await plan.save({ session: session || undefined });
      }

      // Reconcile parent Sale without inflating cash amountPaidAtSale
      const sale = await Sale.findById(installment.saleId).session(session || null);
      let prevSaleBalance: number | undefined;
      let nextSaleBalance: number | undefined;
      let prevSalePaymentStatus: string | undefined;
      let nextSalePaymentStatus: string | undefined;
      let waivedCredit = 0;

      if (sale) {
        prevSaleBalance = sale.balanceAmount;
        prevSalePaymentStatus = sale.paymentStatus;
        const totalSaleLiability = round2(sale.grandTotal + (sale.financedInterestAmount || 0));
        waivedCredit = Math.min(prevSaleBalance, waivedAmount);
        if (plan && plan.planStatus === 'COMPLETED') {
          waivedCredit = Math.max(
            0,
            round2(totalSaleLiability - sale.amountPaidAtSale - (sale.waivedAmount || 0)),
          );
        }
        sale.waivedAmount = round2((sale.waivedAmount || 0) + waivedCredit);
        sale.balanceAmount = Math.max(
          0,
          round2(totalSaleLiability - sale.amountPaidAtSale - sale.waivedAmount),
        );
        if (sale.balanceAmount === 0) {
          sale.paymentStatus = 'PAID';
        } else if (sale.amountPaidAtSale > 0 || sale.waivedAmount > 0) {
          sale.paymentStatus = 'PARTIALLY_PAID';
        }
        nextSaleBalance = sale.balanceAmount;
        nextSalePaymentStatus = sale.paymentStatus;
        await sale.save({ session: session || undefined });
      }

      await FinancialAudit.create(
        [
          {
            action: 'INSTALLMENT_WAIVE',
            entityType: 'INSTALLMENT',
            entityId: installment._id.toString(),
            saleId: installment.saleId,
            customerId: installment.customerId,
            previousValues: {
              remainingAmount: waivedAmount,
              status: previousStatus,
              planOutstandingAmount: prevPlanOutstanding,
              planStatus: prevPlanStatus,
              ...(prevSaleBalance !== undefined ? { saleBalanceAmount: prevSaleBalance } : {}),
              ...(prevSalePaymentStatus ? { salePaymentStatus: prevSalePaymentStatus } : {}),
            },
            newValues: {
              remainingAmount: 0,
              status: 'WAIVED',
              waivedPrincipalCredit: waivedCredit,
              ...(plan
                ? { planOutstandingAmount: plan.outstandingAmount, planStatus: plan.planStatus }
                : {}),
              ...(nextSaleBalance !== undefined ? { saleBalanceAmount: nextSaleBalance } : {}),
              ...(nextSalePaymentStatus ? { salePaymentStatus: nextSalePaymentStatus } : {}),
            },
            reason: waiverReason,
            performedBy: new mongoose.Types.ObjectId(userId),
            timestamp: new Date(),
          },
        ],
        { session: session || undefined },
      );

      return installment.toSummary();
    });
  }

  /**
   * Get single financing plan details
   */
  public static async getPlanById(id: string): Promise<InstallmentPlanDetail> {
    const plan = await InstallmentPlan.findById(id)
      .populate('customerId', 'fullName primaryPhone customerCode')
      .populate('saleId', 'saleCode invoiceNumber grandTotal amountPaidAtSale balanceAmount')
      .populate('createdBy', 'name')
      .populate('updatedBy', 'name');

    if (!plan) {
      throw new NotFoundError('Financing plan not found');
    }

    const sale = plan.saleId as unknown as {
      _id: mongoose.Types.ObjectId;
      saleCode: string;
      invoiceNumber?: string;
      grandTotal: number;
      amountPaidAtSale: number;
      balanceAmount: number;
      vehicleSnapshot?: { modelName?: string; chassisNumber?: string };
    };

    const installments = await Installment.find({ installmentPlanId: plan._id })
      .sort({ installmentNumber: 1 })
      .lean();

    const customer = plan.customerId as unknown as {
      fullName?: string;
      primaryPhone?: string;
      customerCode?: string;
    };

    const createdBy = plan.createdBy as unknown as { name?: string };
    const updatedBy = plan.updatedBy as unknown as { name?: string };

    return plan.toDetail({
      customerName: customer?.fullName,
      customerPhone: customer?.primaryPhone,
      saleCode: sale?.saleCode,
      createdByName: createdBy?.name,
      updatedByName: updatedBy?.name,
      saleDetails: {
        saleCode: sale?.saleCode || '',
        invoiceNumber: sale?.invoiceNumber,
        grandTotal: sale?.grandTotal || 0,
        amountPaidAtSale: sale?.amountPaidAtSale || 0,
        balanceAmount: sale?.balanceAmount || 0,
        vehicleModelName: sale?.vehicleSnapshot?.modelName || 'Rickshaw Unit',
        chassisNumber: sale?.vehicleSnapshot?.chassisNumber || '',
      },
      installments: installments.map((ins) => ({
        id: ins._id.toString(),
        installmentPlanId: ins.installmentPlanId.toString(),
        saleId: ins.saleId.toString(),
        customerId: ins.customerId.toString(),
        installmentNumber: ins.installmentNumber,
        dueDate: ins.dueDate.toISOString(),
        principalDue: ins.principalDue,
        interestDue: ins.interestDue,
        totalDue: ins.totalDue,
        amountPaid: ins.amountPaid,
        remainingAmount: ins.remainingAmount,
        installmentStatus: ins.installmentStatus,
        paidAt: ins.paidAt ? ins.paidAt.toISOString() : undefined,
        waiverReason: ins.waiverReason,
        createdAt: ins.createdAt.toISOString(),
        updatedAt: ins.updatedAt.toISOString(),
      })),
    });
  }

  /**
   * List financing plans with search and pagination
   */
  public static async getPlans(query: FinancingPlanQueryInput): Promise<{
    plans: InstallmentPlanSummary[];
    meta: { total: number; page: number; limit: number; totalPages: number };
  }> {
    const filter: Record<string, unknown> = {};

    if (query.customerId) filter.customerId = new mongoose.Types.ObjectId(query.customerId);
    if (query.saleId) filter.saleId = new mongoose.Types.ObjectId(query.saleId);
    if (query.planStatus) filter.planStatus = query.planStatus;
    if (query.installmentFrequency) filter.installmentFrequency = query.installmentFrequency;

    if (query.search) {
      const searchRegex = new RegExp(query.search.trim(), 'i');
      const matchingCustomers = await Customer.find({
        $or: [{ fullName: searchRegex }, { primaryPhone: searchRegex }],
      }).select('_id');
      const customerIds = matchingCustomers.map((c) => c._id);

      filter.$or = [{ planCode: searchRegex }, { customerId: { $in: customerIds } }];
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [plans, total] = await Promise.all([
      InstallmentPlan.find(filter)
        .populate('customerId', 'fullName primaryPhone')
        .populate('saleId', 'saleCode')
        .sort({ [query.sortBy || 'createdAt']: query.sortOrder === 'asc' ? 1 : -1 })
        .skip(skip)
        .limit(limit),
      InstallmentPlan.countDocuments(filter),
    ]);

    return {
      plans: plans.map((p) => p.toSummary()),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  /**
   * List installments with filters
   */
  public static async getInstallments(query: InstallmentQueryInput): Promise<{
    installments: InstallmentSummary[];
    meta: { total: number; page: number; limit: number; totalPages: number };
  }> {
    const filter: Record<string, unknown> = {};

    if (query.installmentPlanId)
      filter.installmentPlanId = new mongoose.Types.ObjectId(query.installmentPlanId);
    if (query.saleId) filter.saleId = new mongoose.Types.ObjectId(query.saleId);
    if (query.customerId) filter.customerId = new mongoose.Types.ObjectId(query.customerId);
    if (query.installmentStatus) filter.installmentStatus = query.installmentStatus;

    if (query.overdueOnly) {
      filter.dueDate = { $lt: new Date() };
      filter.remainingAmount = { $gt: 0 };
      filter.installmentStatus = { $nin: ['PAID', 'WAIVED'] };
    }

    if (query.fromDate || query.toDate) {
      filter.dueDate = filter.dueDate || {};
      if (query.fromDate)
        (filter.dueDate as Record<string, unknown>).$gte = new Date(query.fromDate);
      if (query.toDate) (filter.dueDate as Record<string, unknown>).$lte = new Date(query.toDate);
    }

    const page = query.page || 1;
    const limit = query.limit || 50;
    const skip = (page - 1) * limit;

    const [installments, total] = await Promise.all([
      Installment.find(filter).sort({ dueDate: 1, installmentNumber: 1 }).skip(skip).limit(limit),
      Installment.countDocuments(filter),
    ]);

    return {
      installments: installments.map((ins) => ins.toSummary()),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }
}
