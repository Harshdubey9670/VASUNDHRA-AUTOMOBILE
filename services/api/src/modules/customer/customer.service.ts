import crypto from 'crypto';
import mongoose from 'mongoose';
import type {
  CustomerCreateInput,
  CustomerDocumentStatusUpdateInput,
  CustomerQuery,
  CustomerUpdateInput,
  KycStatusUpdateInput,
} from '@autodesk/validation';
import type {
  CustomerDetail,
  CustomerDocumentSummary,
  CustomerDocumentType,
  CustomerFinancialSummary,
  CustomerSummary,
  CustomerVehicleDocumentEntry,
} from '@autodesk/shared-types';
import { Customer, type ICustomer } from '../../models/customer.model.js';
import { CustomerDocument } from '../../models/customerDocument.model.js';
import { VaultDocument } from '../../models/vaultDocument.model.js';
import { VehicleDocument } from '../../models/vehicleDocument.model.js';
import { VehicleInventory } from '../../models/vehicleInventory.model.js';
import { Sale } from '../../models/sale.model.js';
import { InstallmentPlan } from '../../models/installmentPlan.model.js';
import { Installment } from '../../models/installment.model.js';
import { round2 } from '../finance/installment.service.js';
import { storageService } from '../../storage/s3Storage.js';
import { AuditService } from '../../services/audit.service.js';
import { config } from '../../config/env.js';
import { generateServerStorageKey, validateDocumentUpload } from '../../utils/fileValidation.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../utils/apiError.js';

function maskPan(pan: string): string {
  const clean = pan.trim().toUpperCase();
  if (clean.length === 10) {
    return `${clean.substring(0, 5)}****${clean.substring(9)}`;
  }
  return clean;
}

export class CustomerService {
  /**
   * Generates a unique, server-controlled customer code.
   * Format: CUST-YYYYMMDD-XXXX (e.g. CUST-20261129-A4F1)
   */
  public static async generateCustomerCode(): Promise<string> {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    let unique = false;
    let code = '';

    while (!unique) {
      const randomHex = crypto.randomBytes(2).toString('hex').toUpperCase();
      code = `CUST-${today}-${randomHex}`;
      const existing = await Customer.findOne({ customerCode: code });
      if (!existing) {
        unique = true;
      }
    }

    return code;
  }

