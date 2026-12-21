import React, { useState, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Alert } from '../../components/ui/Alert';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import {
  getCustomerApi,
  archiveCustomerApi,
  downloadCustomerDocumentApi,
  deleteCustomerDocumentApi,
  downloadVaultDocumentApi,
  downloadVehicleDocumentApi,
  openPresignedDocumentUrl,
  listSalesApi,
  listFinancingPlansApi,
  listPaymentsApi,
  downloadInvoicePdfApi,
  downloadPaymentReceiptPdfApi,
} from '../../services/api';
import type {
  CustomerDetail,
  CustomerDocumentSummary,
  KycStatus,
  SaleSummary,
  InstallmentPlanSummary,
  PaymentSummary,
  VaultDocumentSource,
} from '@autodesk/shared-types';
import { useAuth } from '../../context/AuthContext';
import { EditCustomerModal } from './EditCustomerModal';
import { KycReviewModal } from './KycReviewModal';
import { DocumentUploadModal } from './DocumentUploadModal';
import { DocumentReviewModal } from './DocumentReviewModal';
import {
  ArrowLeft,
  User,
  Building2,
  Phone,
  Mail,
  MapPin,
  ShieldCheck,
  ShieldAlert,
  Clock,
  FileText,
  UploadCloud,
  Download,
  Trash2,
  Edit,
  Archive,
  Car,
  IndianRupee,
  ExternalLink,
} from 'lucide-react';

interface CustomerDetailPageProps {
  customerId: string;
  onBack: () => void;
  onSelectSale?: (saleId: string) => void;
  onSelectPlan?: (planId: string) => void;
}

