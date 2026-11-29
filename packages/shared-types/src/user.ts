export type UserRole = 'ADMIN' | 'MANAGER' | 'STAFF';

export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
  branch: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSession {
  user: UserSummary;
  token: string;
  refreshToken?: string;
}
