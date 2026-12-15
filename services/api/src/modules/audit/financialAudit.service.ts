import mongoose from 'mongoose';
import type {
  FinancialAuditActor,
  FinancialAuditCustomerRef,
  FinancialAuditDashboardSummary,
  FinancialAuditEntityType,
  FinancialAuditFieldDiff,
  FinancialAuditLogView,
  FinancialAuditSaleRef,
  UserRole,
} from '@autodesk/shared-types';
import type {
  FinancialAuditDashboardQueryInput,
  FinancialAuditExportQueryInput,
  FinancialAuditQueryInput,
} from '@autodesk/validation';
import { FinancialAudit, type IFinancialAudit } from '../../models/financialAudit.model.js';
import { User } from '../../models/user.model.js';
import { Sale } from '../../models/sale.model.js';
import { Customer } from '../../models/customer.model.js';
import { Payment } from '../../models/payment.model.js';
import { Installment } from '../../models/installment.model.js';
import { AuditService, sanitizeAuditMetadata } from '../../services/audit.service.js';
import { NotFoundError, ValidationError } from '../../utils/apiError.js';
import { buildTimestampRange, escapeCsvCell, escapeRegex } from './securityAudit.service.js';

const MAX_EXPORT_ROWS = 2000;

function normalizeAuditValue(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || value === undefined) return value ?? null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object' && '_bsontype' in value) {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeAuditValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = normalizeAuditValue(v, depth + 1);
    }
    return out;
  }
  return value;
}

function buildFieldDiffs(
  previousValues?: Record<string, unknown>,
  newValues?: Record<string, unknown>,
): FinancialAuditFieldDiff[] {
  const prevObj = previousValues || {};
  const nextObj = newValues || {};
  const keys = Array.from(new Set([...Object.keys(prevObj), ...Object.keys(nextObj)])).sort();

  return keys.map((field) => {
    const prevVal = prevObj[field] ?? null;
    const nextVal = nextObj[field] ?? null;
    return {
      field,
      previousValue: prevVal,
      newValue: nextVal,
      changed: JSON.stringify(prevVal) !== JSON.stringify(nextVal),
    };
  });
}

function extractRelevantAmount(
  action: string,
  prev?: Record<string, unknown>,
  next?: Record<string, unknown>,
): number | undefined {
  if (typeof next?.paymentAmount === 'number') return next.paymentAmount;
  if (
    action === 'PAYMENT_REVERSE' &&
    typeof next?.balanceAmount === 'number' &&
    typeof prev?.balanceAmount === 'number'
  ) {
    const delta = next.balanceAmount - prev.balanceAmount;
    return delta > 0 ? delta : undefined;
  }
  if (action === 'INSTALLMENT_WAIVE' && typeof prev?.remainingAmount === 'number') {
    return prev.remainingAmount;
  }
  if (typeof next?.principalAmount === 'number') return next.principalAmount;
  if (typeof next?.totalPayableAmount === 'number') return next.totalPayableAmount;
  if (typeof next?.amount === 'number') return next.amount;
  return undefined;
}

