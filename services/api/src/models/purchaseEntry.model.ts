import mongoose, { Document, Model, Schema } from 'mongoose';
import type {
  FuelType,
  PurchaseEntryDetail,
  PurchaseEntrySummary,
  PurchaseStatus,
  PurchaseVehicleItem,
  VehicleStockStatus,
  VehicleType,
} from '@autodesk/shared-types';

export interface IPurchaseVehicleItem {
  vehicleModelId: mongoose.Types.ObjectId;
  orderedQuantity: number;
  receivedQuantity: number;
  unitPurchasePrice: number;
  colour: string;
  notes?: string;
}

export interface IPurchaseEntry extends Document {
  purchaseCode: string;
  supplierId: mongoose.Types.ObjectId;
  supplierInvoiceNumber: string;
  invoiceDate: Date;
  expectedDeliveryDate?: Date;
  receivedDate?: Date;
  status: PurchaseStatus;
  vehicleItems: IPurchaseVehicleItem[];
  subtotal: number;
  transportCost: number;
  otherCharges: number;
  totalPurchaseCost: number;
  allowDuplicateInvoice: boolean;
  duplicateInvoiceReason?: string;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  receivedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;

  toSummary(): PurchaseEntrySummary;
  toDetail(
    receivedVehicles?: Array<{
      id: string;
      vehicleCode: string;
      chassisNumber: string;
      engineNumber?: string;
      motorNumber?: string;
      colour: string;
      currentStatus: VehicleStockStatus;
    }>,
  ): PurchaseEntryDetail;
}

const purchaseVehicleItemSchema = new Schema<IPurchaseVehicleItem>(
  {
    vehicleModelId: {
      type: Schema.Types.ObjectId,
      ref: 'VehicleModel',
      required: true,
    },
    orderedQuantity: {
      type: Number,
      required: true,
      min: 1,
    },
    receivedQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    unitPurchasePrice: {
      type: Number,
      required: true,
      min: 0,
    },
    colour: {
      type: String,
      required: true,
      trim: true,
    },
    notes: {
      type: String,
      trim: true,
    },
  },
  { _id: false },
);

const purchaseEntrySchema = new Schema<IPurchaseEntry>(
  {
    purchaseCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      required: true,
      index: true,
    },
    supplierInvoiceNumber: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    invoiceDate: {
      type: Date,
      required: true,
    },
    expectedDeliveryDate: {
      type: Date,
    },
    receivedDate: {
      type: Date,
    },
    status: {
      type: String,
      enum: ['ORDERED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'],
      default: 'ORDERED',
      index: true,
    },
    vehicleItems: {
      type: [purchaseVehicleItemSchema],
      required: true,
      validate: [
        (val: IPurchaseVehicleItem[]) => val && val.length > 0,
        'At least one vehicle item is required',
      ],
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },
    transportCost: {
      type: Number,
      default: 0,
      min: 0,
    },
    otherCharges: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalPurchaseCost: {
      type: Number,
      required: true,
      min: 0,
    },
    allowDuplicateInvoice: {
      type: Boolean,
      default: false,
    },
    duplicateInvoiceReason: {
      type: String,
      trim: true,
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
    receivedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
  },
);

purchaseEntrySchema.index({ supplierId: 1, supplierInvoiceNumber: 1 });
purchaseEntrySchema.index({ createdAt: -1, status: 1 });

