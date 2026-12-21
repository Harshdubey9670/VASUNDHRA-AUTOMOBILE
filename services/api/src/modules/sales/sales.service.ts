import mongoose from 'mongoose';
import { Sale } from '../../models/sale.model.js';
import { Customer } from '../../models/customer.model.js';
import { VehicleInventory } from '../../models/vehicleInventory.model.js';
import { StockMovement } from '../../models/stockMovement.model.js';
import { TaxService, round2 } from './tax.service.js';
import { AuditService } from '../../services/audit.service.js';
import { withTransaction } from '../../utils/transaction.js';
import { allocateNextSequenceCode } from '../../utils/sequenceGenerator.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/apiError.js';
import type {
  SaleCreateInput,
  SaleUpdateInput,
  SaleReserveInput,
  SaleConfirmInput,
  SaleCancelInput,
  SaleQueryInput,
} from '@autodesk/validation';
import type {
  SaleDetail,
  SaleSummary,
  SaleStatus,
  SalesDashboardSummary,
  UserRole,
  CustomerBillingSnapshot,
  VehicleSaleSnapshot,
  TaxRuleSnapshot,
  PaymentStatus,
} from '@autodesk/shared-types';

export class SalesService {
  public static async generateSaleCode(): Promise<string> {
    return allocateNextSequenceCode('SALE');
  }

  public static async generateInvoiceNumber(): Promise<string> {
    return allocateNextSequenceCode('INV');
  }

