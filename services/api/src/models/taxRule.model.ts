import mongoose, { Schema, Document, Model } from 'mongoose';
import type {
  TaxRuleSummary,
  TaxRuleDetail,
  VehicleType,
  FuelType,
  PricingMode,
} from '@autodesk/shared-types';

export interface ITaxRule extends Document {
  ruleName: string;
  vehicleType: VehicleType | 'ALL';
  fuelType: FuelType | 'ALL';
  hsnCode: string;
  taxRate: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  pricingMode: PricingMode;
  isInterStateDefault: boolean;
  description?: string;
  effectiveFrom: Date;
  effectiveTo?: Date;
  status: 'ACTIVE' | 'INACTIVE';
  createdBy: mongoose.Types.ObjectId;
  updatedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;

  toSummary(): TaxRuleSummary;
  toDetail(): TaxRuleDetail;
}

const taxRuleSchema = new Schema<ITaxRule>(
  {
    ruleName: { type: String, required: true, trim: true },
    vehicleType: {
      type: String,
      enum: ['AUTO_RICKSHAW', 'E_RICKSHAW', 'ALL'],
      required: true,
      default: 'ALL',
    },
    fuelType: {
      type: String,
      enum: ['ELECTRIC', 'CNG', 'PETROL', 'DIESEL', 'LPG', 'ALL'],
      required: true,
      default: 'ALL',
    },
    hsnCode: { type: String, required: true, trim: true },
    taxRate: { type: Number, required: true, min: 0, max: 100 },
    cgstRate: {
      type: Number,
      min: 0,
      max: 50,
      default: function (this: ITaxRule) {
        return this.taxRate !== undefined ? this.taxRate / 2 : 0;
      },
    },
    sgstRate: {
      type: Number,
      min: 0,
      max: 50,
      default: function (this: ITaxRule) {
        return this.taxRate !== undefined ? this.taxRate / 2 : 0;
      },
    },
    igstRate: {
      type: Number,
      min: 0,
      max: 100,
      default: function (this: ITaxRule) {
        return this.taxRate !== undefined ? this.taxRate : 0;
      },
    },
    pricingMode: {
      type: String,
      enum: ['TAX_EXCLUSIVE', 'TAX_INCLUSIVE'],
      default: 'TAX_EXCLUSIVE',
    },
    isInterStateDefault: { type: Boolean, default: false },
    description: { type: String, trim: true },
    effectiveFrom: { type: Date, default: Date.now },
    effectiveTo: { type: Date },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE',
      index: true,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    timestamps: true,
  },
);

taxRuleSchema.methods.toSummary = function (): TaxRuleSummary {
  return {
    id: this._id.toString(),
    ruleName: this.ruleName,
    vehicleType: this.vehicleType,
    fuelType: this.fuelType,
    hsnCode: this.hsnCode,
    taxRate: this.taxRate,
    cgstRate: this.cgstRate,
    sgstRate: this.sgstRate,
    igstRate: this.igstRate,
    pricingMode: this.pricingMode,
    isInterStateDefault: this.isInterStateDefault,
    description: this.description,
    effectiveFrom: this.effectiveFrom ? this.effectiveFrom.toISOString() : '',
    effectiveTo: this.effectiveTo ? this.effectiveTo.toISOString() : undefined,
    status: this.status,
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

taxRuleSchema.methods.toDetail = function (): TaxRuleDetail {
  return {
    ...this.toSummary(),
    createdBy: this.createdBy ? this.createdBy.toString() : '',
    updatedBy: this.updatedBy ? this.updatedBy.toString() : '',
  };
};

export const TaxRule: Model<ITaxRule> =
  mongoose.models.TaxRule || mongoose.model<ITaxRule>('TaxRule', taxRuleSchema);
