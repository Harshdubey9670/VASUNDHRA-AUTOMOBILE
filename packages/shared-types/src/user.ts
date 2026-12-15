export type UserRole = 'ADMIN' | 'MANAGER' | 'STAFF';

export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'LOCKED';

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
  branch: string;
  lastLoginAt?: string;
  passwordChangedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SessionSummary {
  id: string;
  userId: string;
  tokenFamilyId: string;
  userAgent?: string;
  ipAddress?: string;
  createdAt: string;
  expiresAt: string;
  isCurrent?: boolean;
}

export interface AuthSession {
  user: UserSummary;
  csrfToken: string;
  accessTokenExpiresAt: string;
}

export type Permission =
  | 'users:read'
  | 'users:create'
  | 'users:manage'
  | 'sessions:manage'
  | 'audit:read'
  | 'suppliers:read'
  | 'suppliers:create'
  | 'suppliers:update'
  | 'suppliers:deactivate'
  | 'vehicle-models:read'
  | 'vehicle-models:create'
  | 'vehicle-models:update'
  | 'vehicle-models:deactivate'
  | 'purchases:read'
  | 'purchases:create'
  | 'purchases:receive'
  | 'inventory:read'
  | 'inventory:write'
  | 'inventory:status:update'
  | 'vehicle-documents:read'
  | 'vehicle-documents:upload'
  | 'vehicle-documents:delete'
  | 'customers:read'
  | 'customers:write'
  | 'customers:archive'
  | 'customers:kyc:review'
  | 'sales:read'
  | 'sales:write'
  | 'sales:create'
  | 'sales:reserve'
  | 'sales:confirm'
  | 'sales:cancel'
  | 'sales:reports'
  | 'sales:discount:override'
  | 'tax-rules:read'
  | 'tax-rules:manage'
  | 'invoices:download'
  | 'financing:read'
  | 'financing:create'
  | 'financing:activate'
  | 'financing:restructure'
  | 'installments:read'
  | 'installments:waive'
  | 'payments:read'
  | 'payments:collect'
  | 'payments:reverse'
  | 'payments:receipt:download'
  | 'finance:reports'
  | 'finance:adjust'
  | 'finance:audit:read'
  | 'documents:read'
  | 'documents:upload'
  | 'documents:review'
  | 'documents:archive'
  | 'documents:delete';

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  ADMIN: [
    'users:read',
    'users:create',
    'users:manage',
    'sessions:manage',
    'audit:read',
    'suppliers:read',
    'suppliers:create',
    'suppliers:update',
    'suppliers:deactivate',
    'vehicle-models:read',
    'vehicle-models:create',
    'vehicle-models:update',
    'vehicle-models:deactivate',
    'purchases:read',
    'purchases:create',
    'purchases:receive',
    'inventory:read',
    'inventory:write',
    'inventory:status:update',
    'vehicle-documents:read',
    'vehicle-documents:upload',
    'vehicle-documents:delete',
    'customers:read',
    'customers:write',
    'customers:archive',
    'customers:kyc:review',
    'sales:read',
    'sales:write',
    'sales:create',
    'sales:reserve',
    'sales:confirm',
    'sales:cancel',
    'sales:reports',
    'sales:discount:override',
    'tax-rules:read',
    'tax-rules:manage',
    'invoices:download',
    'financing:read',
    'financing:create',
    'financing:activate',
    'financing:restructure',
    'installments:read',
    'installments:waive',
    'payments:read',
    'payments:collect',
    'payments:reverse',
    'payments:receipt:download',
    'finance:reports',
    'finance:adjust',
    'finance:audit:read',
    'documents:read',
    'documents:upload',
    'documents:review',
    'documents:archive',
    'documents:delete',
  ],
  MANAGER: [
    'suppliers:read',
    'suppliers:create',
    'suppliers:update',
    'vehicle-models:read',
    'vehicle-models:create',
    'vehicle-models:update',
    'purchases:read',
    'purchases:create',
    'purchases:receive',
    'inventory:read',
    'inventory:write',
    'inventory:status:update',
    'vehicle-documents:read',
    'vehicle-documents:upload',
    'customers:read',
    'customers:write',
    'customers:kyc:review',
    'sales:read',
    'sales:write',
    'sales:create',
    'sales:reserve',
    'sales:confirm',
    'sales:reports',
    'tax-rules:read',
    'invoices:download',
    'financing:read',
    'financing:create',
    'financing:activate',
    'installments:read',
    'payments:read',
    'payments:collect',
    'payments:receipt:download',
    'finance:reports',
    'documents:read',
    'documents:upload',
    'documents:review',
    'documents:archive',
  ],
  STAFF: [
    'suppliers:read',
    'vehicle-models:read',
    'inventory:read',
    'purchases:read',
    'vehicle-documents:read',
    'customers:read',
    'customers:write',
    'sales:read',
    'sales:create',
    'tax-rules:read',
    'invoices:download',
    'financing:read',
    'installments:read',
    'payments:read',
    'payments:collect',
    'payments:receipt:download',
    'documents:read',
    'documents:upload',
  ],
} as const;

export function hasPermission(role: UserRole, permission: Permission): boolean {
  const permissions = ROLE_PERMISSIONS[role];
  return Boolean(permissions && permissions.includes(permission));
}
