import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileText,
  FolderLock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  hasPermission,
  type VaultDocumentCategory,
  type VaultDocumentDetail,
  type VaultDocumentSource,
  type VaultDocumentStatus,
  type VaultDocumentSummary,
  type VaultSummaryStats,
} from '@autodesk/shared-types';
import { useAuth } from '../../context/AuthContext';
import {
  ApiError,
  archiveVaultDocumentApi,
  deleteVaultDocumentApi,
  downloadVaultDocumentApi,
  getVaultDocumentByIdApi,
  getVaultSummaryApi,
  listCustomersApi,
  listInventoryVehiclesApi,
  listSalesApi,
  listVaultDocumentsApi,
  openPresignedDocumentUrl,
  restoreVaultDocumentApi,
  reviewVaultDocumentApi,
  uploadVaultDocumentApi,
} from '../../services/api';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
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

const CATEGORY_LABELS: Record<VaultDocumentCategory, string> = {
  DEALERSHIP_LICENSE: 'Dealership License',
  GST_CERTIFICATE: 'GST Certificate',
  INSURANCE_POLICY: 'Insurance Policy',
  BANK_AGREEMENT: 'Bank / Finance Agreement',
  KYC_RECORD: 'Customer KYC Record',
  VEHICLE_RECORD: 'Vehicle Document',
  OTHER: 'Other Document',
};

const SOURCE_LABELS: Record<VaultDocumentSource, string> = {
  VAULT: 'Central Vault',
  CUSTOMER_KYC: 'Customer KYC',
  VEHICLE_RECORD: 'Vehicle Inventory',
};

const STATUS_BADGE_VARIANT: Record<
  VaultDocumentStatus,
  'info' | 'warning' | 'success' | 'error' | 'neutral'
