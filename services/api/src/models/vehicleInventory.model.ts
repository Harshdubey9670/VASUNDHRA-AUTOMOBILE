import mongoose, { Document, Model, Schema } from 'mongoose';
import type {
  FuelType,
  StockMovementEntry,
  VehicleDocumentSummary,
  VehicleInventoryDetail,
  VehicleInventorySummary,
  VehicleStockStatus,
  VehicleType,
} from '@autodesk/shared-types';

export interface IVehicleInventory extends Document {
  vehicleCode: string;
  vehicleModelId: mongoose.Types.ObjectId;
  supplierId: mongoose.Types.ObjectId;
  purchaseEntryId?: mongoose.Types.ObjectId;
  chassisNumber: string;
  registrationNumber?: string;
  engineNumber?: string;
  motorNumber?: string;
  batterySerialNumbers: string[];
  colour: string;
  purchaseDate: Date;
  purchasePrice: number;
  additionalCosts: number;
  landedCost: number;
  currentStatus: VehicleStockStatus;
  receivedAt: Date;
  receivedBy: mongoose.Types.ObjectId;
  stockLocation: string;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;

  toSummary(): VehicleInventorySummary;
  toDetail(
    movements?: StockMovementEntry[],
    documents?: VehicleDocumentSummary[],
  ): VehicleInventoryDetail;
}

const vehicleInventorySchema = new Schema<IVehicleInventory>(
  {
    vehicleCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    vehicleModelId: {
      type: Schema.Types.ObjectId,
      ref: 'VehicleModel',
      required: true,
      index: true,
    },
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      required: true,
      index: true,
    },
    purchaseEntryId: {
      type: Schema.Types.ObjectId,
      ref: 'PurchaseEntry',
      index: true,
    },
    chassisNumber: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    registrationNumber: {
      type: String,
      uppercase: true,
      trim: true,
    },
    engineNumber: {
      type: String,
      uppercase: true,
      trim: true,
    },
    motorNumber: {
      type: String,
      uppercase: true,
      trim: true,
    },
    batterySerialNumbers: {
      type: [String],
      default: [],
    },
    colour: {
      type: String,
      required: true,
      trim: true,
    },
    purchaseDate: {
      type: Date,
      required: true,
    },
    purchasePrice: {
      type: Number,
      required: true,
      min: 0,
    },
    additionalCosts: {
      type: Number,
      default: 0,
      min: 0,
    },
    landedCost: {
      type: Number,
      required: true,
      min: 0,
    },
    currentStatus: {
      type: String,
      enum: ['IN_STOCK', 'RESERVED', 'SOLD', 'RETURNED', 'DAMAGED'],
      default: 'IN_STOCK',
      index: true,
    },
    receivedAt: {
      type: Date,
      default: Date.now,
    },
    receivedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    stockLocation: {
      type: String,
      trim: true,
      default: 'Main Showroom Sultanpur',
      index: true,
    },
    notes: {
      type: String,
      trim: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
  },
);

// Robust partial unique indexes: optional identifiers will ONLY be checked for uniqueness when non-empty strings exist
// Note: MongoDB forbids mixing `sparse: true` with `partialFilterExpression`.
vehicleInventorySchema.index(
  { engineNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { engineNumber: { $type: 'string', $gt: '' } },
  },
);

vehicleInventorySchema.index(
  { motorNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { motorNumber: { $type: 'string', $gt: '' } },
  },
);

vehicleInventorySchema.index(
  { registrationNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { registrationNumber: { $type: 'string', $gt: '' } },
  },
);

vehicleInventorySchema.index({ currentStatus: 1, stockLocation: 1 });
vehicleInventorySchema.index({ createdAt: -1 });

