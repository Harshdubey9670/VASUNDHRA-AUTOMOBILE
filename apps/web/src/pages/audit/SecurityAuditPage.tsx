import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileText,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  hasPermission,
  type SecurityAuditLogView,
  type SecurityAuditSummary,
  type UserSummary,
} from '@autodesk/shared-types';
import { useAuth } from '../../context/AuthContext';
import {
  exportSecurityAuditCsvApi,
  getSecurityAuditLogByIdApi,
  getSecurityAuditSummaryApi,
  listSecurityAuditLogsApi,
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

interface SecurityAuditPageProps {
  onNavigate?: (tabId: string) => void;
}

const COMMON_ACTIONS = [
  'AUTH_LOGIN_SUCCESS',
  'AUTH_LOGIN_FAILURE',
  'AUTH_LOGOUT',
  'AUTH_REFRESH_TOKEN_REUSE',
  'AUTH_SESSION_REVOKED',
  'AUTH_PASSWORD_CHANGE',
  'AUTH_PASSWORD_RESET_REQUEST',
  'AUTH_PASSWORD_RESET_SUCCESS',
  'USER_CREATE',
  'USER_UPDATE',
  'USER_STATUS_CHANGE',
  'USER_ROLE_CHANGE',
  'CUSTOMER_KYC_STATUS_CHANGE',
  'CUSTOMER_DOC_UPLOAD',
  'CUSTOMER_DOC_DOWNLOAD',
  'CUSTOMER_DOC_STATUS_CHANGE',
  'CUSTOMER_DOC_DELETE',
  'VEHICLE_DOC_UPLOAD',
  'VEHICLE_DOC_DOWNLOAD',
  'VEHICLE_DOC_DELETE',
  'VAULT_DOC_UPLOAD',
  'VAULT_DOC_DOWNLOAD',
  'VAULT_DOC_REVIEW',
  'VAULT_DOC_ARCHIVE',
  'VAULT_DOC_RESTORE',
  'VAULT_DOC_DELETE',
  'SALE_CREATE',
  'SALE_CONFIRM',
  'SALE_CANCEL',
  'PAYMENT_COLLECT',
  'PAYMENT_REVERSE',
  'AUDIT_LOG_EXPORT',
];

const TARGET_ENTITIES = [
  'Auth',
  'User',
  'Customer',
  'CustomerDocument',
  'VehicleInventory',
  'VehicleDocument',
  'VaultDocument',
  'Sale',
  'Payment',
  'InstallmentPlan',
  'AuditLog',
];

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

export const SecurityAuditPage: React.FC<SecurityAuditPageProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const isAuthorized = Boolean(user && hasPermission(user.role, 'audit:read'));

  const [summary, setSummary] = useState<SecurityAuditSummary | null>(null);
  const [logs, setLogs] = useState<SecurityAuditLogView[]>([]);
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
  const [entityFilter, setEntityFilter] = useState('');
  const [userFilter, setUserFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | 'SUCCESS' | 'FAILURE'>('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortBy, setSortBy] = useState<'timestamp' | 'action' | 'targetEntity' | 'status'>(
    'timestamp',
  );
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const limit = 20;

  // Expandable rows + modal state
  const [expandedRowIds, setExpandedRowIds] = useState<Record<string, boolean>>({});
  const [selectedDetail, setSelectedDetail] = useState<SecurityAuditLogView | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!isAuthorized) return;
    try {
      const res = await listUsersApi(1, 100);
      setUsers(res.users);
    } catch {
      // Non-fatal if user directory fetch fails
    }
  }, [isAuthorized]);

  const fetchAuditData = useCallback(async () => {
    if (!isAuthorized) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [summaryRes, listRes] = await Promise.all([
        getSecurityAuditSummaryApi({
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        }),
        listSecurityAuditLogsApi({
          page,
          limit,
          search: search.trim() || undefined,
          action: actionFilter || undefined,
          targetEntity: entityFilter || undefined,
          performedByUserId: userFilter || undefined,
          status: statusFilter || undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          sortBy,
          sortOrder,
        }),
      ]);
      setSummary(summaryRes);
      setLogs(listRes.items);
      setTotal(listRes.total);
      setTotalPages(listRes.totalPages);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load security audit logs');
    } finally {
      setIsLoading(false);
    }
  }, [
    isAuthorized,
    page,
    search,
    actionFilter,
    entityFilter,
    userFilter,
    statusFilter,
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
    return <AccessDeniedPage onNavigate={onNavigate || (() => {})} />;
  }

  const toggleExpandRow = (id: string) => {
    setExpandedRowIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleOpenDetail = async (id: string) => {
    setIsDetailOpen(true);
    setIsDetailLoading(true);
    setSelectedDetail(null);
    try {
      const item = await getSecurityAuditLogByIdApi(id);
      setSelectedDetail(item);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load audit entry details');
      setIsDetailOpen(false);
    } finally {
      setIsDetailLoading(false);
    }
  };

  const handleExportCsv = async () => {
    setIsExporting(true);
    setErrorMessage(null);
    try {
      await exportSecurityAuditCsvApi({
        search: search.trim() || undefined,
        action: actionFilter || undefined,
        targetEntity: entityFilter || undefined,
        performedByUserId: userFilter || undefined,
        status: statusFilter || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        sortBy,
        sortOrder,
      });
      setSuccessMessage('Security audit log exported to CSV (sanitized & formula-safe).');
      await fetchAuditData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'CSV export failed');
    } finally {
      setIsExporting(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setActionFilter('');
    setEntityFilter('');
    setUserFilter('');
    setStatusFilter('');
    setStartDate('');
    setEndDate('');
    setSortBy('timestamp');
    setSortOrder('desc');
    setPage(1);
  };

  const totalDocEvents = summary
    ? summary.customerKycDocEvents +
      summary.vehicleDocEvents +
      summary.vaultDocEvents.uploads +
      summary.vaultDocEvents.downloads +
      summary.vaultDocEvents.reviews +
      summary.vaultDocEvents.archivesRestores +
      summary.vaultDocEvents.deletions
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-brand-100 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
              Security Audit Logs
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Immutable append-only ADMIN trail for authentication, RBAC changes, and sensitive
              document activity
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

      {/* Dashboard Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Total Events</span>
              <Activity className="w-4 h-4 text-brand-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
              {summary?.totalEvents ?? '—'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Successful Logins: {summary?.successfulLogins ?? '—'}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Failed Logins</span>
              <AlertTriangle className="w-4 h-4 text-rose-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-rose-600 dark:text-rose-400">
              {summary?.failedLogins ?? '—'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Auth rejection trail</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Security Alerts</span>
              <ShieldAlert className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-amber-600 dark:text-amber-400">
              {summary?.securityAlerts ?? '—'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Token Reuse Alerts: {summary?.tokenReuseAlerts ?? '—'}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>User Management</span>
              <Users className="w-4 h-4 text-blue-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
              {summary?.userManagementEvents ?? '—'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Creations, roles & status</div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Document Events</span>
              <FileText className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {totalDocEvents ?? '—'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {summary
                ? `KYC ${summary.customerKycDocEvents} • Veh ${summary.vehicleDocEvents} • Vault ${summary.vaultDocEvents.uploads + summary.vaultDocEvents.downloads + summary.vaultDocEvents.archivesRestores + summary.vaultDocEvents.deletions}`
                : 'KYC, Vehicle & Vault'}
            </div>
          </CardContent>
        </Card>
      </div>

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
                placeholder="Search audit ID, actor, entity ID, IP, metadata..."
                aria-label="Search audit logs"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>

            <select
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by action"
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">All Actions</option>
              {COMMON_ACTIONS.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>

            <select
              value={entityFilter}
              onChange={(e) => {
                setEntityFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by entity"
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">All Entities</option>
              {TARGET_ENTITIES.map((ent) => (
                <option key={ent} value={ent}>
                  {ent}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as '' | 'SUCCESS' | 'FAILURE');
                setPage(1);
              }}
              aria-label="Filter by result status"
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">All Results</option>
              <option value="SUCCESS">Success Only</option>
              <option value="FAILURE">Failure / Alert Only</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-1.5">
                <label htmlFor="audit-user-filter" className="text-slate-500">
                  User:
                </label>
                <select
                  id="audit-user-filter"
                  value={userFilter}
                  onChange={(e) => {
                    setUserFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="">All Actors</option>
                  <option value="anonymous">Anonymous / Unauthenticated</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="audit-start-date" className="text-slate-500">
                  Start:
                </label>
                <input
                  id="audit-start-date"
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
                <label htmlFor="audit-end-date" className="text-slate-500">
                  End:
                </label>
                <input
                  id="audit-end-date"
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
                <label htmlFor="audit-sort-by" className="text-slate-500">
                  Sort:
                </label>
                <select
                  id="audit-sort-by"
                  value={`${sortBy}:${sortOrder}`}
                  onChange={(e) => {
                    const [field, dir] = e.target.value.split(':') as [
                      'timestamp' | 'action' | 'targetEntity' | 'status',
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
                  <option value="targetEntity:asc">Entity (A-Z)</option>
                  <option value="status:asc">Failures First</option>
                </select>
              </div>
            </div>

            <Button variant="ghost" size="sm" onClick={resetFilters}>
              Reset Filters
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Recent Sensitive Actions Feed */}
      {summary && summary.recentSensitiveActions.length > 0 && (
        <Card>
          <CardHeader className="py-3 px-5 border-b border-slate-200 dark:border-slate-800">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Recent Security-Sensitive Activity
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3 flex flex-wrap gap-2">
            {summary.recentSensitiveActions.slice(0, 6).map((evt) => (
              <button
                key={evt.id}
                type="button"
                onClick={() => void handleOpenDetail(evt.id)}
                className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-brand-300 dark:hover:border-brand-700 text-xs bg-slate-50 dark:bg-slate-900/60"
              >
                <Badge variant={evt.resultStatus === 'FAILURE' ? 'error' : 'info'} size="sm">
                  {evt.action}
                </Badge>
                <span className="text-slate-600 dark:text-slate-300">{evt.actor.name}</span>
              </button>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Audit Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between py-4 px-5 border-b border-slate-200 dark:border-slate-800">
          <CardTitle className="text-sm font-semibold">Security Event Trail ({total})</CardTitle>
          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            Append-Only Immutable Log
          </span>
        </CardHeader>

        <CardContent className="p-0">
          {isLoading ? (
            <div className="py-14 flex flex-col items-center justify-center gap-3">
              <LoadingSpinner size="lg" />
              <p className="text-sm text-slate-500">Loading security audit trail...</p>
            </div>
          ) : logs.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-2">
              <UserCheck className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No audit events matched the selected filters
              </p>
              <p className="text-xs text-slate-500">
                Adjust date range, action, or search filters to view recorded security events.
              </p>
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Timestamp (IST)</TableHeaderCell>
                      <TableHeaderCell>Actor</TableHeaderCell>
                      <TableHeaderCell>Action</TableHeaderCell>
                      <TableHeaderCell>Target Entity</TableHeaderCell>
                      <TableHeaderCell>Result</TableHeaderCell>
                      <TableHeaderCell className="text-right">Details</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {logs.map((entry) => {
                      const isExpanded = Boolean(expandedRowIds[entry.id]);
                      return (
                        <React.Fragment key={entry.id}>
                          <TableRow>
                            <TableCell>
                              <div className="text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {formatDateTimeIst(entry.timestamp)}
                              </div>
                              {entry.ipAddress && (
                                <div className="text-[11px] text-slate-400">
                                  IP: {entry.ipAddress}
                                </div>
                              )}
                            </TableCell>

                            <TableCell>
                              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                                {entry.actor.name}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {entry.actor.email || entry.actor.id}
                                {entry.actor.role ? ` • ${entry.actor.role}` : ''}
                              </div>
                            </TableCell>

                            <TableCell>
                              <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                                {entry.action}
                              </span>
                            </TableCell>

                            <TableCell>
                              <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                                {entry.targetEntity}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500 truncate max-w-[180px]">
                                {entry.targetEntityId}
                              </div>
                            </TableCell>

                            <TableCell>
                              <Badge
                                variant={entry.resultStatus === 'FAILURE' ? 'error' : 'success'}
                                size="sm"
                              >
                                {entry.resultStatus}
                              </Badge>
                            </TableCell>

                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Toggle metadata ${entry.id}`}
                                  onClick={() => toggleExpandRow(entry.id)}
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="w-4 h-4" />
                                  ) : (
                                    <ChevronRight className="w-4 h-4" />
                                  )}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Inspect audit ${entry.id}`}
                                  onClick={() => void handleOpenDetail(entry.id)}
                                >
                                  <Eye className="w-4 h-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                          {isExpanded && (
                            <TableRow>
                              <td
                                colSpan={6}
                                className="px-4 py-3 bg-slate-50 dark:bg-slate-900/60"
                              >
                                <pre className="text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-all p-2">
                                  {JSON.stringify(entry.metadata || {}, null, 2)}
                                </pre>
                              </td>
                            </TableRow>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile View */}
              <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
                {logs.map((entry) => (
                  <div key={entry.id} className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold">{entry.action}</span>
                      <Badge
                        variant={entry.resultStatus === 'FAILURE' ? 'error' : 'success'}
                        size="sm"
                      >
                        {entry.resultStatus}
                      </Badge>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {entry.actor.name} • {entry.targetEntity}: {entry.targetEntityId}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {formatDateTimeIst(entry.timestamp)}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleOpenDetail(entry.id)}
                    >
                      Inspect Event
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

      {/* Audit Event Details Modal */}
      <Modal
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        title={selectedDetail ? `Audit Event — ${selectedDetail.action}` : 'Audit Event Details'}
        maxWidth="lg"
      >
        {isDetailLoading || !selectedDetail ? (
          <div className="py-10 flex justify-center">
            <LoadingSpinner />
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-[11px] text-slate-500">Audit ID</div>
                <div className="font-mono text-xs break-all">{selectedDetail.id}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Result</div>
                <Badge variant={selectedDetail.resultStatus === 'FAILURE' ? 'error' : 'success'}>
                  {selectedDetail.resultStatus}
                </Badge>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Actor</div>
                <div className="font-medium">{selectedDetail.actor.name}</div>
                <div className="text-xs text-slate-500">
                  {selectedDetail.actor.email || selectedDetail.actor.id}
                  {selectedDetail.actor.role ? ` (${selectedDetail.actor.role})` : ''}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Timestamp (IST)</div>
                <div className="text-xs">{formatDateTimeIst(selectedDetail.timestamp)}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Target Entity & ID</div>
                <div className="font-mono text-xs break-all">
                  {selectedDetail.targetEntity} : {selectedDetail.targetEntityId}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Source IP & Agent</div>
                <div className="text-xs break-all">
                  {selectedDetail.ipAddress || '—'}
                  {selectedDetail.userAgent ? ` • ${selectedDetail.userAgent}` : ''}
                </div>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Redacted Metadata Payload
              </h4>
              <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto whitespace-pre-wrap break-all">
                {JSON.stringify(selectedDetail.metadata || {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
