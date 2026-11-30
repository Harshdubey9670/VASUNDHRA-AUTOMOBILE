import React, { useState, useEffect } from 'react';
import {
  Car,
  Search,
  RefreshCw,
  Plus,
  BatteryCharging,
  Fuel,
  ExternalLink,
  MapPin,
  AlertCircle,
} from 'lucide-react';
import type {
  VehicleInventorySummary,
  VehicleStockStatus,
  VehicleType,
} from '@autodesk/shared-types';
import { listInventoryVehiclesApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { DirectStockAddModal } from './DirectStockAddModal';

interface InventoryListPageProps {
  onSelectVehicle: (id: string) => void;
}

export const InventoryListPage: React.FC<InventoryListPageProps> = ({ onSelectVehicle }) => {
  const { user } = useAuth();
  const canReceive = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const [vehicles, setVehicles] = useState<VehicleInventorySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Search
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<VehicleStockStatus | ''>('');
  const [typeFilter, setTypeFilter] = useState<VehicleType | ''>('');
  const [locationFilter, setLocationFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Modals
  const [isDirectAddModalOpen, setIsDirectAddModalOpen] = useState(false);

  const fetchVehicles = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await listInventoryVehiclesApi({
        page,
        limit: 12,
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        vehicleType: typeFilter || undefined,
        stockLocation: locationFilter.trim() || undefined,
      });
      setVehicles(res.vehicles);
      setTotalPages(res.totalPages);
      setTotalCount(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load vehicle stock');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVehicles();
  }, [page, statusFilter, typeFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchVehicles();
  };

  const getStatusBadge = (status: VehicleStockStatus) => {
    switch (status) {
      case 'IN_STOCK':
        return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300';
      case 'RESERVED':
        return 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300';
      case 'SOLD':
        return 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300';
      case 'DAMAGED':
        return 'bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-300';
      case 'RETURNED':
        return 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300';
      default:
        return 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300';
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400">
            <Car className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Rickshaw Inventory Stock
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Individual Auto-Rickshaws & E-Rickshaws with chassis, engine, and battery serials
            </p>
          </div>
        </div>

        {canReceive && (
          <button
            onClick={() => setIsDirectAddModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium transition shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Direct Stock Intake</span>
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
              placeholder="Search by chassis number, engine/motor number, vehicle code, colour..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
            />
          </div>

          <div className="flex gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as VehicleStockStatus | '');
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
            >
              <option value="">All Stock Statuses</option>
              <option value="IN_STOCK">In Stock</option>
              <option value="RESERVED">Reserved</option>
              <option value="SOLD">Sold</option>
              <option value="DAMAGED">Damaged / Repair</option>
              <option value="RETURNED">Returned to Distributor</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as VehicleType | '');
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
            >
              <option value="">All Categories</option>
              <option value="AUTO_RICKSHAW">Auto Rickshaw</option>
              <option value="E_RICKSHAW">E-Rickshaw</option>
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
                setStatusFilter('');
                setTypeFilter('');
                setLocationFilter('');
                setPage(1);
                fetchVehicles();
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

      {/* Vehicles Table */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-500">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto mb-3 text-emerald-500" />
            <p>Loading inventory units...</p>
          </div>
        ) : vehicles.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            <Car className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="text-base font-medium">No vehicles in stock</p>
            <p className="text-sm mt-1">
              {search || statusFilter || typeFilter
                ? 'Try adjusting your search criteria'
                : 'Receive stock from a purchase order or use Direct Stock Intake'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold uppercase text-slate-500">
                  <th className="py-3.5 px-4">Vehicle Identifier</th>
                  <th className="py-3.5 px-4">Model & Make</th>
                  <th className="py-3.5 px-4">Chassis / Engine / Motor</th>
                  <th className="py-3.5 px-4">Colour</th>
                  <th className="py-3.5 px-4">Location</th>
                  <th className="py-3.5 px-4">Landed Cost</th>
                  <th className="py-3.5 px-4">Stock Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                {vehicles.map((v) => (
                  <tr
                    key={v.id}
                    onClick={() => onSelectVehicle(v.id)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-700/50 transition cursor-pointer"
                  >
                    <td className="py-3.5 px-4">
                      <div className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                        {v.vehicleCode}
                      </div>
                      <div className="text-xs text-slate-400">
                        Inward: {new Date(v.receivedAt).toLocaleDateString('en-IN')}
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {v.vehicleModel.brand} {v.vehicleModel.modelName}
                      </div>
                      <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        {v.vehicleModel.vehicleType === 'E_RICKSHAW' ? (
                          <BatteryCharging className="w-3 h-3 text-emerald-500" />
                        ) : (
                          <Fuel className="w-3 h-3 text-blue-500" />
                        )}
                        <span>
                          {v.vehicleModel.variant} ({v.vehicleModel.fuelType})
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 font-mono text-xs">
                      <div className="font-bold text-slate-900 dark:text-white">
                        CH: {v.chassisNumber}
                      </div>
                      {v.engineNumber && (
                        <div className="text-slate-500">ENG: {v.engineNumber}</div>
                      )}
                      {v.motorNumber && <div className="text-slate-500">MTR: {v.motorNumber}</div>}
                    </td>

                    <td className="py-3.5 px-4 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {v.colour}
                    </td>

                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                      <div className="flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate max-w-[150px]">{v.stockLocation}</span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 font-mono font-semibold text-slate-900 dark:text-white">
                      ₹{v.landedCost.toLocaleString('en-IN')}
                    </td>

                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${getStatusBadge(
                          v.currentStatus,
                        )}`}
                      >
                        {v.currentStatus}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectVehicle(v.id);
                        }}
                        className="p-1 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {totalCount > 0 && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row justify-between items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <div>
              Showing {vehicles.length} of {totalCount} vehicle unit(s)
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
      </div>

      {/* Direct Stock Add Modal */}
      {isDirectAddModalOpen && (
        <DirectStockAddModal
          isOpen={isDirectAddModalOpen}
          onClose={() => setIsDirectAddModalOpen(false)}
          onSuccess={() => {
            setIsDirectAddModalOpen(false);
            fetchVehicles();
          }}
        />
      )}
    </div>
  );
};
