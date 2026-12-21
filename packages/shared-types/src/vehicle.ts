export type VehicleType = 'AUTO_RICKSHAW' | 'E_RICKSHAW';

// Backward compatibility alias
export type VehicleCategory = VehicleType;

export type FuelType = 'ELECTRIC' | 'CNG' | 'PETROL' | 'DIESEL' | 'LPG';

export type VehicleModelStatus = 'ACTIVE' | 'INACTIVE';

export type VehicleStockStatus = 'IN_STOCK' | 'RESERVED' | 'SOLD' | 'RETURNED' | 'DAMAGED';

// Backward compatibility alias
export type VehicleStatus = VehicleStockStatus | 'BOOKED' | 'IN_MAINTENANCE';

export type PurchaseStatus =
  'ORDERED' | 'IN_TRANSIT' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';

export type VehicleDocumentType =
  'PURCHASE_INVOICE' | 'VEHICLE_INVOICE' | 'VEHICLE_PHOTO' | 'WARRANTY_DOCUMENT' | 'OTHER';

export interface VehicleSpecifications {
  seatingCapacity?: string;
  batteryType?: string;
  batteryCapacityKwh?: number;
  motorPowerKw?: number;
  chargingTimeHours?: number;
  rangeKmPerCharge?: number;
  engineDisplacementCc?: number;
  fuelTankCapacityLitres?: number;
  maxSpeedKmph?: number;
  payloadCapacityKg?: number;
  transmission?: string;
  brakes?: string;
  suspension?: string;
  warrantyYears?: number;
  warrantyKm?: number;
}

export interface VehicleModelSummary {
  id: string;
  modelCode: string;
  vehicleType: VehicleType;
  brand: string;
  modelName: string;
  variant: string;
  fuelType: FuelType;
  seatingCapacity?: string;
  colourOptions: string[];
  specifications: VehicleSpecifications;
  description?: string;
  status: VehicleModelStatus;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleModelDetail extends VehicleModelSummary {
  totalInventoryCount: number;
  inStockCount: number;
  soldCount: number;
  createdBy: {
    id: string;
    name: string;
  };
  updatedBy?: {
    id: string;
    name: string;
  };
}

export interface VehicleDocumentSummary {
  id: string;
  vehicleInventoryId: string;
  documentType: VehicleDocumentType;
  originalFileName: string;
  storageKey?: string;
  mimeType: string;
  fileSize: number;
  checksum: string;
  uploadedBy: {
    id: string;
    name: string;
  };
  uploadedAt: string;
  downloadUrl?: string;
}

export interface StockMovementEntry {
  id: string;
  vehicleInventoryId: string;
  previousStatus: VehicleStockStatus;
  newStatus: VehicleStockStatus;
  reason: string;
  changedBy: {
    id: string;
    name: string;
  };
  timestamp: string;
}

export interface VehicleInventorySummary {
  id: string;
  vehicleCode: string;
  vehicleModelId: string;
  vehicleModel: {
    id: string;
    brand: string;
    modelName: string;
    variant: string;
    vehicleType: VehicleType;
    fuelType: FuelType;
  };
  supplierId: string;
  supplier: {
    id: string;
    companyName: string;
    supplierCode: string;
  };
  purchaseEntryId?: string;
  chassisNumber: string;
  registrationNumber?: string;
  engineNumber?: string;
  motorNumber?: string;
  batterySerialNumbers: string[];
  colour: string;
  purchaseDate: string;
  purchasePrice: number;
  additionalCosts: number;
  landedCost: number;
  currentStatus: VehicleStockStatus;
  receivedAt: string;
  stockLocation: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleInventoryDetail extends VehicleInventorySummary {
  receivedBy: {
    id: string;
    name: string;
  };
  createdBy: {
    id: string;
    name: string;
  };
  updatedBy?: {
    id: string;
    name: string;
  };
  movements: StockMovementEntry[];
  documents: VehicleDocumentSummary[];
}

export interface PurchaseVehicleItem {
  vehicleModelId: string;
  vehicleModel?: {
    id: string;
    brand: string;
    modelName: string;
    variant: string;
    vehicleType: VehicleType;
    fuelType: FuelType;
  };
  orderedQuantity: number;
  receivedQuantity: number;
  unitPurchasePrice: number;
  colour: string;
  notes?: string;
}

export interface PurchaseEntrySummary {
  id: string;
  purchaseCode: string;
  supplierId: string;
  supplier: {
    id: string;
    companyName: string;
    supplierCode: string;
  };
  supplierInvoiceNumber: string;
  invoiceDate: string;
  expectedDeliveryDate?: string;
  receivedDate?: string;
  status: PurchaseStatus;
  vehicleItems: PurchaseVehicleItem[];
  totalOrderedQuantity: number;
  totalReceivedQuantity: number;
  subtotal: number;
  transportCost: number;
  otherCharges: number;
  totalPurchaseCost: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseEntryDetail extends PurchaseEntrySummary {
  receivedVehicles: Array<{
    id: string;
    vehicleCode: string;
    chassisNumber: string;
    engineNumber?: string;
    motorNumber?: string;
    colour: string;
    currentStatus: VehicleStockStatus;
  }>;
  createdBy: {
    id: string;
    name: string;
  };
  receivedBy?: {
    id: string;
    name: string;
  };
}

export interface InventoryDashboardSummary {
  totalVehicles: number;
  inStockCount: number;
  autoRickshawCount: number;
  eRickshawCount: number;
  reservedCount: number;
  soldCount: number;
  damagedCount: number;
  returnedCount: number;
  totalInventoryValuation: number;
  recentStockReceivings: Array<{
    purchaseCode: string;
    supplierName: string;
    invoiceNumber: string;
    receivedDate: string;
    receivedCount: number;
  }>;
  recentStockMovements: Array<{
    id: string;
    vehicleCode: string;
    modelName: string;
    previousStatus: VehicleStockStatus;
    newStatus: VehicleStockStatus;
    reason: string;
    changedByName: string;
    timestamp: string;
  }>;
  supplierPurchaseSummaries: Array<{
    supplierId: string;
    supplierName: string;
    supplierCode: string;
    purchaseCount: number;
    totalAmount: number;
    inStockVehicles: number;
  }>;
}

export interface InventoryReportsSummary {
  byModel: Array<{
    modelId: string;
    modelCode: string;
    brand: string;
    modelName: string;
    variant: string;
    vehicleType: VehicleType;
    total: number;
    inStock: number;
    reserved: number;
    sold: number;
    damaged: number;
    totalValuation: number;
  }>;
  byStatus: Array<{
    status: VehicleStockStatus;
    count: number;
    valuation: number;
  }>;
  byLocation: Array<{
    location: string;
    count: number;
    inStockCount: number;
  }>;
}

// Backward compatibility alias for earlier Phase 0 test
export interface VehicleSummary {
  id: string;
  category: VehicleCategory;
  make: string;
  model: string;
  variant?: string;
  chassisNumber: string;
  engineOrMotorNumber: string;
  color: string;
  batteryCapacityKWh?: number;
  batterySerialNumber?: string;
  fuelType: FuelType;
  seatingCapacity: number;
  purchasePrice: number;
  exShowroomPrice: number;
  onRoadPrice: number;
  status: VehicleStatus;
  branch: string;
  createdAt: string;
  updatedAt: string;
}