export class FinancialAuditService {
  private static async buildFilter(
    query: Pick<
      FinancialAuditQueryInput,
      | 'action'
      | 'entityType'
      | 'saleId'
      | 'customerId'
      | 'paymentId'
      | 'installmentId'
      | 'installmentPlanId'
      | 'performedBy'
      | 'startDate'
      | 'endDate'
      | 'search'
    >,
  ): Promise<Record<string, unknown>> {
    const andClauses: Record<string, unknown>[] = [];

    if (query.action) andClauses.push({ action: query.action });
    if (query.entityType) andClauses.push({ entityType: query.entityType });
    if (query.saleId) andClauses.push({ saleId: new mongoose.Types.ObjectId(query.saleId) });
    if (query.customerId) {
      andClauses.push({ customerId: new mongoose.Types.ObjectId(query.customerId) });
    }
    if (query.performedBy) {
      andClauses.push({ performedBy: new mongoose.Types.ObjectId(query.performedBy) });
    }

    if (query.paymentId) {
      andClauses.push({
        $or: [
          { entityType: 'PAYMENT', entityId: query.paymentId },
          { 'newValues.paymentId': query.paymentId },
          { 'previousValues.paymentId': query.paymentId },
        ],
      });
    }

    if (query.installmentId) {
      andClauses.push({
        $or: [
          { entityType: 'INSTALLMENT', entityId: query.installmentId },
          { 'newValues.installmentId': query.installmentId },
          { 'previousValues.installmentId': query.installmentId },
        ],
      });
    }

    if (query.installmentPlanId) {
      const planOid = new mongoose.Types.ObjectId(query.installmentPlanId);
      const [childInstallments, childPayments] = await Promise.all([
        Installment.find({ installmentPlanId: planOid }).select('_id').lean(),
        Payment.find({ installmentPlanId: planOid }).select('_id').lean(),
      ]);
      const instIds = childInstallments.map((i) => i._id.toString());
      const payIds = childPayments.map((p) => p._id.toString());

      const planOr: Record<string, unknown>[] = [
        { entityType: 'INSTALLMENT_PLAN', entityId: query.installmentPlanId },
        { 'newValues.installmentPlanId': query.installmentPlanId },
        { 'previousValues.installmentPlanId': query.installmentPlanId },
      ];
      if (instIds.length > 0) {
        planOr.push({ entityType: 'INSTALLMENT', entityId: { $in: instIds } });
      }
      if (payIds.length > 0) {
        planOr.push({ entityType: 'PAYMENT', entityId: { $in: payIds } });
      }
      andClauses.push({ $or: planOr });
    }

    const tsRange = buildTimestampRange(query.startDate, query.endDate);
    if (tsRange) {
      andClauses.push({ timestamp: tsRange });
    }

    if (query.search) {
      const regex = new RegExp(escapeRegex(query.search), 'i');
      const [matchingUsers, matchingSales, matchingCustomers] = await Promise.all([
        User.find({ $or: [{ name: regex }, { email: regex }] })
          .select('_id')
          .lean(),
        Sale.find({ $or: [{ saleCode: regex }, { invoiceNumber: regex }] })
          .select('_id')
          .lean(),
        Customer.find({ $or: [{ fullName: regex }, { customerCode: regex }] })
          .select('_id')
          .lean(),
      ]);

      const searchOr: Record<string, unknown>[] = [
        { action: regex },
        { entityType: regex },
        { entityId: regex },
        { reason: regex },
        { 'newValues.receiptNumber': regex },
        { 'newValues.planCode': regex },
        { 'previousValues.planCode': regex },
      ];

      if (matchingUsers.length > 0) {
        searchOr.push({ performedBy: { $in: matchingUsers.map((u) => u._id) } });
      }
      if (matchingSales.length > 0) {
        searchOr.push({ saleId: { $in: matchingSales.map((s) => s._id) } });
      }
      if (matchingCustomers.length > 0) {
        searchOr.push({ customerId: { $in: matchingCustomers.map((c) => c._id) } });
      }
      if (mongoose.Types.ObjectId.isValid(query.search)) {
        searchOr.push({ _id: new mongoose.Types.ObjectId(query.search) });
      }

      andClauses.push({ $or: searchOr });
    }

    if (andClauses.length === 0) return {};
    if (andClauses.length === 1) return andClauses[0]!;
    return { $and: andClauses };
  }

