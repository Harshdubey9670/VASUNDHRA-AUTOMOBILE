export type AuditAction =
  | 'AUTH_LOGIN'
  | 'AUTH_LOGOUT'
  | 'USER_CREATE'
  | 'USER_UPDATE'
  | 'CUSTOMER_CREATE'
  | 'CUSTOMER_UPDATE'
  | 'CUSTOMER_DOC_UPLOAD'
  | 'VEHICLE_ADD'
  | 'VEHICLE_UPDATE'
  | 'VEHICLE_STATUS_CHANGE'
  | 'SALE_CREATE'
  | 'PAYMENT_RECORD'
  | 'DOCUMENT_ACCESS';

export interface AuditLogEntry {
  id: string;
  action: AuditAction;
  performedByUserId: string;
  targetEntity: string;
  targetEntityId: string;
  ipAddress: string;
  userAgent: string;
  changes?: Record<string, { before: unknown; after: unknown }>;
  metadata?: Record<string, unknown>;
  timestamp: string;
}
