import { z } from 'zod';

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

export type VehicleCreateInput = z.infer<typeof vehicleCreateSchema>;
