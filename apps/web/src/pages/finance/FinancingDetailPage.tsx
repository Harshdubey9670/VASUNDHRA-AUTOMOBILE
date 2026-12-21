import React, { useState, useEffect, useCallback } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import {
  getFinancingPlanByIdApi,
  getPlanInstallmentsApi,
  activateFinancingPlanApi,
  restructureFinancingPlanApi,
  waiveInstallmentApi,
  listPaymentsApi,
  downloadPaymentReceiptPdfApi,
} from '../../services/api';
import type {
  InstallmentPlanDetail,
  InstallmentSummary,
  PaymentSummary,
  InstallmentStatus,
  InterestMethod,
  InstallmentFrequency,
} from '@autodesk/shared-types';
import {
  ArrowLeft,
  IndianRupee,
  CheckCircle2,
  Download,
  RefreshCw,
  Ban,
  AlertTriangle,
  Calendar,
} from 'lucide-react';
import { CollectPaymentModal } from './CollectPaymentModal';
import { useAuth } from '../../context/AuthContext';

interface FinancingDetailPageProps {
  planId: string;
  onBack: () => void;
}

export const FinancingDetailPage: React.FC<FinancingDetailPageProps> = ({ planId, onBack }) => {
  const { user } = useAuth();
  const [plan, setPlan] = useState<InstallmentPlanDetail | null>(null);
  const [installments, setInstallments] = useState<InstallmentSummary[]>([]);
  const [payments, setPayments] = useState<PaymentSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Action Modals
  const [isCollectOpen, setIsCollectOpen] = useState(false);
  const [isActivating, setIsActivating] = useState(false);
  const [waiveTarget, setWaiveTarget] = useState<InstallmentSummary | null>(null);
  const [waiverReason, setWaiverReason] = useState('');
  const [isWaiving, setIsWaiving] = useState(false);

  const [isRestructureOpen, setIsRestructureOpen] = useState(false);
  const [newInstallmentCount, setNewInstallmentCount] = useState(12);
  const [newFrequency, setNewFrequency] = useState<InstallmentFrequency>('MONTHLY');
  const [newInterestMethod, setNewInterestMethod] = useState<InterestMethod>('ZERO_INTEREST');
  const [newInterestRate, setNewInterestRate] = useState(0);
  const [newFirstDueDate, setNewFirstDueDate] = useState(
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
  );
  const [restructureReason, setRestructureReason] = useState('');
  const [isRestructuring, setIsRestructuring] = useState(false);

  const canActivate = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const canRestructure = user?.role === 'ADMIN';
  const canWaive = user?.role === 'ADMIN';

  const fetchDetails = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [planRes, instRes, payRes] = await Promise.all([
        getFinancingPlanByIdApi(planId),
        getPlanInstallmentsApi(planId),
        listPaymentsApi({ installmentPlanId: planId, limit: 50 }),
      ]);
      setPlan(planRes);
      setInstallments(instRes);
      setPayments(payRes.payments);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load plan details');
    } finally {
      setIsLoading(false);
    }
  }, [planId]);

  useEffect(() => {
    if (planId) {
      fetchDetails();
    }
  }, [planId, fetchDetails]);

  const handleActivate = async () => {
    setIsActivating(true);
    try {
      await activateFinancingPlanApi(planId);
      await fetchDetails();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to activate plan');
    } finally {
      setIsActivating(false);
    }
  };

  const handleWaiveInstallment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waiveTarget) return;
    setIsWaiving(true);
    try {
      await waiveInstallmentApi(waiveTarget.id, { waiverReason });
      setWaiveTarget(null);
      setWaiverReason('');
      await fetchDetails();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to waive installment');
    } finally {
      setIsWaiving(false);
    }
  };

  const handleRestructure = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsRestructuring(true);
    try {
      await restructureFinancingPlanApi(planId, {
        newInstallmentCount: Number(newInstallmentCount),
        newInstallmentFrequency: newFrequency,
        newInterestMethod,
        newInterestRateAnnualPercent: Number(newInterestRate),
        newFirstDueDate,
        restructureReason,
      });
      setIsRestructureOpen(false);
      setRestructureReason('');
      await fetchDetails();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to restructure plan');
    } finally {
      setIsRestructuring(false);
    }
  };

  const getInstStatusBadge = (status: InstallmentStatus) => {
    switch (status) {
      case 'PAID':
        return <Badge variant="success">PAID</Badge>;
      case 'OVERDUE':
        return <Badge variant="error">OVERDUE</Badge>;
      case 'PARTIALLY_PAID':
        return <Badge variant="warning">PARTIAL</Badge>;
      case 'WAIVED':
        return <Badge variant="neutral">WAIVED</Badge>;
      default:
        return <Badge variant="info">{status}</Badge>;
    }
  };

  if (isLoading) {
    return (
      <div className="p-16 flex justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error || !plan) {
    return (
      <div className="p-8 text-center text-red-600 bg-red-50 dark:bg-red-900/10 rounded-lg">
        <p className="font-semibold">{error || 'Financing plan not found'}</p>
        <Button variant="secondary" size="sm" onClick={onBack} className="mt-3">
          Go Back
        </Button>
      </div>
    );
  }

  const nextDueInstallment = installments.find(
    (i) =>
      i.installmentStatus === 'DUE' ||
      i.installmentStatus === 'UPCOMING' ||
      i.installmentStatus === 'OVERDUE' ||
      i.installmentStatus === 'PARTIALLY_PAID',
  );

  const paidEmisCount = installments.filter(
    (i) => i.installmentStatus === 'PAID' || i.installmentStatus === 'WAIVED',
  ).length;
  const overdueEmisCount = installments.filter(
    (i) =>
      i.remainingAmount > 0 &&
      (i.installmentStatus === 'OVERDUE' || new Date(i.dueDate).getTime() < Date.now()),
  ).length;
  const pendingEmisCount = installments.filter(
    (i) =>
      i.remainingAmount > 0 &&
      i.installmentStatus !== 'OVERDUE' &&
      new Date(i.dueDate).getTime() >= Date.now(),
  ).length;

  const approxEmi =
    plan.installmentCount > 0 ? Math.round(plan.totalPayableAmount / plan.installmentCount) : 0;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" className="p-2" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                {plan.planCode}
              </h1>
              <Badge
                variant={
                  plan.planStatus === 'COMPLETED'
                    ? 'success'
                    : plan.planStatus === 'OVERDUE'
                      ? 'error'
                      : 'info'
                }
              >
                {plan.planStatus}
              </Badge>
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              {plan.customerName} ({plan.customerPhone}) • Sale {plan.saleCode}
              {plan.saleDetails?.vehicleModelName ? ` • ${plan.saleDetails.vehicleModelName}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {plan.planStatus === 'DRAFT' && canActivate && (
            <Button variant="primary" size="sm" onClick={handleActivate} isLoading={isActivating}>
              <CheckCircle2 className="w-4 h-4 mr-1.5" />
              Activate Plan & Schedule
            </Button>
          )}
          {(plan.planStatus === 'ACTIVE' || plan.planStatus === 'OVERDUE') && (
            <Button variant="primary" size="sm" onClick={() => setIsCollectOpen(true)}>
              <IndianRupee className="w-4 h-4 mr-1.5" />
              Collect Payment
            </Button>
          )}
          {canRestructure && (plan.planStatus === 'ACTIVE' || plan.planStatus === 'OVERDUE') && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setNewInstallmentCount(plan.installmentCount);
                setNewFrequency(plan.installmentFrequency);
                setNewInterestMethod(plan.interestMethod);
                setNewInterestRate(plan.interestRateAnnualPercent);
                setIsRestructureOpen(true);
              }}
            >
              <RefreshCw className="w-4 h-4 mr-1.5" />
              Restructure
            </Button>
          )}
        </div>
      </div>

      {/* Financial Summary Grid */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <Card className="p-4">
          <div className="text-xs text-slate-500 font-medium">Total Sale Grand Total</div>
          <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
            ₹{(plan.saleDetails?.grandTotal || 0).toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-400">
            Down Payment: ₹{plan.downPaymentAmount.toLocaleString('en-IN')}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 font-medium">Financed Principal</div>
          <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
            ₹{plan.principalAmount.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-400">
            Interest: ₹{plan.totalInterestAmount.toLocaleString('en-IN')} (
            {plan.interestRateAnnualPercent}%)
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 font-medium">Total Payable</div>
          <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
            ₹{plan.totalPayableAmount.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-400">
            {plan.installmentCount} EMIs @ ~₹{approxEmi.toLocaleString('en-IN')}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 font-medium">Amount Collected</div>
          <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            ₹{plan.amountCollected.toLocaleString('en-IN')}
          </div>
        </Card>
        <Card className="p-4 bg-sky-50/50 dark:bg-sky-900/10 border-sky-200 dark:border-sky-800/40">
          <div className="text-xs text-sky-700 dark:text-sky-400 font-semibold">
            Remaining Balance
          </div>
          <div className="text-xl font-bold text-sky-700 dark:text-sky-400 mt-1">
            ₹{plan.outstandingAmount.toLocaleString('en-IN')}
          </div>
        </Card>
      </div>

      {/* EMI Schedule Breakdown Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <Card className="p-3 bg-emerald-50/40 dark:bg-emerald-950/20">
          <div className="text-slate-500">EMIs Paid / Waived</div>
          <div className="text-base font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
            {paidEmisCount} / {plan.installmentCount}
          </div>
        </Card>
        <Card className="p-3 bg-amber-50/40 dark:bg-amber-950/20">
          <div className="text-slate-500">EMIs Pending</div>
          <div className="text-base font-bold text-amber-700 dark:text-amber-400 mt-0.5">
            {pendingEmisCount}
          </div>
        </Card>
        <Card className="p-3 bg-red-50/40 dark:bg-red-950/20">
          <div className="text-slate-500">EMIs Overdue</div>
          <div className="text-base font-bold text-red-700 dark:text-red-400 mt-0.5">
            {overdueEmisCount}
          </div>
        </Card>
        <Card className="p-3 bg-sky-50/40 dark:bg-sky-950/20">
          <div className="text-slate-500">Next EMI Due</div>
          <div className="text-base font-bold text-sky-700 dark:text-sky-400 mt-0.5">
            {nextDueInstallment
              ? `${new Date(nextDueInstallment.dueDate).toLocaleDateString('en-IN')} (₹${nextDueInstallment.remainingAmount.toLocaleString('en-IN')})`
              : 'Settled'}
          </div>
        </Card>
      </div>

      {/* Installment Schedule */}
      <Card className="overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Calendar className="w-5 h-5 text-sky-600" />
            Installment Repayment Schedule ({installments.length})
          </h2>
        </div>

        {installments.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">
            {plan.planStatus === 'DRAFT'
              ? 'Plan is currently in DRAFT status. Activate the plan to generate the EMI schedule.'
              : 'No installments found for this plan.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-4 py-2.5">#</th>
                  <th className="px-4 py-2.5">Due Date</th>
                  <th className="px-4 py-2.5 text-right">Principal</th>
                  <th className="px-4 py-2.5 text-right">Interest</th>
                  <th className="px-4 py-2.5 text-right">EMI Due</th>
                  <th className="px-4 py-2.5 text-right">Paid</th>
                  <th className="px-4 py-2.5 text-right">Remaining</th>
                  <th className="px-4 py-2.5">Status</th>
                  {canWaive && <th className="px-4 py-2.5 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {installments.map((inst) => (
                  <tr
                    key={inst.id}
                    className={
                      inst.installmentStatus === 'OVERDUE' ? 'bg-red-50/40 dark:bg-red-900/10' : ''
                    }
                  >
                    <td className="px-4 py-2.5 font-medium">#{inst.installmentNumber}</td>
                    <td className="px-4 py-2.5">
                      {new Date(inst.dueDate).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                      {inst.daysOverdue &&
                        inst.daysOverdue > 0 &&
                        inst.installmentStatus === 'OVERDUE' && (
                          <span className="ml-2 text-[11px] text-red-600 font-semibold">
                            ({inst.daysOverdue}d late)
                          </span>
                        )}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-600 dark:text-slate-400">
                      ₹{inst.principalDue.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-600 dark:text-slate-400">
                      ₹{inst.interestDue.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold">
                      ₹{inst.totalDue.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-2.5 text-right text-emerald-600 font-medium">
                      ₹{inst.amountPaid.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold">
                      ₹{inst.remainingAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-2.5">{getInstStatusBadge(inst.installmentStatus)}</td>
                    {canWaive && (
                      <td className="px-4 py-2.5 text-right">
                        {inst.installmentStatus !== 'PAID' &&
                          inst.installmentStatus !== 'WAIVED' && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setWaiveTarget(inst)}
                            >
                              <Ban className="w-3 h-3 mr-1" />
                              Waive
                            </Button>
                          )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Payment Receipts History for this Plan */}
      <Card className="overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Payment Receipts ({payments.length})
          </h2>
        </div>

        {payments.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">
            No installment payments recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-4 py-2.5">Receipt #</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Mode</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5 font-semibold">{p.receiptNumber}</td>
                    <td className="px-4 py-2.5">
                      {new Date(p.paymentDate).toLocaleDateString('en-IN')}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant="neutral">{p.paymentMethod}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold">
                      ₹{p.paymentAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={p.paymentStatus === 'REVERSED' ? 'error' : 'success'}>
                        {p.paymentStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => downloadPaymentReceiptPdfApi(p.id, p.receiptNumber)}
                      >
                        <Download className="w-3.5 h-3.5 mr-1" />
                        Receipt
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Collect Payment Modal */}
      <CollectPaymentModal
        isOpen={isCollectOpen}
        onClose={() => setIsCollectOpen(false)}
        onSuccess={() => fetchDetails()}
        saleId={plan.saleId}
        customerId={plan.customerId}
        installmentPlanId={plan.id}
        defaultPurpose="INSTALLMENT"
        suggestedAmount={nextDueInstallment ? nextDueInstallment.remainingAmount : approxEmi}
        maxAmount={plan.outstandingAmount}
      />

      {/* Waive Installment Modal */}
      <Modal
        isOpen={Boolean(waiveTarget)}
        onClose={() => setWaiveTarget(null)}
        title={`Waive Installment #${waiveTarget?.installmentNumber}`}
      >
        <form onSubmit={handleWaiveInstallment} className="space-y-4">
          <div className="p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-md text-sm text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Waiving ₹{waiveTarget?.remainingAmount.toLocaleString('en-IN')} permanently reduces
              the customer’s remaining plan balance. This action is logged in the financial audit
              trail.
            </span>
          </div>
          <Input
            label="Reason for Waiver"
            value={waiverReason}
            onChange={(e) => setWaiverReason(e.target.value)}
            required
            minLength={5}
            placeholder="e.g. Owner approved goodwill discount on final EMI"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setWaiveTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isWaiving}>
              Confirm Waiver
            </Button>
          </div>
        </form>
      </Modal>

      {/* Restructure Plan Modal */}
      <Modal
        isOpen={isRestructureOpen}
        onClose={() => setIsRestructureOpen(false)}
        title="Restructure Financing Plan"
      >
        <form onSubmit={handleRestructure} className="space-y-4">
          <p className="text-xs text-slate-500">
            Restructuring cancels all unpaid/pending installments for{' '}
            <strong>{plan.planCode}</strong> and recalculates the schedule for the remaining balance
            of <strong>₹{plan.outstandingAmount.toLocaleString('en-IN')}</strong>.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="New Installment Count"
              type="number"
              min="1"
              max="120"
              value={newInstallmentCount}
              onChange={(e) => setNewInstallmentCount(Number(e.target.value))}
              required
            />
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                New Frequency
              </label>
              <select
                value={newFrequency}
                onChange={(e) => setNewFrequency(e.target.value as InstallmentFrequency)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md"
              >
                <option value="MONTHLY">Monthly</option>
                <option value="WEEKLY">Weekly</option>
                <option value="BIWEEKLY">Bi-Weekly</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                Interest Method
              </label>
              <select
                value={newInterestMethod}
                onChange={(e) => setNewInterestMethod(e.target.value as InterestMethod)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md"
              >
                <option value="ZERO_INTEREST">Zero Interest</option>
                <option value="FLAT_RATE">Flat Rate</option>
                <option value="REDUCING_BALANCE">Reducing Balance</option>
              </select>
            </div>
            <Input
              label="Annual Interest Rate (%)"
              type="number"
              step="0.01"
              min="0"
              value={newInterestRate}
              onChange={(e) => setNewInterestRate(Number(e.target.value))}
              disabled={newInterestMethod === 'ZERO_INTEREST'}
            />
          </div>
          <Input
            label="First New Due Date"
            type="date"
            value={newFirstDueDate}
            onChange={(e) => setNewFirstDueDate(e.target.value)}
            required
          />
          <Input
            label="Reason for Restructuring"
            value={restructureReason}
            onChange={(e) => setRestructureReason(e.target.value)}
            required
            minLength={5}
            placeholder="e.g. Customer requested lower monthly EMI over 18 months"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setIsRestructureOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isRestructuring}>
              Restructure Plan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