  public static async createDraftSale(
    input: SaleCreateInput,
    userId: string,
    _userRole: UserRole,
  ): Promise<SaleDetail> {
    // 1. Verify customer exists and is not archived
    const customer = await Customer.findById(input.customerId);
    if (!customer) {
      throw new NotFoundError('Customer not found');
    }
    if (customer.isArchived) {
      throw new BadRequestError('Cannot create sale for an archived customer profile');
    }

    // 2. Verify physical vehicle inventory exists and is IN_STOCK
    const vehicle = await VehicleInventory.findById(input.vehicleInventoryId).populate(
      'vehicleModelId',
    );
    if (!vehicle) {
      throw new NotFoundError('Vehicle inventory item not found');
    }
    if (vehicle.currentStatus !== 'IN_STOCK') {
      throw new BadRequestError(
        `Vehicle is not available for sale. Current status is ${vehicle.currentStatus}`,
      );
    }

    // Check if vehicle already has an active (DRAFT, RESERVED, or CONFIRMED) sale
    const existingActiveSale = await Sale.findOne({
      vehicleInventoryId: vehicle._id,
      saleStatus: { $in: ['DRAFT', 'RESERVED', 'CONFIRMED'] },
    });
    if (existingActiveSale) {
      throw new ConflictError(
        `Vehicle is already assigned to active sale ${existingActiveSale.saleCode} (${existingActiveSale.saleStatus})`,
      );
    }

    const vehicleModel = vehicle.vehicleModelId as unknown as {
      _id: mongoose.Types.ObjectId;
      brand: string;
      modelName: string;
      variant: string;
      vehicleType: 'AUTO_RICKSHAW' | 'E_RICKSHAW';
      fuelType: 'ELECTRIC' | 'CNG' | 'PETROL' | 'DIESEL' | 'LPG';
      specifications?: {
        batteryCapacity?: string;
        motorPower?: string;
      };
    };

    // 3. Tax calculation
    const taxRule = await TaxService.findApplicableTaxRule(
      input.taxRuleId,
      vehicleModel.vehicleType,
      vehicleModel.fuelType,
    );

    // Determine place of supply (Sultanpur UP is state 'Uttar Pradesh' / code '09')
    const isCustomerInterState =
      input.isInterState ??
      (Boolean(customer.address.state) &&
        customer.address.state.trim().toLowerCase() !== 'uttar pradesh' &&
        customer.address.state.trim() !== '09');

    const taxRate = taxRule ? taxRule.taxRate : vehicleModel.vehicleType === 'E_RICKSHAW' ? 5 : 28;
    const hsnCode = taxRule
      ? taxRule.hsnCode
      : vehicleModel.vehicleType === 'E_RICKSHAW'
        ? '870380'
        : '8703';

    const taxResult = TaxService.calculateTaxes({
      basePrice: input.vehiclePrice,
      discountAmount: input.discountAmount,
      additionalCharges: input.additionalCharges,
      taxRate,
      cgstRate: taxRule?.cgstRate,
      sgstRate: taxRule?.sgstRate,
      igstRate: taxRule?.igstRate,
      hsnCode,
      isInterState: isCustomerInterState,
      pricingMode: input.pricingMode || taxRule?.pricingMode || 'TAX_EXCLUSIVE',
    });

    // 4. Payment & installment amounts
    const grandTotal = taxResult.grandTotal;
    const amountPaidAtSale = input.amountPaidAtSale || 0;
    const balanceAmount = Math.max(0, round2(grandTotal - amountPaidAtSale));

    let paymentStatus: PaymentStatus = 'UNPAID';
    if (amountPaidAtSale >= grandTotal && grandTotal > 0) {
      paymentStatus = 'PAID';
    } else if (amountPaidAtSale > 0) {
      paymentStatus = 'PARTIALLY_PAID';
    }

    // 5. Create immutable snapshots
    const customerSnapshot: CustomerBillingSnapshot = {
      customerId: customer._id.toString(),
      customerCode: customer.customerCode,
      fullName: customer.fullName,
      customerType: customer.customerType,
      businessName: customer.businessName,
      phone: customer.primaryPhone,
      email: customer.email,
      addressLine:
        [customer.address.houseOrVillage, customer.address.street, customer.address.locality]
          .filter(Boolean)
          .join(', ') ||
        `${customer.address.district || customer.address.city || 'Sultanpur'}, ${customer.address.state || 'Uttar Pradesh'}`,
      city: customer.address.city || 'Sultanpur',
      state: customer.address.state || 'Uttar Pradesh',
      stateCode: customer.address.state?.toLowerCase() === 'uttar pradesh' ? '09' : '99',
      pincode: customer.address.pincode || '228001',
      gstin: undefined, // Safe snapshot excluding sensitive KYC details
    };

    const vehicleSnapshot: VehicleSaleSnapshot = {
      vehicleInventoryId: vehicle._id.toString(),
      stockCode: vehicle.vehicleCode,
      vehicleModelId: vehicleModel._id.toString(),
      brand: vehicleModel.brand,
      modelName: vehicleModel.modelName,
      variant: vehicleModel.variant,
      vehicleType: vehicleModel.vehicleType,
      fuelType: vehicleModel.fuelType,
      colour: vehicle.colour,
      chassisNumber: vehicle.chassisNumber,
      registrationNumber: vehicle.registrationNumber,
      engineNumber: vehicle.engineNumber,
      motorNumber: vehicle.motorNumber,
      batteryDetails: {
        capacity: vehicleModel.specifications?.batteryCapacity,
        serialNumbers: vehicle.batterySerialNumbers,
      },
      manufacturingYear: new Date(vehicle.purchaseDate || Date.now()).getFullYear(),
    };

    const dealershipSnapshot = TaxService.getDefaultDealershipSnapshot();

    const taxRuleSnapshot: TaxRuleSnapshot = {
      taxRuleId: taxRule?._id.toString(),
      ruleName:
        taxRule?.ruleName ||
        (vehicleModel.vehicleType === 'E_RICKSHAW'
          ? 'Standard E-Rickshaw GST'
          : 'Standard Auto-Rickshaw GST'),
      hsnCode: taxResult.hsnCode,
      taxRate: taxResult.taxRate,
      cgstRate: taxResult.cgstRate,
      sgstRate: taxResult.sgstRate,
      igstRate: taxResult.igstRate,
      isInterState: taxResult.isInterState,
      pricingMode: input.pricingMode || 'TAX_EXCLUSIVE',
    };

    const saleCode = await this.generateSaleCode();

    const sale = await Sale.create({
      saleCode,
      customerId: customer._id,
      vehicleInventoryId: vehicle._id,
      vehicleModelId: vehicleModel._id,
      supplierId: vehicle.supplierId,
      saleType: input.saleType,
      saleStatus: 'DRAFT',
      invoiceDate: input.invoiceDate ? new Date(input.invoiceDate) : new Date(),
      deliveryDate: input.deliveryDate ? new Date(input.deliveryDate) : undefined,
      vehiclePrice: taxResult.basePrice,
      discountAmount: taxResult.discountAmount,
      taxableAmount: taxResult.taxableAmount,
      cgstRate: taxResult.cgstRate,
      cgstAmount: taxResult.cgstAmount,
      sgstRate: taxResult.sgstRate,
      sgstAmount: taxResult.sgstAmount,
      igstRate: taxResult.igstRate,
      igstAmount: taxResult.igstAmount,
      additionalCharges: taxResult.additionalCharges,
      roundOff: taxResult.roundOff,
      grandTotal: taxResult.grandTotal,
      paymentPlan: input.paymentPlan,
      downPaymentAmount: input.downPaymentAmount || 0,
      amountPaidAtSale,
      balanceAmount,
      paymentStatus,
      paymentMode: input.paymentMode,
      paymentReference: input.paymentReference,
      customerSnapshot,
      vehicleSnapshot,
      dealershipSnapshot,
      taxRuleSnapshot,
      proposedInstallment: input.proposedInstallment,
      notes: input.notes,
      createdBy: new mongoose.Types.ObjectId(userId),
      updatedBy: new mongoose.Types.ObjectId(userId),
    });

    await AuditService.record({
      action: 'SALE_CREATE',
      performedByUserId: userId,
      targetEntity: 'Sale',
      targetEntityId: sale._id.toString(),
      metadata: {
        saleCode,
        saleType: input.saleType,
        grandTotal,
        customerId: customer._id.toString(),
        vehicleInventoryId: vehicle._id.toString(),
      },
    });

    return sale.toDetail();
  }

