import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowRightLeft,
  Ban,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  IndianRupee,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  hasPermission,
  type FinancialAuditDashboardSummary,
  type FinancialAuditEntityType,
  type FinancialAuditLogView,
  type UserSummary,
} from '@autodesk/shared-types';
import { useAuth } from '../../context/AuthContext';
import {
  exportFinancialAuditCsvApi,
  getFinancialAuditDashboardApi,
  getFinancialAuditLogByIdApi,
  listFinancialAuditLogsApi,
  listUsersApi,
} from '../../services/api';
import { AccessDeniedPage } from '../auth/AccessDeniedPage';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Alert } from '../../components/ui/Alert';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../components/ui/Table';

interface FinancialAuditPageProps {
  onNavigate?: (tabId: string, data?: string) => void;
}

const FINANCIAL_ACTIONS = [
  'PAYMENT_COLLECT',
  'PAYMENT_REVERSE',
  'INSTALLMENT_WAIVE',
  'FINANCING_PLAN_CREATE',
  'FINANCING_PLAN_ACTIVATE',
  'FINANCING_PLAN_RESTRUCTURE',
  'FINANCING_PLAN_STATUS_CHANGE',
  'FINANCIAL_ADJUSTMENT',
];

const ENTITY_TYPES: FinancialAuditEntityType[] = [
  'PAYMENT',
  'INSTALLMENT_PLAN',
  'INSTALLMENT',
  'SALE',
  'ADJUSTMENT',
];

const CURRENCY_FIELD_RE = /amount|principal|balance|interest|installment|fee|price|total/i;

function formatInr(val: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(val);
}

function formatDateTimeIst(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatDiffCellValue(field: string, value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number' && CURRENCY_FIELD_RE.test(field)) {
    return formatInr(value);
  }
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) && !Number.isNaN(Date.parse(value))) {
      return formatDateTimeIst(value);
    }
    return value;
  }
  if (typeof value === 'boolean' || typeof value === 'number') {
    return String(value);
  }
  return JSON.stringify(value, null, 2);
}

function humanizeFieldLabel(field: string): string {
  return field
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}

