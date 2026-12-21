import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Car,
  FileText,
  Upload,
  Download,
  Trash2,
  Clock,
  History,
  Shield,
  Tag,
} from 'lucide-react';
import type { VehicleInventoryDetail, VehicleStockStatus } from '@autodesk/shared-types';
import {
  getVehicleInventoryByIdApi,
  downloadVehicleDocumentApi,
  deleteVehicleDocumentApi,
} from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { UpdateStockStatusModal } from './UpdateStockStatusModal';
import { VehicleDocUploadModal } from './VehicleDocUploadModal';

interface InventoryDetailPageProps {
  vehicleId: string;
  onBack: () => void;
}

export const InventoryDetailPage: React.FC<InventoryDetailPageProps> = ({ vehicleId, onBack }) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const isManagerOrAdmin = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const [vehicle, setVehicle] = useState<VehicleInventoryDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Modals
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [isDocUploadModalOpen, setIsDocUploadModalOpen] = useState(false);

  const fetchVehicle = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getVehicleInventoryByIdApi(vehicleId);
      setVehicle(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch vehicle profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVehicle();
  }, [vehicleId]);

  const handleDownloadDoc = async (docId: string) => {
    try {
      const res = await downloadVehicleDocumentApi(vehicleId, docId);
      window.open(res.downloadUrl, '_blank');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to download document');
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    if (!window.confirm('Delete this vehicle document/photo?')) return;
    try {
      await deleteVehicleDocumentApi(vehicleId, docId);
      setActionSuccess('Document deleted successfully');
      fetchVehicle();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete document');
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-500">
        <Car className="w-8 h-8 animate-pulse mx-auto mb-3 text-emerald-500" />
        <p>Loading vehicle profile...</p>
      </div>
    );
  }

  if (error && !vehicle) {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-4">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Inventory
        </button>
        <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-300">
          {error}
        </div>
      </div>
    );
  }

  if (!vehicle) return null;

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
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <button
        onClick={onBack}
        className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Inventory
      </button>

      {actionSuccess && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-lg text-sm text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
          <span>{actionSuccess}</span>
          <button onClick={() => setActionSuccess(null)} className="text-xs font-semibold">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Vehicle Header Card */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-start gap-4">
            <div className="p-3 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 rounded-xl">
              <Car className="w-8 h-8" />
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white font-mono">
                  {vehicle.vehicleCode}
                </h1>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${getStatusBadge(
                    vehicle.currentStatus,
                  )}`}
                >
                  {vehicle.currentStatus}
                </span>
              </div>
              <p className="text-base font-semibold text-slate-700 dark:text-slate-200 mt-1">
                {vehicle.vehicleModel.brand} {vehicle.vehicleModel.modelName} (
                {vehicle.vehicleModel.variant})
              </p>
              <div className="flex items-center gap-3 text-xs text-slate-500 mt-1 font-mono">
                <span>CHASSIS: {vehicle.chassisNumber}</span>
                <span>•</span>
                <span>COLOUR: {vehicle.colour}</span>
                <span>•</span>
                <span>YARD: {vehicle.stockLocation}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isManagerOrAdmin && vehicle.currentStatus !== 'SOLD' && (
              <button
                onClick={() => setIsStatusModalOpen(true)}
                className="flex items-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium transition shadow-sm"
              >
                <Tag className="w-4 h-4" />
                <span>Change Stock Status</span>
              </button>
            )}

            {isManagerOrAdmin && (
              <button
                onClick={() => setIsDocUploadModalOpen(true)}
                className="flex items-center gap-2 px-3 py-2 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg text-sm text-slate-700 dark:text-slate-200 transition"
              >
                <Upload className="w-4 h-4" />
                <span>Upload Document / Photo</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Valuation and Costing Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
          <span className="text-xs text-slate-400 uppercase font-semibold block">
            Base Purchase Cost
          </span>
          <span className="text-xl font-bold text-slate-900 dark:text-white font-mono mt-1 block">
            ₹{vehicle.purchasePrice.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-slate-500">Invoice price from distributor</span>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
          <span className="text-xs text-slate-400 uppercase font-semibold block">
            Landed Extra Costs
          </span>
          <span className="text-xl font-bold text-slate-900 dark:text-white font-mono mt-1 block">
            ₹{vehicle.additionalCosts.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-slate-500">Freight, transit, battery prep</span>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
          <span className="text-xs text-slate-400 uppercase font-semibold block">
            Total Landed Cost
          </span>
          <span className="text-xl font-bold text-emerald-600 dark:text-emerald-400 font-mono mt-1 block">
            ₹{vehicle.landedCost.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-slate-500">Official dealership book value</span>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
          <span className="text-xs text-slate-400 uppercase font-semibold block">
            Supplier & Inward
          </span>
          <span className="text-sm font-bold text-slate-800 dark:text-slate-200 mt-1 block truncate">
            {vehicle.supplier.companyName}
          </span>
          <span className="text-[11px] text-slate-500">
            {new Date(vehicle.receivedAt).toLocaleDateString('en-IN')}
          </span>
        </div>
      </div>

      {/* Identification & Technical Details */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-700 pb-3 flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-500" />
            <span>Physical Identifiers</span>
          </h2>

          <div className="space-y-3 text-sm">
            <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-700/50">
              <span className="text-slate-400">Chassis Number</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {vehicle.chassisNumber}
              </span>
            </div>

            {vehicle.registrationNumber && (
              <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-700/50">
                <span className="text-slate-400">Registration Number</span>
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                  {vehicle.registrationNumber}
                </span>
              </div>
            )}

            {vehicle.engineNumber && (
              <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-700/50">
                <span className="text-slate-400">Engine Number</span>
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                  {vehicle.engineNumber}
                </span>
              </div>
            )}

            {vehicle.motorNumber && (
              <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-700/50">
                <span className="text-slate-400">Motor Serial Number</span>
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                  {vehicle.motorNumber}
                </span>
              </div>
            )}

            {vehicle.batterySerialNumbers && vehicle.batterySerialNumbers.length > 0 && (
              <div>
                <span className="text-slate-400 text-xs block mb-1">Battery Serial Number(s)</span>
                <div className="flex flex-wrap gap-1.5">
                  {vehicle.batterySerialNumbers.map((b, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 font-mono text-xs bg-slate-100 dark:bg-slate-900 rounded text-slate-800 dark:text-slate-200"
                    >
                      {b}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-between py-1 border-b border-slate-50 dark:border-slate-700/50">
              <span className="text-slate-400">Stock Location</span>
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {vehicle.stockLocation}
              </span>
            </div>
          </div>
        </div>

        {/* Private Documents & Photos */}
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm space-y-4">
          <div className="flex justify-between items-center border-b border-slate-100 dark:border-slate-700 pb-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-500" />
              <span>Documents & Inspection Photos ({vehicle.documents.length})</span>
            </h2>
            {isManagerOrAdmin && (
              <button
                onClick={() => setIsDocUploadModalOpen(true)}
                className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline"
              >
                + Upload
              </button>
            )}
          </div>

          {vehicle.documents.length === 0 ? (
            <div className="p-6 text-center text-slate-400 text-xs">
              No private documents or photos uploaded yet. (Max 5MB PDF, JPEG, PNG via S3)
            </div>
          ) : (
            <div className="space-y-2">
              {vehicle.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="p-3 bg-slate-50 dark:bg-slate-900 rounded-lg flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">
                      {doc.originalFileName}
                    </p>
                    <p className="text-slate-400">
                      {doc.documentType} • {(doc.fileSize / 1024).toFixed(1)} KB •{' '}
                      {new Date(doc.uploadedAt).toLocaleDateString('en-IN')}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleDownloadDoc(doc.id)}
                      className="p-1.5 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded"
                      title="Download with temporary 15-min presigned URL"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    {isAdmin && (
                      <button
                        onClick={() => handleDeleteDoc(doc.id)}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded"
                        title="Delete Document"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Immutable Stock Movement Audit Timeline */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white text-sm uppercase tracking-wider flex items-center gap-2">
          <History className="w-4 h-4 text-slate-400" />
          <span>Immutable Stock Movement History</span>
        </div>

        <div className="p-6">
          <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
            {vehicle.movements.map((m, idx) => (
              <div key={idx} className="relative">
                <span className="absolute -left-[27px] top-1 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-800" />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <span className="font-mono text-xs">{m.previousStatus}</span>
                    <span className="text-slate-400">→</span>
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-semibold ${getStatusBadge(
                        m.newStatus,
                      )}`}
                    >
                      {m.newStatus}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 flex items-center gap-1 font-mono">
                    <Clock className="w-3 h-3" />
                    <span>{new Date(m.timestamp).toLocaleString('en-IN')}</span>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Reason: {m.reason}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Authorized staff: {m.changedBy?.name || 'Staff'}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Change Status Modal */}
      {isStatusModalOpen && (
        <UpdateStockStatusModal
          vehicle={vehicle}
          isOpen={isStatusModalOpen}
          onClose={() => setIsStatusModalOpen(false)}
          onSuccess={() => {
            setIsStatusModalOpen(false);
            setActionSuccess('Stock status updated successfully');
            fetchVehicle();
          }}
        />
      )}

      {/* Document Upload Modal */}
      {isDocUploadModalOpen && (
        <VehicleDocUploadModal
          vehicleId={vehicle.id}
          isOpen={isDocUploadModalOpen}
          onClose={() => setIsDocUploadModalOpen(false)}
          onSuccess={() => {
            setIsDocUploadModalOpen(false);
            setActionSuccess('Document uploaded securely to private storage');
            fetchVehicle();
          }}
        />
      )}
    </div>
  );
};