  public static async updateDraftSale(
    saleId: string,
    input: SaleUpdateInput,
    userId: string,
  ): Promise<SaleDetail> {
    const sale = await Sale.findById(saleId);
    if (!sale) {
      throw new NotFoundError('Sale record not found');
    }
    if (sale.saleStatus !== 'DRAFT') {
      throw new BadRequestError(
        `Only DRAFT sales can be edited. Current status is ${sale.saleStatus}`,
      );
    }

    const vehiclePrice = input.vehiclePrice !== undefined ? input.vehiclePrice : sale.vehiclePrice;
    const discountAmount =
      input.discountAmount !== undefined ? input.discountAmount : sale.discountAmount;
    const additionalCharges =
      input.additionalCharges !== undefined ? input.additionalCharges : sale.additionalCharges;

    if (discountAmount > vehiclePrice) {
      throw new BadRequestError('Discount amount cannot exceed vehicle base price');
    }

    const taxResult = TaxService.calculateTaxes({
      basePrice: vehiclePrice,
      discountAmount,
      additionalCharges,
      taxRate: sale.taxRuleSnapshot.taxRate,
      cgstRate: sale.taxRuleSnapshot.cgstRate,
      sgstRate: sale.taxRuleSnapshot.sgstRate,
      igstRate: sale.taxRuleSnapshot.igstRate,
      hsnCode: sale.taxRuleSnapshot.hsnCode,
      isInterState:
        input.isInterState !== undefined ? input.isInterState : sale.taxRuleSnapshot.isInterState,
      pricingMode: input.pricingMode || sale.taxRuleSnapshot.pricingMode,
    });

    const grandTotal = taxResult.grandTotal;
    const amountPaidAtSale =
      input.amountPaidAtSale !== undefined ? input.amountPaidAtSale : sale.amountPaidAtSale;
    const balanceAmount = Math.max(0, round2(grandTotal - amountPaidAtSale));

    let paymentStatus: PaymentStatus = 'UNPAID';
    if (amountPaidAtSale >= grandTotal && grandTotal > 0) {
      paymentStatus = 'PAID';
    } else if (amountPaidAtSale > 0) {
      paymentStatus = 'PARTIALLY_PAID';
    }

    sale.vehiclePrice = taxResult.basePrice;
    sale.discountAmount = taxResult.discountAmount;
    sale.taxableAmount = taxResult.taxableAmount;
    sale.cgstRate = taxResult.cgstRate;
    sale.cgstAmount = taxResult.cgstAmount;
    sale.sgstRate = taxResult.sgstRate;
    sale.sgstAmount = taxResult.sgstAmount;
    sale.igstRate = taxResult.igstRate;
    sale.igstAmount = taxResult.igstAmount;
    sale.additionalCharges = taxResult.additionalCharges;
    sale.roundOff = taxResult.roundOff;
    sale.grandTotal = taxResult.grandTotal;

    if (input.paymentPlan) sale.paymentPlan = input.paymentPlan;
    if (input.downPaymentAmount !== undefined) sale.downPaymentAmount = input.downPaymentAmount;
    sale.amountPaidAtSale = amountPaidAtSale;
    sale.balanceAmount = balanceAmount;
    sale.paymentStatus = paymentStatus;
    if (input.paymentMode) sale.paymentMode = input.paymentMode;
    if (input.paymentReference !== undefined) sale.paymentReference = input.paymentReference;
    if (input.proposedInstallment) sale.proposedInstallment = input.proposedInstallment;
    if (input.deliveryDate) sale.deliveryDate = new Date(input.deliveryDate);
    if (input.notes !== undefined) sale.notes = input.notes;
    sale.updatedBy = new mongoose.Types.ObjectId(userId);

    await sale.save();

    await AuditService.record({
      action: 'SALE_UPDATE',
      performedByUserId: userId,
      targetEntity: 'Sale',
      targetEntityId: sale._id.toString(),
      metadata: { saleCode: sale.saleCode, grandTotal },
    });

    return sale.toDetail();
  }