export const CustomerDetailPage: React.FC<CustomerDetailPageProps> = ({
  customerId,
  onBack,
  onSelectSale,
  onSelectPlan,
}) => {
  const { user } = useAuth();
  const [customer, setCustomer] = useState<CustomerDetail | null>(null);
  const [sales, setSales] = useState<SaleSummary[]>([]);
  const [financingPlans, setFinancingPlans] = useState<InstallmentPlanSummary[]>([]);
  const [payments, setPayments] = useState<PaymentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Modals state
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isKycModalOpen, setIsKycModalOpen] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [selectedDocForReview, setSelectedDocForReview] = useState<CustomerDocumentSummary | null>(
    null,
  );

  const isManagerOrAdmin = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const isAdmin = user?.role === 'ADMIN';

  const fetchCustomer = async (signal?: AbortSignal) => {
    try {
      setLoading(true);
      setError(null);
      const [data, salesRes, plansRes, paymentsRes] = await Promise.all([
        getCustomerApi(customerId),
        listSalesApi({ customerId, limit: 100 }).catch(() => ({ sales: [] })),
        listFinancingPlansApi({ customerId, limit: 100 }).catch(() => ({ plans: [] })),
        listPaymentsApi({ customerId, limit: 100 }).catch(() => ({ payments: [] })),
      ]);
      if (signal?.aborted) return;
      setCustomer(data);
      setSales(salesRes.sales);
      setFinancingPlans(plansRes.plans);
      setPayments(paymentsRes.payments);
    } catch (err: unknown) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : 'Failed to load customer details.');
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void fetchCustomer(controller.signal);
    return () => controller.abort();
  }, [customerId]);

  const handleDownloadDoc = async (docId: string, fileName: string) => {
    try {
      await openPresignedDocumentUrl(async () => {
        const res = await downloadCustomerDocumentApi(customerId, docId);
        return res.downloadUrl;
      }, fileName);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : `Failed to generate download URL for ${fileName}`,
      );
    }
  };

  const handleDownloadVaultDoc = async (
    docId: string,
    source: VaultDocumentSource | undefined,
    fileName: string,
  ) => {
    try {
      await openPresignedDocumentUrl(async () => {
        const res = await downloadVaultDocumentApi(docId, source);
        return res.downloadUrl;
      }, fileName);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : `Failed to generate download URL for ${fileName}`,
      );
    }
  };

  const handleDownloadVehicleDoc = async (vehicleId: string, docId: string, fileName: string) => {
    try {
      await openPresignedDocumentUrl(async () => {
        const res = await downloadVehicleDocumentApi(vehicleId, docId);
        return res.downloadUrl;
      }, fileName);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : `Failed to generate download URL for ${fileName}`,
      );
    }
  };

  const handleDeleteDoc = async (docId: string, fileName: string) => {
    if (!confirm(`Are you sure you want to permanently delete document '${fileName}'?`)) {
      return;
    }
    try {
      await deleteCustomerDocumentApi(customerId, docId);
      setActionSuccess(`Document '${fileName}' deleted successfully.`);
      fetchCustomer();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete document.');
    }
  };

  const handleArchiveCustomer = async () => {
    if (
      !confirm(
        `Are you sure you want to archive customer ${customer?.fullName} (${customer?.customerCode})? This will hide them from active dealership registries.`,
      )
    ) {
      return;
    }
    try {
      await archiveCustomerApi(customerId);
      setActionSuccess('Customer record archived successfully.');
      setTimeout(() => onBack(), 1000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to archive customer.');
    }
  };

  const renderKycBadge = (status: KycStatus) => {
    switch (status) {
      case 'VERIFIED':
        return (
          <Badge variant="success" size="md">
            <ShieldCheck className="w-3.5 h-3.5 mr-1" />
            KYC Verified
          </Badge>
        );
      case 'PENDING':
        return (
          <Badge variant="warning" size="md">
            <Clock className="w-3.5 h-3.5 mr-1" />
            KYC Pending
          </Badge>
        );
      case 'REJECTED':
        return (
          <Badge variant="error" size="md">
            <ShieldAlert className="w-3.5 h-3.5 mr-1" />
            KYC Rejected
          </Badge>
        );
      case 'EXPIRED':
        return (
          <Badge variant="neutral" size="md">
            KYC Expired
          </Badge>
        );
      default:
        return (
          <Badge variant="neutral" size="md">
            KYC Not Started
          </Badge>
        );
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-12 space-y-3">
        <LoadingSpinner size="lg" />
        <div className="text-sm text-slate-500">Loading customer profile...</div>
      </div>
    );
  }

  if (error && !customer) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={onBack} size="sm">
          <ArrowLeft className="w-4 h-4 mr-1.5" /> Back to Registry
        </Button>
        <Alert variant="error" title="Error Loading Customer">
          {error}
        </Alert>
      </div>
    );
  }

  if (!customer) return null;

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Actions Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            Registry
          </Button>
          <div className="h-4 w-px bg-slate-300 dark:bg-slate-700" />
          <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
            {customer.customerCode}
          </span>
          <span className="text-slate-400">/</span>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {customer.fullName}
          </h1>
          {customer.customerType === 'BUSINESS' ? (
            <Badge variant="info" size="sm">
              <Building2 className="w-3 h-3 mr-1" /> Business
            </Badge>
          ) : (
            <Badge variant="neutral" size="sm">
              <User className="w-3 h-3 mr-1" /> Individual
            </Badge>
          )}
          {renderKycBadge(customer.kycStatus)}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="secondary" size="sm" onClick={() => setIsEditOpen(true)}>
            <Edit className="w-3.5 h-3.5 mr-1.5" />
            Edit Profile
          </Button>

          {isManagerOrAdmin && (
            <Button variant="secondary" size="sm" onClick={() => setIsKycModalOpen(true)}>
              <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-brand-600" />
              Update KYC
            </Button>
          )}

          <Button variant="primary" size="sm" onClick={() => setIsUploadModalOpen(true)}>
            <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
            Upload Document
          </Button>

          {isAdmin && (
            <Button variant="danger" size="sm" onClick={handleArchiveCustomer}>
              <Archive className="w-3.5 h-3.5 mr-1.5" />
              Archive
            </Button>
          )}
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

      {/* Buyer Financial & EMI Portfolio Summary */}
      {customer.financialSummary && (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          <Card className="p-3.5 border-l-4 border-l-slate-400">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Purchase + Int.
            </div>
            <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
              ₹{customer.financialSummary.totalPayableAmount.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-500">
              Sale: ₹{customer.financialSummary.totalSaleAmount.toLocaleString('en-IN')} (
              {customer.financialSummary.totalVehiclesPurchased} sold)
            </div>
          </Card>

          <Card className="p-3.5 border-l-4 border-l-emerald-500">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Paid
            </div>
            <div className="text-lg font-bold text-emerald-700 dark:text-emerald-400 mt-1">
              ₹{customer.financialSummary.totalCashPaid.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-500">
              Down Pmt: ₹{customer.financialSummary.totalDownPayment.toLocaleString('en-IN')}
            </div>
          </Card>

          <Card className="p-3.5 border-l-4 border-l-amber-500">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Outstanding
            </div>
            <div className="text-lg font-bold text-amber-700 dark:text-amber-400 mt-1">
              ₹{customer.financialSummary.totalOutstandingBalance.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-500">
              Waived: ₹{customer.financialSummary.totalWaivedAmount.toLocaleString('en-IN')}
            </div>
          </Card>

          <Card className="p-3.5 border-l-4 border-l-sky-500">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              EMIs Paid
            </div>
            <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
              {customer.financialSummary.installmentsPaidCount} /{' '}
              {customer.financialSummary.installmentsTotalCount}
            </div>
            <div className="text-[11px] text-slate-500">
              {customer.financialSummary.activeEmiPlansCount} active plan(s)
            </div>
          </Card>

          <Card className="p-3.5 border-l-4 border-l-rose-500">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Pending / Overdue
            </div>
            <div className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
              {customer.financialSummary.installmentsPendingCount} Pending
            </div>
            <div
              className={`text-[11px] font-medium ${customer.financialSummary.installmentsOverdueCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'}`}
            >
              {customer.financialSummary.installmentsOverdueCount} Overdue
            </div>
          </Card>

          <Card className="p-3.5 border-l-4 border-l-indigo-500">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Next EMI Due
            </div>
            <div className="text-base font-bold text-indigo-700 dark:text-indigo-400 mt-1">
              {customer.financialSummary.nextEmiAmount !== undefined
                ? `₹${customer.financialSummary.nextEmiAmount.toLocaleString('en-IN')}`
                : 'No Due'}
            </div>
            <div className="text-[11px] text-slate-500">
              {customer.financialSummary.nextEmiDueDate
                ? new Date(customer.financialSummary.nextEmiDueDate).toLocaleDateString('en-IN')
                : 'All clear'}
            </div>
          </Card>
        </div>
      )}

      {/* Profile Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Contact Coordinates */}
        <Card>
          <CardHeader>
            <CardTitle>Contact Coordinates</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 text-xs flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-brand-600" /> Primary Mobile
              </span>
              <a
                href={`tel:${customer.primaryPhone}`}
                className="font-medium text-brand-600 hover:underline"
              >
                +91 {customer.primaryPhone}
              </a>
            </div>

            {customer.alternatePhone && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500 text-xs">Alternate Mobile</span>
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  +91 {customer.alternatePhone}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="text-slate-500 text-xs flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-400" /> Email
              </span>
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {customer.email || '—'}
              </span>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>Customer ID</span>
              <span className="font-mono text-[11px]">{customer.id}</span>
            </div>
          </CardContent>
        </Card>

        {/* Operating Address */}
        <Card>
          <CardHeader>
            <CardTitle>Dealership Registered Address</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-brand-600 mt-0.5 shrink-0" />
              <div>
                <div className="font-medium text-slate-800 dark:text-slate-200">
                  {customer.address.street || customer.address.houseOrVillage || 'Address on file'}
                </div>
                {customer.address.locality && (
                  <div className="text-xs text-slate-500">{customer.address.locality}</div>
                )}
                <div className="text-xs text-slate-500 mt-1">
                  {customer.address.city}, {customer.address.district} — {customer.address.pincode}
                </div>
                <div className="text-xs text-slate-500">{customer.address.state}, India</div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>Address Type</span>
              <Badge variant="neutral" size="sm">
                {customer.address.addressType || 'PRESENT'}
              </Badge>
            </div>
          </CardContent>
        </Card>

        {/* KYC Verification Overview */}
        <Card>
          <CardHeader>
            <CardTitle>KYC Verification & Audit</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 text-xs">Verification Status</span>
              {renderKycBadge(customer.kycStatus)}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500 text-xs">Reviewed By</span>
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {customer.kycReviewedBy?.name || 'Pending Review'}
              </span>
            </div>

            {customer.kycRemarks && (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Remarks: </span>
                <span className="text-slate-500 dark:text-slate-400">{customer.kycRemarks}</span>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>Consent Recorded</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                {customer.consentRecordedAt ? 'Verified / Retained' : 'Standard'}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Identity Proofs & Additional Details */}
      <Card>
        <CardHeader>
          <CardTitle>Personal & Safe Identity Proofs</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <div className="text-xs text-slate-500">Father / Guardian</div>
              <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                {customer.fatherOrGuardianName || '—'}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">Date of Birth</div>
              <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                {customer.dateOfBirth || '—'}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">Occupation / Trade</div>
              <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                {customer.occupation || '—'}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">Masked Aadhaar</div>
              <div className="font-medium font-mono text-slate-800 dark:text-slate-200 mt-0.5">
                {customer.aadhaarLastFour ? `XXXX-XXXX-${customer.aadhaarLastFour}` : '—'}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">Masked PAN Card</div>
              <div className="font-medium font-mono text-slate-800 dark:text-slate-200 mt-0.5">
                {customer.panNumberMasked || '—'}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">Registered By</div>
              <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                {customer.createdBy?.name || 'Staff'}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">Registration Date</div>
              <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                {new Date(customer.createdAt).toLocaleDateString()}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500">Last Profile Update</div>
              <div className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                {new Date(customer.updatedAt).toLocaleDateString()}
              </div>
            </div>
          </div>

          {customer.notes && (
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <span className="text-slate-500 font-semibold uppercase tracking-wider">Notes: </span>
              <span className="text-slate-700 dark:text-slate-300">{customer.notes}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Customer Document Vault */}
      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Encrypted Document Vault</CardTitle>
          <Button variant="primary" size="sm" onClick={() => setIsUploadModalOpen(true)}>
            <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
            Upload Document
          </Button>
        </CardHeader>
        <CardContent>
          {customer.documents && customer.documents.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Document Type</th>
                    <th className="px-4 py-3">File Name</th>
                    <th className="px-4 py-3">Size</th>
                    <th className="px-4 py-3">Uploaded</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {customer.documents.map((doc) => (
                    <tr key={doc.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-850/50">
                      <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-brand-600" />
                          <span>{doc.documentType.replace(/_/g, ' ')}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 font-mono text-xs max-w-[200px] truncate">
                        {doc.originalFileName}
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs">
                        {(doc.fileSize / 1024).toFixed(1)} KB
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        <div>{new Date(doc.uploadedAt).toLocaleDateString()}</div>
                        <div className="text-[10px] text-slate-400">by {doc.uploadedBy?.name}</div>
                      </td>
                      <td className="px-4 py-3">
                        {doc.documentStatus === 'APPROVED' ? (
                          <Badge variant="success" size="sm">
                            Approved
                          </Badge>
                        ) : doc.documentStatus === 'REJECTED' ? (
                          <Badge variant="error" size="sm">
                            Rejected
                          </Badge>
                        ) : (
                          <Badge variant="warning" size="sm">
                            {doc.documentStatus.replace(/_/g, ' ')}
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleDownloadDoc(doc.id, doc.originalFileName)}
                          title="Download short-lived presigned link (15 min)"
                        >
                          <Download className="w-3.5 h-3.5 mr-1" />
                          View
                        </Button>

                        {isManagerOrAdmin && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedDocForReview(doc)}
                            title="Review document status"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 text-brand-600" />
                          </Button>
                        )}

                        {isAdmin && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteDoc(doc.id, doc.originalFileName)}
                            title="Delete document"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-center py-8 text-slate-500 text-sm">
              <FileText className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
              <div>No documents uploaded for this customer yet.</div>
              <div className="text-xs text-slate-400 mt-1">
                Upload customer Aadhaar, PAN, or address proof to initiate KYC verification.
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="mt-3"
                onClick={() => setIsUploadModalOpen(true)}
              >
                <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
                Upload First Document
              </Button>
            </div>
          )}

          {/* Linked Dealership Vault Documents */}
          {customer.vaultDocuments && customer.vaultDocuments.length > 0 && (
            <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                Linked Dealership Vault Documents ({customer.vaultDocuments.length})
              </h4>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">Title / File</th>
                      <th className="px-3 py-2">Linked Entity</th>
                      <th className="px-3 py-2">Uploaded</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {customer.vaultDocuments.map((vdoc) => (
                      <tr key={`${vdoc.source}-${vdoc.id}`}>
                        <td className="px-3 py-2 font-medium">
                          {vdoc.category.replace(/_/g, ' ')}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {vdoc.documentCode}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {vdoc.originalFileName}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-slate-500">
                          {vdoc.linkedSale?.saleCode ||
                            vdoc.linkedVehicle?.chassisNumber ||
                            customer.customerCode}
                        </td>
                        <td className="px-3 py-2 text-slate-500">
                          {new Date(vdoc.uploadedAt).toLocaleDateString('en-IN')}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              handleDownloadVaultDoc(vdoc.id, vdoc.source, vdoc.originalFileName)
                            }
                          >
                            <Download className="w-3.5 h-3.5 mr-1" />
                            View
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Purchased Vehicle Documents */}
          {customer.vehicleDocuments && customer.vehicleDocuments.length > 0 && (
            <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                Purchased Vehicle Documents ({customer.vehicleDocuments.length})
              </h4>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-3 py-2">Document Type</th>
                      <th className="px-3 py-2">Vehicle</th>
                      <th className="px-3 py-2">File</th>
                      <th className="px-3 py-2">Uploaded</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {customer.vehicleDocuments.map((vehDoc) => (
                      <tr key={vehDoc.id}>
                        <td className="px-3 py-2 font-medium">
                          {vehDoc.documentType.replace(/_/g, ' ')}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">
                          {vehDoc.registrationNumber ||
                            vehDoc.chassisNumber ||
                            vehDoc.vehicleCode ||
                            'Vehicle'}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-500">
                          {vehDoc.originalFileName}
                        </td>
                        <td className="px-3 py-2 text-slate-500">
                          {new Date(vehDoc.uploadedAt).toLocaleDateString('en-IN')}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              handleDownloadVehicleDoc(
                                vehDoc.vehicleInventoryId,
                                vehDoc.id,
                                vehDoc.originalFileName,
                              )
                            }
                          >
                            <Download className="w-3.5 h-3.5 mr-1" />
                            View
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Associated Vehicle Sales, Financing & Payments Section */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Dealership Sales, Financing & Payment Ledger</CardTitle>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>{sales.length} Sales</span>
              <span>•</span>
              <span>{financingPlans.length} EMI Plans</span>
              <span>•</span>
              <span>{payments.length} Payments</span>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Vehicle Sales */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
              <Car className="w-3.5 h-3.5 text-brand-600" />
              Vehicle Sales ({sales.length})
            </h4>
            {sales.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                No vehicle sales recorded for {customer.fullName} yet.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-3 py-2">Sale / Invoice</th>
                      <th className="px-3 py-2">Vehicle</th>
                      <th className="px-3 py-2 text-right">Grand Total</th>
                      <th className="px-3 py-2 text-right">Paid</th>
                      <th className="px-3 py-2 text-right">Balance</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {sales.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {s.saleCode}
                          </div>
                          {s.invoiceNumber && (
                            <div className="text-[11px] text-slate-500 font-mono">
                              {s.invoiceNumber}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium">{s.vehicleModelName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {s.chassisNumber}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-semibold">
                          ₹{s.grandTotal.toLocaleString('en-IN')}
                        </td>
                        <td className="px-3 py-2 text-right text-emerald-600 font-medium">
                          ₹{s.amountPaidAtSale.toLocaleString('en-IN')}
                        </td>
                        <td className="px-3 py-2 text-right font-bold">
                          ₹{s.balanceAmount.toLocaleString('en-IN')}
                        </td>
                        <td className="px-3 py-2">
                          <Badge
                            variant={
                              s.saleStatus === 'CONFIRMED'
                                ? 'success'
                                : s.saleStatus === 'CANCELLED'
                                  ? 'error'
                                  : 'warning'
                            }
                            size="sm"
                          >
                            {s.saleStatus}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-right space-x-1.5">
                          {onSelectSale && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => onSelectSale(s.id)}
                            >
                              <ExternalLink className="w-3 h-3 mr-1" />
                              View
                            </Button>
                          )}
                          {s.saleStatus === 'CONFIRMED' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                downloadInvoicePdfApi(s.id, s.invoiceNumber || s.saleCode)
                              }
                              title="Download Tax Invoice PDF"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Financing / EMI Plans */}
          {financingPlans.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                <IndianRupee className="w-3.5 h-3.5 text-emerald-600" />
                Financing & EMI Plans ({financingPlans.length})
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {financingPlans.map((plan) => (
                  <div
                    key={plan.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                        <span>{plan.planCode}</span>
                        <Badge
                          variant={
                            plan.planStatus === 'COMPLETED'
                              ? 'success'
                              : plan.planStatus === 'OVERDUE'
                                ? 'error'
                                : 'info'
                          }
                          size="sm"
                        >
                          {plan.planStatus}
                        </Badge>
                      </div>
                      <div className="text-slate-500 mt-0.5">
                        Sale {plan.saleCode} • {plan.installmentCount} {plan.installmentFrequency}{' '}
                        EMIs
                      </div>
                      <div className="text-slate-700 dark:text-slate-300 mt-1">
                        Paid: <strong>₹{plan.amountCollected.toLocaleString('en-IN')}</strong> •
                        Outstanding:{' '}
                        <strong className="text-sky-600 dark:text-sky-400">
                          ₹{plan.outstandingAmount.toLocaleString('en-IN')}
                        </strong>
                      </div>
                    </div>
                    {onSelectPlan && (
                      <Button variant="secondary" size="sm" onClick={() => onSelectPlan(plan.id)}>
                        Open EMI
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recent Payment Receipts */}
          {payments.length > 0 && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-sky-600" />
                Payment Receipts ({payments.length})
              </h4>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-3 py-2">Receipt #</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Sale</th>
                      <th className="px-3 py-2">Mode</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Receipt PDF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-3 py-2 font-mono font-semibold">{p.receiptNumber}</td>
                        <td className="px-3 py-2">
                          {new Date(p.paymentDate).toLocaleDateString('en-IN')}
                        </td>
                        <td className="px-3 py-2">{p.saleCode}</td>
                        <td className="px-3 py-2">
                          <Badge variant="neutral" size="sm">
                            {p.paymentMethod}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-right font-bold">
                          ₹{p.paymentAmount.toLocaleString('en-IN')}
                        </td>
                        <td className="px-3 py-2">
                          <Badge
                            variant={p.paymentStatus === 'REVERSED' ? 'error' : 'success'}
                            size="sm"
                          >
                            {p.paymentStatus}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => downloadPaymentReceiptPdfApi(p.id, p.receiptNumber)}
                            title="Download Payment Receipt PDF"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modals */}
      <EditCustomerModal
        isOpen={isEditOpen}
        customer={customer}
        onClose={() => setIsEditOpen(false)}
        onSuccess={() => {
          setIsEditOpen(false);
          setActionSuccess('Customer profile updated successfully.');
          fetchCustomer();
        }}
      />

      <KycReviewModal
        isOpen={isKycModalOpen}
        customerId={customer.id}
        customerName={customer.fullName}
        currentStatus={customer.kycStatus}
        onClose={() => setIsKycModalOpen(false)}
        onSuccess={() => {
          setIsKycModalOpen(false);
          setActionSuccess('Customer KYC status updated successfully.');
          fetchCustomer();
        }}
      />

      <DocumentUploadModal
        isOpen={isUploadModalOpen}
        customerId={customer.id}
        customerName={customer.fullName}
        onClose={() => setIsUploadModalOpen(false)}
        onSuccess={() => {
          setIsUploadModalOpen(false);
          setActionSuccess('Document uploaded and stored in private vault.');
          fetchCustomer();
        }}
      />

      {selectedDocForReview && (
        <DocumentReviewModal
          isOpen={Boolean(selectedDocForReview)}
          customerId={customer.id}
          document={selectedDocForReview}
          onClose={() => setSelectedDocForReview(null)}
          onSuccess={() => {
            setSelectedDocForReview(null);
            setActionSuccess('Document review status updated.');
            fetchCustomer();
          }}
        />
      )}
    </div>
  );
};
