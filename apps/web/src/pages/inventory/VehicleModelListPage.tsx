import React, { useState, useEffect } from 'react';
import {
  Car,
  Plus,
  Search,
  RefreshCw,
  Fuel,
  BatteryCharging,
  Layers,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import type { VehicleModelSummary, VehicleType, FuelType } from '@autodesk/shared-types';
import { listVehicleModelsApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { AddVehicleModelModal } from './AddVehicleModelModal';

interface VehicleModelListPageProps {
  onSelectModel: (id: string) => void;
}

export const VehicleModelListPage: React.FC<VehicleModelListPageProps> = ({ onSelectModel }) => {
  const { user } = useAuth();
  const canCreate = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const [models, setModels] = useState<VehicleModelSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Search
  const [search, setSearch] = useState('');
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState<VehicleType | ''>('');
  const [fuelTypeFilter, setFuelTypeFilter] = useState<FuelType | ''>('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const fetchModels = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await listVehicleModelsApi({
        page,
        limit: 12,
        search: search.trim() || undefined,
        vehicleType: vehicleTypeFilter || undefined,
        fuelType: fuelTypeFilter || undefined,
      });
      setModels(res.models);
      setTotalPages(res.totalPages);
      setTotalCount(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load vehicle catalogue');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchModels();
  }, [page, vehicleTypeFilter, fuelTypeFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchModels();
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400">
            <Layers className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Vehicle Catalogue (Models)
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Master models, specifications, and fuel configurations for Auto & E-Rickshaws
            </p>
          </div>
        </div>

        {canCreate && (
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium transition shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Add Vehicle Model</span>
          </button>
        )}
      </div>

      {/* Search and Filters */}
      <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by brand, model name, variant, or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex gap-2">
            <select
              value={vehicleTypeFilter}
              onChange={(e) => {
                setVehicleTypeFilter(e.target.value as VehicleType | '');
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
            >
              <option value="">All Categories</option>
              <option value="AUTO_RICKSHAW">Auto Rickshaw (ICE / CNG)</option>
              <option value="E_RICKSHAW">E-Rickshaw (Electric)</option>
            </select>

            <select
              value={fuelTypeFilter}
              onChange={(e) => {
                setFuelTypeFilter(e.target.value as FuelType | '');
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
            >
              <option value="">All Powertrains</option>
              <option value="ELECTRIC">Electric (EV)</option>
              <option value="CNG">CNG</option>
              <option value="PETROL">Petrol</option>
              <option value="DIESEL">Diesel</option>
              <option value="LPG">LPG</option>
            </select>

            <button
              type="submit"
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 rounded-lg text-sm font-medium transition"
            >
              Filter
            </button>

            <button
              type="button"
              onClick={() => {
                setSearch('');
                setVehicleTypeFilter('');
                setFuelTypeFilter('');
                setPage(1);
                fetchModels();
              }}
              className="p-2 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
              title="Reset"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>

      {/* Error state */}
      {error && (
        <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg flex items-center gap-3 text-red-800 dark:text-red-300">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <p className="text-sm">{error}</p>
        </div>
      )}

      {/* Models Grid Cards */}
      {loading ? (
        <div className="p-12 text-center text-slate-500">
          <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-3 text-emerald-500" />
          <p>Loading vehicle models...</p>
        </div>
      ) : models.length === 0 ? (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-12 text-center text-slate-500">
          <Car className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="text-base font-medium">No vehicle models found</p>
          <p className="text-sm mt-1">
            {search || vehicleTypeFilter || fuelTypeFilter
              ? 'Try modifying your search or filter parameters'
              : 'Add your first Auto-Rickshaw or E-Rickshaw model to populate the showroom catalogue'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {models.map((m) => (
            <div
              key={m.id}
              onClick={() => onSelectModel(m.id)}
              className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm hover:border-emerald-500 dark:hover:border-emerald-500 transition cursor-pointer flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                      {m.brand}
                    </span>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                      {m.modelName}
                    </h3>
                    <p className="text-xs text-slate-500 font-mono">{m.variant}</p>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded text-xs font-semibold ${
                      m.vehicleType === 'E_RICKSHAW'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300'
                        : 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300'
                    }`}
                  >
                    {m.vehicleType === 'E_RICKSHAW' ? 'E-Rickshaw' : 'Auto Rickshaw'}
                  </span>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-700 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-center gap-1">
                    {m.fuelType === 'ELECTRIC' ? (
                      <BatteryCharging className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Fuel className="w-3.5 h-3.5 text-blue-500" />
                    )}
                    <span>{m.fuelType}</span>
                  </div>

                  {m.seatingCapacity && (
                    <div className="text-slate-400">| Seating: {m.seatingCapacity}</div>
                  )}

                  <div className="ml-auto">
                    <span
                      className={`inline-block w-2 h-2 rounded-full mr-1.5 ${
                        m.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-rose-500'
                      }`}
                    />
                    <span className="text-slate-500">{m.status}</span>
                  </div>
                </div>

                {/* Available Colours */}
                {m.colourOptions && m.colourOptions.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {m.colourOptions.map((c, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 bg-slate-100 dark:bg-slate-700/60 rounded text-[11px] text-slate-600 dark:text-slate-300"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-700 flex justify-between items-center text-xs text-slate-400 font-mono">
                <span>{m.modelCode}</span>
                <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-sans font-medium">
                  View specs & stock <ExternalLink className="w-3 h-3" />
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination Footer */}
      {totalCount > 0 && (
        <div className="p-4 border-t border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row justify-between items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <div>
            Showing {models.length} of {totalCount} model(s)
          </div>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
            >
              Previous
            </button>
            <span className="px-2">
              Page {page} of {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Add Modal */}
      {isAddModalOpen && (
        <AddVehicleModelModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onSuccess={() => {
            setIsAddModalOpen(false);
            fetchModels();
          }}
        />
      )}
    </div>
  );
};