  public static async reserveVehicleForSale(
    saleId: string,
    input: SaleReserveInput,
    userId: string,
  ): Promise<SaleDetail> {
    return withTransaction(async (session) => {
      const sale = await Sale.findById(saleId).session(session || null);
      if (!sale) {
        throw new NotFoundError('Sale record not found');
      }
      if (sale.saleStatus !== 'DRAFT') {
        throw new BadRequestError(`Cannot reserve vehicle for sale in status ${sale.saleStatus}`);
      }

      const hours = input.reservationHours || 48;
      const reservedAt = new Date();
      const reservedUntil = new Date(reservedAt.getTime() + hours * 3600000);
      const reservationReference = `RES-${Date.now().toString(36).toUpperCase()}`;

      const saleUpdate: Record<string, unknown> = {
        saleStatus: 'RESERVED',
        reservedAt,
        reservedUntil,
        reservedBy: new mongoose.Types.ObjectId(userId),
        reservationReference,
        updatedBy: new mongoose.Types.ObjectId(userId),
      };
      if (input.notes) saleUpdate.notes = input.notes;

      const updatedSale = await Sale.findOneAndUpdate(
        { _id: sale._id, saleStatus: 'DRAFT' },
        { $set: saleUpdate },
        { new: true, session: session || undefined },
      );
      if (!updatedSale) {
        throw new ConflictError('Sale status changed concurrently and could not be reserved.');
      }

      // Atomically claim vehicle from IN_STOCK to RESERVED inside the same transaction
      const vehicle = await VehicleInventory.findOneAndUpdate(
        { _id: updatedSale.vehicleInventoryId, currentStatus: 'IN_STOCK' },
        { currentStatus: 'RESERVED', updatedBy: new mongoose.Types.ObjectId(userId) },
        { new: true, session: session || undefined },
      );

      if (!vehicle) {
        throw new ConflictError(
          'Vehicle is no longer available in stock to be reserved. It may have been sold or reserved concurrently.',
        );
      }

      // Record stock movement atomically inside the same transaction
      await StockMovement.create(
        [
          {
            vehicleInventoryId: vehicle._id,
            previousStatus: 'IN_STOCK',
            newStatus: 'RESERVED',
            reason: `Vehicle reserved for sale ${updatedSale.saleCode} (valid for ${hours}h)`,
            changedBy: new mongoose.Types.ObjectId(userId),
            timestamp: reservedAt,
          },
        ],
        { session: session || undefined },
      );

      await AuditService.record({
        action: 'SALE_RESERVE',
        performedByUserId: userId,
        targetEntity: 'Sale',
        targetEntityId: updatedSale._id.toString(),
        metadata: {
          saleCode: updatedSale.saleCode,
          reservationReference,
          reservedUntil: reservedUntil.toISOString(),
        },
      });

      return updatedSale.toDetail();
    });
  }

