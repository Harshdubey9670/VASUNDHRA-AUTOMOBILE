import crypto from 'crypto';
import mongoose from 'mongoose';
import type {
  SupplierCreateInput,
  SupplierQuery,
  SupplierStatusUpdateInput,
  SupplierUpdateInput,
} from '@autodesk/validation';
import type { SupplierDetail, SupplierSummary } from '@autodesk/shared-types';
import { Supplier, type ISupplier } from '../../models/supplier.model.js';
import { PurchaseEntry } from '../../models/purchaseEntry.model.js';
import { VehicleInventory } from '../../models/vehicleInventory.model.js';
import { AuditService } from '../../services/audit.service.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../utils/apiError.js';

export class SupplierService {
  /**
   * Generates a unique, server-controlled supplier code.
   * Format: SUP-YYYYMMDD-XXXX
   */
  public static async generateSupplierCode(): Promise<string> {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    let unique = false;
    let code = '';

    while (!unique) {
      const randomHex = crypto.randomBytes(2).toString('hex').toUpperCase();
      code = `SUP-${today}-${randomHex}`;
      const existing = await Supplier.findOne({ supplierCode: code });
      if (!existing) {
        unique = true;
      }
    }

    return code;
  }

  /**
   * Registers a new supplier (Distributor, Manufacturer, Dealer).
   */
  public static async createSupplier(
    input: SupplierCreateInput,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<SupplierSummary> {
    const normalizedPhone = input.phone.trim();
    const normalizedGstin = input.gstin ? input.gstin.trim().toUpperCase() : undefined;

    // Check for accidental duplicate supplier by phone
    const existingPhone = await Supplier.findOne({ phone: normalizedPhone });
    if (existingPhone) {
      throw new ConflictError(
        `A supplier with phone number ${normalizedPhone} already exists (${existingPhone.companyName}, Code: ${existingPhone.supplierCode}).`,
      );
    }

    // Check for duplicate GSTIN if supplied
    if (normalizedGstin) {
      const existingGstin = await Supplier.findOne({ gstin: normalizedGstin });
      if (existingGstin) {
        throw new ConflictError(
          `A supplier with GSTIN ${normalizedGstin} already exists (${existingGstin.companyName}, Code: ${existingGstin.supplierCode}).`,
        );
      }
    }

    const supplierCode = await this.generateSupplierCode();

    const supplier = await Supplier.create({
      supplierCode,
      supplierType: input.supplierType || 'DISTRIBUTOR',
      companyName: input.companyName.trim(),
      contactPerson: input.contactPerson.trim(),
      phone: normalizedPhone,
      alternatePhone: input.alternatePhone ? input.alternatePhone.trim() : undefined,
      email: input.email ? input.email.trim().toLowerCase() : undefined,
      address: {
        addressLine: input.address ? input.address.trim() : '',
        city: input.city || 'Sultanpur',
        state: input.state || 'Uttar Pradesh',
        pincode: input.pincode.trim(),
      },
      city: input.city || 'Sultanpur',
      state: input.state || 'Uttar Pradesh',
      pincode: input.pincode.trim(),
      gstin: normalizedGstin,
      notes: input.notes ? input.notes.trim() : undefined,
      status: input.status || 'ACTIVE',
      createdBy: new mongoose.Types.ObjectId(userId),
    });

    await AuditService.record({
      action: 'SUPPLIER_CREATE',
      performedByUserId: userId,
      targetEntity: 'Supplier',
      targetEntityId: supplier._id.toString(),
      ipAddress,
      userAgent,
      metadata: {
        supplierCode,
        companyName: supplier.companyName,
        phone: supplier.phone,
        gstin: supplier.gstin,
      },
    });

    return supplier.toSummary();
  }

  /**
   * Lists suppliers with search, status filters, and pagination.
   */
  public static async listSuppliers(query: SupplierQuery): Promise<{
    suppliers: SupplierSummary[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const filter: mongoose.FilterQuery<ISupplier> = {};

    if (query.status) {
      filter.status = query.status;
    }

    if (query.supplierType) {
      filter.supplierType = query.supplierType;
    }

    if (query.search && query.search.trim().length > 0) {
      const searchRegex = new RegExp(query.search.trim(), 'i');
      filter.$or = [
        { companyName: searchRegex },
        { contactPerson: searchRegex },
        { supplierCode: searchRegex },
        { phone: searchRegex },
        { gstin: searchRegex },
      ];
    }

    const total = await Supplier.countDocuments(filter);
    const skip = (query.page - 1) * query.limit;
    const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
    const sortField = query.sortBy || 'createdAt';

    const suppliers = await Supplier.find(filter)
      .sort({ [sortField]: sortOrder })
      .skip(skip)
      .limit(query.limit);

    return {
      suppliers: suppliers.map((s) => s.toSummary()),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  /**
   * Retrieves supplier details along with actual database purchase and inventory statistics.
   */
  public static async getSupplierById(supplierId: string): Promise<SupplierDetail> {
    if (!mongoose.Types.ObjectId.isValid(supplierId)) {
      throw new ValidationError('Invalid supplier ID format');
    }

    const supplier = await Supplier.findById(supplierId)
      .populate('createdBy', 'name')
      .populate('updatedBy', 'name');

    if (!supplier) {
      throw new NotFoundError('Supplier not found');
    }

    // Query actual purchase and stock records
    const purchases = await PurchaseEntry.find({ supplierId: supplier._id });
    const purchaseCount = purchases.length;
    const totalPurchasedValue = purchases.reduce((sum, p) => sum + (p.totalPurchaseCost || 0), 0);

    const activeVehiclesInStock = await VehicleInventory.countDocuments({
      supplierId: supplier._id,
      currentStatus: 'IN_STOCK',
    });

    return supplier.toDetail({
      purchaseCount,
      totalPurchasedValue,
      activeVehiclesInStock,
    });
  }

  /**
   * Updates supplier profile details.
   */
  public static async updateSupplier(
    supplierId: string,
    input: SupplierUpdateInput,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<SupplierSummary> {
    if (!mongoose.Types.ObjectId.isValid(supplierId)) {
      throw new ValidationError('Invalid supplier ID format');
    }

    const supplier = await Supplier.findById(supplierId);
    if (!supplier) {
      throw new NotFoundError('Supplier not found');
    }

    if (input.phone && input.phone.trim() !== supplier.phone) {
      const normalizedPhone = input.phone.trim();
      const existing = await Supplier.findOne({
        phone: normalizedPhone,
        _id: { $ne: supplier._id },
      });
      if (existing) {
        throw new ConflictError(
          `Another supplier with phone number ${normalizedPhone} already exists (${existing.companyName}).`,
        );
      }
      supplier.phone = normalizedPhone;
    }

    if (input.gstin !== undefined) {
      const normalizedGstin = input.gstin ? input.gstin.trim().toUpperCase() : undefined;
      if (normalizedGstin && normalizedGstin !== supplier.gstin) {
        const existing = await Supplier.findOne({
          gstin: normalizedGstin,
          _id: { $ne: supplier._id },
        });
        if (existing) {
          throw new ConflictError(
            `Another supplier with GSTIN ${normalizedGstin} already exists (${existing.companyName}).`,
          );
        }
      }
      supplier.gstin = normalizedGstin;
    }

    if (input.supplierType !== undefined) supplier.supplierType = input.supplierType;
    if (input.companyName !== undefined) supplier.companyName = input.companyName.trim();
    if (input.contactPerson !== undefined) supplier.contactPerson = input.contactPerson.trim();
    if (input.alternatePhone !== undefined)
      supplier.alternatePhone = input.alternatePhone ? input.alternatePhone.trim() : undefined;
    if (input.email !== undefined)
      supplier.email = input.email ? input.email.trim().toLowerCase() : undefined;
    if (input.city !== undefined) supplier.city = input.city.trim();
    if (input.state !== undefined) supplier.state = input.state.trim();
    if (input.pincode !== undefined) supplier.pincode = input.pincode.trim();
    if (input.notes !== undefined) supplier.notes = input.notes ? input.notes.trim() : undefined;
    if (input.status !== undefined) supplier.status = input.status;

    if (
      input.address !== undefined ||
      input.city !== undefined ||
      input.state !== undefined ||
      input.pincode !== undefined
    ) {
      supplier.address = {
        addressLine:
          input.address !== undefined ? input.address.trim() : supplier.address.addressLine,
        city: input.city || supplier.city,
        state: input.state || supplier.state,
        pincode: input.pincode || supplier.pincode,
      };
    }

    supplier.updatedBy = new mongoose.Types.ObjectId(userId);
    await supplier.save();

    await AuditService.record({
      action: 'SUPPLIER_UPDATE',
      performedByUserId: userId,
      targetEntity: 'Supplier',
      targetEntityId: supplier._id.toString(),
      ipAddress,
      userAgent,
      metadata: {
        supplierCode: supplier.supplierCode,
        companyName: supplier.companyName,
      },
    });

    return supplier.toSummary();
  }

  /**
   * Updates supplier status (ACTIVE / INACTIVE).
   */
  public static async updateSupplierStatus(
    supplierId: string,
    input: SupplierStatusUpdateInput,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<SupplierSummary> {
    if (!mongoose.Types.ObjectId.isValid(supplierId)) {
      throw new ValidationError('Invalid supplier ID format');
    }

    const supplier = await Supplier.findById(supplierId);
    if (!supplier) {
      throw new NotFoundError('Supplier not found');
    }

    supplier.status = input.status;
    supplier.updatedBy = new mongoose.Types.ObjectId(userId);
    await supplier.save();

    await AuditService.record({
      action: 'SUPPLIER_STATUS_CHANGE',
      performedByUserId: userId,
      targetEntity: 'Supplier',
      targetEntityId: supplier._id.toString(),
      ipAddress,
      userAgent,
      metadata: {
        supplierCode: supplier.supplierCode,
        newStatus: input.status,
        reason: input.reason,
      },
    });

    return supplier.toSummary();
  }

  /**
   * Deletes a supplier record.
   * Enforces business rule: Never hard-delete suppliers with purchase or inventory history.
   */
  public static async deleteSupplier(
    supplierId: string,
    _userId: string,
    _ipAddress?: string,
    _userAgent?: string,
  ): Promise<void> {
    if (!mongoose.Types.ObjectId.isValid(supplierId)) {
      throw new ValidationError('Invalid supplier ID format');
    }

    const supplier = await Supplier.findById(supplierId);
    if (!supplier) {
      throw new NotFoundError('Supplier not found');
    }

    // Check purchase entries
    const purchaseCount = await PurchaseEntry.countDocuments({ supplierId: supplier._id });
    if (purchaseCount > 0) {
      throw new BadRequestError(
        `Cannot delete supplier '${supplier.companyName}' because ${purchaseCount} purchase order(s) are linked to it. Deactivate the supplier instead.`,
      );
    }

    // Check inventory records
    const inventoryCount = await VehicleInventory.countDocuments({ supplierId: supplier._id });
    if (inventoryCount > 0) {
      throw new BadRequestError(
        `Cannot delete supplier '${supplier.companyName}' because ${inventoryCount} vehicle(s) are linked to it. Deactivate the supplier instead.`,
      );
    }

    await supplier.deleteOne();
  }
}
