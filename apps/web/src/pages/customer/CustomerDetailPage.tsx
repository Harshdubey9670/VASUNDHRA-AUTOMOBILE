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
} from '../../services/api';
import type { CustomerDetail, CustomerDocumentSummary, KycStatus } from '@autodesk/shared-types';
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
} from 'lucide-react';

interface CustomerDetailPageProps {
  customerId: string;
  onBack: () => void;
}

export const CustomerDetailPage: React.FC<CustomerDetailPageProps> = ({ customerId, onBack }) => {
  const { user } = useAuth();
  const [customer, setCustomer] = useState<CustomerDetail | null>(null);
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

  const fetchCustomer = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getCustomerApi(customerId);
      setCustomer(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load customer details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomer();
  }, [customerId]);

  const handleDownloadDoc = async (docId: string, fileName: string) => {
    try {
      const res = await downloadCustomerDocumentApi(customerId, docId);
      if (res.downloadUrl) {
        window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
      }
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
        </CardContent>
      </Card>

      {/* Associated Vehicle Sales Section (Module 04 Integration Placeholder) */}
      <Card>
        <CardHeader>
          <CardTitle>Dealership Sales & Rickshaw Purchases</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="p-6 text-center text-slate-500 dark:text-slate-400">
            <Car className="w-8 h-8 mx-auto text-brand-500/70 mb-2" />
            <div className="font-medium text-slate-700 dark:text-slate-300 text-sm">
              Vehicle Sales & Installment Link
            </div>
            <div className="text-xs text-slate-500 max-w-md mx-auto mt-1">
              When auto-rickshaws or e-rickshaws are invoiced to {customer.fullName} in Module 04
              (Sales), transactions and installment plans will automatically be listed here.
            </div>
          </div>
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
