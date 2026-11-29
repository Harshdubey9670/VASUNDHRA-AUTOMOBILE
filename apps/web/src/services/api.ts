import type {
  ApiResponse,
  HealthCheckResponse,
  UserSummary,
  SessionSummary,
  CustomerSummary,
  CustomerDetail,
  CustomerDocumentSummary,
} from '@autodesk/shared-types';
import type {
  LoginInput,
  ChangePasswordInput,
  ForgotPasswordInput,
  ResetPasswordInput,
  CreateUserInput,
  UpdateUserInput,
  UpdateUserStatusInput,
  UpdateUserRoleInput,
  FirstOwnerBootstrapInput,
  CustomerCreateInput,
  CustomerUpdateInput,
  KycStatusUpdateInput,
  CustomerDocumentStatusUpdateInput,
  CustomerQuery,
} from '@autodesk/validation';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export class ApiError extends Error {
  public code: string;
  public details?: unknown[];

  constructor(message: string, code = 'CLIENT_ERROR', details?: unknown[]) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
  }
}

function getCsrfTokenFromCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp('(^|;\\s*)autodesk_csrf=([^;]*)'));
  return match && match[2] ? decodeURIComponent(match[2]) : null;
}

export async function apiFetch<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<{ data: T; meta?: Record<string, unknown> }> {
  const url =
    endpoint.startsWith('http') || endpoint.startsWith('/health')
      ? endpoint
      : `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const headers = new Headers(options.headers || {});
  headers.set('Accept', 'application/json');

  if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  // Auto-inject CSRF token for state-changing browser requests
  const method = (options.method || 'GET').toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const csrfToken = getCsrfTokenFromCookie();
    if (csrfToken && !headers.has('X-CSRF-Token')) {
      headers.set('X-CSRF-Token', csrfToken);
    }
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include', // Transports HttpOnly auth cookies securely
  });

  let json: ApiResponse<T>;
  try {
    json = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError(`Unexpected response from server (${response.status})`, 'INVALID_RESPONSE');
  }

  if (!json.success) {
    throw new ApiError(
      json.error.message || 'Request failed',
      json.error.code || 'UNKNOWN_ERROR',
      json.error.details,
    );
  }

  return { data: json.data, meta: json.meta };
}

// Health Probes
export async function fetchHealth(): Promise<HealthCheckResponse> {
  const res = await apiFetch<HealthCheckResponse>('/health');
  return res.data;
}

// Auth API Endpoints
export async function loginApi(
  input: LoginInput,
): Promise<{ user: UserSummary; accessToken: string; csrfToken: string }> {
  const res = await apiFetch<{ user: UserSummary; accessToken: string; csrfToken: string }>(
    '/auth/login',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
  return res.data;
}

export async function refreshApi(): Promise<{
  user: UserSummary;
  accessToken: string;
  csrfToken: string;
}> {
  const res = await apiFetch<{ user: UserSummary; accessToken: string; csrfToken: string }>(
    '/auth/refresh',
    {
      method: 'POST',
    },
  );
  return res.data;
}

export async function logoutApi(): Promise<void> {
  await apiFetch('/auth/logout', { method: 'POST' });
}

export async function getMeApi(): Promise<UserSummary> {
  const res = await apiFetch<UserSummary>('/auth/me');
  return res.data;
}

export async function changePasswordApi(input: ChangePasswordInput): Promise<void> {
  await apiFetch('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function forgotPasswordApi(
  input: ForgotPasswordInput,
): Promise<{ message: string; previewToken?: string }> {
  const res = await apiFetch<{ message: string; previewToken?: string }>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function resetPasswordApi(input: ResetPasswordInput): Promise<{ message: string }> {
  const res = await apiFetch<{ message: string }>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function getSessionsApi(): Promise<SessionSummary[]> {
  const res = await apiFetch<SessionSummary[]>('/auth/sessions');
  return res.data;
}

export async function revokeSessionApi(sessionId: string): Promise<void> {
  await apiFetch(`/auth/sessions/${sessionId}`, {
    method: 'DELETE',
  });
}

export async function bootstrapFirstOwnerApi(
  input: FirstOwnerBootstrapInput,
): Promise<UserSummary> {
  const res = await apiFetch<UserSummary>('/auth/setup/first-owner', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

// User Management Endpoints (ADMIN only)
export async function listUsersApi(
  page = 1,
  limit = 20,
  search?: string,
): Promise<{ users: UserSummary[]; total: number; totalPages: number }> {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (search) query.append('search', search);

  const res = await apiFetch<UserSummary[]>(`/users?${query.toString()}`);
  return {
    users: res.data,
    total: Number(res.meta?.total || res.data.length),
    totalPages: Number(res.meta?.totalPages || 1),
  };
}

export async function createUserApi(input: CreateUserInput): Promise<UserSummary> {
  const res = await apiFetch<UserSummary>('/users', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function updateUserApi(id: string, input: UpdateUserInput): Promise<UserSummary> {
  const res = await apiFetch<UserSummary>(`/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function updateUserStatusApi(
  id: string,
  input: UpdateUserStatusInput,
): Promise<UserSummary> {
  const res = await apiFetch<UserSummary>(`/users/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function updateUserRoleApi(
  id: string,
  input: UpdateUserRoleInput,
): Promise<UserSummary> {
  const res = await apiFetch<UserSummary>(`/users/${id}/role`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return res.data;
}

/* -------------------------------------------------------------------------- */
/* Module 02: Customer Registry & KYC Processing API Functions                */
/* -------------------------------------------------------------------------- */

export async function listCustomersApi(query?: Partial<CustomerQuery>): Promise<{
  customers: CustomerSummary[];
  meta?: { page: number; total: number; totalPages: number; limit: number };
}> {
  const params = new URLSearchParams();
  if (query?.page) params.append('page', String(query.page));
  if (query?.limit) params.append('limit', String(query.limit));
  if (query?.search) params.append('search', query.search);
  if (query?.customerType) params.append('customerType', query.customerType);
  if (query?.kycStatus) params.append('kycStatus', query.kycStatus);
  if (query?.includeArchived) params.append('includeArchived', 'true');

  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch<CustomerSummary[]>(`/customers${qs}`);
  return {
    customers: res.data,
    meta: res.meta as { page: number; total: number; totalPages: number; limit: number },
  };
}

export async function getCustomerApi(id: string): Promise<CustomerDetail> {
  const res = await apiFetch<CustomerDetail>(`/customers/${id}`);
  return res.data;
}

export async function createCustomerApi(input: CustomerCreateInput): Promise<CustomerSummary> {
  const res = await apiFetch<CustomerSummary>('/customers', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function updateCustomerApi(
  id: string,
  input: CustomerUpdateInput,
): Promise<CustomerSummary> {
  const res = await apiFetch<CustomerSummary>(`/customers/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function archiveCustomerApi(id: string): Promise<void> {
  await apiFetch<void>(`/customers/${id}/archive`, {
    method: 'PATCH',
  });
}

export async function updateKycStatusApi(
  id: string,
  input: KycStatusUpdateInput,
): Promise<CustomerSummary> {
  const res = await apiFetch<CustomerSummary>(`/customers/${id}/kyc-status`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function uploadCustomerDocumentApi(
  customerId: string,
  file: File,
  documentType: string,
): Promise<CustomerDocumentSummary> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('documentType', documentType);

  const res = await apiFetch<CustomerDocumentSummary>(`/customers/${customerId}/documents`, {
    method: 'POST',
    body: formData,
  });
  return res.data;
}

export async function listCustomerDocumentsApi(
  customerId: string,
): Promise<CustomerDocumentSummary[]> {
  const res = await apiFetch<CustomerDocumentSummary[]>(`/customers/${customerId}/documents`);
  return res.data;
}

export async function getCustomerDocumentApi(
  customerId: string,
  documentId: string,
): Promise<CustomerDocumentSummary> {
  const res = await apiFetch<CustomerDocumentSummary>(
    `/customers/${customerId}/documents/${documentId}`,
  );
  return res.data;
}

export async function downloadCustomerDocumentApi(
  customerId: string,
  documentId: string,
): Promise<{ downloadUrl: string; expiresInSeconds: number }> {
  const res = await apiFetch<{ downloadUrl: string; expiresInSeconds: number }>(
    `/customers/${customerId}/documents/${documentId}/download`,
  );
  return res.data;
}

export async function updateCustomerDocumentStatusApi(
  customerId: string,
  documentId: string,
  input: CustomerDocumentStatusUpdateInput,
): Promise<CustomerDocumentSummary> {
  const res = await apiFetch<CustomerDocumentSummary>(
    `/customers/${customerId}/documents/${documentId}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    },
  );
  return res.data;
}

export async function deleteCustomerDocumentApi(
  customerId: string,
  documentId: string,
): Promise<void> {
  await apiFetch<void>(`/customers/${customerId}/documents/${documentId}`, {
    method: 'DELETE',
  });
}

export { API_BASE_URL };
