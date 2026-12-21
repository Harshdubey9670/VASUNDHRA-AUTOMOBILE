import React, { useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { listSalesApi, downloadInvoicePdfApi } from '../../services/api';
import type {
  SaleSummary,
  SaleStatus,
  SaleType,
  PaymentStatus,
  VehicleType,
} from '@autodesk/shared-types';
import { Plus, Search, FileText, Download, BarChart2, Eye } from 'lucide-react';

interface SalesListPageProps {
  onSelectSale: (id: string) => void;
  onCreateSale: () => void;
  onViewDashboard: () => void;
}

export const SalesListPage: React.FC<SalesListPageProps> = ({
  onSelectSale,
  onCreateSale,
  onViewDashboard,
}) => {
  const [sales, setSales] = useState<SaleSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<SaleStatus | ''>('');
  const [typeFilter, setTypeFilter] = useState<SaleType | ''>('');
  const [paymentFilter, setPaymentFilter] = useState<PaymentStatus | ''>('');
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState<VehicleType | ''>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const fetchSales = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await listSalesApi({
        search: search.trim() || undefined,
        saleStatus: statusFilter || undefined,
        saleType: typeFilter || undefined,
        paymentStatus: paymentFilter || undefined,
        vehicleType: vehicleTypeFilter || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      });
      setSales(res.sales);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load sales');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchSales();
  }, [statusFilter, typeFilter, paymentFilter, vehicleTypeFilter, fromDate, toDate]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchSales();
  };

  const getStatusBadge = (status: SaleStatus) => {
    switch (status) {
      case 'CONFIRMED':
        return <Badge variant="success">CONFIRMED</Badge>;
      case 'RESERVED':
        return <Badge variant="warning">RESERVED</Badge>;
      case 'DRAFT':
        return <Badge variant="neutral">DRAFT</Badge>;
      case 'CANCELLED':
        return <Badge variant="error">CANCELLED</Badge>;
    }
  };

  const getPaymentBadge = (status: PaymentStatus) => {
    switch (status) {
      case 'PAID':
        return <Badge variant="success">PAID</Badge>;
      case 'PARTIALLY_PAID':
        return <Badge variant="warning">PARTIAL</Badge>;
      case 'UNPAID':
        return <Badge variant="error">UNPAID</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <FileText className="w-7 h-7 text-sky-600" />
            Vehicle Sales & GST Invoicing
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage auto-rickshaw & e-rickshaw billing, reservations, GST tax invoices, and payment
            tracking.
          </p>
        </div>

        <div className="flex gap-2">
          <Button
            variant="secondary"
            onClick={onViewDashboard}
            className="flex items-center gap-1.5"
          >
            <BarChart2 className="w-4 h-4" />
            Sales Dashboard
          </Button>
          <Button variant="primary" onClick={onCreateSale} className="flex items-center gap-1.5">
            <Plus className="w-4 h-4" />
            New Vehicle Sale
          </Button>
        </div>
      </div>

      {/* Filter Card */}
      <Card>
        <div className="p-4 space-y-4">
          <form onSubmit={handleSearchSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                type="text"
                placeholder="Search by sale code, invoice no, customer name, phone, or chassis..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Button type="submit" variant="secondary">
              Search
            </Button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Sale Status</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as SaleStatus | '')}
                className="w-full text-sm border rounded-md px-3 py-1.5 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="">All Statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="RESERVED">Reserved</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Sale Type</label>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as SaleType | '')}
                className="w-full text-sm border rounded-md px-3 py-1.5 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="">All Types</option>
                <option value="FULL_PAYMENT">Full Payment</option>
                <option value="INSTALLMENT">Down Payment + Installment</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Vehicle Type</label>
              <select
                value={vehicleTypeFilter}
                onChange={(e) => setVehicleTypeFilter(e.target.value as VehicleType | '')}
                className="w-full text-sm border rounded-md px-3 py-1.5 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="">All Vehicles</option>
                <option value="AUTO_RICKSHAW">Auto Rickshaw</option>
                <option value="E_RICKSHAW">E-Rickshaw</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Payment Status
              </label>
              <select
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value as PaymentStatus | '')}
                className="w-full text-sm border rounded-md px-3 py-1.5 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="">All Payment States</option>
                <option value="PAID">Paid</option>
                <option value="PARTIALLY_PAID">Partially Paid</option>
                <option value="UNPAID">Unpaid</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">From Date</label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full text-sm border rounded-md px-2 py-1.5 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">To Date</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full text-sm border rounded-md px-2 py-1.5 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Results Table */}
      <Card>
        {isLoading ? (
          <div className="p-8 flex justify-center">
            <LoadingSpinner size="lg" />
          </div>
        ) : error ? (
          <div className="p-6 text-center text-red-600 bg-red-50 dark:bg-red-900/10 rounded-md">
            {error}
          </div>
        ) : sales.length === 0 ? (
          <div className="p-12 text-center text-slate-500 dark:text-slate-400">
            <FileText className="w-12 h-12 mx-auto mb-3 text-slate-300 dark:text-slate-600" />
            <p className="text-base font-semibold">No sales records found</p>
            <p className="text-sm">Create a new vehicle sale or adjust your search filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-4 py-3">Sale / Invoice</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Vehicle Details</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Invoice Total</th>
                  <th className="px-4 py-3 text-right">Paid / Balance</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div
                        onClick={() => onSelectSale(sale.id)}
                        className="font-semibold text-sky-600 dark:text-sky-400 cursor-pointer hover:underline"
                      >
                        {sale.saleCode}
                      </div>
                      {sale.invoiceNumber ? (
                        <div className="text-xs text-slate-500 font-mono">{sale.invoiceNumber}</div>
                      ) : (
                        <span className="text-xs text-slate-400 italic">No Invoice Issued</span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {sale.customerName}
                      </div>
                      <div className="text-xs text-slate-500">{sale.customerPhone}</div>
                    </td>

                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {sale.vehicleModelName}
                      </div>
                      <div className="text-xs text-slate-500 font-mono">
                        Chassis: {sale.chassisNumber}
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {sale.saleType === 'INSTALLMENT' ? 'Installment Plan' : 'Full Payment'}
                      </span>
                    </td>

                    <td className="px-4 py-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                      ₹{sale.grandTotal.toLocaleString('en-IN')}
                    </td>

                    <td className="px-4 py-3 text-right">
                      <div className="text-xs text-emerald-600 font-medium">
                        Paid: ₹{sale.amountPaidAtSale.toLocaleString('en-IN')}
                      </div>
                      {sale.balanceAmount > 0 && (
                        <div className="text-xs text-amber-600 font-medium">
                          Bal: ₹{sale.balanceAmount.toLocaleString('en-IN')}
                        </div>
                      )}
                      <div className="mt-0.5">{getPaymentBadge(sale.paymentStatus)}</div>
                    </td>

                    <td className="px-4 py-3 text-center">{getStatusBadge(sale.saleStatus)}</td>

                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="p-1.5"
                          title="View Sale Profile"
                          onClick={() => onSelectSale(sale.id)}
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                        {sale.saleStatus === 'CONFIRMED' && (
                          <Button
                            variant="secondary"
                            size="sm"
                            className="p-1.5 text-sky-600"
                            title="Download Tax Invoice PDF"
                            onClick={() =>
                              downloadInvoicePdfApi(sale.id, sale.invoiceNumber || sale.saleCode)
                            }
                          >
                            <Download className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};