  private static async hydrateRecords(logs: IFinancialAudit[]): Promise<FinancialAuditLogView[]> {
    if (logs.length === 0) return [];

    const userIds = Array.from(new Set(logs.map((l) => l.performedBy?.toString()).filter(Boolean)));
    const saleIds = Array.from(
      new Set(logs.map((l) => l.saleId?.toString()).filter((id): id is string => Boolean(id))),
    );
    const customerIds = Array.from(
      new Set(logs.map((l) => l.customerId?.toString()).filter((id): id is string => Boolean(id))),
    );
    const paymentIds = Array.from(
      new Set(
        logs
          .filter((l) => l.entityType === 'PAYMENT' && mongoose.Types.ObjectId.isValid(l.entityId))
          .map((l) => l.entityId),
      ),
    );
    const installmentIds = Array.from(
      new Set(
        logs
          .filter(
            (l) => l.entityType === 'INSTALLMENT' && mongoose.Types.ObjectId.isValid(l.entityId),
          )
          .map((l) => l.entityId),
      ),
    );

    const [users, sales, customers, payments, installments] = await Promise.all([
      userIds.length > 0
        ? User.find({ _id: { $in: userIds } })
            .select('name email role')
            .lean()
        : Promise.resolve([]),
      saleIds.length > 0
        ? Sale.find({ _id: { $in: saleIds } })
            .select('saleCode invoiceNumber')
            .lean()
        : Promise.resolve([]),
      customerIds.length > 0
        ? Customer.find({ _id: { $in: customerIds } })
            .select('customerCode fullName')
            .lean()
        : Promise.resolve([]),
      paymentIds.length > 0
        ? Payment.find({ _id: { $in: paymentIds } })
            .select('installmentPlanId')
            .lean()
        : Promise.resolve([]),
      installmentIds.length > 0
        ? Installment.find({ _id: { $in: installmentIds } })
            .select('installmentPlanId')
            .lean()
        : Promise.resolve([]),
    ]);

    const userMap = new Map(users.map((u) => [u._id.toString(), u]));
    const saleMap = new Map(sales.map((s) => [s._id.toString(), s]));
    const customerMap = new Map(customers.map((c) => [c._id.toString(), c]));
    const paymentPlanMap = new Map(
      payments.map((p) => [p._id.toString(), p.installmentPlanId?.toString()]),
    );
    const installmentPlanMap = new Map(
      installments.map((i) => [i._id.toString(), i.installmentPlanId?.toString()]),
    );

    return logs.map((log) => {
      const actorIdStr = log.performedBy?.toString() || 'unknown';
      const u = userMap.get(actorIdStr);
      const performedBy: FinancialAuditActor = u
        ? {
            id: u._id.toString(),
            name: u.name,
            email: u.email,
            role: u.role as UserRole,
            isDeleted: false,
          }
        : {
            id: actorIdStr,
            name: 'Deleted / Missing User',
            isDeleted: true,
          };

      const saleDoc = log.saleId ? saleMap.get(log.saleId.toString()) : undefined;
      const sale: FinancialAuditSaleRef | undefined = log.saleId
        ? saleDoc
          ? {
              id: saleDoc._id.toString(),
              saleCode: saleDoc.saleCode,
              invoiceNumber: saleDoc.invoiceNumber,
            }
          : {
              id: log.saleId.toString(),
              saleCode: 'Unavailable Sale',
            }
        : undefined;

      const custDoc = log.customerId ? customerMap.get(log.customerId.toString()) : undefined;
      const customer: FinancialAuditCustomerRef | undefined = log.customerId
        ? custDoc
          ? {
              id: custDoc._id.toString(),
              customerCode: custDoc.customerCode,
              fullName: custDoc.fullName,
            }
          : {
              id: log.customerId.toString(),
              customerCode: 'N/A',
              fullName: 'Unavailable Customer',
            }
        : undefined;

      const normalizedPrev = log.previousValues
        ? (normalizeAuditValue(log.previousValues) as Record<string, unknown>)
        : undefined;
      const normalizedNext = log.newValues
        ? (normalizeAuditValue(log.newValues) as Record<string, unknown>)
        : undefined;

      const sanitizedPrev = sanitizeAuditMetadata(normalizedPrev);
      const sanitizedNext = sanitizeAuditMetadata(normalizedNext);
      const fieldDiffs = buildFieldDiffs(sanitizedPrev, sanitizedNext);

      const entityType = log.entityType as FinancialAuditEntityType;
      const paymentId = entityType === 'PAYMENT' ? log.entityId : undefined;
      const installmentId = entityType === 'INSTALLMENT' ? log.entityId : undefined;
      const installmentPlanId =
        entityType === 'INSTALLMENT_PLAN'
          ? log.entityId
          : entityType === 'PAYMENT'
            ? paymentPlanMap.get(log.entityId)
            : entityType === 'INSTALLMENT'
              ? installmentPlanMap.get(log.entityId)
              : undefined;

      return {
        id: log._id.toString(),
        action: log.action,
        entityType,
        entityId: log.entityId,
        sale,
        customer,
        paymentId,
        installmentId,
        installmentPlanId,
        relevantAmount: extractRelevantAmount(log.action, sanitizedPrev, sanitizedNext),
        previousValues: sanitizedPrev,
        newValues: sanitizedNext,
        fieldDiffs,
        reason: log.reason,
        performedBy,
        timestamp: log.timestamp.toISOString(),
      };
    });
  }