purchaseEntrySchema.methods.toSummary = function (): PurchaseEntrySummary {
  const supplierObj =
    this.supplierId && typeof this.supplierId === 'object' && 'companyName' in this.supplierId
      ? {
          id: (
            this.supplierId as {
              _id: mongoose.Types.ObjectId;
              companyName: string;
              supplierCode: string;
            }
          )._id.toString(),
          companyName: (this.supplierId as { companyName: string }).companyName,
          supplierCode: (this.supplierId as { supplierCode: string }).supplierCode || '',
        }
      : {
          id: this.supplierId ? this.supplierId.toString() : '',
          companyName: 'Supplier',
          supplierCode: '',
        };

  const totalOrderedQuantity = this.vehicleItems.reduce(
    (sum: number, item: IPurchaseVehicleItem) => sum + item.orderedQuantity,
    0,
  );
  const totalReceivedQuantity = this.vehicleItems.reduce(
    (sum: number, item: IPurchaseVehicleItem) => sum + (item.receivedQuantity || 0),
    0,
  );

  const vehicleItemsTransformed: PurchaseVehicleItem[] = this.vehicleItems.map(
    (item: IPurchaseVehicleItem) => {
      const isPopulatedModel =
        item.vehicleModelId &&
        typeof item.vehicleModelId === 'object' &&
        'modelName' in (item.vehicleModelId as object);

      const modelDoc = isPopulatedModel
        ? (item.vehicleModelId as unknown as {
            _id: mongoose.Types.ObjectId;
            brand: string;
            modelName: string;
            variant: string;
            vehicleType: VehicleType;
            fuelType: FuelType;
          })
        : null;
      const modelObj = modelDoc
        ? {
            id: modelDoc._id.toString(),
            brand: modelDoc.brand,
            modelName: modelDoc.modelName,
            variant: modelDoc.variant,
            vehicleType: modelDoc.vehicleType,
            fuelType: modelDoc.fuelType,
          }
        : undefined;

      const vehicleModelIdStr =
        item.vehicleModelId &&
        typeof item.vehicleModelId === 'object' &&
        '_id' in (item.vehicleModelId as object)
          ? (item.vehicleModelId as unknown as { _id: mongoose.Types.ObjectId })._id.toString()
          : String(item.vehicleModelId);

      return {
        vehicleModelId: vehicleModelIdStr,
        vehicleModel: modelObj,
        orderedQuantity: item.orderedQuantity,
        receivedQuantity: item.receivedQuantity || 0,
        unitPurchasePrice: item.unitPurchasePrice,
        colour: item.colour,
        notes: item.notes,
      };
    },
  );

  return {
    id: this._id.toString(),
    purchaseCode: this.purchaseCode,
    supplierId: supplierObj.id,
    supplier: supplierObj,
    supplierInvoiceNumber: this.supplierInvoiceNumber,
    invoiceDate: this.invoiceDate.toISOString(),
    expectedDeliveryDate: this.expectedDeliveryDate?.toISOString(),
    receivedDate: this.receivedDate?.toISOString(),
    status: this.status,
    vehicleItems: vehicleItemsTransformed,
    totalOrderedQuantity,
    totalReceivedQuantity,
    subtotal: this.subtotal,
    transportCost: this.transportCost || 0,
    otherCharges: this.otherCharges || 0,
    totalPurchaseCost: this.totalPurchaseCost,
    notes: this.notes,
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

purchaseEntrySchema.methods.toDetail = function (receivedVehicles = []): PurchaseEntryDetail {
  const summary = this.toSummary();

  const createdByUser =
    this.createdBy && typeof this.createdBy === 'object' && 'name' in this.createdBy
      ? {
          id: (this.createdBy as { _id: mongoose.Types.ObjectId; name: string })._id.toString(),
          name: (this.createdBy as { _id: mongoose.Types.ObjectId; name: string }).name,
        }
      : { id: this.createdBy ? this.createdBy.toString() : '', name: 'System / User' };

  const receivedByUser =
    this.receivedBy && typeof this.receivedBy === 'object' && 'name' in this.receivedBy
      ? {
          id: (this.receivedBy as { _id: mongoose.Types.ObjectId; name: string })._id.toString(),
          name: (this.receivedBy as { _id: mongoose.Types.ObjectId; name: string }).name,
        }
      : this.receivedBy
        ? { id: this.receivedBy.toString(), name: 'Staff' }
        : undefined;

  return {
    ...summary,
    receivedVehicles,
    createdBy: createdByUser,
    receivedBy: receivedByUser,
  };
};

export const PurchaseEntry: Model<IPurchaseEntry> = mongoose.model<IPurchaseEntry>(
  'PurchaseEntry',
  purchaseEntrySchema,
);
