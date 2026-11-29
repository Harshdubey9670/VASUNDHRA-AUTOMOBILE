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
  | 'inventory:read'
  | 'inventory:write'
  | 'customers:read'
  | 'customers:write'
  | 'customers:archive'
  | 'customers:kyc:review'
  | 'sales:read'
  | 'sales:write'
  | 'documents:read'
  | 'documents:upload'
  | 'documents:review'
  | 'documents:delete';

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  ADMIN: [
    'users:read',
    'users:create',
    'users:manage',
    'sessions:manage',
    'audit:read',
    'inventory:read',
    'inventory:write',
    'customers:read',
    'customers:write',
    'customers:archive',
    'customers:kyc:review',
    'sales:read',
    'sales:write',
    'documents:read',
    'documents:upload',
    'documents:review',
    'documents:delete',
  ],
  MANAGER: [
    'inventory:read',
    'inventory:write',
    'customers:read',
    'customers:write',
    'customers:kyc:review',
    'sales:read',
    'sales:write',
    'documents:read',
    'documents:upload',
    'documents:review',
  ],
  STAFF: [
    'inventory:read',
    'customers:read',
    'customers:write',
    'sales:read',
    'documents:read',
    'documents:upload',
  ],
} as const;

export function hasPermission(role: UserRole, permission: Permission): boolean {
  const permissions = ROLE_PERMISSIONS[role];
  return Boolean(permissions && permissions.includes(permission));
}