> = {
  UPLOADED: 'info',
  UNDER_REVIEW: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
  EXPIRED: 'neutral',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const DocumentVaultPage: React.FC = () => {
  const { user } = useAuth();
  const canUpload = Boolean(user && hasPermission(user.role, 'documents:upload'));
  const canReview = Boolean(user && hasPermission(user.role, 'documents:review'));
  const canArchive = Boolean(user && hasPermission(user.role, 'documents:archive'));
  const canDelete = Boolean(user && hasPermission(user.role, 'documents:delete'));

  // Data state
  const [summary, setSummary] = useState<VaultSummaryStats | null>(null);
  const [documents, setDocuments] = useState<VaultDocumentSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Filter & Pagination state
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [sourceFilter, setSourceFilter] = useState<string>('');
  const [archivedFilter, setArchivedFilter] = useState<'ACTIVE' | 'ARCHIVED' | 'ALL'>('ACTIVE');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [expiringOnly, setExpiringOnly] = useState(false);
  const [page, setPage] = useState(1);
  const limit = 15;

  // Upload Modal state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadCategory, setUploadCategory] = useState<VaultDocumentCategory>('DEALERSHIP_LICENSE');
  const [uploadSubType, setUploadSubType] = useState('');
  const [uploadExpiresAt, setUploadExpiresAt] = useState('');
  const [uploadTags, setUploadTags] = useState('');
  const [uploadNotes, setUploadNotes] = useState('');
  const [uploadCustomerId, setUploadCustomerId] = useState('');
  const [uploadVehicleId, setUploadVehicleId] = useState('');
  const [uploadSaleId, setUploadSaleId] = useState('');
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Link selector options for Upload Modal
  const [customerOptions, setCustomerOptions] = useState<Array<{ id: string; label: string }>>([]);
  const [vehicleOptions, setVehicleOptions] = useState<Array<{ id: string; label: string }>>([]);
  const [saleOptions, setSaleOptions] = useState<Array<{ id: string; label: string }>>([]);

  // Detail & Review & Confirmation Modal state
  const [selectedDocDetail, setSelectedDocDetail] = useState<VaultDocumentDetail | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  const [reviewTarget, setReviewTarget] = useState<VaultDocumentSummary | null>(null);
  const [reviewStatus, setReviewStatus] = useState<
    'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'EXPIRED'
  >('APPROVED');
  const [reviewRemarks, setReviewRemarks] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  const [confirmAction, setConfirmAction] = useState<{
    type: 'ARCHIVE' | 'RESTORE' | 'DELETE';
    doc: VaultDocumentSummary;
  } | null>(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [isActionRunning, setIsActionRunning] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const fetchVaultData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const [statsRes, listRes] = await Promise.all([
        getVaultSummaryApi(),
        listVaultDocumentsApi({
          page,
          limit,
          search: search.trim() || undefined,
          category: (categoryFilter || undefined) as VaultDocumentCategory | undefined,
          status: (statusFilter || undefined) as VaultDocumentStatus | undefined,
          source: (sourceFilter || undefined) as VaultDocumentSource | undefined,
          archivedFilter,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          expiringWithinDays: expiringOnly ? 30 : undefined,
        }),
      ]);
      setSummary(statsRes);
      setDocuments(listRes.items);
      setTotal(listRes.total);
      setTotalPages(listRes.totalPages);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load Document Vault');
    } finally {
      setIsLoading(false);
    }
  }, [
    page,
    search,
    categoryFilter,
    statusFilter,
    sourceFilter,
    archivedFilter,
    fromDate,
    toDate,
    expiringOnly,
  ]);

  useEffect(() => {
    void fetchVaultData();
  }, [fetchVaultData]);

  const loadUploadLinkOptions = useCallback(async () => {
    try {
      const [custRes, vehRes, saleRes] = await Promise.allSettled([
        listCustomersApi({ limit: 50, page: 1 }),
        listInventoryVehiclesApi({ limit: 50, page: 1 }),
        listSalesApi({ limit: 50, page: 1 }),
      ]);

      if (custRes.status === 'fulfilled') {
        setCustomerOptions(
          custRes.value.customers.map((c) => ({
            id: c.id,
            label: `${c.customerCode} — ${c.fullName}`,
          })),
        );
      }
      if (vehRes.status === 'fulfilled') {
        setVehicleOptions(
          vehRes.value.vehicles.map((v) => ({
            id: v.id,
            label: `${v.vehicleCode} — ${v.chassisNumber}`,
          })),
        );
      }
      if (saleRes.status === 'fulfilled') {
        setSaleOptions(
          saleRes.value.sales.map((s) => ({
            id: s.id,
            label: `${s.saleCode}${s.invoiceNumber ? ` (${s.invoiceNumber})` : ''}`,
          })),
        );
      }
    } catch {
      // Non-fatal if user lacks read permission for a secondary entity
    }
  }, []);

  const openUploadModal = () => {
    setUploadError(null);
    setUploadFile(null);
    setUploadCategory('DEALERSHIP_LICENSE');
    setUploadSubType('');
    setUploadExpiresAt('');
    setUploadTags('');
    setUploadNotes('');
    setUploadCustomerId('');
    setUploadVehicleId('');
    setUploadSaleId('');
    setAllowDuplicate(false);
    setIsUploadOpen(true);
    void loadUploadLinkOptions();
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      setUploadError('Please select a PDF, JPEG, or PNG file (max 5 MB).');
      return;
    }

    setIsUploading(true);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.append('file', uploadFile);
      fd.append('category', uploadCategory);
      if (uploadSubType.trim()) fd.append('subType', uploadSubType.trim());
      if (uploadExpiresAt) fd.append('expiresAt', uploadExpiresAt);
      if (uploadTags.trim()) fd.append('tags', uploadTags.trim());
      if (uploadNotes.trim()) fd.append('notes', uploadNotes.trim());
      if (uploadCustomerId) fd.append('customerId', uploadCustomerId);
      if (uploadVehicleId) fd.append('vehicleInventoryId', uploadVehicleId);
      if (uploadSaleId) fd.append('saleId', uploadSaleId);
      fd.append('allowDuplicate', allowDuplicate ? 'true' : 'false');

      const created = await uploadVaultDocumentApi(fd);
      setIsUploadOpen(false);
      setSuccessMessage(
        `Uploaded ${created.documentCode} (${created.originalFileName}) securely to S3.`,
      );
      setPage(1);
      await fetchVaultData();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CONFLICT') {
        setUploadError(`${err.message} Check "Allow Duplicate Upload" below if intentional.`);
      } else {
        setUploadError(err instanceof Error ? err.message : 'Document upload failed');
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleOpenDetail = async (doc: VaultDocumentSummary) => {
    setIsDetailOpen(true);
    setIsDetailLoading(true);
    setSelectedDocDetail(null);
    try {
      const detail = await getVaultDocumentByIdApi(doc.id, doc.source);
      setSelectedDocDetail(detail);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load document details');
      setIsDetailOpen(false);
    } finally {
      setIsDetailLoading(false);
    }
  };

  const handleDownload = async (doc: VaultDocumentSummary) => {
    setDownloadingId(doc.id);
    setErrorMessage(null);
    try {
      let expiresInSeconds = 900;
      await openPresignedDocumentUrl(async () => {
        const res = await downloadVaultDocumentApi(doc.id, doc.source);
        expiresInSeconds = res.expiresInSeconds;
        return res.downloadUrl;
      }, doc.originalFileName);
      setSuccessMessage(
        `Authorized presigned link generated for ${doc.documentCode} (expires in ${expiresInSeconds}s).`,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Download authorization failed');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleOpenReview = (doc: VaultDocumentSummary) => {
    setReviewTarget(doc);
    setReviewStatus(doc.documentStatus === 'REJECTED' ? 'APPROVED' : 'APPROVED');
    setReviewRemarks('');
    setReviewError(null);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    if (reviewStatus === 'REJECTED' && reviewRemarks.trim().length < 3) {
      setReviewError('Rejection requires a clear reason (at least 3 characters).');
      return;
    }

    setIsSubmittingReview(true);
    setReviewError(null);
    try {
      const updated = await reviewVaultDocumentApi(
        reviewTarget.id,
        {
          status: reviewStatus,
          remarks: reviewRemarks.trim() || undefined,
        },
        reviewTarget.source,
      );
      setReviewTarget(null);
      setSuccessMessage(`Document ${updated.documentCode} marked as ${updated.documentStatus}.`);
      await fetchVaultData();
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Review update failed');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    setIsActionRunning(true);
    setErrorMessage(null);
    try {
      const { type, doc } = confirmAction;
      if (type === 'ARCHIVE') {
        await archiveVaultDocumentApi(doc.id, archiveReason.trim() || undefined, doc.source);
        setSuccessMessage(`Document ${doc.documentCode} archived.`);
      } else if (type === 'RESTORE') {
        await restoreVaultDocumentApi(doc.id, doc.source);
        setSuccessMessage(`Document ${doc.documentCode} restored from archive.`);
      } else if (type === 'DELETE') {
        await deleteVaultDocumentApi(doc.id, doc.source);
        setSuccessMessage(`Document ${doc.documentCode} permanently deleted from S3 and Vault.`);
      }
      setConfirmAction(null);
      setArchiveReason('');
      await fetchVaultData();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setIsActionRunning(false);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setCategoryFilter('');
    setStatusFilter('');
    setSourceFilter('');
    setArchivedFilter('ACTIVE');
    setFromDate('');
    setToDate('');
    setExpiringOnly(false);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-brand-100 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300">
              <FolderLock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                Encrypted Document Vault
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Unified private S3 storage across Dealership Licenses, Customer KYC, and Vehicle
                Documents
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchVaultData()}
            leftIcon={<RefreshCw className="w-4 h-4" />}
          >
            Refresh
          </Button>
          {canUpload && (
            <Button
              variant="primary"
              size="sm"
              onClick={openUploadModal}
              leftIcon={<Upload className="w-4 h-4" />}
            >
              Upload Document
            </Button>
          )}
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

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => {
            setArchivedFilter('ACTIVE');
            setStatusFilter('');
            setExpiringOnly(false);
            setPage(1);
          }}
          className="text-left focus:outline-none"
        >
          <Card className="hover:border-brand-300 dark:hover:border-brand-700 transition-colors">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Total Active</span>
                <FileText className="w-4 h-4 text-brand-500" />
              </div>
              <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
                {summary?.totalDocuments ?? '—'}
              </div>
            </CardContent>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => {
            setArchivedFilter('ACTIVE');
            setStatusFilter('UPLOADED');
            setExpiringOnly(false);
            setPage(1);
          }}
          className="text-left focus:outline-none"
        >
          <Card className="hover:border-amber-300 dark:hover:border-amber-700 transition-colors">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Pending Review</span>
                <Clock className="w-4 h-4 text-amber-500" />
              </div>
              <div className="mt-1.5 text-2xl font-bold text-amber-600 dark:text-amber-400">
                {summary?.pendingReviews ?? '—'}
              </div>
            </CardContent>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => {
            setArchivedFilter('ACTIVE');
            setStatusFilter('APPROVED');
            setExpiringOnly(false);
            setPage(1);
          }}
          className="text-left focus:outline-none"
        >
          <Card className="hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Approved</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {summary?.approvedDocuments ?? '—'}
              </div>
            </CardContent>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => {
            setArchivedFilter('ACTIVE');
            setStatusFilter('REJECTED');
            setExpiringOnly(false);
            setPage(1);
          }}
          className="text-left focus:outline-none"
        >
          <Card className="hover:border-rose-300 dark:hover:border-rose-700 transition-colors">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Rejected</span>
                <XCircle className="w-4 h-4 text-rose-500" />
              </div>
              <div className="mt-1.5 text-2xl font-bold text-rose-600 dark:text-rose-400">
                {summary?.rejectedDocuments ?? '—'}
              </div>
            </CardContent>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => {
            setArchivedFilter('ACTIVE');
            setStatusFilter('');
            setExpiringOnly(true);
            setPage(1);
          }}
          className="text-left focus:outline-none"
        >
          <Card className="hover:border-orange-300 dark:hover:border-orange-700 transition-colors">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Expiring / Expired</span>
                <ShieldAlert className="w-4 h-4 text-orange-500" />
              </div>
              <div className="mt-1.5 text-2xl font-bold text-orange-600 dark:text-orange-400">
                {summary?.expiringDocuments ?? '—'}
              </div>
            </CardContent>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => {
            setArchivedFilter('ARCHIVED');
            setStatusFilter('');
            setExpiringOnly(false);
            setPage(1);
          }}
          className="text-left focus:outline-none"
        >
          <Card className="hover:border-slate-400 dark:hover:border-slate-600 transition-colors">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Archived</span>
                <Archive className="w-4 h-4 text-slate-500" />
              </div>
              <div className="mt-1.5 text-2xl font-bold text-slate-700 dark:text-slate-300">
                {summary?.archivedDocuments ?? '—'}
              </div>
            </CardContent>
          </Card>
        </button>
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
                placeholder="Search code, filename, tag, customer, chassis, sale..."
                aria-label="Search documents"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by category"
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">All Categories</option>
              {(Object.keys(CATEGORY_LABELS) as VaultDocumentCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by status"
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">All Statuses</option>
              <option value="UPLOADED">Uploaded</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="EXPIRED">Expired</option>
            </select>

            <select
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by source"
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">All Sources</option>
              <option value="VAULT">Central Vault</option>
              <option value="CUSTOMER_KYC">Customer KYC</option>
              <option value="VEHICLE_RECORD">Vehicle Inventory</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-1.5">
                <label htmlFor="vault-archive-filter" className="text-slate-500">
                  Visibility:
                </label>
                <select
                  id="vault-archive-filter"
                  value={archivedFilter}
                  onChange={(e) => {
                    setArchivedFilter(e.target.value as 'ACTIVE' | 'ARCHIVED' | 'ALL');
                    setPage(1);
                  }}
                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                >
                  <option value="ACTIVE">Active Only</option>
                  <option value="ARCHIVED">Archived Only</option>
                  <option value="ALL">All (Active + Archived)</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="vault-from-date" className="text-slate-500">
                  From:
                </label>
                <input
                  id="vault-from-date"
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="vault-to-date" className="text-slate-500">
                  To:
                </label>
                <input
                  id="vault-to-date"
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>

              <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={expiringOnly}
                  onChange={(e) => {
                    setExpiringOnly(e.target.checked);
                    setPage(1);
                  }}
                  className="rounded border-slate-300 text-brand-600"
                />
                <span>Expiring within 30d</span>
              </label>
            </div>

            <Button variant="ghost" size="sm" onClick={resetFilters}>
              Reset Filters
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Document Registry Table & Mobile Cards */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between py-4 px-5 border-b border-slate-200 dark:border-slate-800">
          <CardTitle className="text-sm font-semibold">Documents ({total})</CardTitle>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            AES-256 / KMS Private S3 Storage
          </span>
        </CardHeader>

        <CardContent className="p-0">
          {isLoading ? (
            <div className="py-14 flex flex-col items-center justify-center gap-3">
              <LoadingSpinner size="lg" />
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Loading encrypted document records...
              </p>
            </div>
          ) : documents.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-2">
              <FileCheck2 className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No documents matched the active filters
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Try clearing filters or upload a new encrypted document to the vault.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Document</TableHeaderCell>
                      <TableHeaderCell>Category / Source</TableHeaderCell>
                      <TableHeaderCell>Linked Record</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell>Uploaded</TableHeaderCell>
                      <TableHeaderCell className="text-right">Actions</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {documents.map((doc) => (
                      <TableRow key={`${doc.source}-${doc.id}`}>
                        <TableCell>
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-brand-700 dark:text-brand-300">
                                {doc.documentCode}
                              </span>
                              {doc.isArchived && (
                                <Badge variant="neutral" size="sm">
                                  Archived
                                </Badge>
                              )}
                            </div>
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate max-w-[230px]">
                              {doc.originalFileName}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {doc.mimeType} • {formatBytes(doc.fileSize)}
                            </div>
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="space-y-1">
                            <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                              {CATEGORY_LABELS[doc.category]}
                              {doc.subType ? ` (${doc.subType})` : ''}
                            </div>
                            <Badge variant="neutral" size="sm">
                              {SOURCE_LABELS[doc.source]}
                            </Badge>
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="text-xs space-y-0.5 text-slate-600 dark:text-slate-300">
                            {doc.linkedCustomer && (
                              <div>
                                Customer:{' '}
                                <span className="font-medium">{doc.linkedCustomer.fullName}</span> (
                                {doc.linkedCustomer.customerCode})
                              </div>
                            )}
                            {doc.linkedVehicle && (
                              <div>
                                Vehicle:{' '}
                                <span className="font-medium">{doc.linkedVehicle.vehicleCode}</span>{' '}
                                ({doc.linkedVehicle.chassisNumber})
                              </div>
                            )}
                            {doc.linkedSale && (
                              <div>
                                Sale: <span className="font-medium">{doc.linkedSale.saleCode}</span>
                              </div>
                            )}
                            {!doc.linkedCustomer && !doc.linkedVehicle && !doc.linkedSale && (
                              <span className="text-slate-400">Dealership Level</span>
                            )}
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="space-y-1">
                            <Badge variant={STATUS_BADGE_VARIANT[doc.documentStatus]} size="sm">
                              {doc.documentStatus.replace('_', ' ')}
                            </Badge>
                            {doc.expiresAt && (
                              <div className="text-[11px] text-slate-500">
                                Exp: {formatDate(doc.expiresAt)}
                              </div>
                            )}
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="text-xs text-slate-700 dark:text-slate-300">
                            {doc.uploadedBy.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatDate(doc.uploadedAt)}
                          </div>
                        </TableCell>

                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Inspect details"
                              aria-label={`Inspect ${doc.documentCode}`}
                              onClick={() => void handleOpenDetail(doc)}
                            >
                              <Eye className="w-4 h-4" />
                            </Button>

                            {!doc.isArchived && (
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Authorized download"
                                aria-label={`Download ${doc.documentCode}`}
                                isLoading={downloadingId === doc.id}
                                onClick={() => void handleDownload(doc)}
                              >
                                <Download className="w-4 h-4" />
                              </Button>
                            )}

                            {canReview && !doc.isArchived && (
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Review document"
                                aria-label={`Review ${doc.documentCode}`}
                                onClick={() => handleOpenReview(doc)}
                              >
                                <FileCheck2 className="w-4 h-4 text-emerald-600" />
                              </Button>
                            )}

                            {canArchive && !doc.isArchived && (
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Archive document"
                                aria-label={`Archive ${doc.documentCode}`}
                                onClick={() => setConfirmAction({ type: 'ARCHIVE', doc })}
                              >
                                <Archive className="w-4 h-4 text-amber-600" />
                              </Button>
                            )}

                            {canArchive && doc.isArchived && (
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Restore document"
                                aria-label={`Restore ${doc.documentCode}`}
                                onClick={() => setConfirmAction({ type: 'RESTORE', doc })}
                              >
                                <RotateCcw className="w-4 h-4 text-brand-600" />
                              </Button>
                            )}

                            {canDelete && (
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Permanently delete"
                                aria-label={`Delete ${doc.documentCode}`}
                                onClick={() => setConfirmAction({ type: 'DELETE', doc })}
                              >
                                <Trash2 className="w-4 h-4 text-rose-600" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
                {documents.map((doc) => (
                  <div key={`${doc.source}-${doc.id}`} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-semibold text-brand-600">
                          {doc.documentCode}
                        </span>
                        <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {doc.originalFileName}
                        </h3>
                      </div>
                      <Badge variant={STATUS_BADGE_VARIANT[doc.documentStatus]} size="sm">
                        {doc.documentStatus}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-xs text-slate-500">
                      <span>{CATEGORY_LABELS[doc.category]}</span>
                      <span>•</span>
                      <span>{SOURCE_LABELS[doc.source]}</span>
                      <span>•</span>
                      <span>{formatBytes(doc.fileSize)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleOpenDetail(doc)}
                      >
                        Details
                      </Button>
                      {!doc.isArchived && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleDownload(doc)}
                        >
                          Download
                        </Button>
                      )}
                      {canReview && !doc.isArchived && (
                        <Button size="sm" variant="secondary" onClick={() => handleOpenReview(doc)}>
                          Review
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>
                Page {page} of {totalPages} ({total} total documents)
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

      {/* Upload Document Modal */}
      <Modal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        title="Upload Document to Encrypted S3 Vault"
        description="PDF, JPEG, or PNG up to 5 MB. Validated via server-side magic-byte inspection and SHA-256 checksum."
        maxWidth="lg"
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          {uploadError && <Alert variant="error">{uploadError}</Alert>}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              File (PDF, JPEG, PNG — max 5 MB) *
            </label>
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
              className="block w-full text-sm text-slate-600 dark:text-slate-300 file:mr-4 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-brand-50 file:text-brand-700 hover:file:bg-brand-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Category *
              </label>
              <select
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value as VaultDocumentCategory)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                {(Object.keys(CATEGORY_LABELS) as VaultDocumentCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <Input
              label="Document Subtype / Label"
              value={uploadSubType}
              onChange={(e) => setUploadSubType(e.target.value)}
              placeholder="e.g. Trade Certificate 2026"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Expiry Date (optional)"
              type="date"
              value={uploadExpiresAt}
              onChange={(e) => setUploadExpiresAt(e.target.value)}
            />
            <Input
              label="Tags (comma-separated)"
              value={uploadTags}
              onChange={(e) => setUploadTags(e.target.value)}
              placeholder="sultanpur, compliance, 2026"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Link Customer (optional)
              </label>
              <select
                value={uploadCustomerId}
                onChange={(e) => setUploadCustomerId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="">None</option>
                {customerOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Link Vehicle (optional)
              </label>
              <select
                value={uploadVehicleId}
                onChange={(e) => setUploadVehicleId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="">None</option>
                {vehicleOptions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Link Sale (optional)
              </label>
              <select
                value={uploadSaleId}
                onChange={(e) => setUploadSaleId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="">None</option>
                {saleOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Input
            label="Notes (optional)"
            value={uploadNotes}
            onChange={(e) => setUploadNotes(e.target.value)}
            placeholder="Verification or storage notes"
          />

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={allowDuplicate}
              onChange={(e) => setAllowDuplicate(e.target.checked)}
              className="rounded border-slate-300 text-brand-600"
            />
            <span>Allow duplicate file upload (if identical SHA-256 already exists)</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setIsUploadOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isUploading}>
              Encrypt & Upload
            </Button>
          </div>
        </form>
      </Modal>

      {/* Document Details Modal */}
      <Modal
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
        title={
          selectedDocDetail ? `${selectedDocDetail.documentCode} — Details` : 'Document Details'
        }
        maxWidth="lg"
      >
        {isDetailLoading || !selectedDocDetail ? (
          <div className="py-10 flex justify-center">
            <LoadingSpinner />
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-[11px] text-slate-500">Filename</div>
                <div className="font-medium break-all">{selectedDocDetail.originalFileName}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Status</div>
                <Badge variant={STATUS_BADGE_VARIANT[selectedDocDetail.documentStatus]}>
                  {selectedDocDetail.documentStatus}
                </Badge>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Category & Source</div>
                <div>
                  {CATEGORY_LABELS[selectedDocDetail.category]} (
                  {SOURCE_LABELS[selectedDocDetail.source]})
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Size & Format</div>
                <div>
                  {formatBytes(selectedDocDetail.fileSize)} • {selectedDocDetail.mimeType}
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-[11px] text-slate-500">SHA-256 Checksum</div>
                <div className="font-mono text-xs break-all text-slate-700 dark:text-slate-300">
                  {selectedDocDetail.checksum}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Uploaded By</div>
                <div>
                  {selectedDocDetail.uploadedBy.name} on{' '}
                  {formatDateTime(selectedDocDetail.uploadedAt)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Expiry Date</div>
                <div>{formatDate(selectedDocDetail.expiresAt)}</div>
              </div>
              {selectedDocDetail.rejectionReason && (
                <div className="sm:col-span-2 text-rose-600 dark:text-rose-400">
                  <div className="text-[11px] uppercase font-semibold">Rejection Reason</div>
                  <div>{selectedDocDetail.rejectionReason}</div>
                </div>
              )}
              {selectedDocDetail.notes && (
                <div className="sm:col-span-2">
                  <div className="text-[11px] text-slate-500">Notes</div>
                  <div>{selectedDocDetail.notes}</div>
                </div>
              )}
            </div>

            {selectedDocDetail.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedDocDetail.tags.map((tag) => (
                  <Badge key={tag} variant="neutral" size="sm">
                    #{tag}
                  </Badge>
                ))}
              </div>
            )}

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Review History
              </h4>
              {selectedDocDetail.reviewHistory.length === 0 ? (
                <p className="text-xs text-slate-500">No review actions recorded yet.</p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {selectedDocDetail.reviewHistory.map((entry, idx) => (
                    <div
                      key={`${entry.reviewedAt}-${idx}`}
                      className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold">{entry.status}</span> by{' '}
                        <span className="font-medium">{entry.reviewedBy.name}</span>
                        {entry.remarks && <p className="text-slate-500 mt-0.5">{entry.remarks}</p>}
                      </div>
                      <span className="text-slate-400 whitespace-nowrap">
                        {formatDateTime(entry.reviewedAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Review Modal */}
      <Modal
        isOpen={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={reviewTarget ? `Review ${reviewTarget.documentCode}` : 'Review Document'}
        maxWidth="sm"
      >
        <form onSubmit={handleSubmitReview} className="space-y-4">
          {reviewError && <Alert variant="error">{reviewError}</Alert>}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Review Decision *
            </label>
            <select
              value={reviewStatus}
              onChange={(e) =>
                setReviewStatus(
                  e.target.value as 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'EXPIRED',
                )
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="EXPIRED">Expired</option>
            </select>
          </div>
          <Input
            label={reviewStatus === 'REJECTED' ? 'Rejection Reason *' : 'Review Remarks (optional)'}
            value={reviewRemarks}
            onChange={(e) => setReviewRemarks(e.target.value)}
            placeholder={
              reviewStatus === 'REJECTED'
                ? 'Explain why this document was rejected'
                : 'Optional compliance note'
            }
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReviewTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isSubmittingReview}>
              Save Decision
            </Button>
          </div>
        </form>
      </Modal>

      {/* Archive / Restore / Permanent Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        title={
          confirmAction?.type === 'ARCHIVE'
            ? `Archive ${confirmAction.doc.documentCode}`
            : confirmAction?.type === 'RESTORE'
              ? `Restore ${confirmAction.doc.documentCode}`
              : confirmAction
                ? `Permanently Delete ${confirmAction.doc.documentCode}`
                : ''
        }
        maxWidth="sm"
      >
        {confirmAction && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {confirmAction.type === 'ARCHIVE'
                ? `Archiving "${confirmAction.doc.originalFileName}" hides it from active views and suspends downloads until restored.`
                : confirmAction.type === 'RESTORE'
                  ? `Restoring "${confirmAction.doc.originalFileName}" makes it active and downloadable again.`
                  : `WARNING: Permanently deleting "${confirmAction.doc.originalFileName}" removes both the database record and encrypted S3 object. This action cannot be undone.`}
            </p>
            {confirmAction.type === 'ARCHIVE' && (
              <Input
                label="Archive Reason (optional)"
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
                placeholder="e.g. Superseded by renewed 2026 license"
              />
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setConfirmAction(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant={confirmAction.type === 'DELETE' ? 'danger' : 'primary'}
                isLoading={isActionRunning}
                onClick={() => void handleConfirmAction()}
              >
                {confirmAction.type === 'ARCHIVE'
                  ? 'Confirm Archive'
                  : confirmAction.type === 'RESTORE'
                    ? 'Confirm Restore'
                    : 'Delete Permanently'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
