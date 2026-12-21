import crypto from 'crypto';
import mongoose from 'mongoose';
import {
  hasPermission,
  type UserRole,
  type VaultDocumentCategory,
  type VaultDocumentDetail,
  type VaultDocumentSource,
  type VaultDocumentStatus,
  type VaultDocumentSummary,
  type VaultReviewHistoryEntry,
  type VaultSummaryStats,
} from '@autodesk/shared-types';
import type {
  VaultDocumentQuery,
  VaultDocumentReviewInput,
  VaultDocumentUploadBody,
} from '@autodesk/validation';
import { config } from '../../config/env.js';
import { VaultDocument, type IVaultDocument } from '../../models/vaultDocument.model.js';
import { CustomerDocument, type ICustomerDocument } from '../../models/customerDocument.model.js';
import { VehicleDocument, type IVehicleDocument } from '../../models/vehicleDocument.model.js';
import { Customer } from '../../models/customer.model.js';
import { VehicleInventory } from '../../models/vehicleInventory.model.js';
import { Sale } from '../../models/sale.model.js';
import { storageService } from '../../storage/s3Storage.js';
import { AuditService } from '../../services/audit.service.js';
import { generateServerStorageKey, validateDocumentUpload } from '../../utils/fileValidation.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../utils/apiError.js';

interface PopulatedUserRef {
  _id: mongoose.Types.ObjectId;
  name?: string;
}

interface PopulatedCustomerRef {
  _id: mongoose.Types.ObjectId;
  customerCode?: string;
  fullName?: string;
  primaryPhone?: string;
}

interface PopulatedVehicleRef {
  _id: mongoose.Types.ObjectId;
  vehicleCode?: string;
  chassisNumber?: string;
}

export interface DocumentScopeFilters {
  source?: VaultDocumentSource;
  customerId?: string;
  vehicleInventoryId?: string;
  saleId?: string;
}

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mapUserRef(
  ref: mongoose.Types.ObjectId | PopulatedUserRef | undefined,
): { id: string; name: string } | undefined {
  if (!ref) return undefined;
  const populated = ref as PopulatedUserRef;
  if (populated._id) {
    return {
      id: populated._id.toString(),
      name: populated.name || 'System User',
    };
  }
  return {
    id: ref.toString(),
    name: 'System User',
  };
}

function generateDocumentCode(): string {
  const now = new Date();
  const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `DOC-${datePart}-${randomPart}`;
}

function buildReviewHistory(
  rawHistory:
    | Array<{
        status: string;
        reviewedBy: mongoose.Types.ObjectId;
        reviewedAt: Date;
        remarks?: string;
      }>
    | undefined,
  fallbackStatus: VaultDocumentStatus,
  fallbackReviewedBy?: mongoose.Types.ObjectId,
  fallbackReviewedAt?: Date,
  fallbackRemarks?: string,
): VaultReviewHistoryEntry[] {
  if (rawHistory && rawHistory.length > 0) {
    return rawHistory.map((entry) => ({
      status: entry.status as VaultDocumentStatus,
      reviewedBy: mapUserRef(entry.reviewedBy) || { id: '', name: 'Reviewer' },
      reviewedAt: entry.reviewedAt.toISOString(),
      remarks: entry.remarks,
    }));
  }
  if (fallbackReviewedBy && fallbackReviewedAt) {
    return [
      {
        status: fallbackStatus,
        reviewedBy: mapUserRef(fallbackReviewedBy) || { id: '', name: 'Reviewer' },
        reviewedAt: fallbackReviewedAt.toISOString(),
        remarks: fallbackRemarks,
      },
    ];
  }
  return [];
}

