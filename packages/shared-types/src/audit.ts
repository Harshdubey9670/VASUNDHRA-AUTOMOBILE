export type AuditAction =
  | 'AUTH_LOGIN_SUCCESS'
  | 'AUTH_LOGIN_FAILURE'
  | 'AUTH_LOGOUT'
  | 'AUTH_PASSWORD_CHANGE'
  | 'AUTH_PASSWORD_RESET_REQUEST'
  | 'AUTH_PASSWORD_RESET_SUCCESS'
  | 'AUTH_SESSION_REVOKED'
  | 'AUTH_REFRESH_TOKEN_REUSE'
  | 'USER_CREATE'
  | 'USER_UPDATE'
  | 'USER_STATUS_CHANGE'
  | 'USER_ROLE_CHANGE'
  | 'OWNER_BOOTSTRAP'
  | 'CUSTOMER_CREATE'
  | 'CUSTOMER_UPDATE'
  | 'CUSTOMER_ARCHIVE'
  | 'CUSTOMER_KYC_STATUS_CHANGE'
  | 'CUSTOMER_DOC_UPLOAD'
  | 'CUSTOMER_DOC_DOWNLOAD'
  | 'CUSTOMER_DOC_STATUS_CHANGE'
  | 'CUSTOMER_DOC_DELETE'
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
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}
