import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Building2,
  Phone,
  Mail,
  MapPin,
  DollarSign,
  PackageCheck,
  Edit2,
  Trash2,
  CheckCircle2,
  Ban,
} from 'lucide-react';
import type { SupplierDetail } from '@autodesk/shared-types';
import { getSupplierByIdApi, updateSupplierStatusApi, deleteSupplierApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { EditSupplierModal } from './EditSupplierModal';

interface SupplierDetailPageProps {
  supplierId: string;
  onBack: () => void;
}

export const SupplierDetailPage: React.FC<SupplierDetailPageProps> = ({ supplierId, onBack }) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const isManagerOrAdmin = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const [supplier, setSupplier] = useState<SupplierDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const fetchSupplier = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getSupplierByIdApi(supplierId);
      setSupplier(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch supplier details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSupplier();
  }, [supplierId]);

  const handleToggleStatus = async () => {
    if (!supplier) return;
    const targetStatus = supplier.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const confirmMsg =
      targetStatus === 'INACTIVE'
        ? 'Are you sure you want to deactivate this supplier? Inactive suppliers cannot be selected for new purchase orders.'
        : 'Re-activate this supplier?';

    if (!window.confirm(confirmMsg)) return;

    try {
      setActionLoading(true);
      setError(null);
      await updateSupplierStatusApi(supplier.id, {
        status: targetStatus,
        reason: `Status toggled to ${targetStatus} by authorized user`,
      });
      setActionSuccess(`Supplier status successfully changed to ${targetStatus}`);
      fetchSupplier();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!supplier) return;
    if (
      !window.confirm(
        `Are you sure you want to delete supplier '${supplier.companyName}'? This will fail if purchase orders or vehicle inventory exist for this supplier.`,
      )
    ) {
      return;
    }

    try {
      setActionLoading(true);
      setError(null);
      await deleteSupplierApi(supplier.id);
      alert('Supplier deleted successfully');
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete supplier');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-500">
        <Building2 className="w-8 h-8 animate-pulse mx-auto mb-3 text-blue-500" />
        <p>Loading supplier profile...</p>
      </div>
    );
  }

  if (error && !supplier) {
    return (
      <div className="p-6 max-w-4xl mx-auto space-y-4">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Suppliers
        </button>
        <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-300">
          {error}
        </div>
      </div>
    );
  }

  if (!supplier) return null;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Top back navigation */}
      <button
        onClick={onBack}
        className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Suppliers
      </button>

      {/* Action alerts */}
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

      {/* Header Profile Card */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-start gap-4">
            <div className="p-3 bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 rounded-xl">
              <Building2 className="w-8 h-8" />
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                  {supplier.companyName}
                </h1>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    supplier.status === 'ACTIVE'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300'
                      : 'bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-300'
                  }`}
                >
                  {supplier.status}
                </span>
                <span className="bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded text-xs font-mono">
                  {supplier.supplierType}
                </span>
              </div>
              <p className="text-xs text-slate-400 font-mono mt-0.5">
                CODE: {supplier.supplierCode} | Sultanpur Dealership Branch
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {isManagerOrAdmin && (
              <button
                onClick={() => setIsEditModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
              >
                <Edit2 className="w-4 h-4" />
                <span>Edit Profile</span>
              </button>
            )}

            {isAdmin && (
              <button
                disabled={actionLoading}
                onClick={handleToggleStatus}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                  supplier.status === 'ACTIVE'
                    ? 'border border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300'
                    : 'border border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300'
                }`}
              >
                {supplier.status === 'ACTIVE' ? (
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
                title="Delete supplier record (blocked if purchases exist)"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Real Aggregate Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
            <span>Purchase Orders</span>
            <PackageCheck className="w-4 h-4 text-blue-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {supplier.purchaseCount}
          </div>
          <p className="text-xs text-slate-400 mt-1">Total purchase batches recorded</p>
        </div>

        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
            <span>Total Purchased Value</span>
            <DollarSign className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            ₹{supplier.totalPurchasedValue.toLocaleString('en-IN')}
          </div>
          <p className="text-xs text-slate-400 mt-1">Calculated from verified purchase invoices</p>
        </div>

        <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
            <span>Vehicles In Stock</span>
            <Building2 className="w-4 h-4 text-purple-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {supplier.activeVehiclesInStock}
          </div>
          <p className="text-xs text-slate-400 mt-1">Currently in Sultanpur showroom stock</p>
        </div>
      </div>

      {/* Details Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Contact & Legal Information */}
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-700 pb-3">
            Contact & Registration
          </h2>

          <div className="space-y-3 text-sm">
            <div>
              <span className="text-slate-400 text-xs uppercase block">Contact Representative</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {supplier.contactPerson}
              </span>
            </div>

            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <Phone className="w-4 h-4 text-slate-400" />
              <span>{supplier.phone}</span>
              {supplier.alternatePhone && (
                <span className="text-slate-400 text-xs">({supplier.alternatePhone})</span>
              )}
            </div>

            {supplier.email && (
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <Mail className="w-4 h-4 text-slate-400" />
                <a href={`mailto:${supplier.email}`} className="text-blue-600 hover:underline">
                  {supplier.email}
                </a>
              </div>
            )}

            <div>
              <span className="text-slate-400 text-xs uppercase block">GSTIN Number</span>
              {supplier.gstin ? (
                <span className="font-mono text-sm font-semibold bg-slate-100 dark:bg-slate-900 px-2 py-0.5 rounded text-slate-900 dark:text-slate-100">
                  {supplier.gstin}
                </span>
              ) : (
                <span className="text-slate-400 text-xs">Unregistered Supplier</span>
              )}
            </div>
          </div>
        </div>

        {/* Address and Terms */}
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-700 pb-3">
            Operating Location & Notes
          </h2>

          <div className="space-y-3 text-sm">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-slate-400 mt-1 shrink-0" />
              <div>
                <p className="text-slate-800 dark:text-slate-200">{supplier.address.addressLine}</p>
                <p className="text-slate-500 text-xs">
                  {supplier.city}, {supplier.state} - {supplier.pincode}
                </p>
              </div>
            </div>

            {supplier.notes && (
              <div>
                <span className="text-slate-400 text-xs uppercase block mb-1">
                  Procurement Notes
                </span>
                <p className="p-3 bg-slate-50 dark:bg-slate-900 rounded-lg text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {supplier.notes}
                </p>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 dark:border-slate-700 text-xs text-slate-400 space-y-1">
              <div>Created: {new Date(supplier.createdAt).toLocaleString('en-IN')}</div>
              <div>Last Updated: {new Date(supplier.updatedAt).toLocaleString('en-IN')}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Edit Modal */}
      {isEditModalOpen && (
        <EditSupplierModal
          supplier={supplier}
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSuccess={() => {
            setIsEditModalOpen(false);
            setActionSuccess('Supplier updated successfully');
            fetchSupplier();
          }}
        />
      )}
    </div>
  );
};
