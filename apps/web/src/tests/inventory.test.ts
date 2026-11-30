import { describe, it, expect } from 'vitest';
import {
  gstinSchema,
  vehicleModelCreateSchema,
  purchaseEntryCreateSchema,
  receiveVehicleUnitSchema,
  vehicleStockStatusUpdateSchema,
} from '@autodesk/validation';
import { hasPermission } from '@autodesk/shared-types';

describe('Module 03 Frontend Client & Validation Tests', () => {
  describe('GSTIN Validation Schema', () => {
    it('should accept valid 15-character Indian GSTIN', () => {
      const validGstin = '09AAACA1234A1Z5';
      const parsed = gstinSchema.safeParse(validGstin);
      expect(parsed.success).toBe(true);
    });

    it('should reject invalid GSTIN lengths or invalid checksum characters', () => {
      expect(gstinSchema.safeParse('09AAACA1234').success).toBe(false);
      expect(gstinSchema.safeParse('09AAACA1234A1Z').success).toBe(false);
      expect(gstinSchema.safeParse('ABCDE1234F').success).toBe(false);
    });
  });

  describe('Vehicle Model Schema', () => {
    it('should validate complete Auto-Rickshaw model definition', () => {
      const input = {
        vehicleType: 'AUTO_RICKSHAW',
        brand: 'Bajaj',
        modelName: 'RE Compact',
        variant: 'CNG 4S BS-VI',
        fuelType: 'CNG',
        seatingCapacity: 'Driver + 3 Passenger',
        colourOptions: ['Golden Yellow & Black'],
        specifications: {
          engineDisplacementCc: 236,
          fuelTankCapacityLitres: 8,
        },
      };

      const parsed = vehicleModelCreateSchema.safeParse(input);
      expect(parsed.success).toBe(true);
    });

    it('should validate complete E-Rickshaw model definition', () => {
      const input = {
        vehicleType: 'E_RICKSHAW',
        brand: 'Yatri',
        modelName: 'Super L5',
        variant: 'Lithium 100Ah',
        fuelType: 'ELECTRIC',
        colourOptions: ['Sky Blue', 'Metallic Red'],
        specifications: {
          batteryType: 'Lithium-ion LFP',
          rangeKmPerCharge: 110,
          chargingTimeHours: 4,
        },
      };

      const parsed = vehicleModelCreateSchema.safeParse(input);
      expect(parsed.success).toBe(true);
    });
  });

  describe('Purchase Order & Receiving Schemas', () => {
    it('should validate purchase order with multiple vehicle items', () => {
      const validPO = {
        supplierId: '65f1a2b3c4d5e6f7a8b9c0d1',
        supplierInvoiceNumber: 'INV-UP-2026-901',
        invoiceDate: '2026-11-30',
        vehicleItems: [
          {
            vehicleModelId: '65f1a2b3c4d5e6f7a8b9c0d2',
            orderedQuantity: 5,
            unitPurchasePrice: 215000,
            colour: 'Yellow',
          },
        ],
        transportCost: 3500,
      };

      const parsed = purchaseEntryCreateSchema.safeParse(validPO);
      expect(parsed.success).toBe(true);
    });

    it('should validate individual vehicle receiving with chassis and motor numbers', () => {
      const validUnit = {
        vehicleModelId: '65f1a2b3c4d5e6f7a8b9c0d2',
        chassisNumber: 'MD2A22AY4NC112233',
        motorNumber: 'MTR-48V-90124',
        batterySerialNumbers: ['BAT-01', 'BAT-02'],
        colour: 'Sky Blue',
        purchasePrice: 145000,
        additionalCosts: 5000,
      };

      const parsed = receiveVehicleUnitSchema.safeParse(validUnit);
      expect(parsed.success).toBe(true);
    });
  });

  describe('Stock Movement Status Update Schema', () => {
    it('should require a non-empty reason of at least 3 characters', () => {
      expect(
        vehicleStockStatusUpdateSchema.safeParse({
          currentStatus: 'RESERVED',
          reason: 'Hold for customer verification',
        }).success,
      ).toBe(true);

      expect(
        vehicleStockStatusUpdateSchema.safeParse({
          currentStatus: 'RESERVED',
          reason: 'ok',
        }).success,
      ).toBe(false);
    });
  });

  describe('RBAC Permission Matrix for Module 03', () => {
    it('should grant ADMIN full permissions on suppliers, models, purchases, and docs', () => {
      expect(hasPermission('ADMIN', 'suppliers:create')).toBe(true);
      expect(hasPermission('ADMIN', 'suppliers:deactivate')).toBe(true);
      expect(hasPermission('ADMIN', 'vehicle-models:create')).toBe(true);
      expect(hasPermission('ADMIN', 'purchases:receive')).toBe(true);
      expect(hasPermission('ADMIN', 'vehicle-documents:delete')).toBe(true);
    });

    it('should grant MANAGER purchasing and status update but restrict document deletion and supplier deactivation', () => {
      expect(hasPermission('MANAGER', 'suppliers:create')).toBe(true);
      expect(hasPermission('MANAGER', 'suppliers:deactivate')).toBe(false);
      expect(hasPermission('MANAGER', 'purchases:receive')).toBe(true);
      expect(hasPermission('MANAGER', 'vehicle-documents:upload')).toBe(true);
      expect(hasPermission('MANAGER', 'vehicle-documents:delete')).toBe(false);
    });

    it('should restrict STAFF to read-only views and prevent purchase creation or stock receiving', () => {
      expect(hasPermission('STAFF', 'suppliers:read')).toBe(true);
      expect(hasPermission('STAFF', 'suppliers:create')).toBe(false);
      expect(hasPermission('STAFF', 'vehicle-models:read')).toBe(true);
      expect(hasPermission('STAFF', 'vehicle-models:create')).toBe(false);
      expect(hasPermission('STAFF', 'purchases:read')).toBe(true);
      expect(hasPermission('STAFF', 'purchases:create')).toBe(false);
      expect(hasPermission('STAFF', 'purchases:receive')).toBe(false);
    });
  });
});
