import mongoose from 'mongoose';
import type {
  AuditAction,
  AuditResultStatus,
  SecurityAuditActor,
  SecurityAuditLogView,
  SecurityAuditSummary,
  UserRole,
} from '@autodesk/shared-types';
import type {
  SecurityAuditExportQueryInput,
  SecurityAuditQueryInput,
  SecurityAuditSummaryQueryInput,
} from '@autodesk/validation';
import { AuditLog, type IAuditLog } from '../../models/auditLog.model.js';
import { User } from '../../models/user.model.js';
import { NotFoundError, ValidationError } from '../../utils/apiError.js';
import { AuditService, sanitizeAuditMetadata } from '../../services/audit.service.js';

const FAILURE_ACTIONS: AuditAction[] = ['AUTH_LOGIN_FAILURE', 'AUTH_REFRESH_TOKEN_REUSE'];

const SENSITIVE_ACTIONS: AuditAction[] = [
  'AUTH_LOGIN_FAILURE',
  'AUTH_REFRESH_TOKEN_REUSE',
  'AUTH_SESSION_REVOKED',
  'AUTH_PASSWORD_CHANGE',
  'AUTH_PASSWORD_RESET_REQUEST',
  'AUTH_PASSWORD_RESET_SUCCESS',
  'USER_CREATE',
  'USER_STATUS_CHANGE',
  'USER_ROLE_CHANGE',
  'OWNER_BOOTSTRAP',
  'VAULT_DOC_DELETE',
  'CUSTOMER_DOC_DELETE',
  'VEHICLE_DOC_DELETE',
  'AUDIT_LOG_EXPORT',
];

const SECURITY_ALERT_ACTIONS: AuditAction[] = [
  'AUTH_LOGIN_FAILURE',
  'AUTH_REFRESH_TOKEN_REUSE',
  'AUTH_SESSION_REVOKED',
  'AUTH_PASSWORD_RESET_SUCCESS',
  'USER_STATUS_CHANGE',
  'USER_ROLE_CHANGE',
];

const USER_MGMT_ACTIONS: AuditAction[] = [
  'USER_CREATE',
  'USER_UPDATE',
  'USER_STATUS_CHANGE',
  'USER_ROLE_CHANGE',
  'OWNER_BOOTSTRAP',
];

const CUSTOMER_DOC_ACTIONS: AuditAction[] = [
  'CUSTOMER_KYC_STATUS_CHANGE',
  'CUSTOMER_DOC_UPLOAD',
  'CUSTOMER_DOC_DOWNLOAD',
  'CUSTOMER_DOC_STATUS_CHANGE',
  'CUSTOMER_DOC_DELETE',
];

const VEHICLE_DOC_ACTIONS: AuditAction[] = [
  'VEHICLE_DOC_UPLOAD',
  'VEHICLE_DOC_DOWNLOAD',
  'VEHICLE_DOC_DELETE',
];

const MAX_EXPORT_ROWS = 2000;

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildTimestampRange(
  startDate?: string,
  endDate?: string,
): Record<string, Date> | null {
  if (!startDate && !endDate) return null;
  const range: Record<string, Date> = {};
  if (startDate) {
    range.$gte = /^\d{4}-\d{2}-\d{2}$/.test(startDate)
      ? new Date(`${startDate}T00:00:00.000+05:30`)
      : new Date(startDate);
  }
  if (endDate) {
    range.$lte = /^\d{4}-\d{2}-\d{2}$/.test(endDate)
      ? new Date(`${endDate}T23:59:59.999+05:30`)
      : new Date(endDate);
  }
  return range;
}

function deriveResultStatus(
  log: Pick<IAuditLog, 'action' | 'status' | 'metadata'>,
): AuditResultStatus {
  if (log.status === 'FAILURE') return 'FAILURE';
  if (FAILURE_ACTIONS.includes(log.action)) return 'FAILURE';
  if (log.metadata && log.metadata.success === false) return 'FAILURE';
  return 'SUCCESS';
}

