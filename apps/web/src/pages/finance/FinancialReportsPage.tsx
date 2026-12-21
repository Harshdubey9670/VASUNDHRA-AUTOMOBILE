import React, { useState, useEffect, useCallback } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import {
  getDailyCollectionsReportApi,
  exportDailyCollectionsCsvApi,
  getCustomerListReportApi,
  exportCustomerListCsvApi,
  getSalesRegisterReportApi,
  exportSalesRegisterCsvApi,
  getPaymentRegisterReportApi,
  exportPaymentRegisterCsvApi,
  getCustomerOutstandingReportApi,
  exportCustomerOutstandingCsvApi,
  getOverdueReportApi,
  exportOverdueReportCsvApi,
} from '../../services/api';
import type {
  DailyCollectionReportItem,
  CustomerListReportItem,
  SalesRegisterReportItem,
  PaymentRegisterReportItem,
  CustomerOutstandingReportItem,
  OverdueInstallmentReportItem,
  VehicleType,
  PaymentStatus,
  PaymentMethod,
} from '@autodesk/shared-types';
import { ArrowLeft, BarChart3, Calendar, Download, Search } from 'lucide-react';

interface FinancialReportsPageProps {
  onBack: () => void;
}

type ReportTab =
  | 'OUTSTANDING'
  | 'DAILY_COLLECTIONS'
  | 'CUSTOMERS'
  | 'SALES_REGISTER'
  | 'PAYMENT_REGISTER'
  | 'OVERDUE';

const TABS: Array<{ id: ReportTab; label: string }> = [
  { id: 'OUTSTANDING', label: 'Customer Outstanding' },
  { id: 'DAILY_COLLECTIONS', label: 'Daily Collections' },
  { id: 'CUSTOMERS', label: 'Customer List' },
  { id: 'SALES_REGISTER', label: 'Vehicle Sales Register' },
  { id: 'PAYMENT_REGISTER', label: 'Payment Register' },
  { id: 'OVERDUE', label: 'Overdue EMIs' },
];

