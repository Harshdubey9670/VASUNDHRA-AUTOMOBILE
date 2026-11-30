import React, { useState } from 'react';
import { X, Layers, AlertCircle } from 'lucide-react';
import type { VehicleModelCreateInput } from '@autodesk/validation';
import { createVehicleModelApi } from '../../services/api';

interface AddVehicleModelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const AddVehicleModelModal: React.FC<AddVehicleModelModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [formData, setFormData] = useState<VehicleModelCreateInput>({
    vehicleType: 'AUTO_RICKSHAW',
    brand: 'Bajaj',
    modelName: 'Compact RE',
    variant: 'CNG 4S BS-VI',
    fuelType: 'CNG',
    seatingCapacity: 'Driver + 3 Passenger',
    colourOptions: ['Golden Yellow & Black', 'Green & Yellow'],
    specifications: {
      engineDisplacementCc: 236,
      fuelTankCapacityLitres: 8,
      seatingCapacity: 'Driver + 3 Passenger',
    },
    description: '',
    status: 'ACTIVE',
  });

  const [colourInput, setColourInput] = useState('Golden Yellow & Black, Green & Yellow');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleTypeChange = (type: 'AUTO_RICKSHAW' | 'E_RICKSHAW') => {
    if (type === 'E_RICKSHAW') {
      setFormData({
        ...formData,
        vehicleType: 'E_RICKSHAW',
        brand: 'Yatri',
        modelName: 'Super L5',
        variant: 'Lithium 100Ah',
        fuelType: 'ELECTRIC',
        seatingCapacity: 'Driver + 4 Passenger',
        specifications: {
          batteryType: 'Lithium-ion LFP',
          batteryCapacityKwh: 5.12,
          motorPowerKw: 1.2,
          chargingTimeHours: 4,
          rangeKmPerCharge: 110,
        },
      });
      setColourInput('Sky Blue, Metallic Red, Yellow');
    } else {
      setFormData({
        ...formData,
        vehicleType: 'AUTO_RICKSHAW',
        brand: 'Bajaj',
        modelName: 'Compact RE',
        variant: 'CNG 4S BS-VI',
        fuelType: 'CNG',
        seatingCapacity: 'Driver + 3 Passenger',
        specifications: {
          engineDisplacementCc: 236,
          fuelTankCapacityLitres: 8,
        },
      });
      setColourInput('Golden Yellow & Black, Green & Yellow');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError(null);

      const colours = colourInput
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);

      const payload: VehicleModelCreateInput = {
        ...formData,
        brand: formData.brand.trim(),
        modelName: formData.modelName.trim(),
        variant: formData.variant.trim(),
        colourOptions: colours.length > 0 ? colours : ['Standard'],
        description: formData.description?.trim() || undefined,
      };

      await createVehicleModelApi(payload);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create vehicle model');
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
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                Add Vehicle Model (Catalogue)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Define specifications for Auto-Rickshaw or E-Rickshaw models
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
                Vehicle Category *
              </label>
              <select
                value={formData.vehicleType}
                onChange={(e) => handleTypeChange(e.target.value as 'AUTO_RICKSHAW' | 'E_RICKSHAW')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                required
              >
                <option value="AUTO_RICKSHAW">Auto Rickshaw (ICE / CNG / Petrol)</option>
                <option value="E_RICKSHAW">E-Rickshaw (Electric Powertrain)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Fuel / Powertrain Type *
              </label>
              <select
                value={formData.fuelType}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    fuelType: e.target.value as VehicleModelCreateInput['fuelType'],
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                required
              >
                {formData.vehicleType === 'E_RICKSHAW' ? (
                  <option value="ELECTRIC">Electric (EV Battery)</option>
                ) : (
                  <>
                    <option value="CNG">CNG</option>
                    <option value="PETROL">Petrol</option>
                    <option value="DIESEL">Diesel</option>
                    <option value="LPG">LPG</option>
                    <option value="ELECTRIC">Electric</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Brand / Make *
              </label>
              <input
                type="text"
                placeholder="e.g. Bajaj, Piaggio, TVS, Yatri, Mayuri"
                value={formData.brand}
                onChange={(e) => setFormData({ ...formData, brand: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Model Name *
              </label>
              <input
                type="text"
                placeholder="e.g. Compact RE, Ape City, Super L5"
                value={formData.modelName}
                onChange={(e) => setFormData({ ...formData, modelName: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Variant *
              </label>
              <input
                type="text"
                placeholder="e.g. CNG 4S, Lithium 100Ah, Lead-Acid 120Ah"
                value={formData.variant}
                onChange={(e) => setFormData({ ...formData, variant: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Seating Capacity
              </label>
              <input
                type="text"
                placeholder="Driver + 3 Passenger"
                value={formData.seatingCapacity || ''}
                onChange={(e) => setFormData({ ...formData, seatingCapacity: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Available Colours (Comma-separated)
              </label>
              <input
                type="text"
                value={colourInput}
                onChange={(e) => setColourInput(e.target.value)}
                placeholder="Golden Yellow & Black, Green & Yellow, Metallic Blue"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
              />
            </div>

            {/* Structured Specifications for E-Rickshaw vs Auto Rickshaw */}
            {formData.vehicleType === 'E_RICKSHAW' ? (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                    Battery Type & Technology
                  </label>
                  <input
                    type="text"
                    placeholder="Lithium-ion LFP / Lead Acid Tubular"
                    value={formData.specifications?.batteryType || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        specifications: {
                          ...formData.specifications,
                          batteryType: e.target.value,
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                    Range (km per full charge)
                  </label>
                  <input
                    type="number"
                    placeholder="e.g. 110"
                    value={formData.specifications?.rangeKmPerCharge || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        specifications: {
                          ...formData.specifications,
                          rangeKmPerCharge: Number(e.target.value) || undefined,
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                    Engine Displacement (CC)
                  </label>
                  <input
                    type="number"
                    placeholder="e.g. 236"
                    value={formData.specifications?.engineDisplacementCc || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        specifications: {
                          ...formData.specifications,
                          engineDisplacementCc: Number(e.target.value) || undefined,
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                    Fuel Tank Capacity (Litres / Kg)
                  </label>
                  <input
                    type="number"
                    placeholder="e.g. 8"
                    value={formData.specifications?.fuelTankCapacityLitres || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        specifications: {
                          ...formData.specifications,
                          fuelTankCapacityLitres: Number(e.target.value) || undefined,
                        },
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                  />
                </div>
              </>
            )}

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300 mb-1">
                Description / Notes
              </label>
              <textarea
                rows={2}
                value={formData.description || ''}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Special warranty terms, dealer marketing features..."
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
              disabled={loading}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition shadow-sm"
            >
              {loading ? 'Creating...' : 'Save Vehicle Model'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
