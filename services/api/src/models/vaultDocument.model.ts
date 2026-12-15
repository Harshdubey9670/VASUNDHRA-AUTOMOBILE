import mongoose, { Schema, Document } from 'mongoose';
import type {
  VaultDocumentCategory,
  VaultDocumentDetail,
  VaultDocumentStatus,
  VaultDocumentSummary,
  VaultReviewHistoryEntry,
} from '@autodesk/shared-types';

export interface IVaultReviewHistorySubdoc {
  status: VaultDocumentStatus;
  reviewedBy: mongoose.Types.ObjectId;
  reviewedAt: Date;
  remarks?: string;
}

export interface IVaultDocument extends Document {
  documentCode: string;
  category: VaultDocumentCategory;
  subType?: string;
  originalFileName: string;
  storageKey: string;
  mimeType: string;
  fileSize: number;
  checksum: string;
  documentStatus: VaultDocumentStatus;
  tags: string[];
  expiresAt?: Date;
  customerId?: mongoose.Types.ObjectId;
  vehicleInventoryId?: mongoose.Types.ObjectId;
  saleId?: mongoose.Types.ObjectId;
  uploadedBy: mongoose.Types.ObjectId;
  uploadedAt: Date;
  reviewedBy?: mongoose.Types.ObjectId;
  reviewedAt?: Date;
  rejectionReason?: string;
  reviewHistory: IVaultReviewHistorySubdoc[];
  isArchived: boolean;
  archivedAt?: Date;
  archivedBy?: mongoose.Types.ObjectId;
  restoredAt?: Date;
  restoredBy?: mongoose.Types.ObjectId;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
  toSummary(): VaultDocumentSummary;
  toDetail(): VaultDocumentDetail;
}

interface PopulatedUserRef {
  _id: mongoose.Types.ObjectId;
  name?: string;
}

interface PopulatedCustomerRef {
  _id: mongoose.Types.ObjectId;
  customerCode?: string;
  fullName?: string;
  primaryPhone?: string;
}

interface PopulatedVehicleRef {
  _id: mongoose.Types.ObjectId;
  vehicleCode?: string;
  chassisNumber?: string;
}

interface PopulatedSaleRef {
  _id: mongoose.Types.ObjectId;
  saleCode?: string;
  invoiceNumber?: string;
}

function mapUserRef(
  ref: mongoose.Types.ObjectId | PopulatedUserRef | undefined,
): { id: string; name: string } | undefined {
  if (!ref) return undefined;
  const populated = ref as PopulatedUserRef;
  if (populated._id) {
    return {
      id: populated._id.toString(),
      name: populated.name || 'System User',
    };
  }
  return {
    id: ref.toString(),
    name: 'System User',
  };
}

