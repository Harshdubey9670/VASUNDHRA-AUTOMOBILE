import React, { useState, useEffect } from 'react';
import { X, Car, AlertCircle } from 'lucide-react';
import type { SingleVehicleStockCreateInput } from '@autodesk/validation';
import type { SupplierSummary, VehicleModelSummary } from '@autodesk/shared-types';
import {
  listSuppliersApi,
  listVehicleModelsApi,
  createSingleVehicleStockApi,
} from '../../services/api';

interface DirectStockAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const DirectStockAddModal: React.FC<DirectStockAddModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [suppliers, setSuppliers] = useState<SupplierSummary[]>([]);
  const [models, setModels] = useState<VehicleModelSummary[]>([]);
  const [loadingLookups, setLoadingLookups] = useState(true);

  const [formData, setFormData] = useState<SingleVehicleStockCreateInput>({
    vehicleModelId: '',
    supplierId: '',
    chassisNumber: '',
    registrationNumber: '',
    engineNumber: '',
    motorNumber: '',
    batterySerialNumbers: [],
    colour: 'Golden Yellow & Black',
    purchaseDate: new Date().toISOString().slice(0, 10),
    purchasePrice: 215000,
    additionalCosts: 0,
    stockLocation: 'Main Showroom Sultanpur',
    notes: '',
  });

  const [batterySerialsInput, setBatterySerialsInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const loadData = async () => {
        try {
          setLoadingLookups(true);
          const [supRes, modRes] = await Promise.all([
            listSuppliersApi({ status: 'ACTIVE', limit: 50 }),
            listVehicleModelsApi({ status: 'ACTIVE', limit: 50 }),
          ]);
          setSuppliers(supRes.suppliers);
          setModels(modRes.models);
          if (supRes.suppliers.length > 0) {
            setFormData((prev) => ({ ...prev, supplierId: supRes.suppliers[0].id }));
          }
          if (modRes.models.length > 0) {
            setFormData((prev) => ({
              ...prev,
              vehicleModelId: modRes.models[0].id,
              colour: modRes.models[0].colourOptions?.[0] || 'Standard',
            }));
          }
        } catch {
          setError('Failed to load active suppliers and models');
        } finally {
          setLoadingLookups(false);
        }
      };
      loadData();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const selectedModel = models.find((m) => m.id === formData.vehicleModelId);
  const isElectric = selectedModel?.vehicleType === 'E_RICKSHAW';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError(null);

      const batterySerials = batterySerialsInput
        .split(',')
        .map((b) => b.trim().toUpperCase())
        .filter(Boolean);

      const payload: SingleVehicleStockCreateInput = {
        ...formData,
        chassisNumber: formData.chassisNumber.trim().toUpperCase(),
        registrationNumber: formData.registrationNumber?.trim().toUpperCase() || undefined,
        engineNumber: formData.engineNumber?.trim().toUpperCase() || undefined,
        motorNumber: formData.motorNumber?.trim().toUpperCase() || undefined,
        batterySerialNumbers: batterySerials,
        colour: formData.colour.trim(),
        purchasePrice: Number(formData.purchasePrice),
        additionalCosts: Number(formData.additionalCosts) || 0,
        stockLocation: formData.stockLocation?.trim() || 'Main Showroom Sultanpur',
        notes: formData.notes?.trim() || undefined,
      };

      await createSingleVehicleStockApi(payload);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add vehicle to stock');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-2xl w-full border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden my-8">
        <div className="flex items-center justify-between p-6 border-b border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 rounded-lg">
              <Car className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                Direct Stock Intake
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Direct single vehicle intake without multi-item purchase batch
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Vehicle Model *
              </label>
              <select
                value={formData.vehicleModelId}
                onChange={(e) => {
                  const modId = e.target.value;
                  const m = models.find((mod) => mod.id === modId);
                  setFormData({
                    ...formData,
                    vehicleModelId: modId,
                    colour: m?.colourOptions?.[0] || 'Standard',
                  });
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                required
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.brand} {m.modelName} ({m.variant} - {m.fuelType})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Distributor / Supplier *
              </label>
              <select
                value={formData.supplierId}
                onChange={(e) => setFormData({ ...formData, supplierId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                required
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.companyName} ({s.supplierType})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Chassis Number (VIN) *
              </label>
              <input
                type="text"
                placeholder="e.g. MD2A22AY4NC99124"
                value={formData.chassisNumber}
                onChange={(e) =>
                  setFormData({ ...formData, chassisNumber: e.target.value.toUpperCase() })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono uppercase"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Registration Number (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. UP44AB1234"
                value={formData.registrationNumber || ''}
                onChange={(e) =>
                  setFormData({ ...formData, registrationNumber: e.target.value.toUpperCase() })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono uppercase"
              />
            </div>

            {isElectric ? (
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                  Electric Motor Number
                </label>
                <input
                  type="text"
                  placeholder="e.g. MTR-48V-9912"
                  value={formData.motorNumber || ''}
                  onChange={(e) =>
                    setFormData({ ...formData, motorNumber: e.target.value.toUpperCase() })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono uppercase"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                  Engine Number (ICE / CNG)
                </label>
                <input
                  type="text"
                  placeholder="e.g. AFZB881234"
                  value={formData.engineNumber || ''}
                  onChange={(e) =>
                    setFormData({ ...formData, engineNumber: e.target.value.toUpperCase() })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono uppercase"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Colour *
              </label>
              <input
                type="text"
                value={formData.colour}
                onChange={(e) => setFormData({ ...formData, colour: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Purchase Date *
              </label>
              <input
                type="date"
                value={formData.purchaseDate}
                onChange={(e) => setFormData({ ...formData, purchaseDate: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Base Purchase Price (₹) *
              </label>
              <input
                type="number"
                value={formData.purchasePrice}
                onChange={(e) =>
                  setFormData({ ...formData, purchasePrice: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Additional Landed Costs (₹)
              </label>
              <input
                type="number"
                value={formData.additionalCosts || 0}
                onChange={(e) =>
                  setFormData({ ...formData, additionalCosts: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Battery Pack Serial Numbers (E-Rickshaw, Comma-separated)
              </label>
              <input
                type="text"
                placeholder="BAT-LFP-001, BAT-LFP-002..."
                value={batterySerialsInput}
                onChange={(e) => setBatterySerialsInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono uppercase"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Stock Location / Showroom Bay
              </label>
              <input
                type="text"
                value={formData.stockLocation || ''}
                onChange={(e) => setFormData({ ...formData, stockLocation: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
              />
            </div>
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
              disabled={loading || loadingLookups}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition shadow-sm"
            >
              {loading ? 'Adding...' : 'Add Vehicle to Inventory'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
