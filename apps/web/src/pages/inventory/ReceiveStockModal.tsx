import React, { useState } from 'react';
import { X, PackageCheck, AlertCircle, Plus, Trash2 } from 'lucide-react';
import type { PurchaseEntryDetail } from '@autodesk/shared-types';
import type { PurchaseReceiveInput } from '@autodesk/validation';
import { receiveStockApi } from '../../services/api';

interface ReceiveStockModalProps {
  purchase: PurchaseEntryDetail;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const ReceiveStockModal: React.FC<ReceiveStockModalProps> = ({
  purchase,
  isOpen,
  onClose,
  onSuccess,
}) => {
  // Find which items still have unreceived units
  const pendingItems = purchase.vehicleItems.filter(
    (it) => it.orderedQuantity > it.receivedQuantity,
  );

  const [receivedDate, setReceivedDate] = useState(new Date().toISOString().slice(0, 10));
  const [stockLocation, setStockLocation] = useState('Main Showroom, Sultanpur');
  const [receivingNotes, setReceivingNotes] = useState('');

  // Initial unit entry based on first pending item
  const firstItem = pendingItems[0] || purchase.vehicleItems[0];
  const [units, setUnits] = useState<
    Array<{
      vehicleModelId: string;
      chassisNumber: string;
      registrationNumber?: string;
      engineNumber?: string;
      motorNumber?: string;
      batterySerialNumbers: string[];
      colour: string;
      purchasePrice: number;
      additionalCosts: number;
      stockLocation: string;
    }>
  >([
    {
      vehicleModelId: firstItem?.vehicleModelId || '',
      chassisNumber: '',
      registrationNumber: '',
      engineNumber: '',
      motorNumber: '',
      batterySerialNumbers: [],
      colour: firstItem?.colour || 'Standard',
      purchasePrice: firstItem?.unitPurchasePrice || 150000,
      additionalCosts: 0,
      stockLocation: 'Main Showroom, Sultanpur',
    },
  ]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleAddUnit = () => {
    setUnits([
      ...units,
      {
        vehicleModelId: firstItem?.vehicleModelId || '',
        chassisNumber: '',
        registrationNumber: '',
        engineNumber: '',
        motorNumber: '',
        batterySerialNumbers: [],
        colour: firstItem?.colour || 'Standard',
        purchasePrice: firstItem?.unitPurchasePrice || 150000,
        additionalCosts: 0,
        stockLocation,
      },
    ]);
  };

  const handleRemoveUnit = (idx: number) => {
    if (units.length <= 1) return;
    setUnits(units.filter((_, i) => i !== idx));
  };

  const handleUnitChange = (idx: number, field: string, val: unknown) => {
    const next = [...units];
    next[idx] = { ...next[idx], [field]: val };
    setUnits(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError(null);

      // Validate chassis numbers
      for (const u of units) {
        if (!u.chassisNumber || u.chassisNumber.trim().length < 4) {
          throw new Error('All vehicles must have a valid chassis number (min 4 characters)');
        }
      }

      const payload: PurchaseReceiveInput = {
        receivedDate,
        receivingNotes: receivingNotes.trim() || undefined,
        receivedVehicles: units.map((u) => ({
          vehicleModelId: u.vehicleModelId,
          chassisNumber: u.chassisNumber.trim().toUpperCase(),
          registrationNumber: u.registrationNumber?.trim().toUpperCase() || undefined,
          engineNumber: u.engineNumber?.trim().toUpperCase() || undefined,
          motorNumber: u.motorNumber?.trim().toUpperCase() || undefined,
          batterySerialNumbers: u.batterySerialNumbers,
          colour: u.colour.trim(),
          purchasePrice: Number(u.purchasePrice),
          additionalCosts: Number(u.additionalCosts) || 0,
          stockLocation: u.stockLocation.trim(),
        })),
      };

      await receiveStockApi(purchase.id, payload);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stock receipt failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-4xl w-full border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden my-8">
        <div className="flex items-center justify-between p-6 border-b border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 rounded-lg">
              <PackageCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                Receive Physical Stock Inward
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Purchase Order: {purchase.purchaseCode} • Supplier: {purchase.supplier.companyName}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg flex items-center gap-2 text-sm text-red-700 dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Receipt Date *
              </label>
              <input
                type="date"
                value={receivedDate}
                onChange={(e) => setReceivedDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Receiving Yard / Location *
              </label>
              <input
                type="text"
                value={stockLocation}
                onChange={(e) => setStockLocation(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                required
              />
            </div>
          </div>

          {/* Units receiving container */}
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                Individual Physical Units to Receive ({units.length})
              </span>
              <button
                type="button"
                onClick={handleAddUnit}
                className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> Add Another Unit
              </button>
            </div>

            <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
              {units.map((unit, idx) => {
                const selectedModel = purchase.vehicleItems.find(
                  (it) => it.vehicleModelId === unit.vehicleModelId,
                )?.vehicleModel;
                const isElectric = selectedModel?.vehicleType === 'E_RICKSHAW';

                return (
                  <div
                    key={idx}
                    className="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3"
                  >
                    <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-slate-800">
                      <span className="text-xs font-bold text-slate-600 dark:text-slate-400">
                        Vehicle Unit #{idx + 1}
                      </span>
                      <button
                        type="button"
                        disabled={units.length <= 1}
                        onClick={() => handleRemoveUnit(idx)}
                        className="text-slate-400 hover:text-rose-500 disabled:opacity-30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Model *
                        </label>
                        <select
                          value={unit.vehicleModelId}
                          onChange={(e) => {
                            const modId = e.target.value;
                            const it = purchase.vehicleItems.find(
                              (item) => item.vehicleModelId === modId,
                            );
                            handleUnitChange(idx, 'vehicleModelId', modId);
                            if (it) {
                              handleUnitChange(idx, 'purchasePrice', it.unitPurchasePrice);
                              handleUnitChange(idx, 'colour', it.colour);
                            }
                          }}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          required
                        >
                          {purchase.vehicleItems.map((item, i) => (
                            <option key={i} value={item.vehicleModelId}>
                              {item.vehicleModel?.brand} {item.vehicleModel?.modelName} (
                              {item.vehicleModel?.variant})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Chassis Number *
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. MD2A22AY4NC12345"
                          value={unit.chassisNumber}
                          onChange={(e) =>
                            handleUnitChange(idx, 'chassisNumber', e.target.value.toUpperCase())
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono uppercase"
                          required
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Registration # (Optional)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. UP44AB1234"
                          value={unit.registrationNumber || ''}
                          onChange={(e) =>
                            handleUnitChange(
                              idx,
                              'registrationNumber',
                              e.target.value.toUpperCase(),
                            )
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono uppercase"
                        />
                      </div>

                      {isElectric ? (
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                            Electric Motor Number
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. MTR-48V-10294"
                            value={unit.motorNumber || ''}
                            onChange={(e) =>
                              handleUnitChange(idx, 'motorNumber', e.target.value.toUpperCase())
                            }
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono uppercase"
                          />
                        </div>
                      ) : (
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                            Engine Number (ICE / CNG)
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. AFZB123456"
                            value={unit.engineNumber || ''}
                            onChange={(e) =>
                              handleUnitChange(idx, 'engineNumber', e.target.value.toUpperCase())
                            }
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono uppercase"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Colour *
                        </label>
                        <input
                          type="text"
                          value={unit.colour}
                          onChange={(e) => handleUnitChange(idx, 'colour', e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          required
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Base Purchase Cost (₹)
                        </label>
                        <input
                          type="number"
                          value={unit.purchasePrice}
                          onChange={(e) =>
                            handleUnitChange(idx, 'purchasePrice', Number(e.target.value))
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                          required
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Landed Extra Cost (₹)
                        </label>
                        <input
                          type="number"
                          value={unit.additionalCosts}
                          onChange={(e) =>
                            handleUnitChange(idx, 'additionalCosts', Number(e.target.value))
                          }
                          placeholder="0"
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
              Receiving Notes / Inspection Comments
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Inspected battery state of charge, minor bumper scratch on 1 unit..."
              value={receivingNotes}
              onChange={(e) => setReceivingNotes(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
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
              disabled={loading}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition shadow-sm"
            >
              {loading ? 'Receiving Stock...' : 'Confirm Stock Receipt'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
