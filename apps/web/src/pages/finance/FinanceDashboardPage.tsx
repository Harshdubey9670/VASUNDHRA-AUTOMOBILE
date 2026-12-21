import React, { useState, useEffect } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { getFinanceDashboardApi, triggerOverdueCheckApi } from '../../services/api';
import type { FinancialDashboardSummary } from '@autodesk/shared-types';
import {
  IndianRupee,
  TrendingUp,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  FileText,
  Receipt,
  RefreshCw,
  ArrowRight,
  BarChart3,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface FinanceDashboardPageProps {
  onNavigateTab: (tab: string, data?: unknown) => void;
}

export const FinanceDashboardPage: React.FC<FinanceDashboardPageProps> = ({ onNavigateTab }) => {
  const { user } = useAuth();
  const [data, setData] = useState<FinancialDashboardSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCheckingOverdue, setIsCheckingOverdue] = useState(false);
  const [checkResult, setCheckResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canRunOverdueCheck = user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const fetchDashboard = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getFinanceDashboardApi();
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load finance dashboard');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  const handleRunOverdueCheck = async () => {
    setIsCheckingOverdue(true);
    setCheckResult(null);
    try {
      const result = await triggerOverdueCheckApi();
      setCheckResult(
        `Sync complete: ${result.overdueInstallmentsCount} overdue installments across ${result.overduePlansCount} plans.`,
      );
      await fetchDashboard();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to run overdue check');
    } finally {
      setIsCheckingOverdue(false);
    }
  };

  if (isLoading) {
    return (
      <div className="p-16 flex justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-8 text-center text-red-600 bg-red-50 dark:bg-red-900/10 rounded-lg">
        <p className="font-semibold">{error || 'Failed to load financial metrics'}</p>
        <Button variant="secondary" size="sm" onClick={fetchDashboard} className="mt-3">
          Retry
        </Button>
      </div>
    );
  }

  const totalCollected = data.totalCashCollected;
  const totalOutstanding = data.totalEmiPayableOutstanding;

  const methodItems = [
    { method: 'CASH', amount: data.collectionsByMethod.cash },
    { method: 'UPI', amount: data.collectionsByMethod.upi },
    { method: 'BANK_TRANSFER', amount: data.collectionsByMethod.bankTransfer },
    { method: 'CHEQUE', amount: data.collectionsByMethod.cheque },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <IndianRupee className="w-7 h-7 text-emerald-600" />
            Financing & EMI Operations
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Live portfolio overview, collection tracking, overdue receivables & payment receipts
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canRunOverdueCheck && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleRunOverdueCheck}
              isLoading={isCheckingOverdue}
            >
              <RefreshCw className="w-4 h-4 mr-1.5" />
              Sync Overdue Status
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => onNavigateTab('finance-reports')}>
            <BarChart3 className="w-4 h-4 mr-1.5" />
            Reports
          </Button>
          <Button variant="primary" size="sm" onClick={() => onNavigateTab('financing')}>
            <FileText className="w-4 h-4 mr-1.5" />
            All Financing Plans
          </Button>
        </div>
      </div>

      {checkResult && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-lg text-sm text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
          <span>{checkResult}</span>
          <button
            onClick={() => setCheckResult(null)}
            className="text-xs underline font-medium ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 border-l-4 border-l-sky-500">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Financed Portfolio
            </span>
            <TrendingUp className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">
            ₹{data.totalFinancedAmount.toLocaleString('en-IN')}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {data.activeFinancingPlansCount} Active Plans ({data.completedFinancingPlansCount}{' '}
            Completed)
          </p>
        </Card>

        <Card className="p-4 border-l-4 border-l-emerald-500">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Collections
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-2">
            ₹{totalCollected.toLocaleString('en-IN')}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Today: ₹{data.totalCollectionsToday.toLocaleString('en-IN')} • Month: ₹
            {data.totalCollectionsThisMonth.toLocaleString('en-IN')}
          </p>
        </Card>

        <Card className="p-4 border-l-4 border-l-amber-500">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              EMI Payable Outstanding
            </span>
            <CalendarClock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-2">
            ₹{totalOutstanding.toLocaleString('en-IN')}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Principal: ₹{data.totalOutstandingPrincipal.toLocaleString('en-IN')} • Interest: ₹
            {data.totalOutstandingInterest.toLocaleString('en-IN')}
          </p>
        </Card>

        <div onClick={() => onNavigateTab('overdue-installments')} className="cursor-pointer">
          <Card className="p-4 border-l-4 border-l-red-500 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors h-full">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-red-600 dark:text-red-400">
                Overdue Receivables
              </span>
              <AlertTriangle className="w-4 h-4 text-red-500" />
            </div>
            <div className="text-2xl font-bold text-red-600 dark:text-red-400 mt-2">
              ₹{data.overdueInstallmentAmount.toLocaleString('en-IN')}
            </div>
            <p className="text-xs text-red-500 mt-1 flex items-center gap-1">
              {data.overdueFinancingPlansCount} overdue plans
              <ArrowRight className="w-3 h-3" />
            </p>
          </Card>
        </div>
      </div>

      {/* Accounting Clarity Breakdown Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <Card className="p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-slate-500">All Confirmed Sales Balance</div>
          <div className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            ₹{data.totalSalesOutstanding.toLocaleString('en-IN')}
          </div>
        </Card>
        <Card className="p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-slate-500">Upcoming EMIs (Next 30 Days)</div>
          <div className="text-base font-bold text-sky-700 dark:text-sky-400 mt-0.5">
            ₹{data.upcomingInstallmentsAmount.toLocaleString('en-IN')}{' '}
            <span className="text-xs font-normal text-slate-500">
              ({data.upcomingInstallmentsCount} EMIs)
            </span>
          </div>
        </Card>
        <Card className="p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-slate-500">Waived / Reversed</div>
          <div className="text-base font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
            ₹{data.totalWaivedAmount.toLocaleString('en-IN')} waived • ₹
            {data.totalReversedAmount.toLocaleString('en-IN')} rev (
            {data.totalReversedPaymentsCount})
          </div>
        </Card>
        <Card className="p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-slate-500">Excluded Inactive Plans</div>
          <div className="text-base font-semibold text-slate-700 dark:text-slate-300 mt-0.5">
            {data.draftFinancingPlansCount} Draft • {data.cancelledFinancingPlansCount} Cancelled
          </div>
        </Card>
      </div>

      {/* Quick Action Cards & Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4 flex items-center gap-2">
            <Receipt className="w-5 h-5 text-sky-600" />
            Quick Operations
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              onClick={() => onNavigateTab('financing')}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-500 text-left transition-all bg-slate-50/50 dark:bg-slate-800/20"
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between">
                Manage Financing Plans
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-xs text-slate-500 mt-1">
                View active EMI plans, record installment payments, or restructure tenures.
              </p>
            </button>

            <button
              onClick={() => onNavigateTab('payments')}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500 text-left transition-all bg-slate-50/50 dark:bg-slate-800/20"
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between">
                Payment Receipts Ledger
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Search all payment transactions, download A4 PDF receipts, or reverse erroneous
                entries.
              </p>
            </button>

            <button
              onClick={() => onNavigateTab('overdue-installments')}
              className="p-4 rounded-xl border border-red-200/70 dark:border-red-900/40 hover:border-red-400 text-left transition-all bg-red-50/30 dark:bg-red-900/10"
            >
              <div className="font-semibold text-red-700 dark:text-red-400 flex items-center justify-between">
                Overdue Follow-ups ({data.overdueFinancingPlansCount})
                <ArrowRight className="w-4 h-4 text-red-400" />
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Contact delinquent customers with mobile numbers and collect pending EMIs.
              </p>
            </button>

            <button
              onClick={() => onNavigateTab('finance-reports')}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-purple-400 text-left transition-all bg-slate-50/50 dark:bg-slate-800/20"
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between">
                Collection & Aging Reports
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Daily cash vs. UPI vs. bank collection breakdown and overdue aging.
              </p>
            </button>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
            Collections by Mode (All Time)
          </h2>
          <div className="space-y-3">
            {methodItems.map((item) => (
              <div
                key={item.method}
                className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/40"
              >
                <div>
                  <Badge variant="neutral">{item.method}</Badge>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  ₹{item.amount.toLocaleString('en-IN')}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};