function mapCustomerDocToSummary(doc: ICustomerDocument): VaultDocumentSummary {
  const customerRef = doc.customerId as unknown as PopulatedCustomerRef | undefined;
  return {
    id: doc._id.toString(),
    documentCode: `KYC-${doc._id.toString().slice(-6).toUpperCase()}`,
    source: 'CUSTOMER_KYC',
    category: 'KYC_RECORD',
    subType: doc.documentType,
    originalFileName: doc.originalFileName,
    mimeType: doc.mimeType,
    fileSize: doc.fileSize,
    checksum: doc.checksum,
    documentStatus: doc.documentStatus,
    tags: [doc.documentType, 'KYC'],
    expiresAt: doc.expiresAt ? doc.expiresAt.toISOString() : undefined,
    linkedCustomer:
      customerRef && customerRef._id
        ? {
            id: customerRef._id.toString(),
            customerCode: customerRef.customerCode || '',
            fullName: customerRef.fullName || 'Customer',
            primaryPhone: customerRef.primaryPhone || '',
          }
        : undefined,
    uploadedBy: mapUserRef(doc.uploadedBy) || { id: '', name: 'System User' },
    uploadedAt: (doc.uploadedAt || doc.createdAt).toISOString(),
    reviewedBy: mapUserRef(doc.reviewedBy),
    reviewedAt: doc.reviewedAt ? doc.reviewedAt.toISOString() : undefined,
    rejectionReason: doc.rejectionReason,
    isArchived: Boolean(doc.isArchived),
    archivedAt: doc.archivedAt ? doc.archivedAt.toISOString() : undefined,
    archivedBy: mapUserRef(doc.archivedBy),
  };
}