const vaultDocumentSchema = new Schema<IVaultDocument>(
  {
    documentCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    category: {
      type: String,
      enum: [
        'DEALERSHIP_LICENSE',
        'GST_CERTIFICATE',
        'INSURANCE_POLICY',
        'BANK_AGREEMENT',
        'KYC_RECORD',
        'VEHICLE_RECORD',
        'OTHER',
      ],
      required: true,
      index: true,
    },
    subType: {
      type: String,
      trim: true,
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
    },
    mimeType: {
      type: String,
      required: true,
    },
    fileSize: {
      type: Number,
      required: true,
    },
    checksum: {
      type: String,
      required: true,
    },
    documentStatus: {
      type: String,
      enum: ['UPLOADED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'EXPIRED'],
      default: 'UPLOADED',
      index: true,
    },
    tags: {
      type: [String],
      default: [],
    },
    expiresAt: {
      type: Date,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'Customer',
    },
    vehicleInventoryId: {
      type: Schema.Types.ObjectId,
      ref: 'VehicleInventory',
    },
    saleId: {
      type: Schema.Types.ObjectId,
      ref: 'Sale',
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    uploadedAt: {
      type: Date,
      required: true,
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
    reviewHistory: [
      {
        status: {
          type: String,
          enum: ['UPLOADED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'EXPIRED'],
          required: true,
        },
        reviewedBy: {
          type: Schema.Types.ObjectId,
          ref: 'User',
          required: true,
        },
        reviewedAt: {
          type: Date,
          required: true,
        },
        remarks: {
          type: String,
          trim: true,
        },
      },
    ],
    isArchived: {
      type: Boolean,
      default: false,
    },
    archivedAt: {
      type: Date,
    },
    archivedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    restoredAt: {
      type: Date,
    },
    restoredBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    notes: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: true,
  },
);

vaultDocumentSchema.index({ checksum: 1, isArchived: 1 });
vaultDocumentSchema.index({ isArchived: 1, category: 1, documentStatus: 1, uploadedAt: -1 });
vaultDocumentSchema.index({ isArchived: 1, expiresAt: 1 });
vaultDocumentSchema.index({ customerId: 1, uploadedAt: -1 });
vaultDocumentSchema.index({ vehicleInventoryId: 1, uploadedAt: -1 });
vaultDocumentSchema.index({ saleId: 1, uploadedAt: -1 });
vaultDocumentSchema.index({
  originalFileName: 'text',
  documentCode: 'text',
  tags: 'text',
  notes: 'text',
});

vaultDocumentSchema.methods.toSummary = function (): VaultDocumentSummary {
  const customerRef = this.customerId as unknown as PopulatedCustomerRef | undefined;
  const vehicleRef = this.vehicleInventoryId as unknown as PopulatedVehicleRef | undefined;
  const saleRef = this.saleId as unknown as PopulatedSaleRef | undefined;

  return {
    id: this._id.toString(),
    documentCode: this.documentCode,
    source: 'VAULT',
    category: this.category,
    subType: this.subType,
    originalFileName: this.originalFileName,
    mimeType: this.mimeType,
    fileSize: this.fileSize,
    checksum: this.checksum,
    documentStatus: this.documentStatus,
    tags: Array.isArray(this.tags) ? this.tags : [],
    expiresAt: this.expiresAt ? this.expiresAt.toISOString() : undefined,
    linkedCustomer:
      customerRef && customerRef._id
        ? {
            id: customerRef._id.toString(),
            customerCode: customerRef.customerCode || '',
            fullName: customerRef.fullName || 'Customer',
            primaryPhone: customerRef.primaryPhone || '',
          }
        : undefined,
    linkedVehicle:
      vehicleRef && vehicleRef._id
        ? {
            id: vehicleRef._id.toString(),
            vehicleCode: vehicleRef.vehicleCode || '',
            chassisNumber: vehicleRef.chassisNumber || '',
          }
        : undefined,
    linkedSale:
      saleRef && saleRef._id
        ? {
            id: saleRef._id.toString(),
            saleCode: saleRef.saleCode || '',
            invoiceNumber: saleRef.invoiceNumber,
          }
        : undefined,
    uploadedBy: mapUserRef(this.uploadedBy) || { id: '', name: 'System User' },
    uploadedAt: (this.uploadedAt || this.createdAt).toISOString(),
    reviewedBy: mapUserRef(this.reviewedBy),
    reviewedAt: this.reviewedAt ? this.reviewedAt.toISOString() : undefined,
    rejectionReason: this.rejectionReason,
    isArchived: Boolean(this.isArchived),
    archivedAt: this.archivedAt ? this.archivedAt.toISOString() : undefined,
    archivedBy: mapUserRef(this.archivedBy),
    notes: this.notes,
  };
};

vaultDocumentSchema.methods.toDetail = function (): VaultDocumentDetail {
  const summary = this.toSummary();
  const reviewHistory: VaultReviewHistoryEntry[] = (this.reviewHistory || []).map(
    (entry: IVaultReviewHistorySubdoc) => ({
      status: entry.status,
      reviewedBy: mapUserRef(entry.reviewedBy) || { id: '', name: 'Reviewer' },
      reviewedAt: entry.reviewedAt.toISOString(),
      remarks: entry.remarks,
    }),
  );

  return {
    ...summary,
    reviewHistory,
    restoredAt: this.restoredAt ? this.restoredAt.toISOString() : undefined,
    restoredBy: mapUserRef(this.restoredBy),
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

export const VaultDocument = mongoose.model<IVaultDocument>('VaultDocument', vaultDocumentSchema);
