import React, { useState, useEffect } from 'react';
import { ArrowLeft, FileSpreadsheet, PackageCheck } from 'lucide-react';
import type { PurchaseEntryDetail } from '@autodesk/shared-types';
import { getPurchaseByIdApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { ReceiveStockModal } from './ReceiveStockModal';

interface PurchaseDetailPageProps {
  purchaseId: string;
  onBack: () => void;
  onSelectVehicle?: (id: string) => void;
}

export const PurchaseDetailPage: React.FC<PurchaseDetailPageProps> = ({
  purchaseId,
  onBack,
  onSelectVehicle,
}) => {
  const { user } = useAuth();
  const canReceive = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const [purchase, setPurchase] = useState<PurchaseEntryDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const fetchPurchase = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getPurchaseByIdApi(purchaseId);
      setPurchase(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch purchase details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPurchase();
  }, [purchaseId]);

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-500">
        <FileSpreadsheet className="w-8 h-8 animate-pulse mx-auto mb-3 text-blue-500" />
        <p>Loading purchase order...</p>
      </div>
    );
  }

  if (error && !purchase) {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-4">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Purchases
        </button>
        <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-300">
          {error}
        </div>
      </div>
    );
  }

  if (!purchase) return null;

  const isFullyReceived = purchase.status === 'RECEIVED';
  const isCancelled = purchase.status === 'CANCELLED';

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <button
        onClick={onBack}
        className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Purchases
      </button>

      {actionSuccess && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-lg text-sm text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
          <span>{actionSuccess}</span>
          <button onClick={() => setActionSuccess(null)} className="text-xs font-semibold">
            Dismiss
          </button>
        </div>
      )}

      {/* Header Summary */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-start gap-4">
            <div className="p-3 bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 rounded-xl">
              <FileSpreadsheet className="w-8 h-8" />
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white font-mono">
                  {purchase.purchaseCode}
                </h1>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    purchase.status === 'RECEIVED'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300'
                      : purchase.status === 'PARTIALLY_RECEIVED'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
                        : 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300'
                  }`}
                >
                  {purchase.status}
                </span>
              </div>
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300 mt-1">
                Supplier: {purchase.supplier.companyName} ({purchase.supplier.supplierCode})
              </p>
              <p className="text-xs text-slate-400 font-mono mt-0.5">
                Invoice No: {purchase.supplierInvoiceNumber} • Invoice Date:{' '}
                {new Date(purchase.invoiceDate).toLocaleDateString('en-IN')}
              </p>
            </div>
          </div>

          {!isFullyReceived && !isCancelled && canReceive && (
            <button
              onClick={() => setIsReceiveModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold transition shadow-sm"
            >
              <PackageCheck className="w-4 h-4" />
              <span>Receive Physical Stock</span>
            </button>
          )}
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
          <span className="text-xs text-slate-400 uppercase font-semibold block">Total Cost</span>
          <span className="text-xl font-bold text-slate-900 dark:text-white font-mono mt-1 block">
            ₹{purchase.totalPurchaseCost.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-slate-500">
            Subtotal: ₹{purchase.subtotal.toLocaleString('en-IN')}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
          <span className="text-xs text-slate-400 uppercase font-semibold block">
            Units Received
          </span>
          <div className="flex items-baseline gap-1 mt-1">
            <span className="text-xl font-bold text-emerald-600 dark:text-emerald-400 font-mono">
              {purchase.totalReceivedQuantity}
            </span>
            <span className="text-slate-400 font-mono">/ {purchase.totalOrderedQuantity}</span>
          </div>
          <span className="text-[11px] text-slate-500">
            {purchase.totalOrderedQuantity - purchase.totalReceivedQuantity} units pending
          </span>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
          <span className="text-xs text-slate-400 uppercase font-semibold block">
            Transport Cost
          </span>
          <span className="text-xl font-bold text-slate-900 dark:text-white font-mono mt-1 block">
            ₹{purchase.transportCost.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-slate-500">Freight & transit charges</span>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
          <span className="text-xs text-slate-400 uppercase font-semibold block">
            Created By User
          </span>
          <span className="text-base font-bold text-slate-900 dark:text-white mt-1 block truncate">
            {purchase.createdBy.name}
          </span>
          <span className="text-[11px] text-slate-500">
            {new Date(purchase.createdAt).toLocaleDateString('en-IN')}
          </span>
        </div>
      </div>

      {/* Ordered Items Table */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white text-sm uppercase tracking-wider">
          Ordered Vehicle Items
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold uppercase text-slate-500">
                <th className="py-3 px-4">Vehicle Model</th>
                <th className="py-3 px-4">Type / Fuel</th>
                <th className="py-3 px-4">Colour</th>
                <th className="py-3 px-4 text-center">Ordered</th>
                <th className="py-3 px-4 text-center">Received</th>
                <th className="py-3 px-4 text-right">Unit Price</th>
                <th className="py-3 px-4 text-right">Total Item Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
              {purchase.vehicleItems.map((item, i) => (
                <tr key={i}>
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {item.vehicleModel?.brand} {item.vehicleModel?.modelName}
                    </div>
                    <div className="text-xs text-slate-400 font-mono">
                      {item.vehicleModel?.variant}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                    {item.vehicleModel?.vehicleType.replace('_', ' ')} •{' '}
                    {item.vehicleModel?.fuelType}
                  </td>
                  <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300 text-xs">
                    {item.colour}
                  </td>
                  <td className="py-3.5 px-4 text-center font-mono font-medium">
                    {item.orderedQuantity}
                  </td>
                  <td className="py-3.5 px-4 text-center font-mono font-medium">
                    <span
                      className={
                        item.receivedQuantity === item.orderedQuantity
                          ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                          : 'text-amber-600 dark:text-amber-400'
                      }
                    >
                      {item.receivedQuantity}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono">
                    ₹{item.unitPurchasePrice.toLocaleString('en-IN')}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 dark:text-white">
                    ₹{(item.orderedQuantity * item.unitPurchasePrice).toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Received Physical Vehicles List */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white text-sm uppercase tracking-wider flex justify-between items-center">
          <span>Physical Inventory Generated ({purchase.receivedVehicles.length})</span>
          {purchase.receivedDate && (
            <span className="text-xs text-slate-400 font-normal">
              Inward date: {new Date(purchase.receivedDate).toLocaleString('en-IN')}
            </span>
          )}
        </div>

        {purchase.receivedVehicles.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-sm">
            No physical vehicle units have been received yet for this order. Click "Receive Physical
            Stock" to record chassis numbers.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold uppercase text-slate-500">
                  <th className="py-3 px-4">Vehicle Code</th>
                  <th className="py-3 px-4">Chassis Number</th>
                  <th className="py-3 px-4">Engine / Motor No.</th>
                  <th className="py-3 px-4">Colour</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {purchase.receivedVehicles.map((v) => (
                  <tr
                    key={v.id}
                    onClick={() => onSelectVehicle?.(v.id)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-700/50 cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-blue-600 dark:text-blue-400">
                      {v.vehicleCode}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-slate-900 dark:text-white">
                      {v.chassisNumber}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                      {v.engineNumber || v.motorNumber || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs">{v.colour}</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">
                        {v.currentStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Receive Stock Modal */}
      {isReceiveModalOpen && (
        <ReceiveStockModal
          purchase={purchase}
          isOpen={isReceiveModalOpen}
          onClose={() => setIsReceiveModalOpen(false)}
          onSuccess={() => {
            setIsReceiveModalOpen(false);
            setActionSuccess('Stock received into inventory successfully');
            fetchPurchase();
          }}
        />
      )}
    </div>
  );
};
