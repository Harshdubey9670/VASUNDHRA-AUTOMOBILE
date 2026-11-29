export type VehicleCategory = 'AUTO_RICKSHAW' | 'E_RICKSHAW';

export type FuelType = 'ELECTRIC' | 'CNG' | 'PETROL' | 'DIESEL';

export type VehicleStatus = 'IN_STOCK' | 'BOOKED' | 'SOLD' | 'IN_MAINTENANCE';

export interface VehicleSummary {
  id: string;
  category: VehicleCategory;
  make: string;
  model: string;
  variant?: string;
  chassisNumber: string;
  engineOrMotorNumber: string;
  color: string;
  batteryCapacityKWh?: number;
  batterySerialNumber?: string;
  fuelType: FuelType;
  seatingCapacity: number;
  purchasePrice: number;
  exShowroomPrice: number;
  onRoadPrice: number;
  status: VehicleStatus;
  branch: string;
  createdAt: string;
  updatedAt: string;
}
