import type { UserRole } from './user.js';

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
  | 'SUPPLIER_CREATE'
  | 'SUPPLIER_UPDATE'
  | 'SUPPLIER_STATUS_CHANGE'
  | 'VEHICLE_MODEL_CREATE'
  | 'VEHICLE_MODEL_UPDATE'
  | 'VEHICLE_MODEL_STATUS_CHANGE'
  | 'VEHICLE_MODEL_DELETE'
  | 'PURCHASE_CREATE'
  | 'PURCHASE_RECEIVE'
  | 'PURCHASE_STATUS_CHANGE'
  | 'VEHICLE_INVENTORY_CREATE'
  | 'VEHICLE_INVENTORY_UPDATE'
  | 'VEHICLE_STATUS_CHANGE'
  | 'VEHICLE_DOC_UPLOAD'
  | 'VEHICLE_DOC_DOWNLOAD'
  | 'VEHICLE_DOC_DELETE'
  | 'VEHICLE_ADD'
  | 'VEHICLE_UPDATE'
  | 'SALE_CREATE'
  | 'SALE_UPDATE'
  | 'SALE_RESERVE'
  | 'SALE_CONFIRM'
  | 'SALE_CANCEL'
  | 'SALE_INVOICE_DOWNLOAD'
  | 'TAX_RULE_CREATE'
  | 'TAX_RULE_UPDATE'
  | 'TAX_RULE_DELETE'
  | 'RESERVATION_EXPIRED_RELEASE'
  | 'PAYMENT_RECORD'
  | 'FINANCING_PLAN_CREATE'
  | 'FINANCING_PLAN_ACTIVATE'
  | 'FINANCING_PLAN_RESTRUCTURE'
  | 'FINANCING_PLAN_STATUS_CHANGE'
  | 'INSTALLMENT_CREATE'
  | 'INSTALLMENT_WAIVE'
  | 'PAYMENT_COLLECT'
  | 'PAYMENT_REVERSE'
  | 'PAYMENT_RECEIPT_DOWNLOAD'
  | 'FINANCIAL_ADJUSTMENT'
  | 'VAULT_DOC_UPLOAD'
  | 'VAULT_DOC_DOWNLOAD'
  | 'VAULT_DOC_REVIEW'
  | 'VAULT_DOC_ARCHIVE'
  | 'VAULT_DOC_RESTORE'
  | 'VAULT_DOC_DELETE'
  | 'AUDIT_LOG_EXPORT'
  | 'FINANCIAL_AUDIT_EXPORT'
  | 'REPORT_EXPORT'
  | 'DOCUMENT_ACCESS';

export type AuditResultStatus = 'SUCCESS' | 'FAILURE';

export interface AuditLogEntry {
  id: string;
  action: AuditAction;
  status?: AuditResultStatus;
  performedByUserId: string;
  targetEntity: string;
  targetEntityId: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface SecurityAuditActor {
  id: string;
  name: string;
  email?: string;
  role?: UserRole;
  isDeleted?: boolean;
}

export interface SecurityAuditLogView {
  id: string;
  action: AuditAction;
  resultStatus: AuditResultStatus;
  actor: SecurityAuditActor;
  targetEntity: string;
  targetEntityId: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface SecurityAuditSummary {
  totalEvents: number;
  failedLogins: number;
  successfulLogins: number;
  tokenReuseAlerts: number;
  securityAlerts: number;
  userManagementEvents: number;
  customerKycDocEvents: number;
  vehicleDocEvents: number;
  vaultDocEvents: {
    uploads: number;
    downloads: number;
    reviews: number;
    archivesRestores: number;
    deletions: number;
  };
  recentSensitiveActions: SecurityAuditLogView[];
}

export type FinancialAuditEntityType =
  'PAYMENT' | 'INSTALLMENT_PLAN' | 'INSTALLMENT' | 'SALE' | 'ADJUSTMENT';

export interface FinancialAuditActor {
  id: string;
  name: string;
  email?: string;
  role?: UserRole;
  isDeleted?: boolean;
}

export interface FinancialAuditSaleRef {
  id: string;
  saleCode: string;
  invoiceNumber?: string;
}

export interface FinancialAuditCustomerRef {
  id: string;
  customerCode: string;
  fullName: string;
}

export interface FinancialAuditFieldDiff {
  field: string;
  previousValue: unknown;
  newValue: unknown;
  changed: boolean;
}

export interface FinancialAuditLogView {
  id: string;
  action: string;
  entityType: FinancialAuditEntityType;
  entityId: string;
  sale?: FinancialAuditSaleRef;
  customer?: FinancialAuditCustomerRef;
  paymentId?: string;
  installmentId?: string;
  installmentPlanId?: string;
  relevantAmount?: number;
  previousValues?: Record<string, unknown>;
  newValues?: Record<string, unknown>;
  fieldDiffs: FinancialAuditFieldDiff[];
  reason?: string;
  performedBy: FinancialAuditActor;
  timestamp: string;
}

export interface FinancialAuditDashboardSummary {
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
  eventsByAction: Array<{ action: string; count: number }>;
  eventsByUser: Array<{ userId: string; name: string; count: number }>;
  eventsByDay: Array<{ date: string; count: number }>;
  recentChanges: FinancialAuditLogView[];
}
