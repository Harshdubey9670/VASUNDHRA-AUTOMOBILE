import crypto from 'crypto';
import mongoose from 'mongoose';
import type {
  InventoryDashboardSummary,
  InventoryReportsSummary,
  StockMovementEntry,
  VehicleDocumentSummary,
  VehicleDocumentType,
  VehicleInventoryDetail,
  VehicleInventorySummary,
  VehicleModelDetail,
  VehicleModelSummary,
  VehicleStockStatus,
  PurchaseEntrySummary,
  PurchaseEntryDetail,
} from '@autodesk/shared-types';
import type {
  PurchaseEntryCreateInput,
  PurchaseQuery,
  PurchaseReceiveInput,
  SingleVehicleStockCreateInput,
  VehicleInventoryQuery,
  VehicleModelCreateInput,
  VehicleModelQuery,
  VehicleModelUpdateInput,
  VehicleStockStatusUpdateInput,
} from '@autodesk/validation';
import { VehicleModel } from '../../models/vehicleModel.model.js';
import { VehicleInventory } from '../../models/vehicleInventory.model.js';
import { PurchaseEntry } from '../../models/purchaseEntry.model.js';
import { StockMovement } from '../../models/stockMovement.model.js';
import { VehicleDocument } from '../../models/vehicleDocument.model.js';
import { Supplier } from '../../models/supplier.model.js';
import { storageService } from '../../storage/s3Storage.js';
import { AuditService } from '../../services/audit.service.js';
import { config } from '../../config/env.js';
import { generateServerStorageKey, validateDocumentUpload } from '../../utils/fileValidation.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/apiError.js';

// Allowed state transitions for vehicle stock
const VALID_STOCK_TRANSITIONS: Record<VehicleStockStatus, VehicleStockStatus[]> = {
  IN_STOCK: ['RESERVED', 'SOLD', 'DAMAGED', 'RETURNED'],
  RESERVED: ['IN_STOCK', 'SOLD'],
  DAMAGED: ['IN_STOCK'],
  RETURNED: ['IN_STOCK'],
  SOLD: [], // Terminal in inventory module
};

export class InventoryService {
  // =========================================================================
  // VEHICLE MODEL (CATALOGUE) MANAGEMENT
  // =========================================================================

  public static async generateModelCode(): Promise<string> {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    let unique = false;
    let code = '';

    while (!unique) {
      const randomHex = crypto.randomBytes(2).toString('hex').toUpperCase();
      code = `MOD-${today}-${randomHex}`;
      const existing = await VehicleModel.findOne({ modelCode: code });
      if (!existing) {
        unique = true;
      }
    }

    return code;
  }

  public static async createVehicleModel(
    input: VehicleModelCreateInput,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<VehicleModelDetail> {
    const brand = input.brand.trim();
    const modelName = input.modelName.trim();
    const variant = input.variant.trim();
    const fuelType = input.fuelType;

    // Check unique brand + modelName + variant + fuelType
    const existing = await VehicleModel.findOne({
      brand: new RegExp(`^${brand}$`, 'i'),
      modelName: new RegExp(`^${modelName}$`, 'i'),
      variant: new RegExp(`^${variant}$`, 'i'),
      fuelType,
    });

    if (existing) {
      throw new ConflictError(
        `A vehicle model with brand '${brand}', model '${modelName}', variant '${variant}', and fuel type '${fuelType}' already exists.`,
      );
    }

    const modelCode = await this.generateModelCode();

    const vehicleModel = await VehicleModel.create({
      modelCode,
      vehicleType: input.vehicleType,
      brand,
      modelName,
      variant,
      fuelType,
      seatingCapacity: input.seatingCapacity,
      colourOptions: input.colourOptions.map((c) => c.trim()),
      specifications: input.specifications || {},
      description: input.description?.trim(),
      status: input.status || 'ACTIVE',
      createdBy: new mongoose.Types.ObjectId(userId),
      updatedBy: new mongoose.Types.ObjectId(userId),
    });

    await AuditService.record({
      action: 'VEHICLE_MODEL_CREATE',
      performedByUserId: userId,
      targetEntity: 'vehicle_model',
      targetEntityId: vehicleModel._id.toString(),
      metadata: {
        modelCode,
        brand,
        modelName,
        variant,
        vehicleType: input.vehicleType,
      },
      ipAddress,
      userAgent,
    });

    return vehicleModel.toDetail({
      totalInventoryCount: 0,
      inStockCount: 0,
      soldCount: 0,
    });
  }

  public static async listVehicleModels(query: VehicleModelQuery): Promise<{
    models: VehicleModelSummary[];
    total: number;
    page: number;
    totalPages: number;
    limit: number;
  }> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = {};

    if (query.status) {
      filter.status = query.status;
    }
    if (query.vehicleType) {
      filter.vehicleType = query.vehicleType;
    }
    if (query.fuelType) {
      filter.fuelType = query.fuelType;
    }

    if (query.search && query.search.trim()) {
      const searchRegex = new RegExp(query.search.trim(), 'i');
      filter.$or = [
        { modelCode: searchRegex },
        { brand: searchRegex },
        { modelName: searchRegex },
        { variant: searchRegex },
        { description: searchRegex },
      ];
    }

    const sortField = query.sortBy || 'createdAt';
    const sortOrder = query.sortOrder === 'asc' ? 1 : -1;

    const [models, total] = await Promise.all([
      VehicleModel.find(filter)
        .sort({ [sortField]: sortOrder })
        .skip(skip)
        .limit(limit),
      VehicleModel.countDocuments(filter),
    ]);

    return {
      models: models.map((m) => m.toSummary()),
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
      limit,
    };
  }

