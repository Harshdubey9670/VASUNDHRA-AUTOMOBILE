import React, { useState } from 'react';
import { X, Tag, AlertCircle } from 'lucide-react';
import type { VehicleInventoryDetail, VehicleStockStatus } from '@autodesk/shared-types';
import type { VehicleStockStatusUpdateInput } from '@autodesk/validation';
import { updateVehicleStatusApi } from '../../services/api';

interface UpdateStockStatusModalProps {
  vehicle: VehicleInventoryDetail;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const UpdateStockStatusModal: React.FC<UpdateStockStatusModalProps> = ({
  vehicle,
  isOpen,
  onClose,
  onSuccess,
}) => {
  // Allowed transitions per business rule:
  // IN_STOCK -> RESERVED | SOLD | DAMAGED | RETURNED
  // RESERVED -> IN_STOCK | SOLD
  // DAMAGED -> IN_STOCK
  // RETURNED -> IN_STOCK
  const getNextAvailableStatuses = (current: VehicleStockStatus): VehicleStockStatus[] => {
    switch (current) {
      case 'IN_STOCK':
        return ['RESERVED', 'SOLD', 'DAMAGED', 'RETURNED'];
      case 'RESERVED':
        return ['IN_STOCK', 'SOLD'];
      case 'DAMAGED':
      case 'RETURNED':
        return ['IN_STOCK'];
      default:
        return [];
    }
  };

  const allowedStatuses = getNextAvailableStatuses(vehicle.currentStatus);

  const [targetStatus, setTargetStatus] = useState<VehicleStockStatus>(
    allowedStatuses[0] || 'IN_STOCK',
  );
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError(null);

      if (!reason || reason.trim().length < 3) {
        throw new Error(
          'Please enter a clear reason (at least 3 characters) for this stock movement',
        );
      }

      const payload: VehicleStockStatusUpdateInput = {
        currentStatus: targetStatus,
        reason: reason.trim(),
      };

      await updateVehicleStatusApi(vehicle.id, payload);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-md w-full border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden my-8">
        <div className="flex items-center justify-between p-6 border-b border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-100 dark:bg-blue-900/40 text-blue-600 rounded-lg">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                Update Stock Status
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                {vehicle.vehicleCode} ({vehicle.chassisNumber})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg flex items-center gap-2 text-sm text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <span className="block text-xs font-semibold uppercase text-slate-400 mb-1">
              Current Status
            </span>
            <span className="inline-block px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-700 text-xs font-mono font-bold text-slate-800 dark:text-slate-200">
              {vehicle.currentStatus}
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
              New Status *
            </label>
            <select
              value={targetStatus}
              onChange={(e) => setTargetStatus(e.target.value as VehicleStockStatus)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
              required
            >
              {allowedStatuses.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
              Reason for Status Transition *
            </label>
            <textarea
              rows={3}
              placeholder="e.g. Reserved for customer Ramesh Kumar pending loan approval; or minor paint dent during unloading..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
              required
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || allowedStatuses.length === 0}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition shadow-sm"
            >
              {loading ? 'Recording Movement...' : 'Confirm Status Change'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
