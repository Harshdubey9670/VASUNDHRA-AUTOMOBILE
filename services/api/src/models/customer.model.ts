import mongoose, { Document, Model, Schema } from 'mongoose';
import type {
  CustomerAddress,
  CustomerDetail,
  CustomerDocumentSummary,
  CustomerSummary,
  CustomerType,
  KycStatus,
} from '@autodesk/shared-types';

interface PopulatedUserRef {
  _id: mongoose.Types.ObjectId;
  name: string;
}

export interface ICustomer extends Document {
  customerCode: string;
  fullName: string;
  fatherOrGuardianName?: string;
  dateOfBirth?: string;
  customerType: CustomerType;
  businessName?: string;
  occupation?: string;
  primaryPhone: string;
  alternatePhone?: string;
  email?: string;
  address: CustomerAddress;
  kycStatus: KycStatus;
  kycCompletedAt?: Date;
  kycReviewedBy?: mongoose.Types.ObjectId;
  kycRemarks?: string;
  consentRecordedAt?: Date;
  consentPurpose?: string;
  aadhaarLastFour?: string;
  panNumberMasked?: string;
  notes?: string;
  createdBy: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;

  toSummary(): CustomerSummary;
  toDetail(populatedDocuments?: CustomerDocumentSummary[]): CustomerDetail;
}

const customerAddressSubSchema = new Schema<CustomerAddress>(
  {
    houseOrVillage: { type: String, trim: true, default: '' },
    postOffice: { type: String, trim: true, default: '' },
    street: { type: String, trim: true, default: '' },
    locality: { type: String, trim: true, default: '' },
    city: { type: String, trim: true, default: 'Sultanpur' },
    district: { type: String, trim: true, default: 'Sultanpur' },
    state: { type: String, trim: true, default: 'Uttar Pradesh' },
    pincode: { type: String, required: true, trim: true },
    addressType: {
      type: String,
      enum: ['PRESENT', 'PERMANENT', 'BUSINESS'],
      default: 'PRESENT',
    },
  },
  { _id: false },
);

const customerSchema = new Schema<ICustomer>(
  {
    customerCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    fatherOrGuardianName: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    dateOfBirth: {
      type: String,
      trim: true,
    },
    customerType: {
      type: String,
      enum: ['INDIVIDUAL', 'BUSINESS'],
      default: 'INDIVIDUAL',
      index: true,
    },
    businessName: {
      type: String,
      trim: true,
      maxlength: 150,
    },
    occupation: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    primaryPhone: {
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
      type: customerAddressSubSchema,
      required: true,
    },
    kycStatus: {
      type: String,
      enum: ['NOT_STARTED', 'PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED'],
      default: 'NOT_STARTED',
      index: true,
    },
    kycCompletedAt: {
      type: Date,
    },
    kycReviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    kycRemarks: {
      type: String,
      trim: true,
    },
    consentRecordedAt: {
      type: Date,
      default: Date.now,
    },
    consentPurpose: {
      type: String,
      trim: true,
      default: 'Vehicle purchase and KYC processing',
    },
    aadhaarLastFour: {
      type: String,
      trim: true,
      maxlength: 4,
    },
    panNumberMasked: {
      type: String,
      trim: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    isArchived: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
  },
);

// Compound indexes for performant searching and filtering
customerSchema.index({ isArchived: 1, createdAt: -1 });
customerSchema.index({ fullName: 'text', customerCode: 'text', primaryPhone: 'text' });

customerSchema.methods.toSummary = function (): CustomerSummary {
  return {
    id: this._id.toString(),
    customerCode: this.customerCode,
    fullName: this.fullName,
    customerType: this.customerType,
    businessName: this.businessName,
    primaryPhone: this.primaryPhone,
    phone: this.primaryPhone,
    alternatePhone: this.alternatePhone,
    email: this.email,
    address: {
      houseOrVillage: this.address.houseOrVillage,
      postOffice: this.address.postOffice,
      street: this.address.street,
      locality: this.address.locality,
      city: this.address.city,
      district: this.address.district,
      state: this.address.state,
      pincode: this.address.pincode,
      addressType: this.address.addressType,
    },
    kycStatus: this.kycStatus,
    notes: this.notes,
    isArchived: this.isArchived,
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

customerSchema.methods.toDetail = function (
  populatedDocuments: CustomerDocumentSummary[] = [],
): CustomerDetail {
  const summary = this.toSummary();

  const createdByUser =
    this.createdBy && typeof this.createdBy === 'object' && 'name' in this.createdBy
      ? {
          id: (this.createdBy as unknown as PopulatedUserRef)._id.toString(),
          name: (this.createdBy as unknown as PopulatedUserRef).name,
        }
      : { id: this.createdBy ? this.createdBy.toString() : '', name: 'System / User' };

  const updatedByUser =
    this.updatedBy && typeof this.updatedBy === 'object' && 'name' in this.updatedBy
      ? {
          id: (this.updatedBy as unknown as PopulatedUserRef)._id.toString(),
          name: (this.updatedBy as unknown as PopulatedUserRef).name,
        }
      : this.updatedBy
        ? { id: this.updatedBy.toString(), name: 'User' }
        : undefined;

  const kycReviewedByUser =
    this.kycReviewedBy && typeof this.kycReviewedBy === 'object' && 'name' in this.kycReviewedBy
      ? {
          id: (this.kycReviewedBy as unknown as PopulatedUserRef)._id.toString(),
          name: (this.kycReviewedBy as unknown as PopulatedUserRef).name,
        }
      : this.kycReviewedBy
        ? { id: this.kycReviewedBy.toString(), name: 'Reviewer' }
        : undefined;

  return {
    ...summary,
    fatherOrGuardianName: this.fatherOrGuardianName,
    dateOfBirth: this.dateOfBirth,
    occupation: this.occupation,
    kycCompletedAt: this.kycCompletedAt?.toISOString(),
    kycReviewedBy: kycReviewedByUser,
    kycRemarks: this.kycRemarks,
    consentRecordedAt: this.consentRecordedAt?.toISOString(),
    consentPurpose: this.consentPurpose,
    aadhaarLastFour: this.aadhaarLastFour,
    panNumberMasked: this.panNumberMasked,
    notes: this.notes,
    createdBy: createdByUser,
    updatedBy: updatedByUser,
    documents: populatedDocuments,
  };
};

export const Customer: Model<ICustomer> = mongoose.model<ICustomer>('Customer', customerSchema);
