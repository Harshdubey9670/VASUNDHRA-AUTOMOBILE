import React, { useState, useEffect, useCallback } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { getDailyCollectionsReportApi } from '../../services/api';
import type { DailyCollectionReportItem } from '@autodesk/shared-types';
import { ArrowLeft, BarChart3, Calendar } from 'lucide-react';

interface FinancialReportsPageProps {
  onBack: () => void;
}

export const FinancialReportsPage: React.FC<FinancialReportsPageProps> = ({ onBack }) => {
  const [items, setItems] = useState<DailyCollectionReportItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const today = new Date().toISOString().split('T')[0];
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const [fromDate, setFromDate] = useState(thirtyDaysAgo);
  const [toDate, setToDate] = useState(today);

  const fetchReport = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getDailyCollectionsReportApi(fromDate, toDate);
      setItems(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load financial reports');
    } finally {
      setIsLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const grandTotal = items.reduce((acc, i) => acc + i.totalAmount, 0);
  const totalCash = items.reduce((acc, i) => acc + i.cashAmount, 0);
  const totalUpi = items.reduce((acc, i) => acc + i.upiAmount, 0);
  const totalBank = items.reduce((acc, i) => acc + i.bankAmount, 0);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" className="p-2" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-purple-600" />
              Daily Collection & Payment Mode Report
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Date-range reconciliation across Cash, UPI, Bank Transfer & Cheque
            </p>
          </div>
        </div>
      </div>

      {/* Date Filter */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row items-end gap-3">
          <Input
            label="From Date"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
          <Input
            label="To Date"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
          <Button variant="primary" size="sm" onClick={fetchReport} className="mb-0.5">
            <Calendar className="w-4 h-4 mr-1.5" />
            Apply Range
          </Button>
        </div>
      </Card>

      {/* Period Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-xs text-slate-500 font-medium">Total Period Collection</div>
          <div className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
            ₹{grandTotal.toLocaleString('en-IN')}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 font-medium">Cash Collected</div>
          <div className="text-xl font-bold text-emerald-600 mt-1">
            ₹{totalCash.toLocaleString('en-IN')}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 font-medium">UPI Collections</div>
          <div className="text-xl font-bold text-sky-600 mt-1">
            ₹{totalUpi.toLocaleString('en-IN')}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 font-medium">Bank / NEFT / RTGS</div>
          <div className="text-xl font-bold text-purple-600 mt-1">
            ₹{totalBank.toLocaleString('en-IN')}
          </div>
        </Card>
      </div>

      {/* Daily Breakdown Table */}
      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="p-12 flex justify-center">
            <LoadingSpinner size="lg" />
          </div>
        ) : error ? (
          <div className="p-8 text-center text-red-600">{error}</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            No completed payment collections recorded in this date range.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Receipts</th>
                  <th className="px-4 py-3 text-right">Cash</th>
                  <th className="px-4 py-3 text-right">UPI</th>
                  <th className="px-4 py-3 text-right">Bank Transfer</th>
                  <th className="px-4 py-3 text-right">Cheque</th>
                  <th className="px-4 py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {items.map((item) => (
                  <tr key={item.date}>
                    <td className="px-4 py-3 font-medium">{item.date}</td>
                    <td className="px-4 py-3 text-right">{item.paymentCount}</td>
                    <td className="px-4 py-3 text-right">
                      ₹{item.cashAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right">
                      ₹{item.upiAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right">
                      ₹{item.bankAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right">
                      ₹{item.chequeAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-slate-900 dark:text-slate-100">
                      ₹{item.totalAmount.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};
