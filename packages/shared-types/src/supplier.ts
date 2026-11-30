export type SupplierType = 'DISTRIBUTOR' | 'MANUFACTURER' | 'DEALER' | 'OTHER';

export type SupplierStatus = 'ACTIVE' | 'INACTIVE';

export interface SupplierAddress {
  addressLine?: string;
  city: string;
  state: string;
  pincode: string;
}

export interface SupplierSummary {
  id: string;
  supplierCode: string;
  supplierType: SupplierType;
  companyName: string;
  contactPerson: string;
  phone: string;
  alternatePhone?: string;
  email?: string;
  address: SupplierAddress;
  city: string;
  state: string;
  pincode: string;
  gstin?: string;
  notes?: string;
  status: SupplierStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierDetail extends SupplierSummary {
  purchaseCount: number;
  totalPurchasedValue: number;
  activeVehiclesInStock: number;
  createdBy: {
    id: string;
    name: string;
  };
  updatedBy?: {
    id: string;
    name: string;
  };
}