export const FinancialReportsPage: React.FC<FinancialReportsPageProps> = ({ onBack }) => {
  const [activeTab, setActiveTab] = useState<ReportTab>('OUTSTANDING');
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const today = new Date().toISOString().split('T')[0];
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

  const [fromDate, setFromDate] = useState(thirtyDaysAgo);
  const [toDate, setToDate] = useState(today);
  const [search, setSearch] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType | ''>('');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [accountStatus, setAccountStatus] = useState<
    'ALL' | 'OVERDUE' | 'ACTIVE_EMI' | 'UNPAID_BALANCE' | 'FULLY_PAID'
  >('ALL');

  const [dailyItems, setDailyItems] = useState<DailyCollectionReportItem[]>([]);
  const [customerItems, setCustomerItems] = useState<CustomerListReportItem[]>([]);
  const [salesItems, setSalesItems] = useState<SalesRegisterReportItem[]>([]);
  const [paymentItems, setPaymentItems] = useState<PaymentRegisterReportItem[]>([]);
  const [outstandingItems, setOutstandingItems] = useState<CustomerOutstandingReportItem[]>([]);
  const [overdueItems, setOverdueItems] = useState<OverdueInstallmentReportItem[]>([]);

  const fetchActiveReport = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const trimmedSearch = search.trim() || undefined;
      switch (activeTab) {
        case 'DAILY_COLLECTIONS':
          setDailyItems(
            await getDailyCollectionsReportApi(fromDate || undefined, toDate || undefined),
          );
          break;
        case 'CUSTOMERS':
          setCustomerItems(
            await getCustomerListReportApi({
              search: trimmedSearch,
              fromDate: fromDate || undefined,
              toDate: toDate || undefined,
            }),
          );
          break;
        case 'SALES_REGISTER':
          setSalesItems(
            await getSalesRegisterReportApi({
              search: trimmedSearch,
              fromDate: fromDate || undefined,
              toDate: toDate || undefined,
              vehicleType: vehicleType || undefined,
              paymentStatus: paymentStatus || undefined,
            }),
          );
          break;
        case 'PAYMENT_REGISTER':
          setPaymentItems(
            await getPaymentRegisterReportApi({
              search: trimmedSearch,
              fromDate: fromDate || undefined,
              toDate: toDate || undefined,
              paymentMethod: paymentMethod || undefined,
            }),
          );
          break;
        case 'OUTSTANDING':
          setOutstandingItems(
            await getCustomerOutstandingReportApi({
              search: trimmedSearch,
              accountStatus,
            }),
          );
          break;
        case 'OVERDUE':
          setOverdueItems(await getOverdueReportApi());
          break;
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load financial report');
    } finally {
      setIsLoading(false);
    }
  }, [
    activeTab,
    fromDate,
    toDate,
    search,
    vehicleType,
    paymentStatus,
    paymentMethod,
    accountStatus,
  ]);

  useEffect(() => {
    fetchActiveReport();
  }, [fetchActiveReport]);

  const handleExportCsv = async () => {
    setIsExporting(true);
    setError(null);
    try {
      const trimmedSearch = search.trim() || undefined;
      switch (activeTab) {
        case 'DAILY_COLLECTIONS':
          await exportDailyCollectionsCsvApi(fromDate || undefined, toDate || undefined);
          break;
        case 'CUSTOMERS':
          await exportCustomerListCsvApi({
            search: trimmedSearch,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
          });
          break;
        case 'SALES_REGISTER':
          await exportSalesRegisterCsvApi({
            search: trimmedSearch,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
            vehicleType: vehicleType || undefined,
            paymentStatus: paymentStatus || undefined,
          });
          break;
        case 'PAYMENT_REGISTER':
          await exportPaymentRegisterCsvApi({
            search: trimmedSearch,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
            paymentMethod: paymentMethod || undefined,
          });
          break;
        case 'OUTSTANDING':
          await exportCustomerOutstandingCsvApi({
            search: trimmedSearch,
            accountStatus,
          });
          break;
        case 'OVERDUE':
          await exportOverdueReportCsvApi();
          break;
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'CSV export failed');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" className="p-2" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-purple-600" />
              Dealership Financial &amp; Register Reports
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Customer ledgers, vehicle sales register, payment receipts, collections &amp; overdue
              aging
            </p>
          </div>
        </div>

        <Button variant="secondary" size="sm" onClick={handleExportCsv} isLoading={isExporting}>
          <Download className="w-4 h-4 mr-1.5" />
          Export CSV
        </Button>
      </div>

      {/* Report Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`whitespace-nowrap shrink-0 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              activeTab === t.id
                ? 'bg-brand-600 text-white border-brand-600 shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Dynamic Filters */}
      {activeTab !== 'OVERDUE' && (
        <Card className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            {activeTab !== 'DAILY_COLLECTIONS' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-500 mb-1">Search</label>
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Customer name, phone, sale, chassis, receipt..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full text-sm border rounded-md pl-9 pr-3 py-1.5 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            {activeTab !== 'OUTSTANDING' && (
              <>
                <Input
                  label="From Date"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                />
                <Input
                  label="To Date"
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </>
            )}

            {activeTab === 'OUTSTANDING' && (
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Account Status
                </label>
                <select
                  value={accountStatus}
                  onChange={(e) =>
                    setAccountStatus(
                      e.target.value as
                        'ALL' | 'OVERDUE' | 'ACTIVE_EMI' | 'UNPAID_BALANCE' | 'FULLY_PAID',
                    )
                  }
                  className="w-full text-sm border rounded-md px-3 py-1.5 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">All Accounts</option>
                  <option value="OVERDUE">Overdue Accounts</option>
                  <option value="ACTIVE_EMI">Active EMI Plans</option>
                  <option value="UNPAID_BALANCE">Unpaid Non-EMI Balance</option>
                  <option value="FULLY_PAID">Fully Paid Accounts</option>
                </select>
              </div>
            )}

            {activeTab === 'SALES_REGISTER' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Vehicle Type
                  </label>
                  <select
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value as VehicleType | '')}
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
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus | '')}
                    className="w-full text-sm border rounded-md px-3 py-1.5 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">All Payment States</option>
                    <option value="PAID">Paid</option>
                    <option value="PARTIALLY_PAID">Partially Paid</option>
                    <option value="UNPAID">Unpaid</option>
                  </select>
                </div>
              </>
            )}

            {activeTab === 'PAYMENT_REGISTER' && (
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod | '')}
                  className="w-full text-sm border rounded-md px-3 py-1.5 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="">All Methods</option>
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </div>
            )}

            <Button variant="primary" size="sm" onClick={fetchActiveReport}>
              <Calendar className="w-4 h-4 mr-1.5" />
              Apply Filters
            </Button>
          </div>
        </Card>
      )}

      {/* Report Content */}
      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="p-12 flex justify-center">
            <LoadingSpinner size="lg" />
          </div>
        ) : error ? (
          <div className="p-8 text-center text-red-600">{error}</div>
        ) : activeTab === 'OUTSTANDING' ? (
          outstandingItems.length === 0 ? (
            <div className="p-12 text-center text-slate-500">
              No customer accounts match filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-4 py-3">Buyer</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Total Payable</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Outstanding</th>
                    <th className="px-4 py-3 text-right">EMIs (P/Pend/OD)</th>
                    <th className="px-4 py-3">Next EMI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {outstandingItems.map((r) => (
                    <tr key={r.customerId}>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {r.fullName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {r.customerCode} • {r.primaryPhone}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            r.accountStatus === 'OVERDUE'
                              ? 'error'
                              : r.accountStatus === 'FULLY_PAID'
                                ? 'success'
                                : 'info'
                          }
                          size="sm"
                        >
                          {r.accountStatus.replace(/_/g, ' ')}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        ₹{r.totalPayableWithInterest.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-600 font-medium">
                        ₹{r.totalCashPaid.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-amber-700 dark:text-amber-400">
                        ₹{r.totalOutstandingBalance.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-mono">
                        {r.installmentsPaidCount} / {r.installmentsPendingCount} /{' '}
                        <span
                          className={r.installmentsOverdueCount > 0 ? 'text-red-600 font-bold' : ''}
                        >
                          {r.installmentsOverdueCount}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {r.nextEmiDueDate
                          ? `${new Date(r.nextEmiDueDate).toLocaleDateString('en-IN')} (₹${(r.nextEmiAmount || 0).toLocaleString('en-IN')})`
                          : 'Settled'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === 'DAILY_COLLECTIONS' ? (
          dailyItems.length === 0 ? (
            <div className="p-12 text-center text-slate-500">
              No completed payment collections recorded in this date range.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Receipts</th>
                    <th className="px-4 py-3 text-right">Cash</th>
                    <th className="px-4 py-3 text-right">UPI</th>
                    <th className="px-4 py-3 text-right">Bank Transfer</th>
                    <th className="px-4 py-3 text-right">Cheque</th>
                    <th className="px-4 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {dailyItems.map((item) => (
                    <tr key={item.date}>
                      <td className="px-4 py-3 font-medium">{item.date}</td>
                      <td className="px-4 py-3 text-right">{item.paymentCount}</td>
                      <td className="px-4 py-3 text-right">
                        ₹{item.cashAmount.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        ₹{item.upiAmount.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        ₹{item.bankAmount.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        ₹{item.chequeAmount.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900 dark:text-slate-100">
                        ₹{item.totalAmount.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === 'CUSTOMERS' ? (
          customerItems.length === 0 ? (
            <div className="p-12 text-center text-slate-500">No customers match filters.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">City / PIN</th>
                    <th className="px-4 py-3">KYC</th>
                    <th className="px-4 py-3 text-right">Sales</th>
                    <th className="px-4 py-3 text-right">Payable</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {customerItems.map((c) => (
                    <tr key={c.customerId}>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{c.fullName}</div>
                        <div className="text-xs text-slate-500">
                          {c.customerCode} • {c.primaryPhone}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {c.city}, {c.state} - {c.pincode}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="neutral" size="sm">
                          {c.kycStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">{c.salesCount}</td>
                      <td className="px-4 py-3 text-right">
                        ₹{c.totalPurchased.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-600">
                        ₹{c.totalPaid.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right font-bold">
                        ₹{c.totalOutstanding.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === 'SALES_REGISTER' ? (
          salesItems.length === 0 ? (
            <div className="p-12 text-center text-slate-500">No sales match filters.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-4 py-3">Sale / Invoice</th>
                    <th className="px-4 py-3">Buyer</th>
                    <th className="px-4 py-3">Vehicle / Chassis</th>
                    <th className="px-4 py-3 text-right">Grand Total</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Balance</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {salesItems.map((s) => (
                    <tr key={s.saleId}>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{s.saleCode}</div>
                        <div className="text-xs text-slate-500">
                          {s.invoiceNumber || 'Pending Invoice'} • {s.invoiceDate.slice(0, 10)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div>{s.customerName}</div>
                        <div className="text-xs text-slate-500">{s.customerPhone}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium">{s.vehicleModelName}</div>
                        <div className="font-mono text-slate-500">
                          {s.chassisNumber}
                          {s.registrationNumber ? ` • ${s.registrationNumber}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        ₹{s.grandTotal.toLocaleString('en-IN')}
                        {s.financedInterestAmount > 0 && (
                          <div className="text-[11px] text-slate-500">
                            +₹{s.financedInterestAmount.toLocaleString('en-IN')} int
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-600">
                        ₹{s.amountPaidAtSale.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right font-bold">
                        ₹{s.balanceAmount.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={s.paymentStatus === 'PAID' ? 'success' : 'warning'}
                          size="sm"
                        >
                          {s.paymentStatus}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === 'PAYMENT_REGISTER' ? (
          paymentItems.length === 0 ? (
            <div className="p-12 text-center text-slate-500">No payments match filters.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-4 py-3">Receipt / Date</th>
                    <th className="px-4 py-3">Buyer</th>
                    <th className="px-4 py-3">Sale / Plan</th>
                    <th className="px-4 py-3">Mode / Purpose</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Collected By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {paymentItems.map((p) => (
                    <tr key={p.paymentId}>
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold">{p.receiptNumber}</div>
                        <div className="text-xs text-slate-500">{p.paymentDate.slice(0, 10)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div>{p.customerName}</div>
                        <div className="text-xs text-slate-500">{p.customerPhone}</div>
                      </td>
                      <td className="px-4 py-3 text-xs font-mono">
                        {p.saleCode}
                        {p.planCode ? ` • ${p.planCode}` : ''}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div>{p.paymentMethod}</div>
                        <div className="text-slate-500">{p.paymentPurpose.replace(/_/g, ' ')}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-bold">
                        ₹{p.paymentAmount.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={p.paymentStatus === 'REVERSED' ? 'error' : 'success'}
                          size="sm"
                        >
                          {p.paymentStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs">{p.collectedByName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : overdueItems.length === 0 ? (
          <div className="p-12 text-center text-emerald-600 font-medium">
            No overdue EMIs found across active plans.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Plan / Sale / EMI #</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3 text-right">Days Overdue</th>
                  <th className="px-4 py-3 text-right">Remaining Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {overdueItems.map((o) => (
                  <tr key={o.installmentId}>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{o.customerName}</div>
                      <div className="text-xs text-slate-500">{o.customerPhone}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono">
                      {o.planCode} • {o.saleCode} • EMI #{o.installmentNumber}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {new Date(o.dueDate).toLocaleDateString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right text-red-600 font-bold">
                      {o.daysOverdue}d
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-red-700 dark:text-red-400">
                      ₹{o.remainingAmount.toLocaleString('en-IN')}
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