  public static async confirmSale(
    saleId: string,
    input: SaleConfirmInput,
    userId: string,
    _userRole: UserRole,
  ): Promise<SaleDetail> {
    return withTransaction(async (session) => {
      const sale = await Sale.findById(saleId).session(session || null);
      if (!sale) {
        throw new NotFoundError('Sale record not found');
      }
      if (sale.saleStatus !== 'DRAFT' && sale.saleStatus !== 'RESERVED') {
        throw new BadRequestError(`Cannot confirm sale with current status ${sale.saleStatus}`);
      }

      const priorSaleStatus = sale.saleStatus;
      const invoiceNumber = await this.generateInvoiceNumber();
      const confirmedAt = new Date();

      const saleUpdate: Record<string, unknown> = {
        saleStatus: 'CONFIRMED',
        invoiceNumber,
        confirmedAt,
        confirmedBy: new mongoose.Types.ObjectId(userId),
        updatedBy: new mongoose.Types.ObjectId(userId),
      };

      if (input.amountPaidAtSale !== undefined) {
        const balanceAmount = Math.max(0, round2(sale.grandTotal - input.amountPaidAtSale));
        saleUpdate.amountPaidAtSale = input.amountPaidAtSale;
        saleUpdate.balanceAmount = balanceAmount;
        if (input.amountPaidAtSale >= sale.grandTotal) {
          saleUpdate.paymentStatus = 'PAID';
        } else if (input.amountPaidAtSale > 0) {
          saleUpdate.paymentStatus = 'PARTIALLY_PAID';
        } else {
          saleUpdate.paymentStatus = 'UNPAID';
        }
      }
      if (input.paymentMode) saleUpdate.paymentMode = input.paymentMode;
      if (input.paymentReference) saleUpdate.paymentReference = input.paymentReference;
      if (input.deliveryDate) saleUpdate.deliveryDate = new Date(input.deliveryDate);
      if (input.notes) saleUpdate.notes = input.notes;

      const confirmedSale = await Sale.findOneAndUpdate(
        { _id: sale._id, saleStatus: { $in: ['DRAFT', 'RESERVED'] } },
        { $set: saleUpdate },
        { new: true, session: session || undefined },
      );

      if (!confirmedSale) {
        throw new ConflictError(
          'Sale could not be confirmed because its status changed concurrently.',
        );
      }

      // Atomically transition vehicle from IN_STOCK or RESERVED to SOLD inside transaction
      const vehicle = await VehicleInventory.findOneAndUpdate(
        {
          _id: confirmedSale.vehicleInventoryId,
          currentStatus: { $in: ['IN_STOCK', 'RESERVED'] },
        },
        {
          currentStatus: 'SOLD',
          updatedBy: new mongoose.Types.ObjectId(userId),
        },
        { new: true, session: session || undefined },
      );

      if (!vehicle) {
        throw new ConflictError(
          'Vehicle could not be confirmed as SOLD. Vehicle status has changed or was claimed concurrently.',
        );
      }

      // Record stock movement atomically inside the same transaction
      await StockMovement.create(
        [
          {
            vehicleInventoryId: vehicle._id,
            previousStatus: priorSaleStatus === 'RESERVED' ? 'RESERVED' : 'IN_STOCK',
            newStatus: 'SOLD',
            reason: `Vehicle sold under invoice ${invoiceNumber} (Sale ${confirmedSale.saleCode})`,
            changedBy: new mongoose.Types.ObjectId(userId),
            timestamp: confirmedAt,
          },
        ],
        { session: session || undefined },
      );

      await AuditService.record({
        action: 'SALE_CONFIRM',
        performedByUserId: userId,
        targetEntity: 'Sale',
        targetEntityId: confirmedSale._id.toString(),
        metadata: {
          saleCode: confirmedSale.saleCode,
          invoiceNumber,
          grandTotal: confirmedSale.grandTotal,
          paymentStatus: confirmedSale.paymentStatus,
        },
      });

      return confirmedSale.toDetail();
    });
  }