  public static async getVehicleModelById(id: string): Promise<VehicleModelDetail> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError('Invalid vehicle model ID');
    }

    const model = await VehicleModel.findById(id).populate('createdBy', 'name');
    if (!model) {
      throw new NotFoundError('Vehicle model not found');
    }

    // Aggregate inventory stats for this model
    const [totalInventoryCount, inStockCount, soldCount] = await Promise.all([
      VehicleInventory.countDocuments({ vehicleModelId: model._id }),
      VehicleInventory.countDocuments({
        vehicleModelId: model._id,
        currentStatus: 'IN_STOCK',
      }),
      VehicleInventory.countDocuments({
        vehicleModelId: model._id,
        currentStatus: 'SOLD',
      }),
    ]);

    return model.toDetail({
      totalInventoryCount,
      inStockCount,
      soldCount,
    });
  }

  public static async updateVehicleModel(
    id: string,
    input: VehicleModelUpdateInput,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<VehicleModelDetail> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError('Invalid vehicle model ID');
    }

    const model = await VehicleModel.findById(id);
    if (!model) {
      throw new NotFoundError('Vehicle model not found');
    }

    // If changing brand, modelName, variant, or fuelType, check for collision
    const brand = input.brand ? input.brand.trim() : model.brand;
    const modelName = input.modelName ? input.modelName.trim() : model.modelName;
    const variant = input.variant ? input.variant.trim() : model.variant;
    const fuelType = input.fuelType || model.fuelType;

    if (
      brand !== model.brand ||
      modelName !== model.modelName ||
      variant !== model.variant ||
      fuelType !== model.fuelType
    ) {
      const existing = await VehicleModel.findOne({
        _id: { $ne: model._id },
        brand: new RegExp(`^${brand}$`, 'i'),
        modelName: new RegExp(`^${modelName}$`, 'i'),
        variant: new RegExp(`^${variant}$`, 'i'),
        fuelType,
      });

      if (existing) {
        throw new ConflictError(
          `A vehicle model with brand '${brand}', model '${modelName}', variant '${variant}', and fuel type '${fuelType}' already exists.`,
        );
      }
    }

    if (input.vehicleType) model.vehicleType = input.vehicleType;
    if (input.brand) model.brand = brand;
    if (input.modelName) model.modelName = modelName;
    if (input.variant) model.variant = variant;
    if (input.fuelType) model.fuelType = fuelType;
    if (input.seatingCapacity !== undefined) model.seatingCapacity = input.seatingCapacity;
    if (input.colourOptions) model.colourOptions = input.colourOptions.map((c) => c.trim());
    if (input.specifications) model.specifications = input.specifications;
    if (input.description !== undefined) model.description = input.description?.trim();
    if (input.status) model.status = input.status;
    model.updatedBy = new mongoose.Types.ObjectId(userId);

    await model.save();

    await AuditService.record({
      action: 'VEHICLE_MODEL_UPDATE',
      performedByUserId: userId,
      targetEntity: 'vehicle_model',
      targetEntityId: model._id.toString(),
      metadata: {
        modelCode: model.modelCode,
        updatedFields: Object.keys(input),
      },
      ipAddress,
      userAgent,
    });

    return this.getVehicleModelById(id);
  }

  public static async updateVehicleModelStatus(
    id: string,
    status: 'ACTIVE' | 'INACTIVE',
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<VehicleModelDetail> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError('Invalid vehicle model ID');
    }

    const model = await VehicleModel.findById(id);
    if (!model) {
      throw new NotFoundError('Vehicle model not found');
    }

    model.status = status;
    model.updatedBy = new mongoose.Types.ObjectId(userId);
    await model.save();

    await AuditService.record({
      action: 'VEHICLE_MODEL_UPDATE',
      performedByUserId: userId,
      targetEntity: 'vehicle_model',
      targetEntityId: model._id.toString(),
      metadata: {
        modelCode: model.modelCode,
        newStatus: status,
      },
      ipAddress,
      userAgent,
    });

    return this.getVehicleModelById(id);
  }

  public static async deleteVehicleModel(
    id: string,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError('Invalid vehicle model ID');
    }

    const model = await VehicleModel.findById(id);
    if (!model) {
      throw new NotFoundError('Vehicle model not found');
    }

    // Never hard-delete a model linked to inventory records
    const inventoryCount = await VehicleInventory.countDocuments({
      vehicleModelId: model._id,
    });
    if (inventoryCount > 0) {
      throw new BadRequestError(
        `Cannot delete vehicle model '${model.modelName} (${model.modelCode})' because it has ${inventoryCount} linked vehicle inventory record(s). Deactivate it instead.`,
      );
    }

    await VehicleModel.findByIdAndDelete(id);

    await AuditService.record({
      action: 'VEHICLE_MODEL_DELETE',
      performedByUserId: userId,
      targetEntity: 'vehicle_model',
      targetEntityId: id,
      metadata: {
        modelCode: model.modelCode,
        brand: model.brand,
        modelName: model.modelName,
      },
      ipAddress,
      userAgent,
    });
  }

  // =========================================================================
  // PURCHASE ENTRY & RECEIVING MANAGEMENT
  // =========================================================================

  public static async generatePurchaseCode(): Promise<string> {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    let unique = false;
    let code = '';

    while (!unique) {
      const randomHex = crypto.randomBytes(2).toString('hex').toUpperCase();
      code = `PUR-${today}-${randomHex}`;
      const existing = await PurchaseEntry.findOne({ purchaseCode: code });
      if (!existing) {
        unique = true;
      }
    }

    return code;
  }

  public static async createPurchaseEntry(
    input: PurchaseEntryCreateInput,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<PurchaseEntryDetail> {
    if (!mongoose.Types.ObjectId.isValid(input.supplierId)) {
      throw new BadRequestError('Invalid supplier ID');
    }

    const supplier = await Supplier.findById(input.supplierId);
    if (!supplier) {
      throw new NotFoundError('Supplier not found');
    }

    if (supplier.status === 'INACTIVE') {
      throw new BadRequestError('Cannot create purchase order for an inactive supplier');
    }

    // Check duplicate supplier invoice number for the same supplier
    if (input.supplierInvoiceNumber) {
      const duplicateInvoice = await PurchaseEntry.findOne({
        supplierId: supplier._id,
        supplierInvoiceNumber: input.supplierInvoiceNumber.trim(),
      });

      if (duplicateInvoice && !input.allowDuplicateInvoice) {
        throw new ConflictError(
          `An invoice with number '${input.supplierInvoiceNumber.trim()}' already exists for supplier '${supplier.companyName}'. If this is intentional, set allowDuplicateInvoice to true with a duplicateInvoiceReason.`,
        );
      }
    }

    // Validate that each vehicleModelId exists and is ACTIVE
    for (const item of input.vehicleItems) {
      if (!mongoose.Types.ObjectId.isValid(item.vehicleModelId)) {
        throw new BadRequestError(`Invalid vehicle model ID in items: ${item.vehicleModelId}`);
      }
      const model = await VehicleModel.findById(item.vehicleModelId);
      if (!model) {
        throw new NotFoundError(`Vehicle model ${item.vehicleModelId} not found`);
      }
    }

    // Calculate totals
    const calculatedItems = input.vehicleItems.map((item) => ({
      vehicleModelId: new mongoose.Types.ObjectId(item.vehicleModelId),
      orderedQuantity: item.orderedQuantity,
      receivedQuantity: 0,
      unitPurchasePrice: item.unitPurchasePrice,
      colour: item.colour.trim(),
      notes: item.notes?.trim(),
    }));

    const subtotal = calculatedItems.reduce(
      (acc, item) => acc + item.orderedQuantity * item.unitPurchasePrice,
      0,
    );
    const transportCost = input.transportCost || 0;
    const otherCharges = input.otherCharges || 0;
    const totalPurchaseCost = subtotal + transportCost + otherCharges;

    const purchaseCode = await this.generatePurchaseCode();

    const purchaseEntry = await PurchaseEntry.create({
      purchaseCode,
      supplierId: supplier._id,
      supplierInvoiceNumber: input.supplierInvoiceNumber.trim(),
      invoiceDate: new Date(input.invoiceDate),
      expectedDeliveryDate: input.expectedDeliveryDate
        ? new Date(input.expectedDeliveryDate)
        : undefined,
      status: 'ORDERED',
      vehicleItems: calculatedItems,
      subtotal,
      transportCost,
      otherCharges,
      totalPurchaseCost,
      allowDuplicateInvoice: input.allowDuplicateInvoice || false,
      duplicateInvoiceReason: input.duplicateInvoiceReason?.trim(),
      notes: input.notes?.trim(),
      createdBy: new mongoose.Types.ObjectId(userId),
    });

    await AuditService.record({
      action: 'PURCHASE_CREATE',
      performedByUserId: userId,
      targetEntity: 'purchase_entry',
      targetEntityId: purchaseEntry._id.toString(),
      metadata: {
        purchaseCode,
        supplierId: supplier._id.toString(),
        totalPurchaseCost,
        itemCount: calculatedItems.length,
      },
      ipAddress,
      userAgent,
    });

    return this.getPurchaseEntryById(purchaseEntry._id.toString());
  }

  public static async listPurchaseEntries(query: PurchaseQuery): Promise<{
    purchases: PurchaseEntrySummary[];
    total: number;
    page: number;
    totalPages: number;
    limit: number;
  }> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = {};

    if (query.status) {
      filter.status = query.status;
    }
    if (query.supplierId && mongoose.Types.ObjectId.isValid(query.supplierId)) {
      filter.supplierId = new mongoose.Types.ObjectId(query.supplierId);
    }

    if (query.search && query.search.trim()) {
      const searchRegex = new RegExp(query.search.trim(), 'i');
      filter.$or = [
        { purchaseCode: searchRegex },
        { supplierInvoiceNumber: searchRegex },
        { notes: searchRegex },
      ];
    }

    const [purchases, total] = await Promise.all([
      PurchaseEntry.find(filter)
        .populate('supplierId', 'companyName supplierCode')
        .populate('vehicleItems.vehicleModelId', 'modelName brand variant vehicleType fuelType')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      PurchaseEntry.countDocuments(filter),
    ]);

    return {
      purchases: purchases.map((p) => p.toSummary()),
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
      limit,
    };
  }

  public static async getPurchaseEntryById(id: string): Promise<PurchaseEntryDetail> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError('Invalid purchase entry ID');
    }

    const purchase = await PurchaseEntry.findById(id)
      .populate('supplierId', 'companyName supplierCode')
      .populate('vehicleItems.vehicleModelId', 'modelName brand variant vehicleType fuelType')
      .populate('createdBy', 'name')
      .populate('receivedBy', 'name');

    if (!purchase) {
      throw new NotFoundError('Purchase entry not found');
    }

    const receivedVehicles = await VehicleInventory.find({
      purchaseEntryId: purchase._id,
    });

    const receivedVehicleSummaries = receivedVehicles.map((v) => ({
      id: v._id.toString(),
      vehicleCode: v.vehicleCode,
      chassisNumber: v.chassisNumber,
      engineNumber: v.engineNumber,
      motorNumber: v.motorNumber,
      colour: v.colour,
      currentStatus: v.currentStatus,
    }));

    return purchase.toDetail(receivedVehicleSummaries);
  }

  /**
   * Receives stock against a purchase entry.
   * Creates physical VehicleInventory records and immutable StockMovement logs.
   */
  public static async receiveStock(
    purchaseId: string,
    input: PurchaseReceiveInput,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ purchase: PurchaseEntryDetail; receivedVehicles: VehicleInventorySummary[] }> {
    if (!mongoose.Types.ObjectId.isValid(purchaseId)) {
      throw new BadRequestError('Invalid purchase entry ID');
    }

    const purchase = await PurchaseEntry.findById(purchaseId);
    if (!purchase) {
      throw new NotFoundError('Purchase entry not found');
    }

    if (purchase.status === 'CANCELLED') {
      throw new BadRequestError('Cannot receive stock for a cancelled purchase order');
    }

    if (purchase.status === 'RECEIVED') {
      throw new BadRequestError('This purchase order has already been completely received');
    }

    // Verify all vehicle units belong to item models ordered in this purchase
    const itemMap = new Map<string, (typeof purchase.vehicleItems)[0]>();
    for (const it of purchase.vehicleItems) {
      itemMap.set(it.vehicleModelId.toString(), it);
    }

    // Count how many units are being received per model
    const unitCountsPerModel = new Map<string, number>();
    for (const unit of input.receivedVehicles) {
      const currentCount = unitCountsPerModel.get(unit.vehicleModelId) || 0;
      unitCountsPerModel.set(unit.vehicleModelId, currentCount + 1);
    }

    for (const [modelId, receivingCount] of unitCountsPerModel.entries()) {
      const item = itemMap.get(modelId);
      if (!item) {
        throw new BadRequestError(
          `Received vehicle model ${modelId} was not part of purchase order ${purchase.purchaseCode}`,
        );
      }
      const remainingReceivable = item.orderedQuantity - (item.receivedQuantity || 0);
      if (receivingCount > remainingReceivable) {
        throw new BadRequestError(
          `Cannot receive ${receivingCount} units for model ${modelId}. Only ${remainingReceivable} units remain to be received.`,
        );
      }
    }

    // Check duplicate chassis numbers before attempting creation
    const chassisNumbers = input.receivedVehicles.map((u) => u.chassisNumber.trim().toUpperCase());
    const duplicateChassisInInput = chassisNumbers.filter(
      (item, index) => chassisNumbers.indexOf(item) !== index,
    );
    if (duplicateChassisInInput.length > 0) {
      throw new BadRequestError(
        `Duplicate chassis numbers provided in receipt: ${duplicateChassisInInput.join(', ')}`,
      );
    }

    const existingChassis = await VehicleInventory.findOne({
      chassisNumber: { $in: chassisNumbers },
    });
    if (existingChassis) {
      throw new ConflictError(
        `Chassis number '${existingChassis.chassisNumber}' already exists in inventory.`,
      );
    }

    // Receive each vehicle unit
    const receivedVehicles = [];
    const receivedDate = input.receivedDate ? new Date(input.receivedDate) : new Date();

    for (const unit of input.receivedVehicles) {
      const item = itemMap.get(unit.vehicleModelId)!;
      const vehicleCode = await this.generateVehicleCode();

      // Landed cost calculation: purchasePrice + additionalCosts
      const purchasePrice =
        unit.purchasePrice !== undefined ? unit.purchasePrice : item.unitPurchasePrice;
      const additionalCosts = unit.additionalCosts || 0;
      const landedCost = purchasePrice + additionalCosts;

      const vehicle = await VehicleInventory.create({
        vehicleCode,
        vehicleModelId: new mongoose.Types.ObjectId(unit.vehicleModelId),
        supplierId: purchase.supplierId,
        purchaseEntryId: purchase._id,
        chassisNumber: unit.chassisNumber.trim().toUpperCase(),
        registrationNumber: unit.registrationNumber
          ? unit.registrationNumber.trim().toUpperCase()
          : undefined,
        engineNumber: unit.engineNumber ? unit.engineNumber.trim().toUpperCase() : undefined,
        motorNumber: unit.motorNumber ? unit.motorNumber.trim().toUpperCase() : undefined,
        batterySerialNumbers: unit.batterySerialNumbers
          ? unit.batterySerialNumbers.map((b) => b.trim().toUpperCase())
          : [],
        colour: unit.colour.trim(),
        purchaseDate: purchase.invoiceDate,
        purchasePrice,
        additionalCosts,
        landedCost,
        currentStatus: 'IN_STOCK',
        receivedAt: receivedDate,
        receivedBy: new mongoose.Types.ObjectId(userId),
        stockLocation: unit.stockLocation?.trim() || 'Main Showroom, Sultanpur',
        notes: unit.notes?.trim() || input.receivingNotes?.trim(),
        createdBy: new mongoose.Types.ObjectId(userId),
        updatedBy: new mongoose.Types.ObjectId(userId),
      });

      // Create initial StockMovement entry
      await StockMovement.create({
        vehicleInventoryId: vehicle._id,
        previousStatus: 'IN_STOCK',
        newStatus: 'IN_STOCK',
        reason: `Initial stock receipt from purchase order ${purchase.purchaseCode}`,
        changedBy: new mongoose.Types.ObjectId(userId),
        timestamp: receivedDate,
      });

      // Update item received quantity
      item.receivedQuantity = (item.receivedQuantity || 0) + 1;
      receivedVehicles.push(vehicle);
    }

    // Determine new purchase status
    const allFullyReceived = purchase.vehicleItems.every(
      (it) => (it.receivedQuantity || 0) >= it.orderedQuantity,
    );
    purchase.status = allFullyReceived ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
    purchase.receivedDate = receivedDate;
    purchase.receivedBy = new mongoose.Types.ObjectId(userId);
    await purchase.save();

    await AuditService.record({
      action: 'PURCHASE_RECEIVE',
      performedByUserId: userId,
      targetEntity: 'purchase_entry',
      targetEntityId: purchase._id.toString(),
      metadata: {
        purchaseCode: purchase.purchaseCode,
        receivedCount: input.receivedVehicles.length,
        newStatus: purchase.status,
      },
      ipAddress,
      userAgent,
    });

    const updatedPurchase = await this.getPurchaseEntryById(purchase._id.toString());
    const populatedVehicles = await VehicleInventory.find({
      _id: { $in: receivedVehicles.map((v) => v._id) },
    })
      .populate('vehicleModelId')
      .populate('supplierId');

    return {
      purchase: updatedPurchase,
      receivedVehicles: populatedVehicles.map((v) => v.toSummary()),
    };
  }

  // =========================================================================
  // INDIVIDUAL VEHICLE INVENTORY MANAGEMENT
  // =========================================================================

  public static async generateVehicleCode(): Promise<string> {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    let unique = false;
    let code = '';

    while (!unique) {
      const randomHex = crypto.randomBytes(2).toString('hex').toUpperCase();
      code = `VEH-${today}-${randomHex}`;
      const existing = await VehicleInventory.findOne({ vehicleCode: code });
      if (!existing) {
        unique = true;
      }
    }

    return code;
  }

  public static async createSingleVehicleStock(
    input: SingleVehicleStockCreateInput,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<VehicleInventoryDetail> {
    if (!mongoose.Types.ObjectId.isValid(input.vehicleModelId)) {
      throw new BadRequestError('Invalid vehicle model ID');
    }
    if (!mongoose.Types.ObjectId.isValid(input.supplierId)) {
      throw new BadRequestError('Invalid supplier ID');
    }

    const [model, supplier] = await Promise.all([
      VehicleModel.findById(input.vehicleModelId),
      Supplier.findById(input.supplierId),
    ]);

    if (!model) throw new NotFoundError('Vehicle model not found');
    if (!supplier) throw new NotFoundError('Supplier not found');

    const chassisNumber = input.chassisNumber.trim().toUpperCase();
    const existing = await VehicleInventory.findOne({ chassisNumber });
    if (existing) {
      throw new ConflictError(`Chassis number '${chassisNumber}' already exists in inventory.`);
    }

    const vehicleCode = await this.generateVehicleCode();
    const purchasePrice = input.purchasePrice;
    const additionalCosts = input.additionalCosts || 0;
    const landedCost = purchasePrice + additionalCosts;
    const receivedDate = new Date();

    const vehicle = await VehicleInventory.create({
      vehicleCode,
      vehicleModelId: model._id,
      supplierId: supplier._id,
      purchaseEntryId: input.purchaseEntryId
        ? new mongoose.Types.ObjectId(input.purchaseEntryId)
        : undefined,
      chassisNumber,
      registrationNumber: input.registrationNumber
        ? input.registrationNumber.trim().toUpperCase()
        : undefined,
      engineNumber: input.engineNumber ? input.engineNumber.trim().toUpperCase() : undefined,
      motorNumber: input.motorNumber ? input.motorNumber.trim().toUpperCase() : undefined,
      batterySerialNumbers: input.batterySerialNumbers
        ? input.batterySerialNumbers.map((b) => b.trim().toUpperCase())
        : [],
      colour: input.colour.trim(),
      purchaseDate: new Date(input.purchaseDate),
      purchasePrice,
      additionalCosts,
      landedCost,
      currentStatus: 'IN_STOCK',
      receivedAt: receivedDate,
      receivedBy: new mongoose.Types.ObjectId(userId),
      stockLocation: input.stockLocation?.trim() || 'Main Showroom Sultanpur',
      notes: input.notes?.trim(),
      createdBy: new mongoose.Types.ObjectId(userId),
      updatedBy: new mongoose.Types.ObjectId(userId),
    });

    await StockMovement.create({
      vehicleInventoryId: vehicle._id,
      previousStatus: 'IN_STOCK',
      newStatus: 'IN_STOCK',
      reason: 'Direct single vehicle stock intake',
      changedBy: new mongoose.Types.ObjectId(userId),
      timestamp: receivedDate,
    });

    await AuditService.record({
      action: 'VEHICLE_INVENTORY_CREATE',
      performedByUserId: userId,
      targetEntity: 'vehicle_inventory',
      targetEntityId: vehicle._id.toString(),
      metadata: {
        vehicleCode,
        chassisNumber,
        landedCost,
        status: 'IN_STOCK',
      },
      ipAddress,
      userAgent,
    });

    return this.getVehicleById(vehicle._id.toString());
  }

  public static async listInventory(query: VehicleInventoryQuery): Promise<{
    vehicles: VehicleInventorySummary[];
    total: number;
    page: number;
    totalPages: number;
    limit: number;
  }> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = {};

    if (query.status) {
      filter.currentStatus = query.status;
    }
    if (query.vehicleModelId && mongoose.Types.ObjectId.isValid(query.vehicleModelId)) {
      filter.vehicleModelId = new mongoose.Types.ObjectId(query.vehicleModelId);
    }
    if (query.supplierId && mongoose.Types.ObjectId.isValid(query.supplierId)) {
      filter.supplierId = new mongoose.Types.ObjectId(query.supplierId);
    }
    if (query.stockLocation) {
      filter.stockLocation = new RegExp(query.stockLocation.trim(), 'i');
    }

    if (query.search && query.search.trim()) {
      const searchRegex = new RegExp(query.search.trim(), 'i');
      filter.$or = [
        { vehicleCode: searchRegex },
        { chassisNumber: searchRegex },
        { registrationNumber: searchRegex },
        { engineNumber: searchRegex },
        { motorNumber: searchRegex },
        { colour: searchRegex },
        { notes: searchRegex },
      ];
    }

    const sortField = query.sortBy || 'createdAt';
    const sortOrder = query.sortOrder === 'asc' ? 1 : -1;

    const [vehicles, total] = await Promise.all([
      VehicleInventory.find(filter)
        .populate('vehicleModelId')
        .populate('supplierId')
        .sort({ [sortField]: sortOrder })
        .skip(skip)
        .limit(limit),
      VehicleInventory.countDocuments(filter),
    ]);

    return {
      vehicles: vehicles.map((v) => v.toSummary()),
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
      limit,
    };
  }

  public static async getVehicleById(id: string): Promise<VehicleInventoryDetail> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError('Invalid vehicle inventory ID');
    }

    const vehicle = await VehicleInventory.findById(id)
      .populate('vehicleModelId')
      .populate('supplierId')
      .populate('receivedBy', 'name')
      .populate('createdBy', 'name')
      .populate('updatedBy', 'name');

    if (!vehicle) {
      throw new NotFoundError('Vehicle inventory record not found');
    }

    // Fetch movements and documents
    const [movements, documents] = await Promise.all([
      StockMovement.find({ vehicleInventoryId: vehicle._id })
        .populate('changedBy', 'name email role')
        .sort({ timestamp: -1 }),
      VehicleDocument.find({
        vehicleInventoryId: vehicle._id,
        isArchived: { $ne: true },
      })
        .populate('uploadedBy', 'name email role')
        .sort({ uploadedAt: -1 }),
    ]);

    const movementSummaries: StockMovementEntry[] = movements.map((m) => m.toSummary());
    const docSummaries: VehicleDocumentSummary[] = documents.map((d) => d.toSummary());

    return vehicle.toDetail(movementSummaries, docSummaries);
  }

  /**
   * Enforces strict state machine transition for vehicle stock.
   */
  public static async updateVehicleStatus(
    id: string,
    input: VehicleStockStatusUpdateInput,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<VehicleInventoryDetail> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new BadRequestError('Invalid vehicle inventory ID');
    }

    const vehicle = await VehicleInventory.findById(id);
    if (!vehicle) {
      throw new NotFoundError('Vehicle inventory record not found');
    }

    const currentStatus = vehicle.currentStatus;
    const targetStatus = input.currentStatus;

    if (currentStatus === targetStatus) {
      throw new BadRequestError(`Vehicle is already in status '${targetStatus}'`);
    }

    const allowedNextStatuses = VALID_STOCK_TRANSITIONS[currentStatus] || [];
    if (!allowedNextStatuses.includes(targetStatus)) {
      throw new BadRequestError(
        `Invalid status transition: Cannot change status from '${currentStatus}' to '${targetStatus}'. Allowed transitions from '${currentStatus}': ${allowedNextStatuses.join(', ') || 'None'}`,
      );
    }

    // Create StockMovement record
    await StockMovement.create({
      vehicleInventoryId: vehicle._id,
      previousStatus: currentStatus,
      newStatus: targetStatus,
      reason: input.reason.trim(),
      changedBy: new mongoose.Types.ObjectId(userId),
      timestamp: new Date(),
    });

    vehicle.currentStatus = targetStatus;
    vehicle.updatedBy = new mongoose.Types.ObjectId(userId);
    await vehicle.save();

    await AuditService.record({
      action: 'VEHICLE_STATUS_CHANGE',
      performedByUserId: userId,
      targetEntity: 'vehicle_inventory',
      targetEntityId: vehicle._id.toString(),
      metadata: {
        vehicleCode: vehicle.vehicleCode,
        chassisNumber: vehicle.chassisNumber,
        previousStatus: currentStatus,
        newStatus: targetStatus,
        reason: input.reason.trim(),
      },
      ipAddress,
      userAgent,
    });

    return this.getVehicleById(id);
  }

  // =========================================================================
  // VEHICLE DOCUMENTS & PHOTOS
  // =========================================================================

  public static async uploadVehicleDocument(
    vehicleId: string,
    file: Express.Multer.File,
    documentType: VehicleDocumentType,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<VehicleDocumentSummary> {
    if (!mongoose.Types.ObjectId.isValid(vehicleId)) {
      throw new BadRequestError('Invalid vehicle inventory ID');
    }

    const vehicle = await VehicleInventory.findById(vehicleId);
    if (!vehicle) {
      throw new NotFoundError('Vehicle inventory record not found');
    }

    const validated = validateDocumentUpload(file);
    const storageKey = generateServerStorageKey(
      `vehicles/${vehicle._id}/${documentType.toLowerCase()}`,
      validated.sanitizedFileName,
    );

    await storageService.uploadFile({
      storageKey,
      buffer: file.buffer,
      mimeType: validated.mimeType,
      originalFileName: validated.sanitizedFileName,
      isEncrypted: true,
      metadata: {
        vehicleInventoryId: vehicle._id.toString(),
        documentType,
        uploadedBy: userId,
        checksum: validated.checksumSha256,
      },
    });

    let doc;
    try {
      doc = await VehicleDocument.create({
        vehicleInventoryId: vehicle._id,
        documentType,
        originalFileName: validated.sanitizedFileName,
        storageKey,
        mimeType: validated.mimeType,
        fileSize: validated.fileSize,
        checksum: validated.checksumSha256,
        uploadedBy: new mongoose.Types.ObjectId(userId),
        uploadedAt: new Date(),
      });
    } catch (dbError) {
      await storageService.deleteFile(storageKey).catch(() => {});
      throw dbError;
    }

    await AuditService.record({
      action: 'VEHICLE_DOC_UPLOAD',
      performedByUserId: userId,
      targetEntity: 'vehicle_document',
      targetEntityId: doc._id.toString(),
      metadata: {
        vehicleInventoryId: vehicle._id.toString(),
        vehicleCode: vehicle.vehicleCode,
        documentType,
        originalFileName: validated.sanitizedFileName,
        fileSize: validated.fileSize,
        checksum: validated.checksumSha256,
      },
      ipAddress,
      userAgent,
    });

    return doc.toSummary();
  }

  public static async getVehicleDocumentDownloadUrl(
    vehicleId: string,
    documentId: string,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ downloadUrl: string; document: VehicleDocumentSummary }> {
    if (!mongoose.Types.ObjectId.isValid(vehicleId)) {
      throw new BadRequestError('Invalid vehicle inventory ID');
    }
    if (!mongoose.Types.ObjectId.isValid(documentId)) {
      throw new BadRequestError('Invalid document ID');
    }

    const doc = await VehicleDocument.findOne({
      _id: documentId,
      vehicleInventoryId: vehicleId,
    });

    if (!doc) {
      throw new NotFoundError('Vehicle document not found for this vehicle');
    }

    const downloadUrl = await storageService.getPresignedDownloadUrl(
      doc.storageKey,
      config.STORAGE_PRESIGN_EXPIRY_SECONDS,
      doc.originalFileName,
    );

    await AuditService.record({
      action: 'VEHICLE_DOC_DOWNLOAD',
      performedByUserId: userId,
      targetEntity: 'vehicle_document',
      targetEntityId: doc._id.toString(),
      metadata: {
        vehicleInventoryId: vehicleId,
        documentType: doc.documentType,
      },
      ipAddress,
      userAgent,
    });

    return {
      downloadUrl,
      document: doc.toSummary(downloadUrl),
    };
  }

  public static async deleteVehicleDocument(
    vehicleId: string,
    documentId: string,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    if (!mongoose.Types.ObjectId.isValid(vehicleId)) {
      throw new BadRequestError('Invalid vehicle inventory ID');
    }
    if (!mongoose.Types.ObjectId.isValid(documentId)) {
      throw new BadRequestError('Invalid document ID');
    }

    const doc = await VehicleDocument.findOne({
      _id: documentId,
      vehicleInventoryId: vehicleId,
    });

    if (!doc) {
      throw new NotFoundError('Vehicle document not found');
    }

    await storageService.deleteFile(doc.storageKey);
    await VehicleDocument.findByIdAndDelete(doc._id);

    await AuditService.record({
      action: 'VEHICLE_DOC_DELETE',
      performedByUserId: userId,
      targetEntity: 'vehicle_document',
      targetEntityId: documentId,
      metadata: {
        vehicleInventoryId: vehicleId,
        documentType: doc.documentType,
      },
      ipAddress,
      userAgent,
    });
  }

  // =========================================================================
  // INVENTORY DASHBOARD & REPORTS (REAL AGGREGATIONS)
  // =========================================================================

  public static async getInventoryDashboardSummary(): Promise<InventoryDashboardSummary> {
    const [
      totalVehicles,
      inStockCount,
      reservedCount,
      soldCount,
      damagedCount,
      returnedCount,
      valuationAgg,
      recentReceivingsDocs,
      recentMovementsDocs,
      supplierPurchasesAgg,
    ] = await Promise.all([
      VehicleInventory.countDocuments(),
      VehicleInventory.countDocuments({ currentStatus: 'IN_STOCK' }),
      VehicleInventory.countDocuments({ currentStatus: 'RESERVED' }),
      VehicleInventory.countDocuments({ currentStatus: 'SOLD' }),
      VehicleInventory.countDocuments({ currentStatus: 'DAMAGED' }),
      VehicleInventory.countDocuments({ currentStatus: 'RETURNED' }),
      VehicleInventory.aggregate([
        { $match: { currentStatus: 'IN_STOCK' } },
        { $group: { _id: null, totalValuation: { $sum: '$landedCost' } } },
      ]),
      PurchaseEntry.find({ status: { $in: ['RECEIVED', 'PARTIALLY_RECEIVED'] } })
        .populate('supplierId', 'companyName supplierCode')
        .sort({ receivedDate: -1, updatedAt: -1 })
        .limit(5),
      StockMovement.find()
        .populate('vehicleInventoryId', 'vehicleCode vehicleModelId')
        .populate('changedBy', 'name email role')
        .sort({ timestamp: -1 })
        .limit(10),
      PurchaseEntry.aggregate([
        {
          $group: {
            _id: '$supplierId',
            totalPurchasedValue: { $sum: '$totalPurchaseCost' },
            purchaseCount: { $sum: 1 },
          },
        },
      ]),
    ]);

    // Count auto rickshaw vs e rickshaw in stock
    const vehicleTypeAgg = await VehicleInventory.aggregate([
      { $match: { currentStatus: 'IN_STOCK' } },
      {
        $lookup: {
          from: 'vehiclemodels',
          localField: 'vehicleModelId',
          foreignField: '_id',
          as: 'model',
        },
      },
      { $unwind: '$model' },
      {
        $group: {
          _id: '$model.vehicleType',
          count: { $sum: 1 },
        },
      },
    ]);

    let autoRickshawCount = 0;
    let eRickshawCount = 0;
    for (const item of vehicleTypeAgg) {
      if (item._id === 'AUTO_RICKSHAW') autoRickshawCount = item.count;
      if (item._id === 'E_RICKSHAW') eRickshawCount = item.count;
    }

    const totalInventoryValuation = valuationAgg[0]?.totalValuation || 0;

    // Build supplier breakdown
    const supplierMap = new Map<string, { companyName: string; supplierCode: string }>();
    const suppliers = await Supplier.find({});
    for (const s of suppliers) {
      supplierMap.set(s._id.toString(), {
        companyName: s.companyName,
        supplierCode: s.supplierCode,
      });
    }

    const supplierPurchaseSummaries = await Promise.all(
      supplierPurchasesAgg.map(async (item) => {
        const s = supplierMap.get(item._id?.toString() || '');
        const inStockVehicles = await VehicleInventory.countDocuments({
          supplierId: item._id,
          currentStatus: 'IN_STOCK',
        });
        return {
          supplierId: item._id?.toString() || '',
          supplierName: s?.companyName || 'Unknown Supplier',
          supplierCode: s?.supplierCode || '',
          totalAmount: item.totalPurchasedValue,
          purchaseCount: item.purchaseCount,
          inStockVehicles,
        };
      }),
    );

    const recentStockReceivings = recentReceivingsDocs.map((p) => {
      const supplier = p.supplierId as unknown as { companyName?: string };
      const receivedCount = p.vehicleItems.reduce(
        (sum, item) => sum + (item.receivedQuantity || 0),
        0,
      );
      return {
        purchaseCode: p.purchaseCode,
        supplierName: supplier?.companyName || 'Unknown Supplier',
        invoiceNumber: p.supplierInvoiceNumber,
        receivedDate: p.receivedDate ? p.receivedDate.toISOString() : p.updatedAt.toISOString(),
        receivedCount,
      };
    });

    const recentStockMovements = recentMovementsDocs.map((m) => {
      const vehicle = m.vehicleInventoryId as unknown as { vehicleCode?: string };
      const changedByUser = m.changedBy as unknown as { name?: string };
      return {
        id: m._id.toString(),
        vehicleCode: vehicle?.vehicleCode || 'VEHICLE',
        modelName: '',
        previousStatus: m.previousStatus,
        newStatus: m.newStatus,
        reason: m.reason,
        changedByName: changedByUser?.name || 'Staff User',
        timestamp: m.timestamp.toISOString(),
      };
    });

    return {
      totalVehicles,
      inStockCount,
      autoRickshawCount,
      eRickshawCount,
      reservedCount,
      soldCount,
      damagedCount,
      returnedCount,
      totalInventoryValuation,
      recentStockReceivings,
      recentStockMovements,
      supplierPurchaseSummaries,
    };
  }

  public static async getInventoryReports(): Promise<InventoryReportsSummary> {
    const [modelBreakdownAgg, statusBreakdownAgg, locationBreakdownAgg] = await Promise.all([
      VehicleInventory.aggregate([
        {
          $group: {
            _id: '$vehicleModelId',
            total: { $sum: 1 },
            inStock: {
              $sum: { $cond: [{ $eq: ['$currentStatus', 'IN_STOCK'] }, 1, 0] },
            },
            reserved: {
              $sum: { $cond: [{ $eq: ['$currentStatus', 'RESERVED'] }, 1, 0] },
            },
            sold: {
              $sum: { $cond: [{ $eq: ['$currentStatus', 'SOLD'] }, 1, 0] },
            },
            damaged: {
              $sum: { $cond: [{ $eq: ['$currentStatus', 'DAMAGED'] }, 1, 0] },
            },
            totalValuation: {
              $sum: {
                $cond: [{ $eq: ['$currentStatus', 'IN_STOCK'] }, '$landedCost', 0],
              },
            },
          },
        },
      ]),
      VehicleInventory.aggregate([
        {
          $group: {
            _id: '$currentStatus',
            count: { $sum: 1 },
            valuation: { $sum: '$landedCost' },
          },
        },
      ]),
      VehicleInventory.aggregate([
        {
          $group: {
            _id: '$stockLocation',
            count: { $sum: 1 },
            inStockCount: {
              $sum: { $cond: [{ $eq: ['$currentStatus', 'IN_STOCK'] }, 1, 0] },
            },
          },
        },
      ]),
    ]);

    // Model details map
    const modelIds = modelBreakdownAgg.map((m) => m._id);
    const models = await VehicleModel.find({ _id: { $in: modelIds } });
    const modelMap = new Map<string, (typeof models)[0]>();
    for (const m of models) {
      modelMap.set(m._id.toString(), m);
    }

    const byModel = modelBreakdownAgg.map((item) => {
      const model = modelMap.get(item._id?.toString() || '');
      return {
        modelId: item._id?.toString() || '',
        modelCode: model?.modelCode || '',
        brand: model?.brand || 'Unknown',
        modelName: model?.modelName || 'Unknown',
        variant: model?.variant || '',
        vehicleType: model?.vehicleType || 'AUTO_RICKSHAW',
        total: item.total,
        inStock: item.inStock,
        reserved: item.reserved,
        sold: item.sold,
        damaged: item.damaged,
        totalValuation: item.totalValuation,
      };
    });

    const byStatus = statusBreakdownAgg.map((item) => ({
      status: item._id as VehicleStockStatus,
      count: item.count,
      valuation: item.valuation,
    }));

    const byLocation = locationBreakdownAgg.map((item) => ({
      location: item._id || 'Unassigned',
      count: item.count,
      inStockCount: item.inStockCount,
    }));

    return {
      byModel,
      byStatus,
      byLocation,
    };
  }
}
