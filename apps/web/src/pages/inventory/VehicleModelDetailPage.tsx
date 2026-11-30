import React, { useState, useEffect } from 'react';
import { ArrowLeft, Layers, Car, Fuel, CheckCircle2, Ban, Trash2 } from 'lucide-react';
import type { VehicleModelDetail } from '@autodesk/shared-types';
import {
  getVehicleModelByIdApi,
  updateVehicleModelStatusApi,
  deleteVehicleModelApi,
} from '../../services/api';
import { useAuth } from '../../context/AuthContext';

interface VehicleModelDetailPageProps {
  modelId: string;
  onBack: () => void;
}

export const VehicleModelDetailPage: React.FC<VehicleModelDetailPageProps> = ({
  modelId,
  onBack,
}) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [model, setModel] = useState<VehicleModelDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const fetchModel = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getVehicleModelByIdApi(modelId);
      setModel(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch model specifications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchModel();
  }, [modelId]);

  const handleToggleStatus = async () => {
    if (!model) return;
    const targetStatus = model.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    if (!window.confirm(`Change model status to ${targetStatus}?`)) return;

    try {
      setActionLoading(true);
      setError(null);
      await updateVehicleModelStatusApi(model.id, targetStatus);
      setActionSuccess(`Model status updated to ${targetStatus}`);
      fetchModel();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!model) return;
    if (
      !window.confirm(
        `Delete vehicle model '${model.modelName}'? This will be rejected if any inventory records exist for this model.`,
      )
    ) {
      return;
    }

    try {
      setActionLoading(true);
      setError(null);
      await deleteVehicleModelApi(model.id);
      alert('Vehicle model removed from catalogue');
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete model');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-500">
        <Layers className="w-8 h-8 animate-pulse mx-auto mb-3 text-emerald-500" />
        <p>Loading model specifications...</p>
      </div>
    );
  }

  if (error && !model) {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-4">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Catalogue
        </button>
        <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-300">
          {error}
        </div>
      </div>
    );
  }

  if (!model) return null;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <button
        onClick={onBack}
        className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Catalogue
      </button>

      {actionSuccess && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-lg text-sm text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
          <span>{actionSuccess}</span>
          <button onClick={() => setActionSuccess(null)} className="text-xs font-semibold">
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Main Model Profile Card */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-start gap-4">
            <div className="p-3 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 rounded-xl">
              <Car className="w-8 h-8" />
            </div>
            <div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold uppercase text-slate-400 tracking-wider">
                  {model.brand}
                </span>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                  {model.modelName}
                </h1>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    model.status === 'ACTIVE'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300'
                      : 'bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-300'
                  }`}
                >
                  {model.status}
                </span>
              </div>
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mt-1">
                {model.variant} • {model.vehicleType.replace('_', ' ')} • {model.fuelType}
              </p>
              <p className="text-xs text-slate-400 font-mono mt-0.5">CODE: {model.modelCode}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isAdmin && (
              <button
                disabled={actionLoading}
                onClick={handleToggleStatus}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                  model.status === 'ACTIVE'
                    ? 'border border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300'
                    : 'border border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300'
                }`}
              >
                {model.status === 'ACTIVE' ? (
                  <>
                    <Ban className="w-4 h-4" /> Deactivate
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" /> Activate
                  </>
                )}
              </button>
            )}

            {isAdmin && (
              <button
                disabled={actionLoading}
                onClick={handleDelete}
                className="flex items-center gap-1.5 px-3 py-1.5 border border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 rounded-lg text-sm transition"
                title="Delete from catalogue (blocked if inventory units exist)"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Aggregate Inventory Stats for This Model */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="text-slate-500 text-xs font-semibold uppercase tracking-wider">
            Total Ever Received
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {model.totalInventoryCount}
          </div>
          <p className="text-xs text-slate-400 mt-1">Units recorded across all purchases</p>
        </div>

        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="text-slate-500 text-xs font-semibold uppercase tracking-wider">
            Currently In Stock
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {model.inStockCount}
          </div>
          <p className="text-xs text-slate-400 mt-1">Available in Sultanpur branch stock</p>
        </div>

        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="text-slate-500 text-xs font-semibold uppercase tracking-wider">
            Units Sold
          </div>
          <div className="mt-2 text-2xl font-bold text-blue-600 dark:text-blue-400">
            {model.soldCount}
          </div>
          <p className="text-xs text-slate-400 mt-1">Delivered to customers</p>
        </div>
      </div>

      {/* Specifications Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-700 pb-3 flex items-center gap-2">
            <Fuel className="w-4 h-4 text-emerald-500" />
            <span>Technical Specifications</span>
          </h2>

          <div className="space-y-3 text-sm">
            <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-700/50">
              <span className="text-slate-400">Vehicle Category</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {model.vehicleType.replace('_', ' ')}
              </span>
            </div>

            <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-700/50">
              <span className="text-slate-400">Fuel / Powertrain</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {model.fuelType}
              </span>
            </div>

            <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-700/50">
              <span className="text-slate-400">Seating Capacity</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {model.seatingCapacity || 'Not specified'}
              </span>
            </div>

            {model.specifications?.engineDisplacementCc && (
              <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-700/50">
                <span className="text-slate-400">Engine Displacement</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {model.specifications.engineDisplacementCc} CC
                </span>
              </div>
            )}

            {model.specifications?.fuelTankCapacityLitres && (
              <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-700/50">
                <span className="text-slate-400">Fuel Tank / CNG Capacity</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {model.specifications.fuelTankCapacityLitres} Litres / Kg
                </span>
              </div>
            )}

            {model.specifications?.batteryType && (
              <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-700/50">
                <span className="text-slate-400">Battery Chemistry</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {model.specifications.batteryType}
                </span>
              </div>
            )}

            {model.specifications?.rangeKmPerCharge && (
              <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-700/50">
                <span className="text-slate-400">Claimed Range</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {model.specifications.rangeKmPerCharge} km per charge
                </span>
              </div>
            )}

            {model.specifications?.chargingTimeHours && (
              <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-700/50">
                <span className="text-slate-400">Charging Time</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {model.specifications.chargingTimeHours} hours
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-700 pb-3">
            Colour Variants & Description
          </h2>

          <div>
            <span className="text-xs uppercase text-slate-400 block mb-2 font-semibold">
              Available Body Colours
            </span>
            <div className="flex flex-wrap gap-2">
              {model.colourOptions?.map((colour, i) => (
                <span
                  key={i}
                  className="px-3 py-1 bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-lg text-xs font-medium"
                >
                  {colour}
                </span>
              ))}
            </div>
          </div>

          {model.description && (
            <div>
              <span className="text-xs uppercase text-slate-400 block mb-1 font-semibold">
                Description / Highlights
              </span>
              <p className="p-3 bg-slate-50 dark:bg-slate-900 rounded-lg text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {model.description}
              </p>
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 dark:border-slate-700 text-xs text-slate-400 space-y-1">
            <div>Added to catalogue: {new Date(model.createdAt).toLocaleString('en-IN')}</div>
            <div>Last updated: {new Date(model.updatedAt).toLocaleString('en-IN')}</div>
          </div>
        </div>
      </div>
    </div>
  );
};