  public static async listLogs(query: FinancialAuditQueryInput): Promise<{
    items: FinancialAuditLogView[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const filter = await FinancialAuditService.buildFilter(query);
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;
    const sortObj: Record<string, 1 | -1> = { [query.sortBy]: sortDir };
    if (query.sortBy !== 'timestamp') sortObj.timestamp = -1;

    const skip = (query.page - 1) * query.limit;

    const [rows, total] = await Promise.all([
      FinancialAudit.find(filter).sort(sortObj).skip(skip).limit(query.limit).exec(),
      FinancialAudit.countDocuments(filter),
    ]);

    const items = await FinancialAuditService.hydrateRecords(rows);
    const totalPages = Math.max(1, Math.ceil(total / query.limit));

    return {
      items,
      total,
      page: query.page,
      limit: query.limit,
      totalPages,
    };
  }

  public static async getById(id: string): Promise<FinancialAuditLogView> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ValidationError('Invalid financial audit ID format');
    }
    const doc = await FinancialAudit.findById(id).exec();
    if (!doc) {
      throw new NotFoundError('Financial audit record not found');
    }
    const [hydrated] = await FinancialAuditService.hydrateRecords([doc]);
    return hydrated!;
  }

  public static async getDashboard(
    query: FinancialAuditDashboardQueryInput,
  ): Promise<FinancialAuditDashboardSummary> {
    const matchStage: Record<string, unknown> = {};
    const tsRange = buildTimestampRange(query.startDate, query.endDate);
    if (tsRange) matchStage.timestamp = tsRange;

    const [facet] = await FinancialAudit.aggregate<{
      totals: Array<{
        totalEvents: number;
        paymentEvents: number;
        paymentReversals: number;
        installmentWaivers: number;
        planRestructures: number;
        planLifecycleEvents: number;
        adjustments: number;
        auditedCollectedAmount: number;
        auditedReversedAmount: number;
        auditedWaivedAmount: number;
      }>;
      byAction: Array<{ _id: string; count: number }>;
      byUser: Array<{ _id: mongoose.Types.ObjectId; count: number }>;
      byDay: Array<{ _id: string; count: number }>;
    }>([
      ...(Object.keys(matchStage).length > 0 ? [{ $match: matchStage }] : []),
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalEvents: { $sum: 1 },
                paymentEvents: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          { $eq: ['$entityType', 'PAYMENT'] },
                          { $in: ['$action', ['PAYMENT_COLLECT', 'PAYMENT_REVERSE']] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                paymentReversals: {
                  $sum: { $cond: [{ $eq: ['$action', 'PAYMENT_REVERSE'] }, 1, 0] },
                },
                installmentWaivers: {
                  $sum: { $cond: [{ $eq: ['$action', 'INSTALLMENT_WAIVE'] }, 1, 0] },
                },
                planRestructures: {
                  $sum: { $cond: [{ $eq: ['$action', 'FINANCING_PLAN_RESTRUCTURE'] }, 1, 0] },
                },
                planLifecycleEvents: {
                  $sum: {
                    $cond: [
                      {
                        $in: [
                          '$action',
                          [
                            'FINANCING_PLAN_CREATE',
                            'FINANCING_PLAN_ACTIVATE',
                            'FINANCING_PLAN_STATUS_CHANGE',
                          ],
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                adjustments: {
                  $sum: {
                    $cond: [
                      {
                        $or: [
                          { $eq: ['$entityType', 'ADJUSTMENT'] },
                          { $eq: ['$action', 'FINANCIAL_ADJUSTMENT'] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                auditedCollectedAmount: {
                  $sum: {
                    $cond: [
                      { $eq: ['$action', 'PAYMENT_COLLECT'] },
                      {
                        $convert: {
                          input: '$newValues.paymentAmount',
                          to: 'double',
                          onError: 0,
                          onNull: 0,
                        },
                      },
                      0,
                    ],
                  },
                },
                auditedReversedAmount: {
                  $sum: {
                    $cond: [
                      { $eq: ['$action', 'PAYMENT_REVERSE'] },
                      {
                        $max: [
                          0,
                          {
                            $subtract: [
                              {
                                $convert: {
                                  input: '$newValues.balanceAmount',
                                  to: 'double',
                                  onError: 0,
                                  onNull: 0,
                                },
                              },
                              {
                                $convert: {
                                  input: '$previousValues.balanceAmount',
                                  to: 'double',
                                  onError: 0,
                                  onNull: 0,
                                },
                              },
                            ],
                          },
                        ],
                      },
                      0,
                    ],
                  },
                },
                auditedWaivedAmount: {
                  $sum: {
                    $cond: [
                      { $eq: ['$action', 'INSTALLMENT_WAIVE'] },
                      {
                        $convert: {
                          input: '$previousValues.remainingAmount',
                          to: 'double',
                          onError: 0,
                          onNull: 0,
                        },
                      },
                      0,
                    ],
                  },
                },
              },
            },
          ],
          byAction: [
            { $group: { _id: '$action', count: { $sum: 1 } } },
            { $sort: { count: -1, _id: 1 } },
          ],
          byUser: [
            { $group: { _id: '$performedBy', count: { $sum: 1 } } },
            { $sort: { count: -1 } },
          ],
          byDay: [
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: '%Y-%m-%d',
                    date: '$timestamp',
                    timezone: 'Asia/Kolkata',
                  },
                },
                count: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
            { $limit: 31 },
          ],
        },
      },
    ]);

    const aggUserIds = (facet?.byUser || []).map((u) => u._id).filter(Boolean);
    const userDocs =
      aggUserIds.length > 0
        ? await User.find({ _id: { $in: aggUserIds } })
            .select('name')
            .lean()
        : [];
    const userNameMap = new Map(userDocs.map((u) => [u._id.toString(), u.name]));

    const recentRows = await FinancialAudit.find(matchStage)
      .sort({ timestamp: -1 })
      .limit(10)
      .exec();
    const recentChanges = await FinancialAuditService.hydrateRecords(recentRows);

    const t = facet?.totals?.[0];

    return {
      totalEvents: t?.totalEvents ?? 0,
      paymentEvents: t?.paymentEvents ?? 0,
      paymentReversals: t?.paymentReversals ?? 0,
      installmentWaivers: t?.installmentWaivers ?? 0,
      planRestructures: t?.planRestructures ?? 0,
      planLifecycleEvents: t?.planLifecycleEvents ?? 0,
      adjustments: t?.adjustments ?? 0,
      auditedCollectedAmount: Math.round((t?.auditedCollectedAmount ?? 0) * 100) / 100,
      auditedReversedAmount: Math.round((t?.auditedReversedAmount ?? 0) * 100) / 100,
      auditedWaivedAmount: Math.round((t?.auditedWaivedAmount ?? 0) * 100) / 100,
      eventsByAction: (facet?.byAction || []).map((item) => ({
        action: item._id,
        count: item.count,
      })),
      eventsByUser: (facet?.byUser || []).map((item) => {
        const uid = item._id ? item._id.toString() : 'unknown';
        return {
          userId: uid,
          name: userNameMap.get(uid) || 'Deleted / Missing User',
          count: item.count,
        };
      }),
      eventsByDay: (facet?.byDay || []).map((item) => ({
        date: item._id,
        count: item.count,
      })),
      recentChanges,
    };
  }

  public static async exportCsv(
    query: FinancialAuditExportQueryInput,
    actorUserId: string,
    reqMeta: { ipAddress?: string; userAgent?: string },
  ): Promise<{ csv: string; filename: string; rowCount: number }> {
    const filter = await FinancialAuditService.buildFilter(query);
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;
    const sortObj: Record<string, 1 | -1> = { [query.sortBy]: sortDir };
    if (query.sortBy !== 'timestamp') sortObj.timestamp = -1;

    const rowLimit = Math.min(query.limit || 1000, MAX_EXPORT_ROWS);
    const rows = await FinancialAudit.find(filter).sort(sortObj).limit(rowLimit).exec();
    const hydrated = await FinancialAuditService.hydrateRecords(rows);

    const headers = [
      'Audit ID',
      'Timestamp (IST)',
      'Action',
      'Entity Type',
      'Entity ID',
      'Sale Code',
      'Customer',
      'Relevant Amount (INR)',
      'Performed By',
      'Reason',
      'Previous Values',
      'New Values',
    ];

    const lines: string[] = [headers.map((h) => escapeCsvCell(h)).join(',')];

    for (const item of hydrated) {
      const istTime = new Date(item.timestamp).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour12: false,
      });

      lines.push(
        [
          escapeCsvCell(item.id),
          escapeCsvCell(istTime),
          escapeCsvCell(item.action),
          escapeCsvCell(item.entityType),
          escapeCsvCell(item.entityId),
          escapeCsvCell(item.sale?.saleCode || ''),
          escapeCsvCell(
            item.customer ? `${item.customer.fullName} (${item.customer.customerCode})` : '',
          ),
          escapeCsvCell(item.relevantAmount !== undefined ? String(item.relevantAmount) : ''),
          escapeCsvCell(
            item.performedBy.email
              ? `${item.performedBy.name} (${item.performedBy.email})`
              : item.performedBy.name,
          ),
          escapeCsvCell(item.reason || ''),
          escapeCsvCell(item.previousValues ? JSON.stringify(item.previousValues) : ''),
          escapeCsvCell(item.newValues ? JSON.stringify(item.newValues) : ''),
        ].join(','),
      );
    }

    const csv = lines.join('\r\n');
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
    const filename = `autodesk-financial-audit-${stamp}.csv`;

    // Record export action inside Security AuditLog (separate collection, zero recursion)
    await AuditService.record({
      action: 'FINANCIAL_AUDIT_EXPORT',
      status: 'SUCCESS',
      performedByUserId: actorUserId,
      targetEntity: 'FinancialAudit',
      targetEntityId: filename,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: {
        exportedRows: hydrated.length,
        actionFilter: query.action,
        entityTypeFilter: query.entityType,
        startDate: query.startDate,
        endDate: query.endDate,
      },
    });

    return { csv, filename, rowCount: hydrated.length };
  }
}