  /**
   * Registers a new customer profile.
   * Server strips client-supplied codes and checks for duplicate mobile numbers.
   */
  public static async createCustomer(
    input: CustomerCreateInput,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<CustomerSummary> {
    const primaryPhone = input.primaryPhone;

    // Check for existing active customer with the same phone
    const existing = await Customer.findOne({ primaryPhone, isArchived: false });
    if (existing && !input.allowDuplicatePhone) {
      throw new ConflictError(
        `A customer with mobile number ${primaryPhone} already exists (${existing.fullName}, Code: ${existing.customerCode}). Confirm with allowDuplicatePhone if this is a distinct customer profile.`,
      );
    }

    const customerCode = await this.generateCustomerCode();

    const maskedPan = input.panNumber ? maskPan(input.panNumber) : undefined;

    const customer = await Customer.create({
      customerCode,
      fullName: input.fullName,
      customerType: input.customerType || 'INDIVIDUAL',
      businessName: input.businessName,
      fatherOrGuardianName: input.fatherOrGuardianName,
      dateOfBirth: input.dateOfBirth,
      occupation: input.occupation,
      primaryPhone,
      alternatePhone: input.alternatePhone,
      email: input.email || undefined,
      address: {
        houseOrVillage: input.address.houseOrVillage || '',
        postOffice: input.address.postOffice || '',
        street: input.address.street || '',
        locality: input.address.locality || '',
        city: input.address.city || 'Sultanpur',
        district: input.address.district || 'Sultanpur',
        state: input.address.state || 'Uttar Pradesh',
        pincode: input.address.pincode,
        addressType: input.address.addressType || 'PRESENT',
      },
      kycStatus: 'NOT_STARTED',
      aadhaarLastFour: input.aadhaarLastFour || undefined,
      panNumberMasked: maskedPan,
      notes: input.notes?.trim() || undefined,
      consentRecordedAt: input.consentGiven ? new Date() : undefined,
      consentPurpose: input.consentPurpose,
      createdBy: new mongoose.Types.ObjectId(userId),
      isArchived: false,
    });

    await AuditService.record({
      action: 'CUSTOMER_CREATE',
      performedByUserId: userId,
      targetEntity: 'Customer',
      targetEntityId: customer._id.toString(),
      ipAddress,
      userAgent,
      metadata: {
        customerCode,
        fullName: customer.fullName,
        primaryPhone: customer.primaryPhone,
        customerType: customer.customerType,
      },
    });

    return customer.toSummary();
  }

  /**
   * Lists customers with search, status filters, and pagination.
   * Soft-archived customers are excluded by default.
   */
  public static async listCustomers(query: CustomerQuery): Promise<{
    customers: CustomerSummary[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const filter: mongoose.FilterQuery<ICustomer> = {};

    if (!query.includeArchived) {
      filter.isArchived = false;
    }

    if (query.customerType) {
      filter.customerType = query.customerType;
    }

    if (query.kycStatus) {
      filter.kycStatus = query.kycStatus;
    }

    if (query.search && query.search.trim().length > 0) {
      const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const searchRegex = new RegExp(escaped, 'i');

      // Also match customers via their sales/vehicles (saleCode, invoiceNumber, chassis, registration #)
      const matchingSales = await Sale.find({
        $or: [
          { saleCode: searchRegex },
          { invoiceNumber: searchRegex },
          { 'vehicleSnapshot.chassisNumber': searchRegex },
          { 'vehicleSnapshot.registrationNumber': searchRegex },
        ],
      })
        .select('customerId')
        .lean();

      const matchingCustomerIds = matchingSales.map((s) => s.customerId);

      filter.$or = [
        { fullName: searchRegex },
        { customerCode: searchRegex },
        { primaryPhone: searchRegex },
        { alternatePhone: searchRegex },
        { 'address.locality': searchRegex },
        ...(matchingCustomerIds.length > 0 ? [{ _id: { $in: matchingCustomerIds } }] : []),
      ];
    }

    const total = await Customer.countDocuments(filter);
    const skip = (query.page - 1) * query.limit;

    const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
    const sortField = query.sortBy || 'createdAt';

    const customers = await Customer.find(filter)
      .sort({ [sortField]: sortOrder })
      .skip(skip)
      .limit(query.limit);

    return {
      customers: customers.map((c) => c.toSummary()),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  /**
   * Fetches full customer profile and associated documents.
   */
  public static async getCustomerById(customerId: string): Promise<CustomerDetail> {
    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      throw new ValidationError('Invalid customer ID format');
    }

    const customer = await Customer.findById(customerId)
      .populate('createdBy', 'name')
      .populate('updatedBy', 'name')
      .populate('kycReviewedBy', 'name');

    if (!customer) {
      throw new NotFoundError('Customer record not found');
    }

    const documents = await CustomerDocument.find({
      customerId: customer._id,
      isArchived: { $ne: true },
    })
      .populate('uploadedBy', 'name')
      .populate('reviewedBy', 'name')
      .sort({ createdAt: -1 });

    const docSummaries = documents.map((doc) => doc.toSummary());

    // Fetch customer's sales, EMI plans, installments, linked Vault docs & purchased Vehicle docs
    const [sales, plans, installments] = await Promise.all([
      Sale.find({ customerId: customer._id })
        .select(
          '_id saleCode vehicleInventoryId saleStatus grandTotal financedInterestAmount downPaymentAmount amountPaidAtSale waivedAmount balanceAmount',
        )
        .lean(),
      InstallmentPlan.find({
        customerId: customer._id,
        planStatus: { $nin: ['DRAFT', 'CANCELLED'] },
      })
        .select(
          '_id principalAmount totalInterestAmount totalPayableAmount amountCollected outstandingAmount planStatus',
        )
        .lean(),
      Installment.find({ customerId: customer._id })
        .sort({ dueDate: 1, installmentNumber: 1 })
        .select('installmentPlanId dueDate remainingAmount installmentStatus')
        .lean(),
    ]);

    const saleIds = sales.map((s) => s._id);
    const vehicleIds = Array.from(
      new Set(sales.map((s) => s.vehicleInventoryId?.toString()).filter(Boolean)),
    ).map((id) => new mongoose.Types.ObjectId(id));

    const vaultOrFilters: Array<Record<string, unknown>> = [{ customerId: customer._id }];
    if (saleIds.length > 0) vaultOrFilters.push({ saleId: { $in: saleIds } });
    if (vehicleIds.length > 0) vaultOrFilters.push({ vehicleInventoryId: { $in: vehicleIds } });

    const [vaultDocs, vehicleDocs, vehicleInfos] = await Promise.all([
      VaultDocument.find({
        isArchived: { $ne: true },
        $or: vaultOrFilters,
      })
        .populate('customerId', 'customerCode fullName primaryPhone')
        .populate('vehicleInventoryId', 'vehicleCode chassisNumber')
        .populate('saleId', 'saleCode invoiceNumber')
        .populate('uploadedBy', 'name')
        .populate('reviewedBy', 'name')
        .sort({ uploadedAt: -1 }),
      vehicleIds.length > 0
        ? VehicleDocument.find({
            vehicleInventoryId: { $in: vehicleIds },
            isArchived: { $ne: true },
          })
            .populate('uploadedBy', 'name')
            .sort({ createdAt: -1 })
        : Promise.resolve([]),
      vehicleIds.length > 0
        ? VehicleInventory.find({ _id: { $in: vehicleIds } })
            .select('_id vehicleCode chassisNumber registrationNumber')
            .lean()
        : Promise.resolve([]),
    ]);

    const vehicleInfoMap = new Map(
      vehicleInfos.map((v) => [
        v._id.toString(),
        {
          vehicleCode: v.vehicleCode,
          chassisNumber: v.chassisNumber,
          registrationNumber: v.registrationNumber,
        },
      ]),
    );

    const vehicleDocumentEntries: CustomerVehicleDocumentEntry[] = vehicleDocs.map((vd) => {
      const summary = vd.toSummary();
      const vInfo = vehicleInfoMap.get(summary.vehicleInventoryId);
      return {
        ...summary,
        vehicleCode: vInfo?.vehicleCode,
        chassisNumber: vInfo?.chassisNumber,
        registrationNumber: vInfo?.registrationNumber,
      };
    });

    const activeSales = sales.filter((s) => s.saleStatus !== 'CANCELLED');
    const confirmedSales = sales.filter((s) => s.saleStatus === 'CONFIRMED');
    const activePlanIdsSet = new Set(plans.map((p) => p._id.toString()));
    const activeInstallments = installments.filter((ins) =>
      activePlanIdsSet.has(ins.installmentPlanId.toString()),
    );

    const now = new Date();
    let installmentsPaidCount = 0;
    let installmentsPendingCount = 0;
    let installmentsOverdueCount = 0;
    let nextEmiDueDate: string | undefined;
    let nextEmiAmount: number | undefined;

    for (const ins of activeInstallments) {
      if (ins.installmentStatus === 'PAID' || ins.installmentStatus === 'WAIVED') {
        installmentsPaidCount += 1;
      } else if (ins.remainingAmount > 0) {
        const isOverdue =
          ins.installmentStatus === 'OVERDUE' || new Date(ins.dueDate).getTime() < now.getTime();
        if (isOverdue) {
          installmentsOverdueCount += 1;
        } else {
          installmentsPendingCount += 1;
        }
        if (!nextEmiDueDate) {
          nextEmiDueDate = new Date(ins.dueDate).toISOString();
          nextEmiAmount = ins.remainingAmount;
        }
      }
    }

    const financialSummary: CustomerFinancialSummary = {
      totalVehiclesPurchased: confirmedSales.length,
      totalSalesCount: activeSales.length,
      confirmedSalesCount: confirmedSales.length,
      totalSaleAmount: round2(activeSales.reduce((acc, s) => acc + (s.grandTotal || 0), 0)),
      totalDownPayment: round2(activeSales.reduce((acc, s) => acc + (s.downPaymentAmount || 0), 0)),
      totalFinancedPrincipal: round2(plans.reduce((acc, p) => acc + (p.principalAmount || 0), 0)),
      totalInterestAmount: round2(plans.reduce((acc, p) => acc + (p.totalInterestAmount || 0), 0)),
      totalPayableAmount: round2(
        activeSales.reduce(
          (acc, s) => acc + (s.grandTotal || 0) + (s.financedInterestAmount || 0),
          0,
        ),
      ),
      totalCashPaid: round2(activeSales.reduce((acc, s) => acc + (s.amountPaidAtSale || 0), 0)),
      totalWaivedAmount: round2(activeSales.reduce((acc, s) => acc + (s.waivedAmount || 0), 0)),
      totalOutstandingBalance: round2(
        activeSales.reduce((acc, s) => acc + (s.balanceAmount || 0), 0),
      ),
      activeEmiPlansCount: plans.filter(
        (p) => p.planStatus === 'ACTIVE' || p.planStatus === 'OVERDUE',
      ).length,
      installmentsTotalCount: activeInstallments.length,
      installmentsPaidCount,
      installmentsPendingCount,
      installmentsOverdueCount,
      nextEmiDueDate,
      nextEmiAmount,
    };

    const detail = customer.toDetail(docSummaries);
    return {
      ...detail,
      vaultDocuments: vaultDocs.map((vd) => vd.toSummary()),
      vehicleDocuments: vehicleDocumentEntries,
      financialSummary,
    };
  }

  /**
   * Updates customer profile fields.
   * Prevents modifying customerCode, createdBy, kycStatus directly.
   */
  public static async updateCustomer(
    customerId: string,
    input: CustomerUpdateInput,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<CustomerSummary> {
    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      throw new ValidationError('Invalid customer ID format');
    }

    const customer = await Customer.findById(customerId);
    if (!customer || customer.isArchived) {
      throw new NotFoundError('Customer record not found or has been archived');
    }

    // Check for duplicate phone collision if updating primary phone
    if (input.primaryPhone && input.primaryPhone !== customer.primaryPhone) {
      const existing = await Customer.findOne({
        primaryPhone: input.primaryPhone,
        _id: { $ne: customer._id },
        isArchived: false,
      });

      if (existing && !input.allowDuplicatePhone) {
        throw new ConflictError(
          `Another customer already has mobile number ${input.primaryPhone} (${existing.fullName}, Code: ${existing.customerCode}). Confirm with allowDuplicatePhone if this is intended.`,
        );
      }
      customer.primaryPhone = input.primaryPhone;
    }

    if (input.fullName !== undefined) customer.fullName = input.fullName;
    if (input.customerType !== undefined) customer.customerType = input.customerType;
    if (input.businessName !== undefined) customer.businessName = input.businessName;
    if (input.fatherOrGuardianName !== undefined)
      customer.fatherOrGuardianName = input.fatherOrGuardianName;
    if (input.dateOfBirth !== undefined) customer.dateOfBirth = input.dateOfBirth;
    if (input.occupation !== undefined) customer.occupation = input.occupation;
    if (input.alternatePhone !== undefined) customer.alternatePhone = input.alternatePhone;
    if (input.email !== undefined) customer.email = input.email || undefined;

    if (input.address) {
      customer.address = {
        ...customer.address,
        ...input.address,
      };
    }

    if (input.aadhaarLastFour !== undefined) {
      customer.aadhaarLastFour = input.aadhaarLastFour || undefined;
    }

    if (input.panNumber !== undefined) {
      customer.panNumberMasked = input.panNumber ? maskPan(input.panNumber) : undefined;
    }

    if (input.notes !== undefined) {
      customer.notes = input.notes.trim() || undefined;
    }

    if (input.consentGiven !== undefined && input.consentGiven) {
      customer.consentRecordedAt = new Date();
    }
    if (input.consentPurpose !== undefined) {
      customer.consentPurpose = input.consentPurpose;
    }

    customer.updatedBy = new mongoose.Types.ObjectId(userId);
    await customer.save();

    await AuditService.record({
      action: 'CUSTOMER_UPDATE',
      performedByUserId: userId,
      targetEntity: 'Customer',
      targetEntityId: customer._id.toString(),
      ipAddress,
      userAgent,
      metadata: {
        customerCode: customer.customerCode,
        fullName: customer.fullName,
      },
    });

    return customer.toSummary();
  }

  /**
   * Soft-archives a customer record (Admin only).
   */
  public static async archiveCustomer(
    customerId: string,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      throw new ValidationError('Invalid customer ID format');
    }

    const customer = await Customer.findById(customerId);
    if (!customer || customer.isArchived) {
      throw new NotFoundError('Customer not found or already archived');
    }

    customer.isArchived = true;
    customer.updatedBy = new mongoose.Types.ObjectId(userId);
    await customer.save();

    await AuditService.record({
      action: 'CUSTOMER_ARCHIVE',
      performedByUserId: userId,
      targetEntity: 'Customer',
      targetEntityId: customer._id.toString(),
      ipAddress,
      userAgent,
      metadata: {
        customerCode: customer.customerCode,
        fullName: customer.fullName,
      },
    });
  }

  /**
   * Updates KYC review status.
   * If REJECTED, remarks are mandatory.
   */
  public static async updateKycStatus(
    customerId: string,
    input: KycStatusUpdateInput,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<CustomerSummary> {
    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      throw new ValidationError('Invalid customer ID format');
    }

    const customer = await Customer.findById(customerId);
    if (!customer || customer.isArchived) {
      throw new NotFoundError('Customer not found or is archived');
    }

    if (input.kycStatus === 'REJECTED' && (!input.remarks || input.remarks.trim().length === 0)) {
      throw new BadRequestError('Remarks explaining the rejection reason are mandatory.');
    }

    customer.kycStatus = input.kycStatus;
    customer.kycRemarks = input.remarks;
    customer.kycReviewedBy = new mongoose.Types.ObjectId(userId);
    customer.kycCompletedAt = new Date();
    customer.updatedBy = new mongoose.Types.ObjectId(userId);

    await customer.save();

    await AuditService.record({
      action: 'CUSTOMER_KYC_STATUS_CHANGE',
      performedByUserId: userId,
      targetEntity: 'Customer',
      targetEntityId: customer._id.toString(),
      ipAddress,
      userAgent,
      metadata: {
        customerCode: customer.customerCode,
        kycStatus: input.kycStatus,
        remarks: input.remarks,
      },
    });

    return customer.toSummary();
  }

  /**
   * Uploads and stores customer identity document securely in private object storage.
   */
  public static async uploadCustomerDocument(
    customerId: string,
    file: Express.Multer.File,
    documentType: CustomerDocumentType,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<CustomerDocumentSummary> {
    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      throw new ValidationError('Invalid customer ID format');
    }

    const customer = await Customer.findById(customerId);
    if (!customer || customer.isArchived) {
      throw new NotFoundError('Customer not found or is archived');
    }

    if (!file || !file.buffer) {
      throw new BadRequestError('No file uploaded or file buffer is empty');
    }

    // Strict server-side binary, extension, MIME, size validation & SHA-256 checksum
    const validated = validateDocumentUpload(file);

    // Generate unguessable server-side storage key (never trust client key or checksum)
    const uniqueKey = generateServerStorageKey(
      `customers/${customerId}`,
      validated.sanitizedFileName,
    );

    // Upload encrypted file to private S3 storage
    await storageService.uploadFile({
      storageKey: uniqueKey,
      buffer: file.buffer,
      mimeType: validated.mimeType,
      originalFileName: validated.sanitizedFileName,
      isEncrypted: true,
      metadata: {
        customerId,
        documentType,
        uploadedBy: userId,
        checksum: validated.checksumSha256,
      },
    });

    // Create document record; roll back S3 object if DB creation fails
    let document;
    try {
      document = await CustomerDocument.create({
        customerId: customer._id,
        documentType,
        originalFileName: validated.sanitizedFileName,
        storageKey: uniqueKey,
        mimeType: validated.mimeType,
        fileSize: validated.fileSize,
        checksum: validated.checksumSha256,
        documentStatus: 'UPLOADED',
        uploadedBy: new mongoose.Types.ObjectId(userId),
        uploadedAt: new Date(),
      });
    } catch (dbError) {
      await storageService.deleteFile(uniqueKey).catch(() => {});
      throw dbError;
    }

    // If customer KYC status was NOT_STARTED, transition to PENDING
    if (customer.kycStatus === 'NOT_STARTED') {
      customer.kycStatus = 'PENDING';
      await customer.save();
    }

    await AuditService.record({
      action: 'CUSTOMER_DOC_UPLOAD',
      performedByUserId: userId,
      targetEntity: 'CustomerDocument',
      targetEntityId: document._id.toString(),
      ipAddress,
      userAgent,
      metadata: {
        customerId,
        documentType,
        originalFileName: validated.sanitizedFileName,
        fileSize: validated.fileSize,
        checksum: validated.checksumSha256,
      },
    });

    return document.toSummary();
  }

  /**
   * Lists all documents associated with a specific customer.
   */
  public static async listCustomerDocuments(
    customerId: string,
  ): Promise<CustomerDocumentSummary[]> {
    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      throw new ValidationError('Invalid customer ID format');
    }

    const customer = await Customer.findById(customerId);
    if (!customer) {
      throw new NotFoundError('Customer not found');
    }

    const documents = await CustomerDocument.find({
      customerId: customer._id,
      isArchived: { $ne: true },
    })
      .populate('uploadedBy', 'name')
      .populate('reviewedBy', 'name')
      .sort({ createdAt: -1 });

    return documents.map((doc) => doc.toSummary());
  }

  /**
   * Retrieves single document metadata with IDOR prevention.
   */
  public static async getCustomerDocumentById(
    customerId: string,
    documentId: string,
  ): Promise<CustomerDocumentSummary> {
    if (
      !mongoose.Types.ObjectId.isValid(customerId) ||
      !mongoose.Types.ObjectId.isValid(documentId)
    ) {
      throw new ValidationError('Invalid ID format');
    }

    const document = await CustomerDocument.findOne({
      _id: documentId,
      customerId,
    })
      .populate('uploadedBy', 'name')
      .populate('reviewedBy', 'name');

    if (!document) {
      throw new NotFoundError('Document not found for this customer');
    }

    return document.toSummary();
  }

  /**
   * Generates a short-lived presigned download URL with IDOR validation.
   */
  public static async getPresignedDownloadUrl(
    customerId: string,
    documentId: string,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ downloadUrl: string; expiresInSeconds: number }> {
    if (
      !mongoose.Types.ObjectId.isValid(customerId) ||
      !mongoose.Types.ObjectId.isValid(documentId)
    ) {
      throw new ValidationError('Invalid ID format');
    }

    // Strict IDOR verification: Customer A cannot access Customer B's document
    const document = await CustomerDocument.findOne({
      _id: documentId,
      customerId,
    });

    if (!document) {
      throw new NotFoundError('Document not found for this customer');
    }

    const expiresInSeconds = config.STORAGE_PRESIGN_EXPIRY_SECONDS;
    const downloadUrl = await storageService.getPresignedDownloadUrl(
      document.storageKey,
      expiresInSeconds,
      document.originalFileName,
    );

    await AuditService.record({
      action: 'CUSTOMER_DOC_DOWNLOAD',
      performedByUserId: userId,
      targetEntity: 'CustomerDocument',
      targetEntityId: document._id.toString(),
      ipAddress,
      userAgent,
      metadata: {
        customerId,
        originalFileName: document.originalFileName,
        expiresInSeconds,
      },
    });

    return { downloadUrl, expiresInSeconds };
  }

  /**
   * Updates verification status of an uploaded document.
   */
  public static async updateDocumentStatus(
    customerId: string,
    documentId: string,
    input: CustomerDocumentStatusUpdateInput,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<CustomerDocumentSummary> {
    if (
      !mongoose.Types.ObjectId.isValid(customerId) ||
      !mongoose.Types.ObjectId.isValid(documentId)
    ) {
      throw new ValidationError('Invalid ID format');
    }

    const document = await CustomerDocument.findOne({
      _id: documentId,
      customerId,
    });

    if (!document) {
      throw new NotFoundError('Document not found for this customer');
    }

    if (
      input.documentStatus === 'REJECTED' &&
      (!input.rejectionReason || input.rejectionReason.trim().length === 0)
    ) {
      throw new BadRequestError('Rejection reason is required when rejecting a document');
    }

    document.documentStatus = input.documentStatus;
    document.rejectionReason = input.rejectionReason;
    document.reviewedBy = new mongoose.Types.ObjectId(userId);
    document.reviewedAt = new Date();

    await document.save();

    await AuditService.record({
      action: 'CUSTOMER_DOC_STATUS_CHANGE',
      performedByUserId: userId,
      targetEntity: 'CustomerDocument',
      targetEntityId: document._id.toString(),
      ipAddress,
      userAgent,
      metadata: {
        customerId,
        documentStatus: input.documentStatus,
        rejectionReason: input.rejectionReason,
      },
    });

    return document.toSummary();
  }

  /**
   * Deletes document from storage and database (Admin only).
   */
  public static async deleteCustomerDocument(
    customerId: string,
    documentId: string,
    userId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    if (
      !mongoose.Types.ObjectId.isValid(customerId) ||
      !mongoose.Types.ObjectId.isValid(documentId)
    ) {
      throw new ValidationError('Invalid ID format');
    }

    const document = await CustomerDocument.findOne({
      _id: documentId,
      customerId,
    });

    if (!document) {
      throw new NotFoundError('Document not found for this customer');
    }

    await storageService.deleteFile(document.storageKey);
    await document.deleteOne();

    await AuditService.record({
      action: 'CUSTOMER_DOC_DELETE',
      performedByUserId: userId,
      targetEntity: 'CustomerDocument',
      targetEntityId: documentId,
      ipAddress,
      userAgent,
      metadata: {
        customerId,
        originalFileName: document.originalFileName,
      },
    });
  }
}
