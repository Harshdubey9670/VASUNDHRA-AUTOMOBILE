import mongoose, { Document, Model, Schema } from 'mongoose';
import type { StockMovementEntry, VehicleStockStatus } from '@autodesk/shared-types';

export interface IStockMovement extends Document {
  vehicleInventoryId: mongoose.Types.ObjectId;
  previousStatus: VehicleStockStatus;
  newStatus: VehicleStockStatus;
  reason: string;
  changedBy: mongoose.Types.ObjectId;
  timestamp: Date;
  createdAt: Date;
  updatedAt: Date;

  toSummary(): StockMovementEntry;
}

const stockMovementSchema = new Schema<IStockMovement>(
  {
    vehicleInventoryId: {
      type: Schema.Types.ObjectId,
      ref: 'VehicleInventory',
      required: true,
      index: true,
    },
    previousStatus: {
      type: String,
      enum: ['IN_STOCK', 'RESERVED', 'SOLD', 'RETURNED', 'DAMAGED'],
      required: true,
    },
    newStatus: {
      type: String,
      enum: ['IN_STOCK', 'RESERVED', 'SOLD', 'RETURNED', 'DAMAGED'],
      required: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    changedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
  },
);

stockMovementSchema.index({ vehicleInventoryId: 1, timestamp: -1 });

stockMovementSchema.methods.toSummary = function (): StockMovementEntry {
  const changedByUser =
    this.changedBy && typeof this.changedBy === 'object' && 'name' in this.changedBy
      ? {
          id: (this.changedBy as { _id: mongoose.Types.ObjectId; name: string })._id.toString(),
          name: (this.changedBy as { _id: mongoose.Types.ObjectId; name: string }).name,
        }
      : { id: this.changedBy ? this.changedBy.toString() : '', name: 'Staff' };

  return {
    id: this._id.toString(),
    vehicleInventoryId: this.vehicleInventoryId.toString(),
    previousStatus: this.previousStatus,
    newStatus: this.newStatus,
    reason: this.reason,
    changedBy: changedByUser,
    timestamp: this.timestamp.toISOString(),
  };
};

export const StockMovement: Model<IStockMovement> = mongoose.model<IStockMovement>(
  'StockMovement',
  stockMovementSchema,
);
