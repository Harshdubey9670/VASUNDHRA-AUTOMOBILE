export type IdentityDocumentType =
  'AADHAAR' | 'PAN' | 'VOTER_ID' | 'DRIVING_LICENSE' | 'ELECTRICITY_BILL';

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
  fullName: string;
  phone: string;
  alternatePhone?: string;
  email?: string;
  address: {
    street: string;
    locality: string;
    city: string;
    district: string;
    state: string;
    pincode: string;
  };
  kycStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
  documents: DocumentMeta[];
  createdAt: string;
  updatedAt: string;
}
