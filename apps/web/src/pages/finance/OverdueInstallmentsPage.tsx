import React, { useState, useEffect, useCallback } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { getOverdueReportApi, exportOverdueReportCsvApi } from '../../services/api';
import type { OverdueInstallmentReportItem } from '@autodesk/shared-types';
import { ArrowLeft, AlertTriangle, Phone, IndianRupee, Eye, Download } from 'lucide-react';
import { CollectPaymentModal } from './CollectPaymentModal';

interface OverdueInstallmentsPageProps {
  onBack: () => void;
  onSelectPlan: (planId: string) => void;
}

export const OverdueInstallmentsPage: React.FC<OverdueInstallmentsPageProps> = ({
  onBack,
  onSelectPlan,
}) => {
  const [items, setItems] = useState<OverdueInstallmentReportItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [collectTarget, setCollectTarget] = useState<OverdueInstallmentReportItem | null>(null);

  const fetchOverdue = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getOverdueReportApi();
      setItems(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load overdue installments');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverdue();
  }, [fetchOverdue]);

  const totalOverdueSum = items.reduce((acc, item) => acc + item.remainingAmount, 0);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" className="p-2" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <AlertTriangle className="w-6 h-6 text-red-600" />
              Overdue Installments & Recovery
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Customers with past-due EMIs requiring immediate follow-up
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => exportOverdueReportCsvApi().catch(() => {})}
            disabled={items.length === 0}
          >
            <Download className="w-4 h-4 mr-1.5" />
            Export CSV
          </Button>
          <div className="px-4 py-2 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800">
            <span className="text-xs text-red-600 dark:text-red-400 font-semibold block">
              Total Overdue Receivable
            </span>
            <span className="text-lg font-bold text-red-700 dark:text-red-300">
              ₹{totalOverdueSum.toLocaleString('en-IN')} ({items.length} EMIs)
            </span>
          </div>
        </div>
      </div>

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="p-12 flex justify-center">
            <LoadingSpinner size="lg" />
          </div>
        ) : error ? (
          <div className="p-8 text-center text-red-600">
            <p>{error}</p>
            <Button variant="secondary" size="sm" onClick={fetchOverdue} className="mt-2">
              Retry
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center text-emerald-600 dark:text-emerald-400 font-medium">
            No overdue installments at this moment. Excellent collection health!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-4 py-3">Customer & Contact</th>
                  <th className="px-4 py-3">Plan & EMI #</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Aging</th>
                  <th className="px-4 py-3 text-right">Due Amount</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {items.map((item) => (
                  <tr
                    key={item.installmentId}
                    className="hover:bg-red-50/20 dark:hover:bg-red-900/5"
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {item.customerName}
                      </div>
                      <a
                        href={`tel:${item.customerPhone}`}
                        className="text-xs text-sky-600 dark:text-sky-400 flex items-center gap-1 mt-0.5 hover:underline"
                      >
                        <Phone className="w-3 h-3" />
                        {item.customerPhone}
                      </a>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{item.planCode}</div>
                      <div className="text-xs text-slate-500">
                        EMI #{item.installmentNumber} • Sale {item.saleCode}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {new Date(item.dueDate).toLocaleDateString('en-IN')}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="error">{item.daysOverdue} Days Overdue</Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-red-600 dark:text-red-400">
                      ₹{item.remainingAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button variant="primary" size="sm" onClick={() => setCollectTarget(item)}>
                          <IndianRupee className="w-3.5 h-3.5 mr-1" />
                          Collect
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onSelectPlan(item.planId)}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {collectTarget && (
        <CollectPaymentModal
          isOpen={Boolean(collectTarget)}
          onClose={() => setCollectTarget(null)}
          onSuccess={() => fetchOverdue()}
          saleId={collectTarget.saleId}
          customerId={collectTarget.customerId}
          installmentPlanId={collectTarget.planId}
          defaultPurpose="INSTALLMENT"
          suggestedAmount={collectTarget.remainingAmount}
        />
      )}
    </div>
  );
};