function mapCustomerDocToDetail(doc: ICustomerDocument): VaultDocumentDetail {
  const summary = mapCustomerDocToSummary(doc);
  return {
    ...summary,
    reviewHistory: buildReviewHistory(
      doc.reviewHistory,
      doc.documentStatus,
      doc.reviewedBy,
      doc.reviewedAt,
      doc.rejectionReason,
    ),
    restoredAt: doc.restoredAt ? doc.restoredAt.toISOString() : undefined,
    restoredBy: mapUserRef(doc.restoredBy),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function mapVehicleDocToSummary(doc: IVehicleDocument): VaultDocumentSummary {
  const vehicleRef = doc.vehicleInventoryId as unknown as PopulatedVehicleRef | undefined;
  const status: VaultDocumentStatus = doc.documentStatus || 'UPLOADED';
  return {
    id: doc._id.toString(),
    documentCode: `VEH-${doc._id.toString().slice(-6).toUpperCase()}`,
    source: 'VEHICLE_RECORD',
    category: 'VEHICLE_RECORD',
    subType: doc.documentType,
    originalFileName: doc.originalFileName,
    mimeType: doc.mimeType,
    fileSize: doc.fileSize,
    checksum: doc.checksum,
    documentStatus: status,
    tags: doc.tags && doc.tags.length > 0 ? doc.tags : [doc.documentType, 'VEHICLE'],
    expiresAt: doc.expiresAt ? doc.expiresAt.toISOString() : undefined,
    linkedVehicle:
      vehicleRef && vehicleRef._id
        ? {
            id: vehicleRef._id.toString(),
            vehicleCode: vehicleRef.vehicleCode || '',
            chassisNumber: vehicleRef.chassisNumber || '',
          }
        : undefined,
    uploadedBy: mapUserRef(doc.uploadedBy) || { id: '', name: 'System User' },
    uploadedAt: (doc.uploadedAt || doc.createdAt).toISOString(),
    reviewedBy: mapUserRef(doc.reviewedBy),
    reviewedAt: doc.reviewedAt ? doc.reviewedAt.toISOString() : undefined,
    rejectionReason: doc.rejectionReason,
    isArchived: Boolean(doc.isArchived),
    archivedAt: doc.archivedAt ? doc.archivedAt.toISOString() : undefined,
    archivedBy: mapUserRef(doc.archivedBy),
  };
}

function mapVehicleDocToDetail(doc: IVehicleDocument): VaultDocumentDetail {
  const summary = mapVehicleDocToSummary(doc);
  const status: VaultDocumentStatus = doc.documentStatus || 'UPLOADED';
  return {
    ...summary,
    reviewHistory: buildReviewHistory(
      doc.reviewHistory,
      status,
      doc.reviewedBy,
      doc.reviewedAt,
      doc.rejectionReason,
    ),
    restoredAt: doc.restoredAt ? doc.restoredAt.toISOString() : undefined,
    restoredBy: mapUserRef(doc.restoredBy),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

type ResolvedDocumentRecord =
  | { source: 'VAULT'; model: IVaultDocument }
  | { source: 'CUSTOMER_KYC'; model: ICustomerDocument }
  | { source: 'VEHICLE_RECORD'; model: IVehicleDocument };

async function populateVaultQuery<T>(q: mongoose.Query<T, IVaultDocument>): Promise<T> {
  return q
    .populate('customerId', 'customerCode fullName primaryPhone')
    .populate('vehicleInventoryId', 'vehicleCode chassisNumber')
    .populate('saleId', 'saleCode invoiceNumber')
    .populate('uploadedBy', 'name')
    .populate('reviewedBy', 'name')
    .populate('archivedBy', 'name')
    .populate('restoredBy', 'name')
    .populate('reviewHistory.reviewedBy', 'name');
}

async function populateCustomerDocQuery<T>(q: mongoose.Query<T, ICustomerDocument>): Promise<T> {
  return q
    .populate('customerId', 'customerCode fullName primaryPhone')
    .populate('uploadedBy', 'name')
    .populate('reviewedBy', 'name')
    .populate('archivedBy', 'name')
    .populate('restoredBy', 'name')
    .populate('reviewHistory.reviewedBy', 'name');
}

async function populateVehicleDocQuery<T>(q: mongoose.Query<T, IVehicleDocument>): Promise<T> {
  return q
    .populate('vehicleInventoryId', 'vehicleCode chassisNumber')
    .populate('uploadedBy', 'name')
    .populate('reviewedBy', 'name')
    .populate('archivedBy', 'name')
    .populate('restoredBy', 'name')
    .populate('reviewHistory.reviewedBy', 'name');
}

function assertSourcePermission(source: VaultDocumentSource, userRole: UserRole): void {
  if (!hasPermission(userRole, 'documents:read')) {
    throw new ForbiddenError('You do not have permission to read vault documents');
  }
  if (source === 'CUSTOMER_KYC' && !hasPermission(userRole, 'customers:read')) {
    throw new ForbiddenError('You do not have permission to access customer KYC documents');
  }
  if (source === 'VEHICLE_RECORD' && !hasPermission(userRole, 'vehicle-documents:read')) {
    throw new ForbiddenError('You do not have permission to access vehicle documents');
  }
}

function assertScopeFilters(summary: VaultDocumentSummary, scope?: DocumentScopeFilters): void {
  if (!scope) return;
  if (scope.customerId) {
    if (!summary.linkedCustomer || summary.linkedCustomer.id !== scope.customerId) {
      throw new ForbiddenError('Document does not belong to the specified customer');
    }
  }
  if (scope.vehicleInventoryId) {
    if (!summary.linkedVehicle || summary.linkedVehicle.id !== scope.vehicleInventoryId) {
      throw new ForbiddenError('Document does not belong to the specified vehicle');
    }
  }
  if (scope.saleId) {
    if (!summary.linkedSale || summary.linkedSale.id !== scope.saleId) {
      throw new ForbiddenError('Document does not belong to the specified sale');
    }
  }
}

export class VaultService {
  private static async resolveDocumentById(
    id: string,
    sourceHint?: VaultDocumentSource,
  ): Promise<ResolvedDocumentRecord> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ValidationError('Invalid document ID format');
    }

    if (!sourceHint || sourceHint === 'VAULT') {
      const vaultDoc = await populateVaultQuery(VaultDocument.findById(id));
      if (vaultDoc) return { source: 'VAULT', model: vaultDoc };
      if (sourceHint === 'VAULT') {
        throw new NotFoundError('Vault document not found');
      }
    }

    if (!sourceHint || sourceHint === 'CUSTOMER_KYC') {
      const custDoc = await populateCustomerDocQuery(CustomerDocument.findById(id));
      if (custDoc) return { source: 'CUSTOMER_KYC', model: custDoc };
      if (sourceHint === 'CUSTOMER_KYC') {
        throw new NotFoundError('Customer KYC document not found');
      }
    }

    if (!sourceHint || sourceHint === 'VEHICLE_RECORD') {
      const vehDoc = await populateVehicleDocQuery(VehicleDocument.findById(id));
      if (vehDoc) return { source: 'VEHICLE_RECORD', model: vehDoc };
    }

    throw new NotFoundError('Document record not found');
  }

  private static toDetail(resolved: ResolvedDocumentRecord): VaultDocumentDetail {
    if (resolved.source === 'VAULT') {
      return resolved.model.toDetail();
    }
    if (resolved.source === 'CUSTOMER_KYC') {
      return mapCustomerDocToDetail(resolved.model);
    }
    return mapVehicleDocToDetail(resolved.model);
  }

  /**
   * Computes live unified summary counts across Vault, Customer KYC, and Vehicle documents.
   */
  public static async getSummaryStats(userRole: UserRole): Promise<VaultSummaryStats> {
    if (!hasPermission(userRole, 'documents:read')) {
      throw new ForbiddenError('You do not have permission to view vault summary');
    }

    const canReadCustomerDocs = hasPermission(userRole, 'customers:read');
    const canReadVehicleDocs = hasPermission(userRole, 'vehicle-documents:read');

    const [vaultDocs, customerDocs, vehicleDocs] = await Promise.all([
      VaultDocument.find({}).select('category documentStatus expiresAt isArchived').lean(),
      canReadCustomerDocs
        ? CustomerDocument.find({}).select('documentStatus expiresAt isArchived').lean()
        : Promise.resolve([]),
      canReadVehicleDocs
        ? VehicleDocument.find({}).select('documentStatus expiresAt isArchived').lean()
        : Promise.resolve([]),
    ]);

    const now = new Date();
    const soonThreshold = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const categoryMap = new Map<VaultDocumentCategory, number>();
    const sourceMap = new Map<VaultDocumentSource, number>([
      ['VAULT', 0],
      ['CUSTOMER_KYC', 0],
      ['VEHICLE_RECORD', 0],
    ]);

    let totalDocuments = 0;
    let pendingReviews = 0;
    let approvedDocuments = 0;
    let rejectedDocuments = 0;
    let expiringDocuments = 0;
    let archivedDocuments = 0;

    const accumulate = (
      source: VaultDocumentSource,
      category: VaultDocumentCategory,
      status: VaultDocumentStatus,
      expiresAt: Date | undefined,
      isArchived: boolean | undefined,
    ): void => {
      if (isArchived) {
        archivedDocuments += 1;
        return;
      }
      totalDocuments += 1;
      sourceMap.set(source, (sourceMap.get(source) || 0) + 1);
      categoryMap.set(category, (categoryMap.get(category) || 0) + 1);

      if (status === 'UPLOADED' || status === 'UNDER_REVIEW') pendingReviews += 1;
      if (status === 'APPROVED') approvedDocuments += 1;
      if (status === 'REJECTED') rejectedDocuments += 1;

      if (status === 'EXPIRED' || (expiresAt && new Date(expiresAt) <= soonThreshold)) {
        expiringDocuments += 1;
      }
    };

    for (const d of vaultDocs) {
      accumulate(
        'VAULT',
        d.category as VaultDocumentCategory,
        d.documentStatus as VaultDocumentStatus,
        d.expiresAt,
        d.isArchived,
      );
    }

    for (const d of customerDocs) {
      accumulate(
        'CUSTOMER_KYC',
        'KYC_RECORD',
        d.documentStatus as VaultDocumentStatus,
        d.expiresAt,
        d.isArchived,
      );
    }

    for (const d of vehicleDocs) {
      accumulate(
        'VEHICLE_RECORD',
        'VEHICLE_RECORD',
        (d.documentStatus as VaultDocumentStatus) || 'UPLOADED',
        d.expiresAt,
        d.isArchived,
      );
    }

    return {
      totalDocuments,
      pendingReviews,
      approvedDocuments,
      rejectedDocuments,
      expiringDocuments,
      archivedDocuments,
      byCategory: Array.from(categoryMap.entries()).map(([category, count]) => ({
        category,
        count,
      })),
      bySource: Array.from(sourceMap.entries()).map(([source, count]) => ({
        source,
        count,
      })),
    };
  }

  /**
   * Unified search, filtering, sorting, and pagination across Vault, Customer KYC, and Vehicle docs.
   */
  public static async listDocuments(
    query: VaultDocumentQuery,
    userRole: UserRole,
  ): Promise<{
    items: VaultDocumentSummary[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    if (!hasPermission(userRole, 'documents:read')) {
      throw new ForbiddenError('You do not have permission to view vault documents');
    }

    const canReadCustomerDocs = hasPermission(userRole, 'customers:read');
    const canReadVehicleDocs = hasPermission(userRole, 'vehicle-documents:read');

    const includeVault = !query.source || query.source === 'VAULT';
    const includeCustomer =
      canReadCustomerDocs &&
      (!query.source || query.source === 'CUSTOMER_KYC') &&
      (!query.category || query.category === 'KYC_RECORD') &&
      !query.vehicleInventoryId &&
      !query.saleId;
    const includeVehicle =
      canReadVehicleDocs &&
      (!query.source || query.source === 'VEHICLE_RECORD') &&
      (!query.category || query.category === 'VEHICLE_RECORD') &&
      !query.customerId &&
      !query.saleId;

    const buildCommonFilter = (): Record<string, unknown> => {
      const filter: Record<string, unknown> = {};
      if (query.archivedFilter === 'ACTIVE') {
        filter.isArchived = { $ne: true };
      } else if (query.archivedFilter === 'ARCHIVED') {
        filter.isArchived = true;
      }

      if (query.fromDate || query.toDate) {
        const range: Record<string, Date> = {};
        if (query.fromDate) range.$gte = new Date(query.fromDate);
        if (query.toDate) {
          const end = new Date(query.toDate);
          end.setHours(23, 59, 59, 999);
          range.$lte = end;
        }
        filter.uploadedAt = range;
      }

      if (query.expiringWithinDays) {
        const cutoff = new Date(Date.now() + query.expiringWithinDays * 24 * 60 * 60 * 1000);
        filter.expiresAt = { $ne: null, $lte: cutoff };
      }

      return filter;
    };

    const common = buildCommonFilter();

    const vaultFilter: Record<string, unknown> = { ...common };
    if (query.category) vaultFilter.category = query.category;
    if (query.status) vaultFilter.documentStatus = query.status;
    if (query.customerId) vaultFilter.customerId = query.customerId;
    if (query.vehicleInventoryId) vaultFilter.vehicleInventoryId = query.vehicleInventoryId;
    if (query.saleId) vaultFilter.saleId = query.saleId;

    const customerFilter: Record<string, unknown> = { ...common };
    if (query.status) customerFilter.documentStatus = query.status;
    if (query.customerId) customerFilter.customerId = query.customerId;

    const vehicleFilter: Record<string, unknown> = { ...common };
    if (query.vehicleInventoryId) vehicleFilter.vehicleInventoryId = query.vehicleInventoryId;
    if (query.status) {
      if (query.status === 'UPLOADED') {
        vehicleFilter.$or = [
          { documentStatus: 'UPLOADED' },
          { documentStatus: { $exists: false } },
        ];
      } else {
        vehicleFilter.documentStatus = query.status;
      }
    }

    const [vaultRows, custRows, vehRows] = await Promise.all([
      includeVault
        ? populateVaultQuery(VaultDocument.find(vaultFilter))
        : Promise.resolve([] as IVaultDocument[]),
      includeCustomer
        ? populateCustomerDocQuery(CustomerDocument.find(customerFilter))
        : Promise.resolve([] as ICustomerDocument[]),
      includeVehicle
        ? populateVehicleDocQuery(VehicleDocument.find(vehicleFilter))
        : Promise.resolve([] as IVehicleDocument[]),
    ]);

    let unified: VaultDocumentSummary[] = [
      ...vaultRows.map((d) => d.toSummary()),
      ...custRows.map((d) => mapCustomerDocToSummary(d)),
      ...vehRows.map((d) => mapVehicleDocToSummary(d)),
    ];

    if (query.search) {
      const regex = new RegExp(escapeRegex(query.search), 'i');
      unified = unified.filter((item) => {
        const haystack = [
          item.documentCode,
          item.originalFileName,
          item.subType,
          item.notes,
          ...item.tags,
          item.linkedCustomer?.fullName,
          item.linkedCustomer?.customerCode,
          item.linkedCustomer?.primaryPhone,
          item.linkedVehicle?.vehicleCode,
          item.linkedVehicle?.chassisNumber,
          item.linkedSale?.saleCode,
          item.linkedSale?.invoiceNumber,
        ]
          .filter(Boolean)
          .join(' ');
        return regex.test(haystack);
      });
    }

    const direction = query.sortOrder === 'asc' ? 1 : -1;
    unified.sort((a, b) => {
      if (query.sortBy === 'originalFileName') {
        return a.originalFileName.localeCompare(b.originalFileName) * direction;
      }
      if (query.sortBy === 'fileSize') {
        return (a.fileSize - b.fileSize) * direction;
      }
      if (query.sortBy === 'expiresAt') {
        const aTime = a.expiresAt ? Date.parse(a.expiresAt) : Number.MAX_SAFE_INTEGER;
        const bTime = b.expiresAt ? Date.parse(b.expiresAt) : Number.MAX_SAFE_INTEGER;
        return (aTime - bTime) * direction;
      }
      return (Date.parse(a.uploadedAt) - Date.parse(b.uploadedAt)) * direction;
    });

    const total = unified.length;
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const offset = (query.page - 1) * query.limit;
    const items = unified.slice(offset, offset + query.limit);

    return {
      items,
      total,
      page: query.page,
      limit: query.limit,
      totalPages,
    };
  }

  /**
   * Uploads a document directly to S3-compatible vault storage with magic-byte verification,
   * SHA-256 duplicate detection, and atomic rollback if DB persistence fails.
   */
  public static async uploadDocument(
    file: Express.Multer.File | undefined,
    body: VaultDocumentUploadBody,
    userId: string,
    reqMeta: RequestMeta,
    userRole?: UserRole,
  ): Promise<VaultDocumentDetail> {
    if (
      userRole &&
      body.category === 'VEHICLE_RECORD' &&
      !hasPermission(userRole, 'vehicle-documents:upload')
    ) {
      throw new ForbiddenError('You do not have permission to upload vehicle documents');
    }

    const maxBytes = config.STORAGE_MAX_FILE_SIZE_MB * 1024 * 1024;
    const validated = validateDocumentUpload(file, maxBytes);

    if (body.customerId) {
      const exists = await Customer.exists({ _id: body.customerId });
      if (!exists) throw new NotFoundError('Linked customer record not found');
    }
    if (body.vehicleInventoryId) {
      const exists = await VehicleInventory.exists({ _id: body.vehicleInventoryId });
      if (!exists) throw new NotFoundError('Linked vehicle inventory record not found');
    }
    if (body.saleId) {
      const exists = await Sale.exists({ _id: body.saleId });
      if (!exists) throw new NotFoundError('Linked sale record not found');
    }

    if (!body.allowDuplicate) {
      const [existingVault, existingCust, existingVeh] = await Promise.all([
        VaultDocument.findOne({
          checksum: validated.checksumSha256,
          isArchived: { $ne: true },
        })
          .select('documentCode originalFileName')
          .lean(),
        CustomerDocument.findOne({
          checksum: validated.checksumSha256,
          isArchived: { $ne: true },
        })
          .select('_id originalFileName')
          .lean(),
        VehicleDocument.findOne({
          checksum: validated.checksumSha256,
          isArchived: { $ne: true },
        })
          .select('_id originalFileName')
          .lean(),
      ]);

      const match = existingVault || existingCust || existingVeh;
      if (match) {
        const label =
          existingVault?.documentCode ||
          (existingCust ? `KYC-${existingCust._id.toString().slice(-6).toUpperCase()}` : '') ||
          (existingVeh ? `VEH-${existingVeh._id.toString().slice(-6).toUpperCase()}` : '');
        throw new ConflictError(
          `Duplicate file detected (matches ${label}: "${match.originalFileName}"). Pass allowDuplicate=true to store another copy.`,
        );
      }
    }

    const storageKey = generateServerStorageKey(
      `vault/${body.category.toLowerCase()}`,
      validated.sanitizedFileName,
    );

    await storageService.uploadFile({
      storageKey,
      buffer: file!.buffer,
      mimeType: validated.mimeType,
      originalFileName: validated.sanitizedFileName,
      isEncrypted: true,
      metadata: {
        category: body.category,
        uploadedBy: userId,
        checksumSha256: validated.checksumSha256,
      },
    });

    let createdDoc: IVaultDocument | undefined;
    try {
      let attempts = 0;
      while (!createdDoc && attempts < 5) {
        attempts += 1;
        const documentCode = generateDocumentCode();
        try {
          createdDoc = await VaultDocument.create({
            documentCode,
            category: body.category,
            subType: body.subType,
            originalFileName: validated.sanitizedFileName,
            storageKey,
            mimeType: validated.mimeType,
            fileSize: validated.fileSize,
            checksum: validated.checksumSha256,
            documentStatus: 'UPLOADED',
            tags: body.tags,
            expiresAt: body.expiresAt ? new Date(body.expiresAt) : undefined,
            customerId: body.customerId,
            vehicleInventoryId: body.vehicleInventoryId,
            saleId: body.saleId,
            uploadedBy: userId,
            uploadedAt: new Date(),
            reviewHistory: [],
            notes: body.notes,
          });
        } catch (err: unknown) {
          const isDupKey =
            typeof err === 'object' &&
            err !== null &&
            'code' in err &&
            (err as { code: number }).code === 11000;
          if (!isDupKey || attempts >= 5) {
            throw err;
          }
        }
      }
    } catch (dbErr) {
      try {
        await storageService.deleteFile(storageKey);
      } catch {
        // Best-effort S3 rollback cleanup
      }
      throw dbErr;
    }

    await AuditService.record({
      action: 'VAULT_DOC_UPLOAD',
      performedByUserId: userId,
      targetEntity: 'VaultDocument',
      targetEntityId: createdDoc!._id.toString(),
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: {
        documentCode: createdDoc!.documentCode,
        category: body.category,
        mimeType: validated.mimeType,
        fileSize: validated.fileSize,
        checksum: validated.checksumSha256,
        customerId: body.customerId,
        vehicleInventoryId: body.vehicleInventoryId,
        saleId: body.saleId,
      },
    });

    const populated = await populateVaultQuery(VaultDocument.findById(createdDoc!._id));
    return populated!.toDetail();
  }

  public static async getDocumentById(
    id: string,
    userRole: UserRole,
    scope?: DocumentScopeFilters,
  ): Promise<VaultDocumentDetail> {
    const resolved = await VaultService.resolveDocumentById(id, scope?.source);
    assertSourcePermission(resolved.source, userRole);
    const detail = VaultService.toDetail(resolved);
    assertScopeFilters(detail, scope);
    return detail;
  }

  public static async getDownloadUrl(
    id: string,
    userId: string,
    userRole: UserRole,
    reqMeta: RequestMeta,
    scope?: DocumentScopeFilters,
  ): Promise<{
    downloadUrl: string;
    expiresInSeconds: number;
    document: VaultDocumentDetail;
  }> {
    const resolved = await VaultService.resolveDocumentById(id, scope?.source);
    assertSourcePermission(resolved.source, userRole);
    const detail = VaultService.toDetail(resolved);
    assertScopeFilters(detail, scope);

    if (detail.isArchived) {
      throw new BadRequestError('Archived documents must be restored before downloading');
    }

    const downloadUrl = await storageService.getPresignedDownloadUrl(
      resolved.model.storageKey,
      config.STORAGE_PRESIGN_EXPIRY_SECONDS,
      detail.originalFileName,
    );

    await AuditService.record({
      action: 'VAULT_DOC_DOWNLOAD',
      performedByUserId: userId,
      targetEntity:
        resolved.source === 'VAULT'
          ? 'VaultDocument'
          : resolved.source === 'CUSTOMER_KYC'
            ? 'CustomerDocument'
            : 'VehicleDocument',
      targetEntityId: detail.id,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: {
        documentCode: detail.documentCode,
        source: resolved.source,
        category: detail.category,
        expiresInSeconds: config.STORAGE_PRESIGN_EXPIRY_SECONDS,
      },
    });

    return {
      downloadUrl,
      expiresInSeconds: config.STORAGE_PRESIGN_EXPIRY_SECONDS,
      document: detail,
    };
  }

  public static async reviewDocument(
    id: string,
    input: VaultDocumentReviewInput,
    userId: string,
    userRole: UserRole,
    reqMeta: RequestMeta,
    sourceHint?: VaultDocumentSource,
  ): Promise<VaultDocumentDetail> {
    const resolved = await VaultService.resolveDocumentById(id, sourceHint);
    assertSourcePermission(resolved.source, userRole);

    if (resolved.model.isArchived) {
      throw new BadRequestError('Cannot review an archived document. Restore it first.');
    }

    const previousStatus =
      (resolved.model as { documentStatus?: VaultDocumentStatus }).documentStatus || 'UPLOADED';
    const now = new Date();
    const reviewerObjectId = new mongoose.Types.ObjectId(userId);

    resolved.model.documentStatus = input.status;
    resolved.model.reviewedBy = reviewerObjectId;
    resolved.model.reviewedAt = now;
    resolved.model.rejectionReason = input.status === 'REJECTED' ? input.remarks : undefined;

    if (!Array.isArray(resolved.model.reviewHistory)) {
      resolved.model.reviewHistory = [];
    }
    resolved.model.reviewHistory.push({
      status: input.status,
      reviewedBy: reviewerObjectId,
      reviewedAt: now,
      remarks: input.remarks,
    });

    await resolved.model.save();

    const updated = await VaultService.resolveDocumentById(id, resolved.source);
    const detail = VaultService.toDetail(updated);

    await AuditService.record({
      action: 'VAULT_DOC_REVIEW',
      performedByUserId: userId,
      targetEntity:
        resolved.source === 'VAULT'
          ? 'VaultDocument'
          : resolved.source === 'CUSTOMER_KYC'
            ? 'CustomerDocument'
            : 'VehicleDocument',
      targetEntityId: detail.id,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: {
        documentCode: detail.documentCode,
        source: resolved.source,
        previousStatus,
        newStatus: input.status,
        remarks: input.remarks,
      },
    });

    return detail;
  }

  public static async archiveDocument(
    id: string,
    userId: string,
    userRole: UserRole,
    reqMeta: RequestMeta,
    reason?: string,
    sourceHint?: VaultDocumentSource,
  ): Promise<VaultDocumentDetail> {
    const resolved = await VaultService.resolveDocumentById(id, sourceHint);
    assertSourcePermission(resolved.source, userRole);

    if (resolved.model.isArchived) {
      throw new BadRequestError('Document is already archived');
    }

    resolved.model.isArchived = true;
    resolved.model.archivedAt = new Date();
    resolved.model.archivedBy = new mongoose.Types.ObjectId(userId);
    await resolved.model.save();

    const updated = await VaultService.resolveDocumentById(id, resolved.source);
    const detail = VaultService.toDetail(updated);

    await AuditService.record({
      action: 'VAULT_DOC_ARCHIVE',
      performedByUserId: userId,
      targetEntity:
        resolved.source === 'VAULT'
          ? 'VaultDocument'
          : resolved.source === 'CUSTOMER_KYC'
            ? 'CustomerDocument'
            : 'VehicleDocument',
      targetEntityId: detail.id,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: {
        documentCode: detail.documentCode,
        source: resolved.source,
        reason,
      },
    });

    return detail;
  }

  public static async restoreDocument(
    id: string,
    userId: string,
    userRole: UserRole,
    reqMeta: RequestMeta,
    sourceHint?: VaultDocumentSource,
  ): Promise<VaultDocumentDetail> {
    const resolved = await VaultService.resolveDocumentById(id, sourceHint);
    assertSourcePermission(resolved.source, userRole);

    if (!resolved.model.isArchived) {
      throw new BadRequestError('Document is not currently archived');
    }

    resolved.model.isArchived = false;
    resolved.model.restoredAt = new Date();
    resolved.model.restoredBy = new mongoose.Types.ObjectId(userId);
    await resolved.model.save();

    const updated = await VaultService.resolveDocumentById(id, resolved.source);
    const detail = VaultService.toDetail(updated);

    await AuditService.record({
      action: 'VAULT_DOC_RESTORE',
      performedByUserId: userId,
      targetEntity:
        resolved.source === 'VAULT'
          ? 'VaultDocument'
          : resolved.source === 'CUSTOMER_KYC'
            ? 'CustomerDocument'
            : 'VehicleDocument',
      targetEntityId: detail.id,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: {
        documentCode: detail.documentCode,
        source: resolved.source,
      },
    });

    return detail;
  }

  public static async deleteDocument(
    id: string,
    userId: string,
    userRole: UserRole,
    reqMeta: RequestMeta,
    sourceHint?: VaultDocumentSource,
  ): Promise<{ deletedId: string; documentCode: string; source: VaultDocumentSource }> {
    const resolved = await VaultService.resolveDocumentById(id, sourceHint);
    assertSourcePermission(resolved.source, userRole);
    const detail = VaultService.toDetail(resolved);

    await storageService.deleteFile(resolved.model.storageKey);

    if (resolved.source === 'VAULT') {
      await VaultDocument.findByIdAndDelete(resolved.model._id);
    } else if (resolved.source === 'CUSTOMER_KYC') {
      await CustomerDocument.findByIdAndDelete(resolved.model._id);
    } else {
      await VehicleDocument.findByIdAndDelete(resolved.model._id);
    }

    await AuditService.record({
      action: 'VAULT_DOC_DELETE',
      performedByUserId: userId,
      targetEntity:
        resolved.source === 'VAULT'
          ? 'VaultDocument'
          : resolved.source === 'CUSTOMER_KYC'
            ? 'CustomerDocument'
            : 'VehicleDocument',
      targetEntityId: detail.id,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: {
        documentCode: detail.documentCode,
        source: resolved.source,
        category: detail.category,
        originalFileName: detail.originalFileName,
        checksum: detail.checksum,
      },
    });

    return {
      deletedId: detail.id,
      documentCode: detail.documentCode,
      source: resolved.source,
    };
  }
}
