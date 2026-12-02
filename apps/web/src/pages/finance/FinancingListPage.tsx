import React, { useState, useEffect, useCallback } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { listFinancingPlansApi } from '../../services/api';
import type { InstallmentPlanSummary, PlanStatus } from '@autodesk/shared-types';
import { Search, Plus, ArrowLeft, Eye, FileText } from 'lucide-react';
import { CreateFinancingPlanModal } from './CreateFinancingPlanModal';
import { useAuth } from '../../context/AuthContext';

interface FinancingListPageProps {
  onSelectPlan: (planId: string) => void;
  onBack: () => void;
}

export const FinancingListPage: React.FC<FinancingListPageProps> = ({ onSelectPlan, onBack }) => {
  const { user } = useAuth();
  const [plans, setPlans] = useState<InstallmentPlanSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const canCreatePlan = user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const fetchPlans = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await listFinancingPlansApi({
        search: search || undefined,
        planStatus: (statusFilter as PlanStatus) || undefined,
        page,
        limit: 20,
      });
      setPlans(res.plans);
      setTotalPages(res.meta?.totalPages || 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch financing plans');
    } finally {
      setIsLoading(false);
    }
  }, [search, statusFilter, page]);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  const getStatusBadge = (status: PlanStatus) => {
    switch (status) {
      case 'ACTIVE':
        return <Badge variant="info">ACTIVE</Badge>;
      case 'OVERDUE':
      case 'DEFAULTED':
        return <Badge variant="error">{status}</Badge>;
      case 'COMPLETED':
        return <Badge variant="success">COMPLETED</Badge>;
      case 'DRAFT':
        return <Badge variant="warning">DRAFT</Badge>;
      case 'CANCELLED':
        return <Badge variant="error">CANCELLED</Badge>;
      default:
        return <Badge variant="neutral">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" className="p-2" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FileText className="w-6 h-6 text-sky-600" />
              Financing Plans (EMI Contracts)
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              In-house installment plans, repayment schedules & outstanding balances
            </p>
          </div>
        </div>

        {canCreatePlan && (
          <Button variant="primary" size="sm" onClick={() => setIsCreateModalOpen(true)}>
            <Plus className="w-4 h-4 mr-1.5" />
            New Financing Plan
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              placeholder="Search by Plan Code (e.g. PLAN-2026...)"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="OVERDUE">Overdue</option>
            <option value="DRAFT">Draft</option>
            <option value="COMPLETED">Completed</option>
            <option value="DEFAULTED">Defaulted</option>
          </select>
        </div>
      </Card>

      {/* Plans Table */}
      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="p-12 flex justify-center">
            <LoadingSpinner size="lg" />
          </div>
        ) : error ? (
          <div className="p-8 text-center text-red-600">
            <p>{error}</p>
            <Button variant="secondary" size="sm" onClick={fetchPlans} className="mt-2">
              Retry
            </Button>
          </div>
        ) : plans.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            No financing plans match your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-4 py-3">Plan Code & Sale</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Terms</th>
                  <th className="px-4 py-3 text-right">Principal</th>
                  <th className="px-4 py-3 text-right">Collected</th>
                  <th className="px-4 py-3 text-right">Outstanding</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {plans.map((plan) => {
                  const approxEmi =
                    plan.installmentCount > 0
                      ? Math.round(plan.totalPayableAmount / plan.installmentCount)
                      : 0;
                  return (
                    <tr
                      key={plan.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                      onClick={() => onSelectPlan(plan.id)}
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {plan.planCode}
                        </div>
                        <div className="text-xs text-slate-500">{plan.saleCode}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {plan.customerName || 'Customer'}
                        </div>
                        <div className="text-xs text-slate-500">{plan.customerPhone}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-800 dark:text-slate-200">
                          {plan.installmentCount} x ₹{approxEmi.toLocaleString('en-IN')}
                        </div>
                        <div className="text-xs text-slate-500">
                          {plan.installmentFrequency} • {plan.interestRateAnnualPercent}% (
                          {plan.interestMethod.replace('_', ' ')})
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-medium">
                        ₹{plan.principalAmount.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-600 dark:text-emerald-400 font-medium">
                        ₹{plan.amountCollected.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900 dark:text-slate-100">
                        ₹{plan.outstandingAmount.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3">{getStatusBadge(plan.planStatus)}</td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectPlan(plan.id);
                          }}
                        >
                          <Eye className="w-3.5 h-3.5 mr-1" />
                          View
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      <CreateFinancingPlanModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={(planId) => {
          fetchPlans();
          onSelectPlan(planId);
        }}
      />
    </div>
  );
};
