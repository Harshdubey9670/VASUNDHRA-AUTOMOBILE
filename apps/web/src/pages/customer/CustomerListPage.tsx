import React, { useState, useEffect } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Alert } from '../../components/ui/Alert';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { listCustomersApi, archiveCustomerApi } from '../../services/api';
import type { CustomerSummary, CustomerType, KycStatus } from '@autodesk/shared-types';
import { useAuth } from '../../context/AuthContext';
import { AddCustomerModal } from './AddCustomerModal';
import {
  Users,
  UserPlus,
  Search,
  Eye,
  ShieldCheck,
  ShieldAlert,
  Clock,
  Building2,
  User,
  Phone,
  MapPin,
  Archive,
  RefreshCw,
} from 'lucide-react';

interface CustomerListPageProps {
  onSelectCustomer: (customerId: string) => void;
}

export const CustomerListPage: React.FC<CustomerListPageProps> = ({ onSelectCustomer }) => {
  const { user } = useAuth();
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [customerType, setCustomerType] = useState<string>('ALL');
  const [kycStatus, setKycStatus] = useState<string>('ALL');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const isAdmin = user?.role === 'ADMIN';

  const fetchCustomers = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await listCustomersApi({
        page,
        limit: 15,
        search: search.trim() || undefined,
        customerType: customerType !== 'ALL' ? (customerType as CustomerType) : undefined,
        kycStatus: kycStatus !== 'ALL' ? (kycStatus as KycStatus) : undefined,
      });
      setCustomers(res.customers);
      if (res.meta) {
        setTotalPages(res.meta.totalPages);
        setTotalCount(res.meta.total);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load customer list.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, [page, customerType, kycStatus]);

  // Debounced search trigger
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      fetchCustomers();
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const handleArchive = async (id: string, name: string, code: string) => {
    if (!confirm(`Are you sure you want to archive customer ${name} (${code})?`)) {
      return;
    }
    try {
      await archiveCustomerApi(id);
      setActionSuccess(`Customer ${name} archived.`);
      fetchCustomers();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to archive customer.');
    }
  };

  const renderKycBadge = (status: KycStatus) => {
    switch (status) {
      case 'VERIFIED':
        return (
          <Badge variant="success" size="sm">
            <ShieldCheck className="w-3 h-3 mr-1" /> Verified
          </Badge>
        );
      case 'PENDING':
        return (
          <Badge variant="warning" size="sm">
            <Clock className="w-3 h-3 mr-1" /> Pending
          </Badge>
        );
      case 'REJECTED':
        return (
          <Badge variant="error" size="sm">
            <ShieldAlert className="w-3 h-3 mr-1" /> Rejected
          </Badge>
        );
      case 'EXPIRED':
        return (
          <Badge variant="neutral" size="sm">
            Expired
          </Badge>
        );
      default:
        return (
          <Badge variant="neutral" size="sm">
            Not Started
          </Badge>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Users className="w-6 h-6 text-brand-600" />
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              Customer Registry & KYC
            </h1>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Sultanpur dealership customer records, contact coordinates, and identity document
            processing.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={fetchCustomers} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>

          <Button variant="primary" size="sm" onClick={() => setIsAddModalOpen(true)}>
            <UserPlus className="w-4 h-4 mr-1.5" />
            Register Customer
          </Button>
        </div>
      </div>

      {actionSuccess && (
        <Alert variant="success" onClose={() => setActionSuccess(null)}>
          {actionSuccess}
        </Alert>
      )}

      {error && (
        <Alert variant="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Filter and Search Bar */}
      <Card>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
            <input
              type="text"
              placeholder="Search by customer name, mobile number, or code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div>
            <select
              value={customerType}
              onChange={(e) => {
                setCustomerType(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="ALL">All Categories</option>
              <option value="INDIVIDUAL">Individual / Driver</option>
              <option value="BUSINESS">Business / Fleet</option>
            </select>
          </div>

          <div>
            <select
              value={kycStatus}
              onChange={(e) => {
                setKycStatus(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="ALL">All KYC Statuses</option>
              <option value="NOT_STARTED">Not Started</option>
              <option value="PENDING">Pending Review</option>
              <option value="VERIFIED">Verified</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Customer Registry Table */}
      <Card>
        {loading && customers.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 space-y-3">
            <LoadingSpinner size="lg" />
            <div className="text-sm text-slate-500">Loading customer records...</div>
          </div>
        ) : customers.length > 0 ? (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Customer Code</th>
                    <th className="px-4 py-3">Customer Name</th>
                    <th className="px-4 py-3">Contact No.</th>
                    <th className="px-4 py-3">Location / Pincode</th>
                    <th className="px-4 py-3">KYC Status</th>
                    <th className="px-4 py-3">Registered</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {customers.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => onSelectCustomer(c.id)}
                      className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-850/70 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-brand-600 dark:text-brand-400">
                        {c.customerCode}
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {c.fullName}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500">
                          {c.customerType === 'BUSINESS' ? (
                            <span className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
                              <Building2 className="w-3 h-3 text-brand-500" />
                              {c.businessName || 'Business Entity'}
                            </span>
                          ) : (
                            <span className="flex items-center gap-1">
                              <User className="w-3 h-3 text-slate-400" />
                              Individual
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300 font-medium">
                        <div className="flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          <span>+91 {c.primaryPhone}</span>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        <div className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>
                            {c.address.locality || c.address.city}, {c.address.pincode}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3">{renderKycBadge(c.kycStatus)}</td>

                      <td className="px-4 py-3 text-xs text-slate-500">
                        {new Date(c.createdAt).toLocaleDateString()}
                      </td>

                      <td
                        className="px-4 py-3 text-right space-x-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onSelectCustomer(c.id)}
                        >
                          <Eye className="w-3.5 h-3.5 mr-1" />
                          View
                        </Button>

                        {isAdmin && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleArchive(c.id, c.fullName, c.customerCode)}
                            title="Archive customer"
                          >
                            <Archive className="w-3.5 h-3.5 text-rose-500" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              <div>
                Showing {customers.length} of {totalCount} registered customers
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span>
                  Page {page} of {totalPages || 1}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 text-slate-500">
            <Users className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
            <div className="font-medium text-slate-800 dark:text-slate-200 text-base">
              No Customers Found
            </div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-4">
              {search || customerType !== 'ALL' || kycStatus !== 'ALL'
                ? 'No customer matched the current search or filters. Try adjusting criteria.'
                : 'Get started by registering your first auto-rickshaw or e-rickshaw customer in Sultanpur.'}
            </p>
            <Button variant="primary" size="sm" onClick={() => setIsAddModalOpen(true)}>
              <UserPlus className="w-4 h-4 mr-1.5" />
              Register First Customer
            </Button>
          </div>
        )}
      </Card>

      {/* Add Customer Modal */}
      <AddCustomerModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSuccess={(newCustomer) => {
          setIsAddModalOpen(false);
          setActionSuccess(`Customer ${newCustomer.fullName} registered successfully.`);
          fetchCustomers();
        }}
      />
    </div>
  );
};
