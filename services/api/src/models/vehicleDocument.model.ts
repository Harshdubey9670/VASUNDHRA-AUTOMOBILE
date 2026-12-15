import mongoose, { Document, Model, Schema } from 'mongoose';
import type { VehicleDocumentSummary, VehicleDocumentType } from '@autodesk/shared-types';

export interface IVehicleDocument extends Document {
  documentStatus?: 'UPLOADED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  reviewedBy?: mongoose.Types.ObjectId;
  reviewedAt?: Date;
  rejectionReason?: string;
  expiresAt?: Date;
  tags?: string[];
  reviewHistory?: Array<{
    status: string;
    reviewedBy: mongoose.Types.ObjectId;
    reviewedAt: Date;
    remarks?: string;
  }>;
  isArchived: boolean;
  archivedAt?: Date;
  archivedBy?: mongoose.Types.ObjectId;
  restoredAt?: Date;
  restoredBy?: mongoose.Types.ObjectId;
  vehicleInventoryId: mongoose.Types.ObjectId;
  documentType: VehicleDocumentType;
  originalFileName: string;
  storageKey: string;
  mimeType: string;
  fileSize: number;
  checksum: string;
  uploadedBy: mongoose.Types.ObjectId;
  uploadedAt: Date;
  createdAt: Date;
  updatedAt: Date;

  toSummary(downloadUrl?: string): VehicleDocumentSummary;
}

const vehicleDocumentSchema = new Schema<IVehicleDocument>(
  {
    vehicleInventoryId: {
      type: Schema.Types.ObjectId,
      ref: 'VehicleInventory',
      required: true,
      index: true,
    },
    documentType: {
      type: String,
      enum: ['PURCHASE_INVOICE', 'VEHICLE_INVOICE', 'VEHICLE_PHOTO', 'WARRANTY_DOCUMENT', 'OTHER'],
      required: true,
    },
    originalFileName: {
      type: String,
      required: true,
      trim: true,
    },
    storageKey: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    mimeType: {
      type: String,
      required: true,
      enum: ['application/pdf', 'image/jpeg', 'image/png'],
    },
    fileSize: {
      type: Number,
      required: true,
      max: 5 * 1024 * 1024, // 5MB max
    },
    checksum: {
      type: String,
      required: true,
      trim: true,
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
);

vehicleDocumentSchema.add({
  documentStatus: {
    type: String,
    enum: ['UPLOADED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'EXPIRED'],
    default: 'UPLOADED',
    index: true,
  },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: { type: Date },
  rejectionReason: { type: String, trim: true },
  expiresAt: { type: Date, index: true },
  tags: { type: [String], default: [] },
  reviewHistory: [
    {
      status: { type: String, required: true },
      reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      reviewedAt: { type: Date, required: true },
      remarks: { type: String, trim: true },
    },
  ],
  isArchived: { type: Boolean, default: false, index: true },
  archivedAt: { type: Date },
  archivedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  restoredAt: { type: Date },
  restoredBy: { type: Schema.Types.ObjectId, ref: 'User' },
});

vehicleDocumentSchema.index({ vehicleInventoryId: 1, createdAt: -1 });
vehicleDocumentSchema.index({ isArchived: 1, documentStatus: 1, uploadedAt: -1 });

vehicleDocumentSchema.methods.toSummary = function (downloadUrl?: string): VehicleDocumentSummary {
  const uploadedByUser =
    this.uploadedBy && typeof this.uploadedBy === 'object' && 'name' in this.uploadedBy
      ? {
          id: (this.uploadedBy as { _id: mongoose.Types.ObjectId; name: string })._id.toString(),
          name: (this.uploadedBy as { _id: mongoose.Types.ObjectId; name: string }).name,
        }
      : { id: this.uploadedBy ? this.uploadedBy.toString() : '', name: 'Staff' };

  return {
    id: this._id.toString(),
    vehicleInventoryId: this.vehicleInventoryId.toString(),
    documentType: this.documentType,
    originalFileName: this.originalFileName,
    storageKey: this.storageKey,
    mimeType: this.mimeType,
    fileSize: this.fileSize,
    checksum: this.checksum,
    uploadedBy: uploadedByUser,
    uploadedAt: this.uploadedAt.toISOString(),
    downloadUrl,
  };
};

export const VehicleDocument: Model<IVehicleDocument> = mongoose.model<IVehicleDocument>(
  'VehicleDocument',
  vehicleDocumentSchema,
);
