export type VaultDocumentCategory =
  | 'DEALERSHIP_LICENSE'
  | 'GST_CERTIFICATE'
  | 'INSURANCE_POLICY'
  | 'BANK_AGREEMENT'
  | 'KYC_RECORD'
  | 'VEHICLE_RECORD'
  | 'OTHER';

export type VaultDocumentStatus = 'UPLOADED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

export type VaultDocumentSource = 'VAULT' | 'CUSTOMER_KYC' | 'VEHICLE_RECORD';

export interface VaultReviewHistoryEntry {
  status: VaultDocumentStatus;
  reviewedBy: { id: string; name: string };
  reviewedAt: string;
  remarks?: string;
}

export interface VaultDocumentSummary {
  id: string;
  documentCode: string;
  source: VaultDocumentSource;
  category: VaultDocumentCategory;
  subType?: string;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  checksum: string;
  documentStatus: VaultDocumentStatus;
  tags: string[];
  expiresAt?: string;
  linkedCustomer?: {
    id: string;
    customerCode: string;
    fullName: string;
    primaryPhone: string;
  };
  linkedVehicle?: {
    id: string;
    vehicleCode: string;
    chassisNumber: string;
  };
  linkedSale?: {
    id: string;
    saleCode: string;
    invoiceNumber?: string;
  };
  uploadedBy: { id: string; name: string };
  uploadedAt: string;
  reviewedBy?: { id: string; name: string };
  reviewedAt?: string;
  rejectionReason?: string;
  isArchived: boolean;
  archivedAt?: string;
  archivedBy?: { id: string; name: string };
  notes?: string;
}

export interface VaultDocumentDetail extends VaultDocumentSummary {
  reviewHistory: VaultReviewHistoryEntry[];
  restoredAt?: string;
  restoredBy?: { id: string; name: string };
  createdAt: string;
  updatedAt: string;
}

export interface VaultSummaryStats {
  totalDocuments: number;
  pendingReviews: number;
  approvedDocuments: number;
  rejectedDocuments: number;
  expiringDocuments: number;
  archivedDocuments: number;
  byCategory: Array<{ category: VaultDocumentCategory; count: number }>;
  bySource: Array<{ source: VaultDocumentSource; count: number }>;
}
