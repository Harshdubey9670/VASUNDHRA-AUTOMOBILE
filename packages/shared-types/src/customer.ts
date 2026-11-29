export type CustomerType = 'INDIVIDUAL' | 'BUSINESS';

export type KycStatus = 'NOT_STARTED' | 'PENDING' | 'VERIFIED' | 'REJECTED' | 'EXPIRED';

export type CustomerDocumentType =
  'AADHAAR' | 'PAN' | 'DRIVING_LICENSE' | 'PASSPORT_PHOTO' | 'ADDRESS_PROOF' | 'OTHER';

// Backward compatibility alias
export type IdentityDocumentType = CustomerDocumentType | 'VOTER_ID' | 'ELECTRICITY_BILL';

export type CustomerDocumentStatus =
  'UPLOADED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'EXPIRED';

export interface CustomerAddress {
  houseOrVillage?: string;
  postOffice?: string;
  street?: string;
  locality?: string;
  city: string;
  district: string;
  state: string;
  pincode: string;
  addressType?: 'PRESENT' | 'PERMANENT' | 'BUSINESS';
}

export interface CustomerDocumentSummary {
  id: string;
  customerId: string;
  documentType: CustomerDocumentType;
  originalFileName: string;
  storageKey: string;
  mimeType: string;
  fileSize: number;
  checksum: string;
  documentStatus: CustomerDocumentStatus;
  uploadedBy: {
    id: string;
    name: string;
  };
  uploadedAt: string;
  reviewedBy?: {
    id: string;
    name: string;
  };
  reviewedAt?: string;
  rejectionReason?: string;
  downloadUrl?: string;
}

// Backward compatibility alias
export interface DocumentMeta {
  id: string;
  documentType: IdentityDocumentType;
  documentNumberMasked: string;
  storageKey: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  uploadedBy: string;
  uploadedAt: string;
}

export interface CustomerSummary {
  id: string;
  customerCode: string;
  fullName: string;
  customerType: CustomerType;
  businessName?: string;
  primaryPhone: string;
  phone: string; // compatibility
  alternatePhone?: string;
  email?: string;
  address: CustomerAddress;
  kycStatus: KycStatus;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDetail extends CustomerSummary {
  fatherOrGuardianName?: string;
  dateOfBirth?: string;
  occupation?: string;
  kycCompletedAt?: string;
  kycReviewedBy?: {
    id: string;
    name: string;
  };
  kycRemarks?: string;
  consentRecordedAt?: string;
  consentPurpose?: string;
  aadhaarLastFour?: string;
  panNumberMasked?: string;
  createdBy: {
    id: string;
    name: string;
  };
  updatedBy?: {
    id: string;
    name: string;
  };
  documents: CustomerDocumentSummary[];
}