  public static async cancelSale(
    saleId: string,
    input: SaleCancelInput,
    userId: string,
    userRole: UserRole,
  ): Promise<SaleDetail> {
    return withTransaction(async (session) => {
      const sale = await Sale.findById(saleId).session(session || null);
      if (!sale) {
        throw new NotFoundError('Sale record not found');
      }
      if (sale.saleStatus === 'CANCELLED') {
        throw new BadRequestError('Sale is already cancelled');
      }

      // Only ADMIN can cancel a CONFIRMED sale!
      if (sale.saleStatus === 'CONFIRMED' && userRole !== 'ADMIN') {
        throw new ForbiddenError('Only an administrator can cancel an issued and confirmed sale');
      }

      const priorSaleStatus = sale.saleStatus;
      const cancelledAt = new Date();

      const cancelledSale = await Sale.findOneAndUpdate(
        { _id: sale._id, saleStatus: priorSaleStatus },
        {
          $set: {
            saleStatus: 'CANCELLED',
            cancellationReason: input.cancellationReason,
            cancelledAt,
            cancelledBy: new mongoose.Types.ObjectId(userId),
            updatedBy: new mongoose.Types.ObjectId(userId),
          },
        },
        { new: true, session: session || undefined },
      );

      if (!cancelledSale) {
        throw new ConflictError('Sale status changed concurrently and could not be cancelled.');
      }

      if (priorSaleStatus === 'RESERVED') {
        // Revert vehicle to IN_STOCK safely inside transaction
        await VehicleInventory.findOneAndUpdate(
          { _id: cancelledSale.vehicleInventoryId, currentStatus: 'RESERVED' },
          {
            currentStatus: 'IN_STOCK',
            updatedBy: new mongoose.Types.ObjectId(userId),
          },
          { session: session || undefined },
        );

        await StockMovement.create(
          [
            {
              vehicleInventoryId: cancelledSale.vehicleInventoryId,
              previousStatus: 'RESERVED',
              newStatus: 'IN_STOCK',
              reason: `Reservation released due to sale cancellation (${cancelledSale.saleCode}): ${input.cancellationReason}`,
              changedBy: new mongoose.Types.ObjectId(userId),
              timestamp: cancelledAt,
            },
          ],
          { session: session || undefined },
        );
      }

      await AuditService.record({
        action: 'SALE_CANCEL',
        performedByUserId: userId,
        targetEntity: 'Sale',
        targetEntityId: cancelledSale._id.toString(),
        metadata: {
          saleCode: cancelledSale.saleCode,
          reason: input.cancellationReason,
        },
      });

      return cancelledSale.toDetail();
    });
  }