export function escapeCsvCell(rawValue: unknown): string {
  if (rawValue === null || rawValue === undefined) return '""';
  let str = typeof rawValue === 'string' ? rawValue : String(rawValue);
  // Normalize CRLF/newlines cleanly
  str = str.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // Neutralize CSV formula injection (Excel / LibreOffice Calc / Sheets)
  if (/^[ \t\r\n]*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  // Escape double quotes per RFC 4180
  return `"${str.replace(/"/g, '""')}"`;
}

export class SecurityAuditService {
  private static async buildFilter(
    query: Pick<
      SecurityAuditQueryInput,
      | 'action'
      | 'performedByUserId'
      | 'targetEntity'
      | 'targetEntityId'
      | 'startDate'
      | 'endDate'
      | 'status'
      | 'search'
    >,
  ): Promise<Record<string, unknown>> {
    const andClauses: Record<string, unknown>[] = [];

    if (query.action) {
      andClauses.push({ action: query.action });
    }
    if (query.performedByUserId) {
      andClauses.push({ performedByUserId: query.performedByUserId });
    }
    if (query.targetEntity) {
      andClauses.push({ targetEntity: query.targetEntity });
    }
    if (query.targetEntityId) {
      andClauses.push({ targetEntityId: query.targetEntityId });
    }

    const tsRange = buildTimestampRange(query.startDate, query.endDate);
    if (tsRange) {
      andClauses.push({ timestamp: tsRange });
    }

    if (query.status === 'FAILURE') {
      andClauses.push({
        $or: [
          { status: 'FAILURE' },
          { action: { $in: FAILURE_ACTIONS } },
          { 'metadata.success': false },
        ],
      });
    } else if (query.status === 'SUCCESS') {
      andClauses.push({
        status: { $ne: 'FAILURE' },
        action: { $nin: FAILURE_ACTIONS },
        'metadata.success': { $ne: false },
      });
    }

    if (query.search) {
      const regex = new RegExp(escapeRegex(query.search), 'i');
      const matchingUsers = await User.find({
        $or: [{ name: regex }, { email: regex }],
      })
        .select('_id')
        .lean();
      const matchingUserIds = matchingUsers.map((u) => u._id.toString());

      const searchOr: Record<string, unknown>[] = [
        { action: regex },
        { targetEntity: regex },
        { targetEntityId: regex },
        { performedByUserId: regex },
        { ipAddress: regex },
        { 'metadata.documentCode': regex },
        { 'metadata.reason': regex },
        { 'metadata.remarks': regex },
        { 'metadata.category': regex },
        { 'metadata.originalFileName': regex },
        { 'metadata.customerCode': regex },
        { 'metadata.saleCode': regex },
        { 'metadata.receiptNumber': regex },
      ];

      if (matchingUserIds.length > 0) {
        searchOr.push({ performedByUserId: { $in: matchingUserIds } });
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

  private static async hydrateLogs(logs: IAuditLog[]): Promise<SecurityAuditLogView[]> {
    const objectIds = Array.from(
      new Set(
        logs.map((l) => l.performedByUserId).filter((id) => mongoose.Types.ObjectId.isValid(id)),
      ),
    );

    const userMap = new Map<
      string,
      { id: string; name: string; email?: string; role?: UserRole }
    >();

    if (objectIds.length > 0) {
      const users = await User.find({ _id: { $in: objectIds } })
        .select('name email role')
        .lean();
      for (const u of users) {
        userMap.set(u._id.toString(), {
          id: u._id.toString(),
          name: u.name,
          email: u.email,
          role: u.role as UserRole,
        });
      }
    }

    return logs.map((log) => {
      const actorId = log.performedByUserId || 'unknown';
      let actor: SecurityAuditActor;

      const matched = userMap.get(actorId);
      if (matched) {
        actor = { ...matched, isDeleted: false };
      } else if (actorId === 'anonymous') {
        actor = { id: 'anonymous', name: 'Anonymous / Unauthenticated', isDeleted: false };
      } else if (actorId === 'system-bootstrap' || actorId === 'system') {
        actor = { id: actorId, name: 'System Bootstrap', isDeleted: false };
      } else if (mongoose.Types.ObjectId.isValid(actorId)) {
        actor = { id: actorId, name: 'Deleted / Missing User', isDeleted: true };
      } else {
        actor = { id: actorId, name: actorId, isDeleted: false };
      }

      const sanitizedMeta = sanitizeAuditMetadata(log.metadata);

      return {
        id: log._id.toString(),
        action: log.action,
        resultStatus: deriveResultStatus(log),
        actor,
        targetEntity: log.targetEntity,
        targetEntityId: log.targetEntityId,
        ipAddress: log.ipAddress,
        userAgent: log.userAgent,
        metadata: sanitizedMeta,
        timestamp: log.timestamp.toISOString(),
      };
    });
  }

  public static async listLogs(query: SecurityAuditQueryInput): Promise<{
    items: SecurityAuditLogView[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const filter = await SecurityAuditService.buildFilter(query);
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;
    const sortObj: Record<string, 1 | -1> = { [query.sortBy]: sortDir };
    if (query.sortBy !== 'timestamp') {
      sortObj.timestamp = -1;
    }

    const skip = (query.page - 1) * query.limit;

    const [rows, total] = await Promise.all([
      AuditLog.find(filter).sort(sortObj).skip(skip).limit(query.limit).exec(),
      AuditLog.countDocuments(filter),
    ]);

    const items = await SecurityAuditService.hydrateLogs(rows);
    const totalPages = Math.max(1, Math.ceil(total / query.limit));

    return {
      items,
      total,
      page: query.page,
      limit: query.limit,
      totalPages,
    };
  }

  public static async getById(id: string): Promise<SecurityAuditLogView> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ValidationError('Invalid audit log ID format');
    }
    const log = await AuditLog.findById(id).exec();
    if (!log) {
      throw new NotFoundError('Security audit record not found');
    }
    const [hydrated] = await SecurityAuditService.hydrateLogs([log]);
    return hydrated!;
  }

  public static async getSummary(
    query: SecurityAuditSummaryQueryInput,
  ): Promise<SecurityAuditSummary> {
    const matchStage: Record<string, unknown> = {};
    const tsRange = buildTimestampRange(query.startDate, query.endDate);
    if (tsRange) {
      matchStage.timestamp = tsRange;
    }

    const [facetResult] = await AuditLog.aggregate<{
      totals: Array<{
        totalEvents: number;
        failedLogins: number;
        successfulLogins: number;
        tokenReuseAlerts: number;
        securityAlerts: number;
        userManagementEvents: number;
        customerKycDocEvents: number;
        vehicleDocEvents: number;
        vaultUploads: number;
        vaultDownloads: number;
        vaultReviews: number;
        vaultArchivesRestores: number;
        vaultDeletions: number;
      }>;
    }>([
      ...(Object.keys(matchStage).length > 0 ? [{ $match: matchStage }] : []),
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalEvents: { $sum: 1 },
                failedLogins: {
                  $sum: { $cond: [{ $eq: ['$action', 'AUTH_LOGIN_FAILURE'] }, 1, 0] },
                },
                successfulLogins: {
                  $sum: { $cond: [{ $eq: ['$action', 'AUTH_LOGIN_SUCCESS'] }, 1, 0] },
                },
                tokenReuseAlerts: {
                  $sum: { $cond: [{ $eq: ['$action', 'AUTH_REFRESH_TOKEN_REUSE'] }, 1, 0] },
                },
                securityAlerts: {
                  $sum: { $cond: [{ $in: ['$action', SECURITY_ALERT_ACTIONS] }, 1, 0] },
                },
                userManagementEvents: {
                  $sum: { $cond: [{ $in: ['$action', USER_MGMT_ACTIONS] }, 1, 0] },
                },
                customerKycDocEvents: {
                  $sum: { $cond: [{ $in: ['$action', CUSTOMER_DOC_ACTIONS] }, 1, 0] },
                },
                vehicleDocEvents: {
                  $sum: { $cond: [{ $in: ['$action', VEHICLE_DOC_ACTIONS] }, 1, 0] },
                },
                vaultUploads: {
                  $sum: { $cond: [{ $eq: ['$action', 'VAULT_DOC_UPLOAD'] }, 1, 0] },
                },
                vaultDownloads: {
                  $sum: { $cond: [{ $eq: ['$action', 'VAULT_DOC_DOWNLOAD'] }, 1, 0] },
                },
                vaultReviews: {
                  $sum: { $cond: [{ $eq: ['$action', 'VAULT_DOC_REVIEW'] }, 1, 0] },
                },
                vaultArchivesRestores: {
                  $sum: {
                    $cond: [{ $in: ['$action', ['VAULT_DOC_ARCHIVE', 'VAULT_DOC_RESTORE']] }, 1, 0],
                  },
                },
                vaultDeletions: {
                  $sum: { $cond: [{ $eq: ['$action', 'VAULT_DOC_DELETE'] }, 1, 0] },
                },
              },
            },
          ],
        },
      },
    ]);

    const agg = facetResult?.totals?.[0];

    const recentMatch: Record<string, unknown> = {
      ...matchStage,
      action: { $in: SENSITIVE_ACTIONS },
    };
    const recentRows = await AuditLog.find(recentMatch).sort({ timestamp: -1 }).limit(10).exec();
    const recentSensitiveActions = await SecurityAuditService.hydrateLogs(recentRows);

    return {
      totalEvents: agg?.totalEvents ?? 0,
      failedLogins: agg?.failedLogins ?? 0,
      successfulLogins: agg?.successfulLogins ?? 0,
      tokenReuseAlerts: agg?.tokenReuseAlerts ?? 0,
      securityAlerts: agg?.securityAlerts ?? 0,
      userManagementEvents: agg?.userManagementEvents ?? 0,
      customerKycDocEvents: agg?.customerKycDocEvents ?? 0,
      vehicleDocEvents: agg?.vehicleDocEvents ?? 0,
      vaultDocEvents: {
        uploads: agg?.vaultUploads ?? 0,
        downloads: agg?.vaultDownloads ?? 0,
        reviews: agg?.vaultReviews ?? 0,
        archivesRestores: agg?.vaultArchivesRestores ?? 0,
        deletions: agg?.vaultDeletions ?? 0,
      },
      recentSensitiveActions,
    };
  }

  public static async exportCsv(
    query: SecurityAuditExportQueryInput,
    actorUserId: string,
    reqMeta: { ipAddress?: string; userAgent?: string },
  ): Promise<{ csv: string; filename: string; rowCount: number }> {
    const filter = await SecurityAuditService.buildFilter(query);
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;
    const sortObj: Record<string, 1 | -1> = { [query.sortBy]: sortDir };
    if (query.sortBy !== 'timestamp') {
      sortObj.timestamp = -1;
    }

    const rowLimit = Math.min(query.limit || 1000, MAX_EXPORT_ROWS);
    const rows = await AuditLog.find(filter).sort(sortObj).limit(rowLimit).exec();
    const hydrated = await SecurityAuditService.hydrateLogs(rows);

    const headers = [
      'Audit ID',
      'Timestamp (IST)',
      'Action',
      'Result',
      'Actor Name',
      'Actor Email',
      'Actor Role',
      'Actor ID',
      'Target Entity',
      'Target Entity ID',
      'IP Address',
      'Sanitized Metadata',
    ];

    const lines: string[] = [headers.map((h) => escapeCsvCell(h)).join(',')];

    for (const item of hydrated) {
      const istTimestamp = new Date(item.timestamp).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour12: false,
      });
      const serializedMeta = item.metadata ? JSON.stringify(item.metadata) : '';

      lines.push(
        [
          escapeCsvCell(item.id),
          escapeCsvCell(istTimestamp),
          escapeCsvCell(item.action),
          escapeCsvCell(item.resultStatus),
          escapeCsvCell(item.actor.name),
          escapeCsvCell(item.actor.email || ''),
          escapeCsvCell(item.actor.role || ''),
          escapeCsvCell(item.actor.id),
          escapeCsvCell(item.targetEntity),
          escapeCsvCell(item.targetEntityId),
          escapeCsvCell(item.ipAddress || ''),
          escapeCsvCell(serializedMeta),
        ].join(','),
      );
    }

    const csv = lines.join('\r\n');
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
    const filename = `autodesk-security-audit-${stamp}.csv`;

    // Record audit export event once after building export (non-recursive)
    await AuditService.record({
      action: 'AUDIT_LOG_EXPORT',
      status: 'SUCCESS',
      performedByUserId: actorUserId,
      targetEntity: 'AuditLog',
      targetEntityId: filename,
      ipAddress: reqMeta.ipAddress,
      userAgent: reqMeta.userAgent,
      metadata: {
        exportedRows: hydrated.length,
        actionFilter: query.action,
        statusFilter: query.status,
        startDate: query.startDate,
        endDate: query.endDate,
      },
    });

    return { csv, filename, rowCount: hydrated.length };
  }
}
