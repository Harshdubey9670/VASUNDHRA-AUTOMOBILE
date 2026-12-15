import { Installment } from '../../models/installment.model.js';
import { InstallmentPlan } from '../../models/installmentPlan.model.js';
import { AuditService } from '../../services/audit.service.js';
import { getIstDayBounds, getIstDatePart } from '../../utils/sequenceGenerator.js';
import { withTransaction } from '../../utils/transaction.js';
import { logger } from '../../utils/logger.js';

export class InstallmentSchedulerService {
  /**
   * Idempotent daily job: finds due and overdue installments strictly using Asia/Kolkata (IST)
   * business date boundaries regardless of server host OS TZ, and transitions eligible rows
   * without touching PAID or WAIVED installments or financial balances.
   */
  public static async checkAndMarkOverdueInstallments(referenceDate: Date = new Date()): Promise<{
    dueInstallmentsCount: number;
    overdueInstallmentsCount: number;
    updatedPlansCount: number;
    businessDateIst: string;
  }> {
    const { startOfDay, endOfDay } = getIstDayBounds(referenceDate);
    const businessDateIst = getIstDatePart(referenceDate);

    const outcome = await withTransaction(async (session) => {
      // 1. Mark UPCOMING as DUE if dueDate falls on today's Asia/Kolkata business day
      const dueResult = await Installment.updateMany(
        {
          dueDate: { $gte: startOfDay, $lte: endOfDay },
          remainingAmount: { $gt: 0 },
          installmentStatus: 'UPCOMING',
        },
        {
          $set: { installmentStatus: 'DUE' },
        },
        { session: session || undefined },
      );

      // 2. Mark strictly past-due unpaid installments as OVERDUE (never modifies PAID or WAIVED)
      const overdueResult = await Installment.updateMany(
        {
          dueDate: { $lt: startOfDay },
          remainingAmount: { $gt: 0 },
          installmentStatus: { $in: ['UPCOMING', 'DUE', 'PARTIALLY_PAID'] },
        },
        {
          $set: { installmentStatus: 'OVERDUE' },
        },
        { session: session || undefined },
      );

      const dueCount = dueResult.modifiedCount || 0;
      const overdueCount = overdueResult.modifiedCount || 0;

      // 3. Update parent InstallmentPlan status to OVERDUE for ACTIVE plans with overdue installments
      const overduePlans = await Installment.distinct('installmentPlanId', {
        installmentStatus: 'OVERDUE',
        remainingAmount: { $gt: 0 },
      }).session(session || null);

      let updatedPlansCount = 0;
      if (overduePlans.length > 0) {
        const planResult = await InstallmentPlan.updateMany(
          {
            _id: { $in: overduePlans },
            planStatus: 'ACTIVE',
          },
          {
            $set: { planStatus: 'OVERDUE' },
          },
          { session: session || undefined },
        );
        updatedPlansCount = planResult.modifiedCount || 0;
      }

      return {
        dueInstallmentsCount: dueCount,
        overdueInstallmentsCount: overdueCount,
        updatedPlansCount,
        businessDateIst,
      };
    });

    // Only write audit log when state actually changed so repeated executions emit zero duplicate audit events
    if (outcome.overdueInstallmentsCount > 0 || outcome.updatedPlansCount > 0) {
      logger.info(
        `Installment scheduler: marked ${outcome.overdueInstallmentsCount} installments as OVERDUE across ${outcome.updatedPlansCount} plans`,
        { businessDateIst: outcome.businessDateIst },
      );

      await AuditService.record({
        action: 'FINANCING_PLAN_STATUS_CHANGE',
        performedByUserId: 'SYSTEM_SCHEDULER',
        targetEntity: 'InstallmentScheduler',
        targetEntityId: outcome.businessDateIst,
        metadata: outcome,
      });
    }

    return outcome;
  }
}
