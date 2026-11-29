import mongoose, { Document, Model, Schema } from 'mongoose';
import type {
  CustomerDocumentStatus,
  CustomerDocumentSummary,
  CustomerDocumentType,
} from '@autodesk/shared-types';

export interface ICustomerDocument extends Document {
  customerId: mongoose.Types.ObjectId;
  documentType: CustomerDocumentType;
  originalFileName: string;
  storageKey: string;
  mimeType: string;
  fileSize: number;
  checksum: string;
  documentStatus: CustomerDocumentStatus;
  uploadedBy: mongoose.Types.ObjectId;
  uploadedAt: Date;
  reviewedBy?: mongoose.Types.ObjectId;
  reviewedAt?: Date;
  rejectionReason?: string;
  expiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;

  toSummary(downloadUrl?: string): CustomerDocumentSummary;
}

const customerDocumentSchema = new Schema<ICustomerDocument>(
  {
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
      index: true,
    },
    documentType: {
      type: String,
      enum: ['AADHAAR', 'PAN', 'DRIVING_LICENSE', 'PASSPORT_PHOTO', 'ADDRESS_PROOF', 'OTHER'],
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
    documentStatus: {
      type: String,
      enum: ['UPLOADED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'EXPIRED'],
      default: 'UPLOADED',
      index: true,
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
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    reviewedAt: {
      type: Date,
    },
    rejectionReason: {
      type: String,
      trim: true,
    },
    expiresAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  },
);

customerDocumentSchema.index({ customerId: 1, createdAt: -1 });

interface PopulatedUserRef {
  _id: mongoose.Types.ObjectId;
  name: string;
}

customerDocumentSchema.methods.toSummary = function (
  downloadUrl?: string,
): CustomerDocumentSummary {
  const uploadedByUser =
    this.uploadedBy && typeof this.uploadedBy === 'object' && 'name' in this.uploadedBy
      ? {
          id: (this.uploadedBy as unknown as PopulatedUserRef)._id.toString(),
          name: (this.uploadedBy as unknown as PopulatedUserRef).name,
        }
      : { id: this.uploadedBy ? this.uploadedBy.toString() : '', name: 'User' };

  const reviewedByUser =
    this.reviewedBy && typeof this.reviewedBy === 'object' && 'name' in this.reviewedBy
      ? {
          id: (this.reviewedBy as unknown as PopulatedUserRef)._id.toString(),
          name: (this.reviewedBy as unknown as PopulatedUserRef).name,
        }
      : this.reviewedBy
        ? { id: this.reviewedBy.toString(), name: 'Reviewer' }
        : undefined;

  return {
    id: this._id.toString(),
    customerId: this.customerId.toString(),
    documentType: this.documentType,
    originalFileName: this.originalFileName,
    storageKey: this.storageKey,
    mimeType: this.mimeType,
    fileSize: this.fileSize,
    checksum: this.checksum,
    documentStatus: this.documentStatus,
    uploadedBy: uploadedByUser,
    uploadedAt: this.uploadedAt.toISOString(),
    reviewedBy: reviewedByUser,
    reviewedAt: this.reviewedAt?.toISOString(),
    rejectionReason: this.rejectionReason,
    downloadUrl,
  };
};

export const CustomerDocument: Model<ICustomerDocument> = mongoose.model<ICustomerDocument>(
  'CustomerDocument',
  customerDocumentSchema,
);