export const FinancialAuditPage: React.FC<FinancialAuditPageProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const isAuthorized = Boolean(user && hasPermission(user.role, 'finance:audit:read'));

  const [dashboard, setDashboard] = useState<FinancialAuditDashboardSummary | null>(null);
  const [logs, setLogs] = useState<FinancialAuditLogView[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [entityTypeFilter, setEntityTypeFilter] = useState<'' | FinancialAuditEntityType>('');
  const [userFilter, setUserFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortBy, setSortBy] = useState<'timestamp' | 'action' | 'entityType'>('timestamp');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const limit = 20;

  // Detail / Change History Inspector Modal
  const [selectedDetail, setSelectedDetail] = useState<FinancialAuditLogView | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!isAuthorized) return;
    try {
      const res = await listUsersApi(1, 100);
      setUsers(res.users);
    } catch {
      // Non-fatal
    }
  }, [isAuthorized]);

  const fetchAuditData = useCallback(async () => {
    if (!isAuthorized) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [dashRes, listRes] = await Promise.all([
        getFinancialAuditDashboardApi({
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        }),
        listFinancialAuditLogsApi({
          page,
          limit,
          search: search.trim() || undefined,
          action: actionFilter || undefined,
          entityType: entityTypeFilter || undefined,
          performedBy: userFilter || undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          sortBy,
          sortOrder,
        }),
      ]);
      setDashboard(dashRes);
      setLogs(listRes.items);
      setTotal(listRes.total);
      setTotalPages(listRes.totalPages);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load financial audit trail');
    } finally {
      setIsLoading(false);
    }
  }, [
    isAuthorized,
    page,
    search,
    actionFilter,
    entityTypeFilter,
    userFilter,
    startDate,
    endDate,
    sortBy,
    sortOrder,
  ]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    void fetchAuditData();
  }, [fetchAuditData]);

  if (!isAuthorized) {
    return <AccessDeniedPage onNavigate={(tab) => onNavigate?.(tab)} />;
  }

  const handleOpenDetail = async (id: string) => {
    setIsDetailOpen(true);
    setIsDetailLoading(true);
    setSelectedDetail(null);
    try {
      const detail = await getFinancialAuditLogByIdApi(id);
      setSelectedDetail(detail);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load change history');
      setIsDetailOpen(false);
    } finally {
      setIsDetailLoading(false);
    }
  };

  const handleExportCsv = async () => {
    setIsExporting(true);
    setErrorMessage(null);
    try {
      await exportFinancialAuditCsvApi({
        search: search.trim() || undefined,
        action: actionFilter || undefined,
        entityType: entityTypeFilter || undefined,
        performedBy: userFilter || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        sortBy,
        sortOrder,
      });
      setSuccessMessage('Financial audit trail exported to CSV (formula-safe & redacted).');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Financial audit CSV export failed');
    } finally {
      setIsExporting(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setActionFilter('');
    setEntityTypeFilter('');
    setUserFilter('');
    setStartDate('');
    setEndDate('');
    setSortBy('timestamp');
    setSortOrder('desc');
    setPage(1);
  };

  const canNavCustomer = Boolean(user && hasPermission(user.role, 'customers:read'));
  const canNavSale = Boolean(user && hasPermission(user.role, 'sales:read'));
  const canNavFinancing = Boolean(user && hasPermission(user.role, 'financing:read'));
  const canNavPayments = Boolean(user && hasPermission(user.role, 'payments:read'));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-brand-100 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
              Financial Audit Trail
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Immutable ADMIN inspection of payment collections, reversals, installment waivers, and
              financing restructures
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchAuditData()}
            leftIcon={<RefreshCw className="w-4 h-4" />}
          >
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            isLoading={isExporting}
            onClick={() => void handleExportCsv()}
            leftIcon={<Download className="w-4 h-4" />}
          >
            Export CSV
          </Button>
        </div>
      </div>

      {successMessage && (
        <Alert variant="success" onClose={() => setSuccessMessage(null)}>
          {successMessage}
        </Alert>
      )}
      {errorMessage && (
        <Alert variant="error" onClose={() => setErrorMessage(null)}>
          {errorMessage}
        </Alert>
      )}

      {/* Dashboard KPIs (Explicitly distinguishing event counts from audited INR sums) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Total Audit Events</span>
              <Activity className="w-4 h-4 text-brand-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
              {dashboard?.totalEvents ?? '—'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Plan Lifecycle: {dashboard?.planLifecycleEvents ?? '—'} • Adj:{' '}
              {dashboard?.adjustments ?? '—'}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Payment Audit Events</span>
              <IndianRupee className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {dashboard?.paymentEvents ?? '—'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Audited Collected Volume:{' '}
              {dashboard ? formatInr(dashboard.auditedCollectedAmount) : '—'}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Reversal Events</span>
              <RotateCcw className="w-4 h-4 text-rose-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-rose-600 dark:text-rose-400">
              {dashboard?.paymentReversals ?? '—'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Audited Reversed Volume:{' '}
              {dashboard ? formatInr(dashboard.auditedReversedAmount) : '—'}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Waiver Events</span>
              <Ban className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-amber-600 dark:text-amber-400">
              {dashboard?.installmentWaivers ?? '—'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Audited Waived Volume: {dashboard ? formatInr(dashboard.auditedWaivedAmount) : '—'}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Plan Restructures</span>
              <ArrowRightLeft className="w-4 h-4 text-blue-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-blue-600 dark:text-blue-400">
              {dashboard?.planRestructures ?? '—'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Authorized EMI term edits</div>
          </CardContent>
        </Card>
      </div>

      {/* Aggregation Breakdown */}
      {dashboard &&
        (dashboard.eventsByAction.length > 0 ||
          dashboard.eventsByUser.length > 0 ||
          dashboard.eventsByDay.length > 0) && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card>
              <CardHeader className="py-3 px-4 border-b border-slate-200 dark:border-slate-800">
                <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Events by Action
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3 space-y-1.5">
                {dashboard.eventsByAction.slice(0, 6).map((item) => (
                  <div
                    key={item.action}
                    className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300"
                  >
                    <span className="font-mono truncate">{item.action}</span>
                    <Badge variant="neutral" size="sm">
                      {item.count}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="py-3 px-4 border-b border-slate-200 dark:border-slate-800">
                <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Events by User
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3 space-y-1.5">
                {dashboard.eventsByUser.slice(0, 6).map((u) => (
                  <div
                    key={u.userId}
                    className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300"
                  >
                    <span className="truncate">{u.name}</span>
                    <Badge variant="info" size="sm">
                      {u.count}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="py-3 px-4 border-b border-slate-200 dark:border-slate-800">
                <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Daily Audit Volume (IST)
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3 space-y-1.5">
                {dashboard.eventsByDay.slice(-6).map((d) => (
                  <div
                    key={d.date}
                    className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300"
                  >
                    <span className="font-mono">{d.date}</span>
                    <Badge variant="neutral" size="sm">
                      {d.count} events
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}

      {/* Filters */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="lg:col-span-2 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search ID, sale code, customer, receipt, plan, reason..."
                aria-label="Search financial audit logs"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>

            <select
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter financial action"
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">All Actions</option>
              {FINANCIAL_ACTIONS.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>

            <select
              value={entityTypeFilter}
              onChange={(e) => {
                setEntityTypeFilter(e.target.value as '' | FinancialAuditEntityType);
                setPage(1);
              }}
              aria-label="Filter financial entity"
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">All Entity Types</option>
              {ENTITY_TYPES.map((et) => (
                <option key={et} value={et}>
                  {et}
                </option>
              ))}
            </select>

            <select
              value={userFilter}
              onChange={(e) => {
                setUserFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter financial actor"
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">All Staff Actors</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <label htmlFor="fin-audit-start" className="text-slate-500">
                  Start:
                </label>
                <input
                  id="fin-audit-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setPage(1);
                  }}
                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="fin-audit-end" className="text-slate-500">
                  End:
                </label>
                <input
                  id="fin-audit-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setPage(1);
                  }}
                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="fin-audit-sort" className="text-slate-500">
                  Sort:
                </label>
                <select
                  id="fin-audit-sort"
                  value={`${sortBy}:${sortOrder}`}
                  onChange={(e) => {
                    const [field, dir] = e.target.value.split(':') as [
                      'timestamp' | 'action' | 'entityType',
                      'asc' | 'desc',
                    ];
                    setSortBy(field);
                    setSortOrder(dir);
                    setPage(1);
                  }}
                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="timestamp:desc">Newest First</option>
                  <option value="timestamp:asc">Oldest First</option>
                  <option value="action:asc">Action (A-Z)</option>
                  <option value="entityType:asc">Entity Type (A-Z)</option>
                </select>
              </div>
            </div>

            <Button variant="ghost" size="sm" onClick={resetFilters}>
              Reset Filters
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Financial Audit Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between py-4 px-5 border-b border-slate-200 dark:border-slate-800">
          <CardTitle className="text-sm font-semibold">
            Financial Change History ({total})
          </CardTitle>
          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            Immutable Ledger Audit
          </span>
        </CardHeader>

        <CardContent className="p-0">
          {isLoading ? (
            <div className="py-14 flex flex-col items-center justify-center gap-3">
              <LoadingSpinner size="lg" />
              <p className="text-sm text-slate-500">Loading financial audit records...</p>
            </div>
          ) : logs.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-2">
              <FileSpreadsheet className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No financial audit events matched the selected filters
              </p>
              <p className="text-xs text-slate-500">
                Financial mutations such as payments, waivers, reversals, and restructures appear
                here automatically.
              </p>
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Timestamp (IST)</TableHeaderCell>
                      <TableHeaderCell>Action</TableHeaderCell>
                      <TableHeaderCell>Entity</TableHeaderCell>
                      <TableHeaderCell>Sale / Customer</TableHeaderCell>
                      <TableHeaderCell>Performed By</TableHeaderCell>
                      <TableHeaderCell className="text-right">Amount</TableHeaderCell>
                      <TableHeaderCell className="text-right">Details</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {logs.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell>
                          <span className="text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {formatDateTimeIst(entry.timestamp)}
                          </span>
                        </TableCell>

                        <TableCell>
                          <div className="space-y-0.5">
                            <Badge
                              variant={
                                entry.action === 'PAYMENT_REVERSE'
                                  ? 'error'
                                  : entry.action === 'INSTALLMENT_WAIVE'
                                    ? 'warning'
                                    : entry.action === 'PAYMENT_COLLECT'
                                      ? 'success'
                                      : 'info'
                              }
                              size="sm"
                            >
                              {entry.action}
                            </Badge>
                            {entry.reason && (
                              <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                                {entry.reason}
                              </div>
                            )}
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                            {entry.entityType}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {entry.entityId.slice(-8)}
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="text-xs space-y-0.5">
                            {entry.sale && (
                              <div className="font-medium text-slate-800 dark:text-slate-200">
                                {entry.sale.saleCode}
                              </div>
                            )}
                            {entry.customer && (
                              <div className="text-slate-500">
                                {entry.customer.fullName} ({entry.customer.customerCode})
                              </div>
                            )}
                            {!entry.sale && !entry.customer && (
                              <span className="text-slate-400">—</span>
                            )}
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                            {entry.performedBy.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {entry.performedBy.role || entry.performedBy.id}
                          </div>
                        </TableCell>

                        <TableCell className="text-right font-mono text-xs font-semibold">
                          {entry.relevantAmount !== undefined
                            ? formatInr(entry.relevantAmount)
                            : '—'}
                        </TableCell>

                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Inspect financial audit ${entry.id}`}
                            onClick={() => void handleOpenDetail(entry.id)}
                          >
                            <Eye className="w-4 h-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile View */}
              <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
                {logs.map((entry) => (
                  <div key={entry.id} className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="info" size="sm">
                        {entry.action}
                      </Badge>
                      {entry.relevantAmount !== undefined && (
                        <span className="font-mono text-xs font-semibold">
                          {formatInr(entry.relevantAmount)}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-700 dark:text-slate-300">
                      {entry.entityType} • {entry.performedBy.name}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {formatDateTimeIst(entry.timestamp)}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleOpenDetail(entry.id)}
                    >
                      Inspect Change Diff
                    </Button>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>
                Page {page} of {totalPages} ({total} total events)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Change History Inspector Modal */}
      <Modal
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        title={
          selectedDetail
            ? `Financial Change Inspector — ${selectedDetail.action}`
            : 'Financial Change Inspector'
        }
        maxWidth="xl"
      >
        {isDetailLoading || !selectedDetail ? (
          <div className="py-10 flex justify-center">
            <LoadingSpinner />
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-[11px] text-slate-500">Audit Record ID</div>
                <div className="font-mono text-xs break-all">{selectedDetail.id}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Timestamp (IST)</div>
                <div className="text-xs">{formatDateTimeIst(selectedDetail.timestamp)}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Performed By</div>
                <div className="font-medium">{selectedDetail.performedBy.name}</div>
                <div className="text-xs text-slate-500">
                  {selectedDetail.performedBy.email || selectedDetail.performedBy.id}
                  {selectedDetail.performedBy.role ? ` (${selectedDetail.performedBy.role})` : ''}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Entity Reference</div>
                <div className="font-mono text-xs break-all">
                  {selectedDetail.entityType} : {selectedDetail.entityId}
                </div>
              </div>
              {selectedDetail.reason && (
                <div className="sm:col-span-2">
                  <div className="text-[11px] text-slate-500">Reason / Notes</div>
                  <div>{selectedDetail.reason}</div>
                </div>
              )}
            </div>

            {/* Related Record Navigation Links (RBAC-aware) */}
            {(selectedDetail.sale ||
              selectedDetail.customer ||
              selectedDetail.installmentPlanId ||
              selectedDetail.paymentId) &&
              onNavigate && (
                <div className="flex flex-wrap items-center gap-2">
                  {canNavSale && selectedDetail.sale && (
                    <Button
                      size="sm"
                      variant="outline"
                      rightIcon={<ExternalLink className="w-3.5 h-3.5" />}
                      onClick={() => {
                        setIsDetailOpen(false);
                        onNavigate('sale-detail', selectedDetail.sale!.id);
                      }}
                    >
                      Open Sale ({selectedDetail.sale.saleCode})
                    </Button>
                  )}
                  {canNavCustomer && selectedDetail.customer && (
                    <Button
                      size="sm"
                      variant="outline"
                      rightIcon={<ExternalLink className="w-3.5 h-3.5" />}
                      onClick={() => {
                        setIsDetailOpen(false);
                        onNavigate('customer-detail', selectedDetail.customer!.id);
                      }}
                    >
                      Open Customer ({selectedDetail.customer.fullName})
                    </Button>
                  )}
                  {canNavFinancing && selectedDetail.installmentPlanId && (
                    <Button
                      size="sm"
                      variant="outline"
                      rightIcon={<ExternalLink className="w-3.5 h-3.5" />}
                      onClick={() => {
                        setIsDetailOpen(false);
                        onNavigate('financing-detail', selectedDetail.installmentPlanId);
                      }}
                    >
                      Open Financing Plan
                    </Button>
                  )}
                  {canNavPayments && selectedDetail.paymentId && (
                    <Button
                      size="sm"
                      variant="outline"
                      rightIcon={<ExternalLink className="w-3.5 h-3.5" />}
                      onClick={() => {
                        setIsDetailOpen(false);
                        onNavigate('payments');
                      }}
                    >
                      Open Payments Ledger
                    </Button>
                  )}
                </div>
              )}

            {/* Before-and-After Change Comparison Table */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Before & After Value Comparison
              </h4>
              {selectedDetail.fieldDiffs.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No field-level state snapshots were stored on this audit event.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                        <th className="px-3 py-2 font-semibold">Field</th>
                        <th className="px-3 py-2 font-semibold">Previous Value</th>
                        <th className="px-3 py-2 font-semibold">New Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {selectedDetail.fieldDiffs.map((diff) => (
                        <tr
                          key={diff.field}
                          className={
                            diff.changed ? 'bg-amber-50/70 dark:bg-amber-950/20' : undefined
                          }
                        >
                          <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                            {humanizeFieldLabel(diff.field)}
                            {diff.changed && (
                              <Badge variant="warning" size="sm" className="ml-2">
                                Changed
                              </Badge>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-400 whitespace-pre-wrap break-all">
                            {formatDiffCellValue(diff.field, diff.previousValue)}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-all font-medium">
                            {formatDiffCellValue(diff.field, diff.newValue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