vehicleInventorySchema.methods.toSummary = function (): VehicleInventorySummary {
  const modelObj =
    this.vehicleModelId && typeof this.vehicleModelId === 'object' && 'brand' in this.vehicleModelId
      ? {
          id: (this.vehicleModelId as { _id: mongoose.Types.ObjectId })._id.toString(),
          brand: (this.vehicleModelId as { brand: string }).brand,
          modelName: (this.vehicleModelId as { modelName: string }).modelName,
          variant: (this.vehicleModelId as { variant: string }).variant,
          vehicleType: (this.vehicleModelId as { vehicleType: VehicleType }).vehicleType,
          fuelType: (this.vehicleModelId as { fuelType: FuelType }).fuelType,
        }
      : {
          id: this.vehicleModelId ? this.vehicleModelId.toString() : '',
          brand: 'Vehicle',
          modelName: 'Model',
          variant: 'Standard',
          vehicleType: 'AUTO_RICKSHAW' as VehicleType,
          fuelType: 'CNG' as FuelType,
        };

  const supplierObj =
    this.supplierId && typeof this.supplierId === 'object' && 'companyName' in this.supplierId
      ? {
          id: (this.supplierId as { _id: mongoose.Types.ObjectId })._id.toString(),
          companyName: (this.supplierId as { companyName: string }).companyName,
          supplierCode: (this.supplierId as { supplierCode: string }).supplierCode || '',
        }
      : {
          id: this.supplierId ? this.supplierId.toString() : '',
          companyName: 'Supplier',
          supplierCode: '',
        };

  return {
    id: this._id.toString(),
    vehicleCode: this.vehicleCode,
    vehicleModelId: modelObj.id,
    vehicleModel: modelObj,
    supplierId: supplierObj.id,
    supplier: supplierObj,
    purchaseEntryId: this.purchaseEntryId ? this.purchaseEntryId.toString() : undefined,
    chassisNumber: this.chassisNumber,
    registrationNumber: this.registrationNumber,
    engineNumber: this.engineNumber,
    motorNumber: this.motorNumber,
    batterySerialNumbers: this.batterySerialNumbers || [],
    colour: this.colour,
    purchaseDate: this.purchaseDate.toISOString(),
    purchasePrice: this.purchasePrice,
    additionalCosts: this.additionalCosts || 0,
    landedCost: this.landedCost,
    currentStatus: this.currentStatus,
    receivedAt: this.receivedAt.toISOString(),
    stockLocation: this.stockLocation,
    notes: this.notes,
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

vehicleInventorySchema.methods.toDetail = function (
  movements: StockMovementEntry[] = [],
  documents: VehicleDocumentSummary[] = [],
): VehicleInventoryDetail {
  const summary = this.toSummary();

  const receivedByUser =
    this.receivedBy && typeof this.receivedBy === 'object' && 'name' in this.receivedBy
      ? {
          id: (this.receivedBy as { _id: mongoose.Types.ObjectId; name: string })._id.toString(),
          name: (this.receivedBy as { _id: mongoose.Types.ObjectId; name: string }).name,
        }
      : { id: this.receivedBy ? this.receivedBy.toString() : '', name: 'Staff' };

  const createdByUser =
    this.createdBy && typeof this.createdBy === 'object' && 'name' in this.createdBy
      ? {
          id: (this.createdBy as { _id: mongoose.Types.ObjectId; name: string })._id.toString(),
          name: (this.createdBy as { _id: mongoose.Types.ObjectId; name: string }).name,
        }
      : { id: this.createdBy ? this.createdBy.toString() : '', name: 'System / User' };

  const updatedByUser =
    this.updatedBy && typeof this.updatedBy === 'object' && 'name' in this.updatedBy
      ? {
          id: (this.updatedBy as { _id: mongoose.Types.ObjectId; name: string })._id.toString(),
          name: (this.updatedBy as { _id: mongoose.Types.ObjectId; name: string }).name,
        }
      : this.updatedBy
        ? { id: this.updatedBy.toString(), name: 'User' }
        : undefined;

  return {
    ...summary,
    receivedBy: receivedByUser,
    createdBy: createdByUser,
    updatedBy: updatedByUser,
    movements,
    documents,
  };
};

export const VehicleInventory: Model<IVehicleInventory> = mongoose.model<IVehicleInventory>(
  'VehicleInventory',
  vehicleInventorySchema,
);
