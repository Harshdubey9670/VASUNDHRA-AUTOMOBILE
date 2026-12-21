import { z } from 'zod';
import { objectIdSchema } from './common.js';

export const vehicleSpecificationsSchema = z.object({
  seatingCapacity: z.string().trim().max(30).optional(),
  batteryType: z.string().trim().max(50).optional(),
  batteryCapacityKwh: z.coerce.number().positive().optional(),
  motorPowerKw: z.coerce.number().positive().optional(),
  chargingTimeHours: z.coerce.number().positive().optional(),
  rangeKmPerCharge: z.coerce.number().positive().optional(),
  engineDisplacementCc: z.coerce.number().positive().optional(),
  fuelTankCapacityLitres: z.coerce.number().positive().optional(),
  maxSpeedKmph: z.coerce.number().positive().optional(),
  payloadCapacityKg: z.coerce.number().positive().optional(),
  transmission: z.string().trim().max(50).optional(),
  brakes: z.string().trim().max(50).optional(),
  suspension: z.string().trim().max(50).optional(),
  warrantyYears: z.coerce.number().int().min(0).optional(),
  warrantyKm: z.coerce.number().int().min(0).optional(),
});

export const vehicleModelCreateSchema = z.object({
  vehicleType: z.enum(['AUTO_RICKSHAW', 'E_RICKSHAW']),
  brand: z
    .string()
    .trim()
    .min(2, 'Brand is required (min 2 characters)')
    .max(100, 'Brand must be at most 100 characters'),
  modelName: z
    .string()
    .trim()
    .min(1, 'Model name is required')
    .max(100, 'Model name must be at most 100 characters'),
  variant: z
    .string()
    .trim()
    .min(1, 'Variant is required (e.g. Standard, Passenger, Cargo, High Power)')
    .max(100, 'Variant must be at most 100 characters'),
  fuelType: z.enum(['ELECTRIC', 'CNG', 'PETROL', 'DIESEL', 'LPG']),
  seatingCapacity: z.string().trim().max(30).optional().default('3+1'),
  colourOptions: z.array(z.string().trim().min(1)).min(1, 'At least one colour option is required'),
  specifications: vehicleSpecificationsSchema.optional().default({}),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
});

export const vehicleModelUpdateSchema = z.object({
  vehicleType: z.enum(['AUTO_RICKSHAW', 'E_RICKSHAW']).optional(),
  brand: z
    .string()
    .trim()
    .min(2, 'Brand must be at least 2 characters')
    .max(100, 'Brand must be at most 100 characters')
    .optional(),
  modelName: z
    .string()
    .trim()
    .min(1, 'Model name must be at least 1 character')
    .max(100, 'Model name must be at most 100 characters')
    .optional(),
  variant: z
    .string()
    .trim()
    .min(1, 'Variant must be at least 1 character')
    .max(100, 'Variant must be at most 100 characters')
    .optional(),
  fuelType: z.enum(['ELECTRIC', 'CNG', 'PETROL', 'DIESEL', 'LPG']).optional(),
  seatingCapacity: z.string().trim().max(30).optional(),
  colourOptions: z.array(z.string().trim().min(1)).min(1).optional(),
  specifications: vehicleSpecificationsSchema.optional(),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

export const vehicleModelStatusUpdateSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE']),
});

