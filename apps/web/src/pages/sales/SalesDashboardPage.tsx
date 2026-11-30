import React, { useState, useEffect } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { getSalesDashboardSummaryApi } from '../../services/api';
import type { SalesDashboardSummary } from '@autodesk/shared-types';
import {
  BarChart2,
  DollarSign,
  TrendingUp,
  FileText,
  Clock,
  Car,
  Zap,
  ArrowLeft,
  Percent,
} from 'lucide-react';

interface SalesDashboardPageProps {
  onBack: () => void;
  onNewSale: () => void;
  onManageTaxRules: () => void;
}

export const SalesDashboardPage: React.FC<SalesDashboardPageProps> = ({
  onBack,
  onNewSale,
  onManageTaxRules,
}) => {
  const [data, setData] = useState<SalesDashboardSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboard = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await getSalesDashboardSummaryApi();
      setData(result);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load sales dashboard');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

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
        <p className="font-semibold">{error || 'Failed to load sales data'}</p>
        <Button variant="secondary" size="sm" onClick={fetchDashboard} className="mt-3">
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" className="p-2" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <BarChart2 className="w-7 h-7 text-sky-600" />
              Sales & Financial Analytics
            </h1>
            <p className="text-sm text-slate-500">
              Live MongoDB aggregations for Sultanpur branch: invoice values, collections, GST
              charged & stock sold.
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <Button
            variant="secondary"
            onClick={onManageTaxRules}
            className="flex items-center gap-1.5"
          >
            <Percent className="w-4 h-4" />
            Tax Rules
          </Button>
          <Button variant="primary" onClick={onNewSale}>
            New Sale
          </Button>
        </div>
      </div>

      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <div className="p-4 space-y-1">
            <div className="flex justify-between items-center text-slate-500">
              <span className="text-xs font-semibold uppercase">Confirmed Sales</span>
              <FileText className="w-4 h-4 text-sky-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              {data.totalConfirmedSales}
            </div>
            <div className="text-xs text-slate-500">
              Today: <strong className="text-sky-600">{data.salesToday}</strong> • This Month:{' '}
              <strong className="text-sky-600">{data.salesThisMonth}</strong>
            </div>
          </div>
        </Card>

        <Card>
          <div className="p-4 space-y-1">
            <div className="flex justify-between items-center text-slate-500">
              <span className="text-xs font-semibold uppercase">Total Invoice Value</span>
              <DollarSign className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              ₹{data.totalInvoiceValue.toLocaleString('en-IN')}
            </div>
            <div className="text-xs text-slate-500">Distinguished from collected revenue</div>
          </div>
        </Card>

        <Card>
          <div className="p-4 space-y-1">
            <div className="flex justify-between items-center text-slate-500">
              <span className="text-xs font-semibold uppercase">Amount Paid at Sale</span>
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-emerald-600">
              ₹{data.totalAmountPaid.toLocaleString('en-IN')}
            </div>
            <div className="text-xs text-slate-500">Cash, UPI, & Verified Bank Receipts</div>
          </div>
        </Card>

        <Card>
          <div className="p-4 space-y-1">
            <div className="flex justify-between items-center text-slate-500">
              <span className="text-xs font-semibold uppercase">Outstanding Balance</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-bold text-amber-600">
              ₹{data.totalOutstandingBalance.toLocaleString('en-IN')}
            </div>
            <div className="text-xs text-slate-500">Managed via Module 05 EMI Installments</div>
          </div>
        </Card>
      </div>

      {/* Tax & Discount Aggregate Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* GST Tax Breakdown */}
        <Card>
          <div className="p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Percent className="w-5 h-5 text-sky-600" />
              GST Tax Breakdown (Invoiced)
            </h2>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between items-center p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-md">
                <span className="text-slate-600 dark:text-slate-400">
                  Total GST Charged / Collected
                </span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  ₹{data.totalTaxCollected.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 border rounded-md dark:border-slate-700">
                  <div className="text-xs text-slate-500">CGST (Intra)</div>
                  <div className="font-bold text-sky-600 text-sm mt-0.5">
                    ₹{data.cgstCollected.toLocaleString('en-IN')}
                  </div>
                </div>

                <div className="p-2 border rounded-md dark:border-slate-700">
                  <div className="text-xs text-slate-500">SGST (Intra)</div>
                  <div className="font-bold text-sky-600 text-sm mt-0.5">
                    ₹{data.sgstCollected.toLocaleString('en-IN')}
                  </div>
                </div>

                <div className="p-2 border rounded-md dark:border-slate-700">
                  <div className="text-xs text-slate-500">IGST (Inter)</div>
                  <div className="font-bold text-purple-600 text-sm mt-0.5">
                    ₹{data.igstCollected.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center text-xs text-slate-500 pt-1">
                <span>Total Discounts Given to Customers:</span>
                <span className="font-semibold text-emerald-600">
                  ₹{data.totalDiscounts.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>
        </Card>

        {/* Vehicles Sold & Plan Distribution */}
        <Card>
          <div className="p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Car className="w-5 h-5 text-emerald-600" />
              Vehicle Category & Plan Distribution
            </h2>

            <div className="grid grid-cols-2 gap-4">
              <div className="p-4 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 rounded-lg text-center">
                <Zap className="w-6 h-6 mx-auto text-emerald-600 mb-1" />
                <div className="text-2xl font-bold text-emerald-800 dark:text-emerald-300">
                  {data.vehiclesSoldByType.eRickshaw}
                </div>
                <div className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                  E-Rickshaws Sold (EV)
                </div>
              </div>

              <div className="p-4 bg-sky-50 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-800 rounded-lg text-center">
                <Car className="w-6 h-6 mx-auto text-sky-600 mb-1" />
                <div className="text-2xl font-bold text-sky-800 dark:text-sky-300">
                  {data.vehiclesSoldByType.autoRickshaw}
                </div>
                <div className="text-xs text-sky-700 dark:text-sky-400 font-medium">
                  Auto-Rickshaws Sold (ICE)
                </div>
              </div>
            </div>

            <div className="space-y-2 text-sm pt-1">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Full Payment Sales:</span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {data.fullPaymentCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  Down Payment + Installment Sales:
                </span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {data.installmentCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Cancelled Sales:</span>
                <span className="font-bold text-red-600">{data.cancelledSalesCount}</span>
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};