  public static async checkAndReleaseExpiredReservations(): Promise<{ releasedCount: number }> {
    const now = new Date();
    const expiredCandidates = await Sale.find({
      saleStatus: 'RESERVED',
      reservedUntil: { $lte: now },
    })
      .select('_id')
      .lean();

    let releasedCount = 0;
    for (const candidate of expiredCandidates) {
      const releasedSaleInfo = await withTransaction(async (session) => {
        const sale = await Sale.findOne({
          _id: candidate._id,
          saleStatus: 'RESERVED',
          reservedUntil: { $lte: now },
        }).session(session || null);

        if (!sale) {
          return null;
        }

        const updatedNote =
          (sale.notes ? `${sale.notes}\n` : '') + `Reservation expired at ${now.toISOString()}`;

        // Atomically revert sale ONLY if status, expiry, and reservationReference still match
        const claimedSale = await Sale.findOneAndUpdate(
          {
            _id: sale._id,
            saleStatus: 'RESERVED',
            reservedUntil: { $lte: now },
            ...(sale.reservationReference
              ? { reservationReference: sale.reservationReference }
              : {}),
          },
          {
            $set: {
              saleStatus: 'DRAFT',
              notes: updatedNote,
            },
            $unset: {
              reservedAt: '',
              reservedUntil: '',
              reservationReference: '',
            },
          },
          { new: true, session: session || undefined },
        );

        if (!claimedSale) {
          return null;
        }

        // Only release vehicle back to IN_STOCK if no newer ACTIVE/CONFIRMED/RESERVED sale holds it
        const competingSale = await Sale.exists({
          _id: { $ne: claimedSale._id },
          vehicleInventoryId: claimedSale.vehicleInventoryId,
          saleStatus: { $in: ['RESERVED', 'CONFIRMED'] },
        }).session(session || null);

        if (competingSale) {
          return {
            saleId: claimedSale._id.toString(),
            saleCode: claimedSale.saleCode,
            actorId: (claimedSale.reservedBy || claimedSale.createdBy).toString(),
            vehicleReleased: false,
          };
        }

        const releasedVehicle = await VehicleInventory.findOneAndUpdate(
          { _id: claimedSale.vehicleInventoryId, currentStatus: 'RESERVED' },
          {
            $set: {
              currentStatus: 'IN_STOCK',
              updatedBy: claimedSale.reservedBy || claimedSale.createdBy,
            },
          },
          { new: true, session: session || undefined },
        );

        if (releasedVehicle) {
          await StockMovement.create(
            [
              {
                vehicleInventoryId: claimedSale.vehicleInventoryId,
                previousStatus: 'RESERVED',
                newStatus: 'IN_STOCK',
                reason: `Automated release: Reservation window expired for sale ${claimedSale.saleCode}`,
                changedBy: claimedSale.reservedBy || claimedSale.createdBy,
                timestamp: now,
              },
            ],
            { session: session || undefined },
          );
        }

        return {
          saleId: claimedSale._id.toString(),
          saleCode: claimedSale.saleCode,
          actorId: (claimedSale.reservedBy || claimedSale.createdBy).toString(),
          vehicleReleased: Boolean(releasedVehicle),
        };
      });

      if (releasedSaleInfo) {
        await AuditService.record({
          action: 'RESERVATION_EXPIRED_RELEASE',
          performedByUserId: releasedSaleInfo.actorId,
          targetEntity: 'Sale',
          targetEntityId: releasedSaleInfo.saleId,
          metadata: {
            saleCode: releasedSaleInfo.saleCode,
            vehicleReleased: releasedSaleInfo.vehicleReleased,
          },
        });
        releasedCount++;
      }
    }

    return { releasedCount };
  }