export const vehicleModelQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().optional(),
  vehicleType: z.enum(['AUTO_RICKSHAW', 'E_RICKSHAW']).optional(),
  fuelType: z.enum(['ELECTRIC', 'CNG', 'PETROL', 'DIESEL', 'LPG']).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  sortBy: z.enum(['createdAt', 'brand', 'modelName']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const purchaseItemInputSchema = z.object({
  vehicleModelId: objectIdSchema,
  orderedQuantity: z.coerce.number().int().positive('Ordered quantity must be at least 1'),
  unitPurchasePrice: z.coerce.number().positive('Unit purchase price must be positive'),
  colour: z.string().trim().min(1, 'Colour is required'),
  notes: z.string().trim().max(200).optional().or(z.literal('')),
});

export const purchaseEntryCreateSchema = z.object({
  supplierId: objectIdSchema,
  supplierInvoiceNumber: z
    .string()
    .trim()
    .min(1, 'Supplier invoice number is required')
    .max(100, 'Invoice number must be at most 100 characters'),
  invoiceDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}/, 'Invoice date must be in YYYY-MM-DD format'),
  expectedDeliveryDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}/, 'Expected delivery date must be in YYYY-MM-DD format')
    .optional()
    .or(z.literal('')),
  vehicleItems: z
    .array(purchaseItemInputSchema)
    .min(1, 'At least one vehicle item must be included in the purchase order'),
  transportCost: z.coerce.number().min(0, 'Transport cost cannot be negative').default(0),
  otherCharges: z.coerce.number().min(0, 'Other charges cannot be negative').default(0),
  allowDuplicateInvoice: z.boolean().optional().default(false),
  duplicateInvoiceReason: z.string().trim().max(300).optional().or(z.literal('')),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const receiveVehicleUnitSchema = z.object({
  vehicleModelId: objectIdSchema,
  chassisNumber: z
    .string()
    .trim()
    .min(4, 'Chassis number must be at least 4 characters')
    .max(50, 'Chassis number must be at most 50 characters')
    .toUpperCase(),
  registrationNumber: z.string().trim().max(25).toUpperCase().optional().or(z.literal('')),
  engineNumber: z.string().trim().max(50).toUpperCase().optional().or(z.literal('')),
  motorNumber: z.string().trim().max(50).toUpperCase().optional().or(z.literal('')),
  batterySerialNumbers: z.array(z.string().trim().toUpperCase()).optional().default([]),
  colour: z.string().trim().min(1, 'Colour is required'),
  purchasePrice: z.coerce.number().positive('Purchase price must be positive'),
  additionalCosts: z.coerce.number().min(0).default(0),
  stockLocation: z.string().trim().default('Main Showroom Sultanpur'),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const purchaseReceiveSchema = z.object({
  receivedDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}/, 'Received date must be in YYYY-MM-DD format')
    .optional(),
  receivedVehicles: z
    .array(receiveVehicleUnitSchema)
    .min(1, 'At least one physical vehicle must be specified for stock receiving'),
  receivingNotes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const singleVehicleStockCreateSchema = z.object({
  vehicleModelId: objectIdSchema,
  supplierId: objectIdSchema,
  purchaseEntryId: objectIdSchema.optional(),
  chassisNumber: z.string().trim().min(4, 'Chassis number is required').max(50).toUpperCase(),
  registrationNumber: z.string().trim().max(25).toUpperCase().optional().or(z.literal('')),
  engineNumber: z.string().trim().max(50).toUpperCase().optional().or(z.literal('')),
  motorNumber: z.string().trim().max(50).toUpperCase().optional().or(z.literal('')),
  batterySerialNumbers: z.array(z.string().trim().toUpperCase()).optional().default([]),
  colour: z.string().trim().min(1, 'Colour is required'),
  purchaseDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}/, 'Purchase date must be in YYYY-MM-DD format'),
  purchasePrice: z.coerce.number().positive('Purchase price must be positive'),
  additionalCosts: z.coerce.number().min(0).default(0),
  stockLocation: z.string().trim().default('Main Showroom Sultanpur'),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const vehicleStockStatusUpdateSchema = z.object({
  currentStatus: z.enum(['IN_STOCK', 'RESERVED', 'SOLD', 'RETURNED', 'DAMAGED']),
  reason: z
    .string()
    .trim()
    .min(3, 'A clear reason for the stock status transition is required (min 3 characters)')
    .max(500, 'Reason must be at most 500 characters'),
});

export const vehicleInventoryQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().optional(),
  status: z.enum(['IN_STOCK', 'RESERVED', 'SOLD', 'RETURNED', 'DAMAGED']).optional(),
  vehicleType: z.enum(['AUTO_RICKSHAW', 'E_RICKSHAW']).optional(),
  vehicleModelId: objectIdSchema.optional(),
  supplierId: objectIdSchema.optional(),
  stockLocation: z.string().trim().optional(),
  sortBy: z.enum(['createdAt', 'chassisNumber', 'purchaseDate', 'landedCost']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const purchaseQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().optional(),
  status: z
    .enum(['ORDERED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'])
    .optional(),
  supplierId: objectIdSchema.optional(),
  sortBy: z.enum(['createdAt', 'invoiceDate', 'purchaseCode']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const vehicleDocumentUploadBodySchema = z.object({
  documentType: z.enum([
    'PURCHASE_INVOICE',
    'VEHICLE_INVOICE',
    'VEHICLE_PHOTO',
    'WARRANTY_DOCUMENT',
    'OTHER',
  ]),
});

// Backward compatibility alias for earlier Phase 0 test
export const vehicleCreateSchema = z.object({
  category: z.enum(['AUTO_RICKSHAW', 'E_RICKSHAW']),
  make: z.string().trim().min(2, 'Make is required'),
  model: z.string().trim().min(1, 'Model is required'),
  variant: z.string().trim().optional(),
  chassisNumber: z.string().trim().min(5, 'Chassis number is required').toUpperCase(),
  engineOrMotorNumber: z.string().trim().min(5, 'Engine/Motor number is required').toUpperCase(),
  color: z.string().trim().min(2, 'Color is required'),
  batteryCapacityKWh: z.number().positive().optional(),
  batterySerialNumber: z.string().trim().optional(),
  fuelType: z.enum(['ELECTRIC', 'CNG', 'PETROL', 'DIESEL']),
  seatingCapacity: z.number().int().min(1).max(10).default(4),
  purchasePrice: z.number().positive('Purchase price must be positive'),
  exShowroomPrice: z.number().positive('Ex-showroom price must be positive'),
  onRoadPrice: z.number().positive('On-road price must be positive'),
  status: z.enum(['IN_STOCK', 'BOOKED', 'SOLD', 'IN_MAINTENANCE']).default('IN_STOCK'),
  branch: z.string().default('Sultanpur Central'),
});

export type VehicleModelCreateInput = z.infer<typeof vehicleModelCreateSchema>;
export type VehicleModelUpdateInput = z.infer<typeof vehicleModelUpdateSchema>;
export type VehicleModelQuery = z.infer<typeof vehicleModelQuerySchema>;
export type PurchaseEntryCreateInput = z.infer<typeof purchaseEntryCreateSchema>;
export type PurchaseReceiveInput = z.infer<typeof purchaseReceiveSchema>;
export type SingleVehicleStockCreateInput = z.infer<typeof singleVehicleStockCreateSchema>;
export type VehicleStockStatusUpdateInput = z.infer<typeof vehicleStockStatusUpdateSchema>;
export type VehicleInventoryQuery = z.infer<typeof vehicleInventoryQuerySchema>;
export type PurchaseQuery = z.infer<typeof purchaseQuerySchema>;
export type VehicleCreateInput = z.infer<typeof vehicleCreateSchema>;
