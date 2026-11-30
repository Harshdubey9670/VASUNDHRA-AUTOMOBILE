import mongoose, { Document, Model, Schema } from 'mongoose';
import type {
  SupplierAddress,
  SupplierDetail,
  SupplierStatus,
  SupplierSummary,
  SupplierType,
} from '@autodesk/shared-types';

export interface ISupplier extends Document {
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
  createdBy: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;

  toSummary(): SupplierSummary;
  toDetail(stats?: {
    purchaseCount?: number;
    totalPurchasedValue?: number;
    activeVehiclesInStock?: number;
  }): SupplierDetail;
}

const supplierAddressSchema = new Schema<SupplierAddress>(
  {
    addressLine: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: 'Sultanpur' },
    state: { type: String, trim: true, default: 'Uttar Pradesh' },
    pincode: { type: String, trim: true, default: '228001' },
  },
  { _id: false },
);

const supplierSchema = new Schema<ISupplier>(
  {
    supplierCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    supplierType: {
      type: String,
      enum: ['DISTRIBUTOR', 'MANUFACTURER', 'DEALER', 'OTHER'],
      default: 'DISTRIBUTOR',
      index: true,
    },
    companyName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150,
      index: true,
    },
    contactPerson: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    alternatePhone: {
      type: String,
      trim: true,
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
    },
    address: {
      type: supplierAddressSchema,
      required: true,
    },
    city: {
      type: String,
      trim: true,
      default: 'Sultanpur',
    },
    state: {
      type: String,
      trim: true,
      default: 'Uttar Pradesh',
    },
    pincode: {
      type: String,
      trim: true,
      required: true,
    },
    gstin: {
      type: String,
      uppercase: true,
      trim: true,
    },
    notes: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE',
      index: true,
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

supplierSchema.index({ companyName: 'text', contactPerson: 'text', supplierCode: 'text' });

supplierSchema.methods.toSummary = function (): SupplierSummary {
  return {
    id: this._id.toString(),
    supplierCode: this.supplierCode,
    supplierType: this.supplierType,
    companyName: this.companyName,
    contactPerson: this.contactPerson,
    phone: this.phone,
    alternatePhone: this.alternatePhone,
    email: this.email,
    address: {
      addressLine: this.address.addressLine,
      city: this.address.city || this.city,
      state: this.address.state || this.state,
      pincode: this.address.pincode || this.pincode,
    },
    city: this.city,
    state: this.state,
    pincode: this.pincode,
    gstin: this.gstin,
    notes: this.notes,
    status: this.status,
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

supplierSchema.methods.toDetail = function (
  stats: {
    purchaseCount?: number;
    totalPurchasedValue?: number;
    activeVehiclesInStock?: number;
  } = {},
): SupplierDetail {
  const summary = this.toSummary();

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
    purchaseCount: stats.purchaseCount || 0,
    totalPurchasedValue: stats.totalPurchasedValue || 0,
    activeVehiclesInStock: stats.activeVehiclesInStock || 0,
    createdBy: createdByUser,
    updatedBy: updatedByUser,
  };
};

export const Supplier: Model<ISupplier> = mongoose.model<ISupplier>('Supplier', supplierSchema);