  public static async getSales(query: SaleQueryInput): Promise<{
    sales: SaleSummary[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const filter: Record<string, unknown> = {};

    if (query.saleType) filter.saleType = query.saleType;
    if (query.saleStatus) filter.saleStatus = query.saleStatus;
    if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
    if (query.vehicleType) filter['vehicleSnapshot.vehicleType'] = query.vehicleType;
    if (query.customerId) filter.customerId = new mongoose.Types.ObjectId(query.customerId);
    if (query.vehicleInventoryId)
      filter.vehicleInventoryId = new mongoose.Types.ObjectId(query.vehicleInventoryId);

    if (query.fromDate || query.toDate) {
      const dateFilter: Record<string, Date> = {};
      if (query.fromDate) dateFilter.$gte = new Date(query.fromDate);
      if (query.toDate) {
        const end = new Date(query.toDate);
        if (/^\d{4}-\d{2}-\d{2}$/.test(query.toDate.trim())) {
          end.setUTCHours(23, 59, 59, 999);
        }
        dateFilter.$lte = end;
      }
      filter.invoiceDate = dateFilter;
    }

    if (query.search) {
      const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [
        { saleCode: regex },
        { invoiceNumber: regex },
        { 'customerSnapshot.fullName': regex },
        { 'customerSnapshot.phone': regex },
        { 'vehicleSnapshot.chassisNumber': regex },
        { 'vehicleSnapshot.registrationNumber': regex },
      ];
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
    const sort: Record<string, 1 | -1> = { [query.sortBy || 'createdAt']: sortOrder };

    const [sales, total] = await Promise.all([
      Sale.find(filter).sort(sort).skip(skip).limit(limit),
      Sale.countDocuments(filter),
    ]);

    return {
      sales: sales.map((s) => s.toSummary()),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  public static async getSaleById(id: string): Promise<SaleDetail> {
    const sale = await Sale.findById(id);
    if (!sale) {
      throw new NotFoundError('Sale record not found');
    }
    return sale.toDetail();
  }

  public static async getDashboardSummary(): Promise<SalesDashboardSummary> {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [totalsAgg, salesTodayCount, salesThisMonthCount, statusAgg] = await Promise.all([
      // Aggregation for confirmed sales financial metrics
      Sale.aggregate([
        { $match: { saleStatus: 'CONFIRMED' } },
        {
          $group: {
            _id: null,
            totalConfirmedSales: { $sum: 1 },
            fullPaymentCount: {
              $sum: { $cond: [{ $eq: ['$saleType', 'FULL_PAYMENT'] }, 1, 0] },
            },
            installmentCount: {
              $sum: { $cond: [{ $eq: ['$saleType', 'INSTALLMENT'] }, 1, 0] },
            },
            totalInvoiceValue: { $sum: '$grandTotal' },
            totalAmountPaid: { $sum: '$amountPaidAtSale' },
            totalOutstandingBalance: { $sum: '$balanceAmount' },
            totalDiscounts: { $sum: '$discountAmount' },
            totalTaxCollected: {
              $sum: { $add: ['$cgstAmount', '$sgstAmount', '$igstAmount'] },
            },
            cgstCollected: { $sum: '$cgstAmount' },
            sgstCollected: { $sum: '$sgstAmount' },
            igstCollected: { $sum: '$igstAmount' },
            autoRickshawSold: {
              $sum: { $cond: [{ $eq: ['$vehicleSnapshot.vehicleType', 'AUTO_RICKSHAW'] }, 1, 0] },
            },
            eRickshawSold: {
              $sum: { $cond: [{ $eq: ['$vehicleSnapshot.vehicleType', 'E_RICKSHAW'] }, 1, 0] },
            },
          },
        },
      ]),
      // Confirmed sales today
      Sale.countDocuments({
        saleStatus: 'CONFIRMED',
        confirmedAt: { $gte: startOfToday },
      }),
      // Confirmed sales this month
      Sale.countDocuments({
        saleStatus: 'CONFIRMED',
        confirmedAt: { $gte: startOfMonth },
      }),
      // Status breakdown
      Sale.aggregate([
        {
          $group: {
            _id: '$saleStatus',
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const totals = totalsAgg[0] || {
      totalConfirmedSales: 0,
      fullPaymentCount: 0,
      installmentCount: 0,
      totalInvoiceValue: 0,
      totalAmountPaid: 0,
      totalOutstandingBalance: 0,
      totalDiscounts: 0,
      totalTaxCollected: 0,
      cgstCollected: 0,
      sgstCollected: 0,
      igstCollected: 0,
      autoRickshawSold: 0,
      eRickshawSold: 0,
    };

    const statusCounts: Record<string, number> = {
      DRAFT: 0,
      RESERVED: 0,
      CONFIRMED: 0,
      CANCELLED: 0,
    };
    for (const item of statusAgg) {
      if (item._id) {
        statusCounts[item._id] = item.count;
      }
    }

    return {
      totalConfirmedSales: totals.totalConfirmedSales || 0,
      salesToday: salesTodayCount,
      salesThisMonth: salesThisMonthCount,
      fullPaymentCount: totals.fullPaymentCount || 0,
      installmentCount: totals.installmentCount || 0,
      totalInvoiceValue: round2(totals.totalInvoiceValue || 0),
      totalAmountPaid: round2(totals.totalAmountPaid || 0),
      totalOutstandingBalance: round2(totals.totalOutstandingBalance || 0),
      totalDiscounts: round2(totals.totalDiscounts || 0),
      totalTaxCollected: round2(totals.totalTaxCollected || 0),
      cgstCollected: round2(totals.cgstCollected || 0),
      sgstCollected: round2(totals.sgstCollected || 0),
      igstCollected: round2(totals.igstCollected || 0),
      cancelledSalesCount: statusCounts.CANCELLED || 0,
      vehiclesSoldByType: {
        autoRickshaw: totals.autoRickshawSold || 0,
        eRickshaw: totals.eRickshawSold || 0,
      },
      salesByStatus: statusCounts as Record<SaleStatus, number>,
    };
  }
}
