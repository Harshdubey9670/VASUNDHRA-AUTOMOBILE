import mongoose, { Document, Model, Schema } from 'mongoose';
import type {
  FuelType,
  VehicleModelDetail,
  VehicleModelStatus,
  VehicleModelSummary,
  VehicleSpecifications,
  VehicleType,
} from '@autodesk/shared-types';

export interface IVehicleModel extends Document {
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
  createdBy: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;

  toSummary(): VehicleModelSummary;
  toDetail(stats?: {
    totalInventoryCount?: number;
    inStockCount?: number;
    soldCount?: number;
  }): VehicleModelDetail;
}

const specificationsSchema = new Schema<VehicleSpecifications>(
  {
    seatingCapacity: { type: String, trim: true },
    batteryType: { type: String, trim: true },
    batteryCapacityKwh: { type: Number },
    motorPowerKw: { type: Number },
    chargingTimeHours: { type: Number },
    rangeKmPerCharge: { type: Number },
    engineDisplacementCc: { type: Number },
    fuelTankCapacityLitres: { type: Number },
    maxSpeedKmph: { type: Number },
    payloadCapacityKg: { type: Number },
    transmission: { type: String, trim: true },
    brakes: { type: String, trim: true },
    suspension: { type: String, trim: true },
    warrantyYears: { type: Number },
    warrantyKm: { type: Number },
  },
  { _id: false },
);

const vehicleModelSchema = new Schema<IVehicleModel>(
  {
    modelCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    vehicleType: {
      type: String,
      enum: ['AUTO_RICKSHAW', 'E_RICKSHAW'],
      required: true,
      index: true,
    },
    brand: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    modelName: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    variant: {
      type: String,
      required: true,
      trim: true,
    },
    fuelType: {
      type: String,
      enum: ['ELECTRIC', 'CNG', 'PETROL', 'DIESEL', 'LPG'],
      required: true,
      index: true,
    },
    seatingCapacity: {
      type: String,
      trim: true,
      default: '3+1',
    },
    colourOptions: {
      type: [String],
      required: true,
      default: ['Yellow/Green', 'Blue', 'White'],
    },
    specifications: {
      type: specificationsSchema,
      default: {},
    },
    description: {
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

vehicleModelSchema.index({ brand: 1, modelName: 1, variant: 1, fuelType: 1 }, { unique: true });
vehicleModelSchema.index({ brand: 'text', modelName: 'text', variant: 'text', modelCode: 'text' });

vehicleModelSchema.methods.toSummary = function (): VehicleModelSummary {
  return {
    id: this._id.toString(),
    modelCode: this.modelCode,
    vehicleType: this.vehicleType,
    brand: this.brand,
    modelName: this.modelName,
    variant: this.variant,
    fuelType: this.fuelType,
    seatingCapacity: this.seatingCapacity,
    colourOptions: this.colourOptions || [],
    specifications: this.specifications || {},
    description: this.description,
    status: this.status,
    createdAt: this.createdAt.toISOString(),
    updatedAt: this.updatedAt.toISOString(),
  };
};

vehicleModelSchema.methods.toDetail = function (
  stats: {
    totalInventoryCount?: number;
    inStockCount?: number;
    soldCount?: number;
  } = {},
): VehicleModelDetail {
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
    totalInventoryCount: stats.totalInventoryCount || 0,
    inStockCount: stats.inStockCount || 0,
    soldCount: stats.soldCount || 0,
    createdBy: createdByUser,
    updatedBy: updatedByUser,
  };
};

export const VehicleModel: Model<IVehicleModel> = mongoose.model<IVehicleModel>(
  'VehicleModel',
  vehicleModelSchema,
);
