import React, { useState, useEffect } from 'react';
import {
  Car,
  Building2,
  DollarSign,
  TrendingUp,
  PackageCheck,
  AlertTriangle,
  History,
  RefreshCw,
  AlertCircle,
  BatteryCharging,
  Fuel,
  ArrowRight,
} from 'lucide-react';
import type { InventoryDashboardSummary } from '@autodesk/shared-types';
import { getInventoryDashboardSummaryApi } from '../../services/api';

interface InventoryDashboardPageProps {
  onNavigateTab: (tab: string, data?: unknown) => void;
}

export const InventoryDashboardPage: React.FC<InventoryDashboardPageProps> = ({
  onNavigateTab,
}) => {
  const [summary, setSummary] = useState<InventoryDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSummary = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getInventoryDashboardSummaryApi();
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inventory metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
  }, []);

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-500">
        <Car className="w-8 h-8 animate-spin mx-auto mb-3 text-emerald-500" />
        <p>Loading real-time dealership inventory data...</p>
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-4">
        <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg flex items-center gap-3 text-red-700 dark:text-red-300">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <p className="text-sm">{error}</p>
        </div>
        <button
          onClick={fetchSummary}
          className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-sm font-semibold rounded-lg"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!summary) return null;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                Dealership Inventory Operations
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Sultanpur, Uttar Pradesh Branch • Live MongoDB Stock Aggregates
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={fetchSummary}
          className="flex items-center gap-2 px-3 py-1.5 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Refresh Live Counts</span>
        </button>
      </div>

      {/* Top Level Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase">
            <span>Vehicles In Stock</span>
            <Car className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-3xl font-bold text-slate-900 dark:text-white font-mono">
            {summary.inStockCount}
          </div>
          <div className="mt-2 flex items-center gap-3 text-xs text-slate-500">
            <span className="flex items-center gap-1">
              <Fuel className="w-3.5 h-3.5 text-blue-500" />
              <span>{summary.autoRickshawCount} Auto</span>
            </span>
            <span className="flex items-center gap-1">
              <BatteryCharging className="w-3.5 h-3.5 text-emerald-500" />
              <span>{summary.eRickshawCount} E-Rickshaw</span>
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase">
            <span>Inventory Valuation</span>
            <DollarSign className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-3xl font-bold text-emerald-600 dark:text-emerald-400 font-mono">
            ₹{summary.totalInventoryValuation.toLocaleString('en-IN')}
          </div>
          <p className="mt-2 text-xs text-slate-400">Total landed showroom inventory value</p>
        </div>

        <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase">
            <span>Reserved & Delivered</span>
            <PackageCheck className="w-4 h-4 text-blue-500" />
          </div>
          <div className="mt-2 text-3xl font-bold text-blue-600 dark:text-blue-400 font-mono">
            {summary.reservedCount} / {summary.soldCount}
          </div>
          <p className="mt-2 text-xs text-slate-400">
            {summary.reservedCount} units on hold • {summary.soldCount} delivered
          </p>
        </div>

        <div className="bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold uppercase">
            <span>Damaged / In Repair</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-2 text-3xl font-bold text-rose-600 dark:text-rose-400 font-mono">
            {summary.damagedCount}
          </div>
          <p className="mt-2 text-xs text-slate-400">
            {summary.returnedCount} units returned to distributors
          </p>
        </div>
      </div>

      {/* Quick Navigation Quick Links */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          onClick={() => onNavigateTab('inventory')}
          className="p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 transition text-left flex items-center justify-between group shadow-sm"
        >
          <div>
            <span className="text-sm font-bold text-slate-900 dark:text-white block">
              Manage Vehicle Stock
            </span>
            <span className="text-xs text-slate-400">View individual chassis & engine numbers</span>
          </div>
          <ArrowRight className="w-5 h-5 text-slate-400 group-hover:text-emerald-500 transition" />
        </button>

        <button
          onClick={() => onNavigateTab('purchases')}
          className="p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 transition text-left flex items-center justify-between group shadow-sm"
        >
          <div>
            <span className="text-sm font-bold text-slate-900 dark:text-white block">
              Purchase Orders & Inward
            </span>
            <span className="text-xs text-slate-400">
              Record distributor invoices & receive stock
            </span>
          </div>
          <ArrowRight className="w-5 h-5 text-slate-400 group-hover:text-blue-500 transition" />
        </button>

        <button
          onClick={() => onNavigateTab('suppliers')}
          className="p-4 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-purple-500 dark:hover:border-purple-500 transition text-left flex items-center justify-between group shadow-sm"
        >
          <div>
            <span className="text-sm font-bold text-slate-900 dark:text-white block">
              Suppliers & Catalogue
            </span>
            <span className="text-xs text-slate-400">
              Distributors, manufacturers & vehicle models
            </span>
          </div>
          <ArrowRight className="w-5 h-5 text-slate-400 group-hover:text-purple-500 transition" />
        </button>
      </div>

      {/* Two-Column Activity & Aggregates */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Stock Movement History */}
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-emerald-500" />
              <span>Recent Stock Movements</span>
            </h2>
            <button
              onClick={() => onNavigateTab('inventory')}
              className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline"
            >
              View Inventory
            </button>
          </div>

          {summary.recentStockMovements.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              No stock movements recorded yet
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-700/60">
              {summary.recentStockMovements.map((m) => (
                <div key={m.id} className="p-3.5 hover:bg-slate-50 dark:hover:bg-slate-700/30">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {m.vehicleCode}
                    </span>
                    <span className="text-slate-400 font-mono text-[11px]">
                      {new Date(m.timestamp).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs">
                    <span className="text-slate-500">{m.previousStatus}</span>
                    <span className="text-slate-400">→</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {m.newStatus}
                    </span>
                    <span className="text-slate-400">•</span>
                    <span className="text-slate-600 dark:text-slate-300 truncate max-w-[200px]">
                      {m.reason}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Supplier Purchase Summaries */}
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-700 flex justify-between items-center">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-purple-500" />
              <span>Supplier Purchases & Stock</span>
            </h2>
            <button
              onClick={() => onNavigateTab('suppliers')}
              className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline"
            >
              View Suppliers
            </button>
          </div>

          {summary.supplierPurchaseSummaries.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              No supplier purchase history recorded yet
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700 font-semibold uppercase text-slate-500">
                    <th className="py-2.5 px-4">Supplier</th>
                    <th className="py-2.5 px-4 text-center">Orders</th>
                    <th className="py-2.5 px-4 text-center">In Stock</th>
                    <th className="py-2.5 px-4 text-right">Total Purchased</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                  {summary.supplierPurchaseSummaries.map((s, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                        {s.supplierName}
                      </td>
                      <td className="py-3 px-4 text-center font-mono">{s.purchaseCount}</td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {s.inStockVehicles}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 dark:text-white">
                        ₹{s.totalAmount.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
