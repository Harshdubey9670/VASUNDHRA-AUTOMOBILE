import React, { useState, useEffect } from 'react';
import { X, FileSpreadsheet, Plus, Trash2, AlertCircle } from 'lucide-react';
import type { PurchaseEntryCreateInput } from '@autodesk/validation';
import type { SupplierSummary, VehicleModelSummary } from '@autodesk/shared-types';
import { listSuppliersApi, listVehicleModelsApi, createPurchaseEntryApi } from '../../services/api';

interface CreatePurchaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const CreatePurchaseModal: React.FC<CreatePurchaseModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [suppliers, setSuppliers] = useState<SupplierSummary[]>([]);
  const [models, setModels] = useState<VehicleModelSummary[]>([]);
  const [loadingLookups, setLoadingLookups] = useState(true);

  const [supplierId, setSupplierId] = useState('');
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [transportCost, setTransportCost] = useState(0);
  const [otherCharges, setOtherCharges] = useState(0);
  const [notes, setNotes] = useState('');

  // Items
  const [items, setItems] = useState<
    Array<{
      vehicleModelId: string;
      orderedQuantity: number;
      unitPurchasePrice: number;
      colour: string;
      notes?: string;
    }>
  >([
    {
      vehicleModelId: '',
      orderedQuantity: 2,
      unitPurchasePrice: 215000,
      colour: 'Golden Yellow & Black',
    },
  ]);

  const [allowDuplicateInvoice, setAllowDuplicateInvoice] = useState(false);
  const [duplicateInvoiceReason, setDuplicateInvoiceReason] = useState('');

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
            setSupplierId(supRes.suppliers[0].id);
          }
          if (modRes.models.length > 0) {
            setItems([
              {
                vehicleModelId: modRes.models[0].id,
                orderedQuantity: 2,
                unitPurchasePrice: 215000,
                colour: modRes.models[0].colourOptions?.[0] || 'Standard',
              },
            ]);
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

  const handleAddItem = () => {
    const firstModel = models[0];
    setItems([
      ...items,
      {
        vehicleModelId: firstModel ? firstModel.id : '',
        orderedQuantity: 1,
        unitPurchasePrice: 150000,
        colour: firstModel?.colourOptions?.[0] || 'Standard',
      },
    ]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    setItems(items.filter((_, i) => i !== index));
  };

  const handleItemChange = (index: number, field: string, value: string | number) => {
    const next = [...items];
    next[index] = { ...next[index], [field]: value };
    setItems(next);
  };

  const subtotal = items.reduce(
    (sum, it) => sum + Number(it.orderedQuantity || 0) * Number(it.unitPurchasePrice || 0),
    0,
  );
  const totalCost = subtotal + Number(transportCost || 0) + Number(otherCharges || 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError(null);

      if (!supplierId) {
        throw new Error('Please select a supplier');
      }

      if (items.some((it) => !it.vehicleModelId || it.orderedQuantity <= 0)) {
        throw new Error('Please select valid vehicle models and quantities');
      }

      const payload: PurchaseEntryCreateInput = {
        supplierId,
        supplierInvoiceNumber: supplierInvoiceNumber.trim(),
        invoiceDate,
        expectedDeliveryDate: expectedDeliveryDate || undefined,
        vehicleItems: items.map((it) => ({
          vehicleModelId: it.vehicleModelId,
          orderedQuantity: Number(it.orderedQuantity),
          unitPurchasePrice: Number(it.unitPurchasePrice),
          colour: it.colour.trim(),
          notes: it.notes?.trim() || undefined,
        })),
        transportCost: Number(transportCost) || 0,
        otherCharges: Number(otherCharges) || 0,
        allowDuplicateInvoice,
        duplicateInvoiceReason: allowDuplicateInvoice ? duplicateInvoiceReason.trim() : undefined,
        notes: notes.trim() || undefined,
      };

      await createPurchaseEntryApi(payload);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record purchase entry');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-3xl w-full border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden my-8">
        <div className="flex items-center justify-between p-6 border-b border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-100 dark:bg-blue-900/40 text-blue-600 rounded-lg">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                New Purchase Order Entry
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Record supplier invoice and items before physical receiving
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

          {/* Supplier and Invoice Meta */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Supplier *
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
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
                Supplier Invoice No. *
              </label>
              <input
                type="text"
                placeholder="e.g. INV-2026-8812"
                value={supplierInvoiceNumber}
                onChange={(e) => setSupplierInvoiceNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Invoice Date *
              </label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                required
              />
            </div>
          </div>

          {/* Vehicle Items Table */}
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Vehicle Items Ordered
              </h3>
              <button
                type="button"
                onClick={handleAddItem}
                className="flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> Add Another Model
              </button>
            </div>

            <div className="space-y-3">
              {items.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                >
                  <div className="md:col-span-4">
                    <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">
                      Model & Variant *
                    </label>
                    <select
                      value={item.vehicleModelId}
                      onChange={(e) => handleItemChange(idx, 'vehicleModelId', e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                      required
                    >
                      {models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.brand} {m.modelName} ({m.variant})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">
                      Qty *
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={item.orderedQuantity}
                      onChange={(e) =>
                        handleItemChange(idx, 'orderedQuantity', Number(e.target.value))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white font-mono"
                      required
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">
                      Unit Price (₹) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={item.unitPurchasePrice}
                      onChange={(e) =>
                        handleItemChange(idx, 'unitPurchasePrice', Number(e.target.value))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white font-mono"
                      required
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-semibold uppercase text-slate-400 mb-1">
                      Colour *
                    </label>
                    <input
                      type="text"
                      value={item.colour}
                      onChange={(e) => handleItemChange(idx, 'colour', e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                      required
                    />
                  </div>

                  <div className="md:col-span-1 flex justify-center pt-4 md:pt-0">
                    <button
                      type="button"
                      disabled={items.length <= 1}
                      onClick={() => handleRemoveItem(idx)}
                      className="p-1.5 text-slate-400 hover:text-rose-500 disabled:opacity-30 rounded-lg transition"
                      title="Remove item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Expected Delivery Date (Optional)
              </label>
              <input
                type="date"
                value={expectedDeliveryDate}
                onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Order Notes
              </label>
              <input
                type="text"
                placeholder="Dispatch terms, lorry receipt details..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Transport / Freight Cost (₹)
              </label>
              <input
                type="number"
                min={0}
                value={transportCost}
                onChange={(e) => setTransportCost(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Other Unloading Charges (₹)
              </label>
              <input
                type="number"
                min={0}
                value={otherCharges}
                onChange={(e) => setOtherCharges(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-mono"
              />
            </div>

            <div className="p-3 bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-200 dark:border-blue-800">
              <span className="text-xs text-blue-600 dark:text-blue-400 font-semibold uppercase block">
                Total Purchase Order Value
              </span>
              <span className="text-xl font-bold text-blue-900 dark:text-blue-100 font-mono">
                ₹{totalCost.toLocaleString('en-IN')}
              </span>
              <span className="text-[11px] text-slate-500 block">
                Subtotal: ₹{subtotal.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {/* Optional Duplicate Invoice Override */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-700">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={allowDuplicateInvoice}
                onChange={(e) => setAllowDuplicateInvoice(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300">
                Override duplicate invoice detection (if supplier split invoice into batches)
              </span>
            </label>
            {allowDuplicateInvoice && (
              <input
                type="text"
                placeholder="Reason for duplicate invoice override..."
                value={duplicateInvoiceReason}
                onChange={(e) => setDuplicateInvoiceReason(e.target.value)}
                className="mt-2 w-full px-3 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                required={allowDuplicateInvoice}
              />
            )}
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
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition shadow-sm"
            >
              {loading ? 'Recording...' : 'Create Purchase Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
