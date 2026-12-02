import { Installment } from '../../models/installment.model.js';
import { InstallmentPlan } from '../../models/installmentPlan.model.js';
import { logger } from '../../utils/logger.js';

export class InstallmentSchedulerService {
  /**
   * Idempotent daily job: finds due and overdue installments and updates status
   */
  public static async checkAndMarkOverdueInstallments(): Promise<{
    overdueInstallmentsCount: number;
    updatedPlansCount: number;
  }> {
    const now = new Date();

    // 1. Mark UPCOMING as DUE if today is the due date
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);

    await Installment.updateMany(
      {
        dueDate: { $gte: startOfToday, $lte: endOfToday },
        remainingAmount: { $gt: 0 },
        installmentStatus: 'UPCOMING',
      },
      {
        $set: { installmentStatus: 'DUE' },
      },
    );

    // 2. Mark past due date installments as OVERDUE
    const overdueResult = await Installment.updateMany(
      {
        dueDate: { $lt: startOfToday },
        remainingAmount: { $gt: 0 },
        installmentStatus: { $in: ['UPCOMING', 'DUE', 'PARTIALLY_PAID'] },
      },
      {
        $set: { installmentStatus: 'OVERDUE' },
      },
    );

    const overdueCount = overdueResult.modifiedCount || 0;

    // 3. Update parent InstallmentPlan status to OVERDUE for plans with overdue installments
    const overduePlans = await Installment.distinct('installmentPlanId', {
      installmentStatus: 'OVERDUE',
    });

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
      );
      updatedPlansCount = planResult.modifiedCount || 0;
    }

    if (overdueCount > 0 || updatedPlansCount > 0) {
      logger.info(
        `Installment scheduler: marked ${overdueCount} installments as OVERDUE across ${updatedPlansCount} plans`,
      );
    }

    return {
      overdueInstallmentsCount: overdueCount,
      updatedPlansCount,
    };
  }
}
