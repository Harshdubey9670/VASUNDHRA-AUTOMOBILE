import type {
  ApiResponse,
  HealthCheckResponse,
  UserSummary,
  SessionSummary,
  CustomerSummary,
  CustomerDetail,
  CustomerDocumentSummary,
  SupplierSummary,
  SupplierDetail,
  VehicleModelSummary,
  VehicleModelDetail,
  PurchaseEntrySummary,
  PurchaseEntryDetail,
  VehicleInventorySummary,
  VehicleInventoryDetail,
  InventoryDashboardSummary,
  InventoryReportsSummary,
  VehicleDocumentSummary,
  SaleSummary,
  SaleDetail,
  TaxRuleSummary,
  TaxRuleDetail,
  TaxCalculationResult,
  SalesDashboardSummary,
  InstallmentPlanSummary,
  InstallmentPlanDetail,
  InstallmentSummary,
  PaymentSummary,
  PaymentDetail,
  FinancialDashboardSummary,
  DailyCollectionReportItem,
  OverdueInstallmentReportItem,
  CustomerListReportItem,
  SalesRegisterReportItem,
  PaymentRegisterReportItem,
  CustomerOutstandingReportItem,
  VaultDocumentSource,
  VaultDocumentSummary,
  VaultDocumentDetail,
  VaultSummaryStats,
  SecurityAuditLogView,
  SecurityAuditSummary,
  FinancialAuditLogView,
  FinancialAuditDashboardSummary,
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
  SupplierCreateInput,
  SupplierUpdateInput,
  SupplierStatusUpdateInput,
  SupplierQuery,
  VehicleModelCreateInput,
  VehicleModelUpdateInput,
  VehicleModelQuery,
  PurchaseEntryCreateInput,
  PurchaseReceiveInput,
  PurchaseQuery,
  SingleVehicleStockCreateInput,
  VehicleStockStatusUpdateInput,
  VehicleInventoryQuery,
  SaleCreateInput,
  SaleUpdateInput,
  SaleReserveInput,
  SaleConfirmInput,
  SaleCancelInput,
  SaleQueryInput,
  TaxRuleCreateInput,
  TaxRuleUpdateInput,
  TaxCalculationQueryInput,
  FinancingPlanCreateInput,
  FinancingPlanRestructureInput,
  PaymentCreateInput,
  PaymentReverseInput,
  InstallmentWaiveInput,
  FinancingPlanQueryInput,
  InstallmentQueryInput,
  PaymentQueryInput,
  ReportQueryInput,
  VaultDocumentQuery,
  VaultDocumentReviewInput,
  SecurityAuditQueryInput,
  SecurityAuditSummaryQueryInput,
  FinancialAuditQueryInput,
  FinancialAuditDashboardQueryInput,
} from '@autodesk/validation';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export const DEFAULT_API_TIMEOUT_MS = 30_000;
export const DEFAULT_DOWNLOAD_TIMEOUT_MS = 60_000;

export interface ApiFetchOptions extends RequestInit {
  timeoutMs?: number;
  nonIdempotent?: boolean;
}

export interface ApiDownloadOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export class ApiError extends Error {
  public code: string;
  public details?: unknown[];
  public statusCode?: number;
  public isTimeout: boolean;

  constructor(
    message: string,
    code = 'CLIENT_ERROR',
    details?: unknown[],
    statusCode?: number,
    isTimeout = false,
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
    this.statusCode = statusCode;
    this.isTimeout = isTimeout;
  }
}

export function isTimeoutError(err: unknown): err is ApiError {
  return err instanceof ApiError && (err.isTimeout || err.code === 'REQUEST_TIMEOUT');
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  let timedOut = false;

  if (externalSignal?.aborted) {
    throw new ApiError('Request was cancelled.', 'REQUEST_ABORTED');
  }

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new ApiError(
        `Request timed out after ${Math.round(timeoutMs / 1000)}s. Please check your connection and verify transaction status before retrying.`,
        'REQUEST_TIMEOUT',
        undefined,
        408,
        true,
      );
    }
    if (externalSignal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw new ApiError('Request was cancelled.', 'REQUEST_ABORTED');
    }
    throw err;
  } finally {
    clearTimeout(timerId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function getCsrfTokenFromCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp('(^|;\\s*)autodesk_csrf=([^;]*)'));
  return match && match[2] ? decodeURIComponent(match[2]) : null;
}

// In-memory token store (never stored in localStorage/sessionStorage)
let inMemoryAccessToken: string | null = null;
let inMemoryCsrfToken: string | null = null;
let activeSessionEstablished = false;
let sessionExpiredHandler: (() => void) | null = null;

interface RefreshPayload {
  user: UserSummary;
  accessToken: string;
  csrfToken: string;
}

let refreshInFlightPromise: Promise<RefreshPayload | null> | null = null;

const NON_REFRESHABLE_ENDPOINTS = [
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/setup/first-owner',
  '/health',
];

export function setInMemoryAuthTokens(accessToken: string | null, csrfToken?: string | null): void {
  inMemoryAccessToken = accessToken;
  if (csrfToken !== undefined) {
    inMemoryCsrfToken = csrfToken;
  }
  activeSessionEstablished = Boolean(accessToken);
}

export function clearInMemoryAuthTokens(): void {
  inMemoryAccessToken = null;
  inMemoryCsrfToken = null;
  activeSessionEstablished = false;
}

export function registerSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

function shouldAttemptRefresh(endpoint: string): boolean {
  const normalized = endpoint.split('?')[0] || '';
  return !NON_REFRESHABLE_ENDPOINTS.some(
    (skip) => normalized === skip || normalized.startsWith(`${skip}/`),
  );
}

function resolveRequestUrl(endpoint: string): string {
  return endpoint.startsWith('http') || endpoint.startsWith('/health')
    ? endpoint
    : `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
}

function buildRequestHeaders(options: RequestInit, accept: string): Headers {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Accept')) {
    headers.set('Accept', accept);
  }

  if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  // Always prefer fresh in-memory bearer token when available (cookies still accompany via credentials: 'include')
  if (inMemoryAccessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  // Auto-inject CSRF token for state-changing browser requests
  const method = (options.method || 'GET').toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const csrfToken = getCsrfTokenFromCookie() || inMemoryCsrfToken;
    if (csrfToken && !headers.has('X-CSRF-Token')) {
      headers.set('X-CSRF-Token', csrfToken);
    }
  }

  return headers;
}

/**
 * Single-flight deduplicated token refresh to prevent concurrent refresh-token reuse detection.
 */
export async function refreshSessionSingleFlight(): Promise<RefreshPayload | null> {
  if (refreshInFlightPromise) {
    return refreshInFlightPromise;
  }

  refreshInFlightPromise = (async () => {
    try {
      const response = await fetchWithTimeout(
        resolveRequestUrl('/auth/refresh'),
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            Accept: 'application/json',
          },
        },
        DEFAULT_API_TIMEOUT_MS,
      );

      if (!response.ok) {
        clearInMemoryAuthTokens();
        return null;
      }

      const json = (await response.json()) as ApiResponse<RefreshPayload>;
      if (!json.success || !json.data?.accessToken) {
        clearInMemoryAuthTokens();
        return null;
      }

      setInMemoryAuthTokens(json.data.accessToken, json.data.csrfToken);
      return json.data;
    } catch {
      clearInMemoryAuthTokens();
      return null;
    } finally {
      refreshInFlightPromise = null;
    }
  })();

  return refreshInFlightPromise;
}

export async function apiFetch<T>(
  endpoint: string,
  options: ApiFetchOptions = {},
  _isRetry = false,
): Promise<{ data: T; meta?: Record<string, unknown> }> {
  const {
    timeoutMs = DEFAULT_API_TIMEOUT_MS,
    nonIdempotent: _nonIdempotent,
    ...fetchInit
  } = options;
  const url = resolveRequestUrl(endpoint);
  const headers = buildRequestHeaders(fetchInit, 'application/json');

  // Timeouts throw immediately via fetchWithTimeout without any automatic retry
  const response = await fetchWithTimeout(
    url,
    {
      ...fetchInit,
      headers,
      credentials: 'include', // Transports HttpOnly auth cookies securely
    },
    timeoutMs,
  );

  if (response.status === 401 && !_isRetry && shouldAttemptRefresh(endpoint)) {
    const wasActive = activeSessionEstablished;
    const refreshed = await refreshSessionSingleFlight();
    if (refreshed) {
      // Rebuild options without stale Authorization/X-CSRF-Token headers
      const retryHeaders = new Headers(fetchInit.headers || {});
      retryHeaders.delete('Authorization');
      retryHeaders.delete('X-CSRF-Token');
      return apiFetch<T>(endpoint, { ...options, headers: retryHeaders }, true);
    }

    if (wasActive && sessionExpiredHandler) {
      sessionExpiredHandler();
    }
  }

  let json: ApiResponse<T>;
  try {
    json = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError(
      `Unexpected response from server (${response.status})`,
      'INVALID_RESPONSE',
      undefined,
      response.status,
    );
  }

  if (!json.success) {
    throw new ApiError(
      json.error.message || 'Request failed',
      json.error.code || 'UNKNOWN_ERROR',
      json.error.details,
      response.status,
    );
  }

  return { data: json.data, meta: json.meta };
}

async function authenticatedBlobFetch(
  endpoint: string,
  options: ApiDownloadOptions = {},
  _isRetry = false,
): Promise<Blob> {
  const { timeoutMs = DEFAULT_DOWNLOAD_TIMEOUT_MS, signal } = options;
  const url = resolveRequestUrl(endpoint);
  const headers = buildRequestHeaders(
    { method: 'GET' },
    'application/pdf, application/octet-stream',
  );

  const response = await fetchWithTimeout(
    url,
    {
      method: 'GET',
      headers,
      credentials: 'include',
      signal,
    },
    timeoutMs,
  );

  if (response.status === 401 && !_isRetry && shouldAttemptRefresh(endpoint)) {
    const wasActive = activeSessionEstablished;
    const refreshed = await refreshSessionSingleFlight();
    if (refreshed) {
      return authenticatedBlobFetch(endpoint, options, true);
    }
    if (wasActive && sessionExpiredHandler) {
      sessionExpiredHandler();
    }
  }

  if (!response.ok) {
    let message = `Failed to download file (HTTP ${response.status})`;
    try {
      const errJson = (await response.json()) as ApiResponse<unknown>;
      if (!errJson.success && errJson.error?.message) {
        message = errJson.error.message;
      }
    } catch {
      // Non-JSON error body
    }
    throw new ApiError(
      message,
      response.status === 401 ? 'UNAUTHORIZED' : 'DOWNLOAD_ERROR',
      undefined,
      response.status,
    );
  }

  return response.blob();
}

function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const downloadUrl = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(downloadUrl);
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
  setInMemoryAuthTokens(res.data.accessToken, res.data.csrfToken);
  return res.data;
}

export async function refreshApi(): Promise<{
  user: UserSummary;
  accessToken: string;
  csrfToken: string;
}> {
  const payload = await refreshSessionSingleFlight();
  if (!payload) {
    throw new ApiError('Session expired or invalid refresh token.', 'UNAUTHORIZED');
  }
  return payload;
}

export async function logoutApi(): Promise<void> {
  try {
    await apiFetch('/auth/logout', { method: 'POST' });
  } finally {
    clearInMemoryAuthTokens();
  }
}

export async function getMeApi(): Promise<UserSummary> {
  const res = await apiFetch<UserSummary>('/auth/me');
  activeSessionEstablished = true;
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

// ===========================================================================
// MODULE 03: SUPPLIERS API
// ===========================================================================

export async function listSuppliersApi(
  query: Partial<SupplierQuery> = {},
): Promise<{ suppliers: SupplierSummary[]; total: number; page: number; totalPages: number }> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.supplierType) params.set('supplierType', query.supplierType);
  if (query.sortBy) params.set('sortBy', query.sortBy);
  if (query.sortOrder) params.set('sortOrder', query.sortOrder);

  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch<SupplierSummary[]>(`/suppliers${qs}`);
  const meta = res.meta as { total?: number; page?: number; totalPages?: number } | undefined;
  return {
    suppliers: res.data,
    total: meta?.total ?? res.data.length,
    page: meta?.page ?? 1,
    totalPages: meta?.totalPages ?? 1,
  };
}

export async function getSupplierByIdApi(id: string): Promise<SupplierDetail> {
  const res = await apiFetch<SupplierDetail>(`/suppliers/${id}`);
  return res.data;
}

export async function createSupplierApi(input: SupplierCreateInput): Promise<SupplierSummary> {
  const res = await apiFetch<SupplierSummary>('/suppliers', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function updateSupplierApi(
  id: string,
  input: SupplierUpdateInput,
): Promise<SupplierDetail> {
  const res = await apiFetch<SupplierDetail>(`/suppliers/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function updateSupplierStatusApi(
  id: string,
  input: SupplierStatusUpdateInput,
): Promise<SupplierDetail> {
  const res = await apiFetch<SupplierDetail>(`/suppliers/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function deleteSupplierApi(id: string): Promise<void> {
  await apiFetch<void>(`/suppliers/${id}`, {
    method: 'DELETE',
  });
}

// ===========================================================================
// MODULE 03: VEHICLE CATALOGUE / MODELS API
// ===========================================================================

export async function listVehicleModelsApi(
  query: Partial<VehicleModelQuery> = {},
): Promise<{ models: VehicleModelSummary[]; total: number; page: number; totalPages: number }> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.vehicleType) params.set('vehicleType', query.vehicleType);
  if (query.fuelType) params.set('fuelType', query.fuelType);
  if (query.sortBy) params.set('sortBy', query.sortBy);
  if (query.sortOrder) params.set('sortOrder', query.sortOrder);

  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch<VehicleModelSummary[]>(`/inventory/models${qs}`);
  const meta = res.meta as { total?: number; page?: number; totalPages?: number } | undefined;
  return {
    models: res.data,
    total: meta?.total ?? res.data.length,
    page: meta?.page ?? 1,
    totalPages: meta?.totalPages ?? 1,
  };
}

export async function getVehicleModelByIdApi(id: string): Promise<VehicleModelDetail> {
  const res = await apiFetch<VehicleModelDetail>(`/inventory/models/${id}`);
  return res.data;
}

export async function createVehicleModelApi(
  input: VehicleModelCreateInput,
): Promise<VehicleModelDetail> {
  const res = await apiFetch<VehicleModelDetail>('/inventory/models', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function updateVehicleModelApi(
  id: string,
  input: VehicleModelUpdateInput,
): Promise<VehicleModelDetail> {
  const res = await apiFetch<VehicleModelDetail>(`/inventory/models/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function updateVehicleModelStatusApi(
  id: string,
  status: 'ACTIVE' | 'INACTIVE',
): Promise<VehicleModelDetail> {
  const res = await apiFetch<VehicleModelDetail>(`/inventory/models/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
  return res.data;
}

export async function deleteVehicleModelApi(id: string): Promise<void> {
  await apiFetch<void>(`/inventory/models/${id}`, {
    method: 'DELETE',
  });
}

// ===========================================================================
// MODULE 03: PURCHASES & STOCK RECEIVING API
// ===========================================================================

export async function listPurchasesApi(
  query: Partial<PurchaseQuery> = {},
): Promise<{ purchases: PurchaseEntrySummary[]; total: number; page: number; totalPages: number }> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.supplierId) params.set('supplierId', query.supplierId);

  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch<PurchaseEntrySummary[]>(`/inventory/purchases${qs}`);
  const meta = res.meta as { total?: number; page?: number; totalPages?: number } | undefined;
  return {
    purchases: res.data,
    total: meta?.total ?? res.data.length,
    page: meta?.page ?? 1,
    totalPages: meta?.totalPages ?? 1,
  };
}

export async function getPurchaseByIdApi(id: string): Promise<PurchaseEntryDetail> {
  const res = await apiFetch<PurchaseEntryDetail>(`/inventory/purchases/${id}`);
  return res.data;
}

export async function createPurchaseEntryApi(
  input: PurchaseEntryCreateInput,
): Promise<PurchaseEntryDetail> {
  const res = await apiFetch<PurchaseEntryDetail>('/inventory/purchases', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function receiveStockApi(
  purchaseId: string,
  input: PurchaseReceiveInput,
): Promise<{ purchase: PurchaseEntryDetail; receivedVehicles: VehicleInventorySummary[] }> {
  const res = await apiFetch<{
    purchase: PurchaseEntryDetail;
    receivedVehicles: VehicleInventorySummary[];
  }>(`/inventory/purchases/${purchaseId}/receive`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

// ===========================================================================
// MODULE 03: INDIVIDUAL VEHICLE INVENTORY API
// ===========================================================================

export async function listInventoryVehiclesApi(
  query: Partial<VehicleInventoryQuery> = {},
): Promise<{
  vehicles: VehicleInventorySummary[];
  total: number;
  page: number;
  totalPages: number;
}> {
  const params = new URLSearchParams();
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.vehicleType) params.set('vehicleType', query.vehicleType);
  if (query.vehicleModelId) params.set('vehicleModelId', query.vehicleModelId);
  if (query.supplierId) params.set('supplierId', query.supplierId);
  if (query.stockLocation) params.set('stockLocation', query.stockLocation);
  if (query.sortBy) params.set('sortBy', query.sortBy);
  if (query.sortOrder) params.set('sortOrder', query.sortOrder);

  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch<VehicleInventorySummary[]>(`/inventory/vehicles${qs}`);
  const meta = res.meta as { total?: number; page?: number; totalPages?: number } | undefined;
  return {
    vehicles: res.data,
    total: meta?.total ?? res.data.length,
    page: meta?.page ?? 1,
    totalPages: meta?.totalPages ?? 1,
  };
}

export async function getVehicleInventoryByIdApi(id: string): Promise<VehicleInventoryDetail> {
  const res = await apiFetch<VehicleInventoryDetail>(`/inventory/vehicles/${id}`);
  return res.data;
}

export async function createSingleVehicleStockApi(
  input: SingleVehicleStockCreateInput,
): Promise<VehicleInventoryDetail> {
  const res = await apiFetch<VehicleInventoryDetail>('/inventory/vehicles/direct', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function updateVehicleStatusApi(
  id: string,
  input: VehicleStockStatusUpdateInput,
): Promise<VehicleInventoryDetail> {
  const res = await apiFetch<VehicleInventoryDetail>(`/inventory/vehicles/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function uploadVehicleDocumentApi(
  vehicleId: string,
  file: File,
  documentType: string,
): Promise<VehicleDocumentSummary> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('documentType', documentType);

  const res = await apiFetch<VehicleDocumentSummary>(`/inventory/vehicles/${vehicleId}/documents`, {
    method: 'POST',
    body: formData,
  });
  return res.data;
}

export async function downloadVehicleDocumentApi(
  vehicleId: string,
  documentId: string,
): Promise<{ downloadUrl: string; document: VehicleDocumentSummary }> {
  const res = await apiFetch<{ downloadUrl: string; document: VehicleDocumentSummary }>(
    `/inventory/vehicles/${vehicleId}/documents/${documentId}/download`,
  );
  return res.data;
}

export async function deleteVehicleDocumentApi(
  vehicleId: string,
  documentId: string,
): Promise<void> {
  await apiFetch<void>(`/inventory/vehicles/${vehicleId}/documents/${documentId}`, {
    method: 'DELETE',
  });
}

// ===========================================================================
// MODULE 03: DASHBOARD & REPORTS API
// ===========================================================================

export async function getInventoryDashboardSummaryApi(): Promise<InventoryDashboardSummary> {
  const res = await apiFetch<InventoryDashboardSummary>('/inventory/dashboard/summary');
  return res.data;
}

export async function getInventoryReportsApi(): Promise<InventoryReportsSummary> {
  const res = await apiFetch<InventoryReportsSummary>('/inventory/reports');
  return res.data;
}

// ===========================================================================
// MODULE 04: SALES, INVOICING & TAX RULES API
// ===========================================================================

export async function searchCustomersApi(query: string): Promise<CustomerSummary[]> {
  const res = await apiFetch<CustomerSummary[]>(
    `/sales/customer-search?query=${encodeURIComponent(query)}`,
  );
  return res.data;
}

export async function getAvailableVehiclesApi(search?: string): Promise<VehicleInventorySummary[]> {
  const query = search ? `?search=${encodeURIComponent(search)}` : '';
  const res = await apiFetch<VehicleInventorySummary[]>(`/sales/available-vehicles${query}`);
  return res.data;
}

export async function listTaxRulesApi(): Promise<TaxRuleSummary[]> {
  const res = await apiFetch<TaxRuleSummary[]>('/sales/tax-rules');
  return res.data;
}

export async function createTaxRuleApi(input: TaxRuleCreateInput): Promise<TaxRuleDetail> {
  const res = await apiFetch<TaxRuleDetail>('/sales/tax-rules', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function updateTaxRuleApi(
  id: string,
  input: TaxRuleUpdateInput,
): Promise<TaxRuleDetail> {
  const res = await apiFetch<TaxRuleDetail>(`/sales/tax-rules/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function calculateTaxPreviewApi(
  input: TaxCalculationQueryInput,
): Promise<TaxCalculationResult> {
  const res = await apiFetch<TaxCalculationResult>('/sales/calculate-tax', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function getSalesDashboardSummaryApi(): Promise<SalesDashboardSummary> {
  const res = await apiFetch<SalesDashboardSummary>('/sales/dashboard');
  return res.data;
}

export async function listSalesApi(query: Partial<SaleQueryInput> = {}): Promise<{
  sales: SaleSummary[];
  meta?: { total: number; page: number; limit: number; totalPages: number };
}> {
  const params = new URLSearchParams();
  if (query.search) params.append('search', query.search);
  if (query.saleType) params.append('saleType', query.saleType);
  if (query.saleStatus) params.append('saleStatus', query.saleStatus);
  if (query.paymentStatus) params.append('paymentStatus', query.paymentStatus);
  if (query.vehicleType) params.append('vehicleType', query.vehicleType);
  if (query.customerId) params.append('customerId', query.customerId);
  if (query.vehicleInventoryId) params.append('vehicleInventoryId', query.vehicleInventoryId);
  if (query.fromDate) params.append('fromDate', query.fromDate);
  if (query.toDate) params.append('toDate', query.toDate);
  if (query.sortBy) params.append('sortBy', query.sortBy);
  if (query.sortOrder) params.append('sortOrder', query.sortOrder);
  if (query.page) params.append('page', String(query.page));
  if (query.limit) params.append('limit', String(query.limit));

  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch<SaleSummary[]>(`/sales${qs}`);
  return {
    sales: res.data,
    meta: res.meta as
      { total: number; page: number; limit: number; totalPages: number } | undefined,
  };
}

export async function createSaleApi(input: SaleCreateInput): Promise<SaleDetail> {
  const res = await apiFetch<SaleDetail>('/sales', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function getSaleByIdApi(id: string): Promise<SaleDetail> {
  const res = await apiFetch<SaleDetail>(`/sales/${id}`);
  return res.data;
}

export async function updateSaleApi(id: string, input: SaleUpdateInput): Promise<SaleDetail> {
  const res = await apiFetch<SaleDetail>(`/sales/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function reserveVehicleForSaleApi(
  id: string,
  input: SaleReserveInput,
  options?: ApiFetchOptions,
): Promise<SaleDetail> {
  const res = await apiFetch<SaleDetail>(`/sales/${id}/reserve`, {
    ...options,
    method: 'POST',
    nonIdempotent: true,
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function confirmSaleApi(
  id: string,
  input: SaleConfirmInput,
  options?: ApiFetchOptions,
): Promise<SaleDetail> {
  const res = await apiFetch<SaleDetail>(`/sales/${id}/confirm`, {
    ...options,
    method: 'POST',
    nonIdempotent: true,
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function cancelSaleApi(id: string, input: SaleCancelInput): Promise<SaleDetail> {
  const res = await apiFetch<SaleDetail>(`/sales/${id}/cancel`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function downloadInvoicePdfApi(
  saleId: string,
  invoiceNumberOrCode: string,
  options?: ApiDownloadOptions,
): Promise<void> {
  const blob = await authenticatedBlobFetch(`/sales/${saleId}/invoice/download`, {
    timeoutMs: DEFAULT_DOWNLOAD_TIMEOUT_MS,
    ...options,
  });
  triggerBrowserDownload(blob, `${invoiceNumberOrCode}.pdf`);
}

// ==========================================
// Module 05: Financing & Installments API
// ==========================================

export async function getFinanceDashboardApi(): Promise<FinancialDashboardSummary> {
  const res = await apiFetch<FinancialDashboardSummary>('/finance/dashboard');
  return res.data;
}

export async function getDailyCollectionsReportApi(
  fromDate?: string,
  toDate?: string,
): Promise<DailyCollectionReportItem[]> {
  const params = new URLSearchParams();
  if (fromDate) params.append('fromDate', fromDate);
  if (toDate) params.append('toDate', toDate);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch<DailyCollectionReportItem[]>(`/finance/daily-collections${qs}`);
  return res.data;
}

export async function getOverdueReportApi(): Promise<OverdueInstallmentReportItem[]> {
  const res = await apiFetch<OverdueInstallmentReportItem[]>('/finance/overdue-report');
  return res.data;
}

function buildFinanceReportParams(query: Partial<ReportQueryInput> = {}): string {
  const params = new URLSearchParams();
  if (query.search) params.append('search', query.search);
  if (query.fromDate) params.append('fromDate', query.fromDate);
  if (query.toDate) params.append('toDate', query.toDate);
  if (query.vehicleType) params.append('vehicleType', query.vehicleType);
  if (query.saleStatus) params.append('saleStatus', query.saleStatus);
  if (query.paymentStatus) params.append('paymentStatus', query.paymentStatus);
  if (query.paymentMethod) params.append('paymentMethod', query.paymentMethod);
  if (query.paymentTransactionStatus)
    params.append('paymentTransactionStatus', query.paymentTransactionStatus);
  if (query.paymentPurpose) params.append('paymentPurpose', query.paymentPurpose);
  if (query.accountStatus) params.append('accountStatus', query.accountStatus);
  if (query.kycStatus) params.append('kycStatus', query.kycStatus);
  if (query.customerType) params.append('customerType', query.customerType);
  if (query.limit) params.append('limit', String(query.limit));
  return params.toString() ? `?${params.toString()}` : '';
}

export async function getCustomerListReportApi(
  query: Partial<ReportQueryInput> = {},
): Promise<CustomerListReportItem[]> {
  const qs = buildFinanceReportParams(query);
  const res = await apiFetch<CustomerListReportItem[]>(`/finance/reports/customers${qs}`);
  return res.data;
}

export async function exportCustomerListCsvApi(
  query: Partial<ReportQueryInput> = {},
  options?: ApiDownloadOptions,
): Promise<void> {
  const qs = buildFinanceReportParams({ ...query, limit: 2000 });
  const blob = await authenticatedBlobFetch(`/finance/reports/customers/export${qs}`, {
    timeoutMs: DEFAULT_DOWNLOAD_TIMEOUT_MS,
    ...options,
  });
  triggerBrowserDownload(
    blob,
    `autodesk-customer-list-${new Date().toISOString().slice(0, 10)}.csv`,
  );
}

export async function getSalesRegisterReportApi(
  query: Partial<ReportQueryInput> = {},
): Promise<SalesRegisterReportItem[]> {
  const qs = buildFinanceReportParams(query);
  const res = await apiFetch<SalesRegisterReportItem[]>(`/finance/reports/sales-register${qs}`);
  return res.data;
}

export async function exportSalesRegisterCsvApi(
  query: Partial<ReportQueryInput> = {},
  options?: ApiDownloadOptions,
): Promise<void> {
  const qs = buildFinanceReportParams({ ...query, limit: 2000 });
  const blob = await authenticatedBlobFetch(`/finance/reports/sales-register/export${qs}`, {
    timeoutMs: DEFAULT_DOWNLOAD_TIMEOUT_MS,
    ...options,
  });
  triggerBrowserDownload(
    blob,
    `autodesk-sales-register-${new Date().toISOString().slice(0, 10)}.csv`,
  );
}

export async function getPaymentRegisterReportApi(
  query: Partial<ReportQueryInput> = {},
): Promise<PaymentRegisterReportItem[]> {
  const qs = buildFinanceReportParams(query);
  const res = await apiFetch<PaymentRegisterReportItem[]>(`/finance/reports/payment-register${qs}`);
  return res.data;
}

export async function exportPaymentRegisterCsvApi(
  query: Partial<ReportQueryInput> = {},
  options?: ApiDownloadOptions,
): Promise<void> {
  const qs = buildFinanceReportParams({ ...query, limit: 2000 });
  const blob = await authenticatedBlobFetch(`/finance/reports/payment-register/export${qs}`, {
    timeoutMs: DEFAULT_DOWNLOAD_TIMEOUT_MS,
    ...options,
  });
  triggerBrowserDownload(
    blob,
    `autodesk-payment-register-${new Date().toISOString().slice(0, 10)}.csv`,
  );
}

export async function getCustomerOutstandingReportApi(
  query: Partial<ReportQueryInput> = {},
): Promise<CustomerOutstandingReportItem[]> {
  const qs = buildFinanceReportParams(query);
  const res = await apiFetch<CustomerOutstandingReportItem[]>(
    `/finance/reports/customer-outstanding${qs}`,
  );
  return res.data;
}

export async function exportCustomerOutstandingCsvApi(
  query: Partial<ReportQueryInput> = {},
  options?: ApiDownloadOptions,
): Promise<void> {
  const qs = buildFinanceReportParams({ ...query, limit: 2000 });
  const blob = await authenticatedBlobFetch(`/finance/reports/customer-outstanding/export${qs}`, {
    timeoutMs: DEFAULT_DOWNLOAD_TIMEOUT_MS,
    ...options,
  });
  triggerBrowserDownload(
    blob,
    `autodesk-customer-outstanding-${new Date().toISOString().slice(0, 10)}.csv`,
  );
}

export async function exportDailyCollectionsCsvApi(
  fromDate?: string,
  toDate?: string,
  options?: ApiDownloadOptions,
): Promise<void> {
  const params = new URLSearchParams();
  if (fromDate) params.append('fromDate', fromDate);
  if (toDate) params.append('toDate', toDate);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const blob = await authenticatedBlobFetch(`/finance/daily-collections/export${qs}`, {
    timeoutMs: DEFAULT_DOWNLOAD_TIMEOUT_MS,
    ...options,
  });
  triggerBrowserDownload(
    blob,
    `autodesk-daily-collections-${new Date().toISOString().slice(0, 10)}.csv`,
  );
}

export async function exportOverdueReportCsvApi(options?: ApiDownloadOptions): Promise<void> {
  const blob = await authenticatedBlobFetch('/finance/overdue-report/export', {
    timeoutMs: DEFAULT_DOWNLOAD_TIMEOUT_MS,
    ...options,
  });
  triggerBrowserDownload(
    blob,
    `autodesk-overdue-emis-${new Date().toISOString().slice(0, 10)}.csv`,
  );
}

export async function openPresignedDocumentUrl(
  resolveUrl: () => Promise<string | undefined>,
  fallbackFileName?: string,
): Promise<void> {
  const popup = typeof window !== 'undefined' ? window.open('', '_blank') : null;
  if (popup) {
    try {
      popup.opener = null;
    } catch {
      // Ignore cross-origin opener assignment failure
    }
  }
  try {
    const url = await resolveUrl();
    if (!url) {
      if (popup && !popup.closed) popup.close();
      return;
    }
    if (popup && !popup.closed) {
      popup.location.href = url;
      return;
    }
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    if (fallbackFileName) link.download = fallbackFileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } catch (err) {
    if (popup && !popup.closed) popup.close();
    throw err;
  }
}

export async function triggerOverdueCheckApi(): Promise<{
  overdueInstallmentsCount: number;
  overduePlansCount: number;
}> {
  const res = await apiFetch<{
    overdueInstallmentsCount: number;
    overduePlansCount: number;
  }>('/finance/scheduler/overdue-check', {
    method: 'POST',
  });
  return res.data;
}

export async function listFinancingPlansApi(query: Partial<FinancingPlanQueryInput> = {}): Promise<{
  plans: InstallmentPlanSummary[];
  meta?: { total: number; page: number; limit: number; totalPages: number };
}> {
  const params = new URLSearchParams();
  if (query.search) params.append('search', query.search);
  if (query.customerId) params.append('customerId', query.customerId);
  if (query.saleId) params.append('saleId', query.saleId);
  if (query.planStatus) params.append('planStatus', query.planStatus);
  if (query.installmentFrequency) params.append('installmentFrequency', query.installmentFrequency);
  if (query.page) params.append('page', String(query.page));
  if (query.limit) params.append('limit', String(query.limit));
  if (query.sortBy) params.append('sortBy', query.sortBy);
  if (query.sortOrder) params.append('sortOrder', query.sortOrder);

  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch<InstallmentPlanSummary[]>(`/financing${qs}`);
  return {
    plans: res.data,
    meta: res.meta as
      { total: number; page: number; limit: number; totalPages: number } | undefined,
  };
}

export async function createFinancingPlanApi(
  input: FinancingPlanCreateInput,
): Promise<InstallmentPlanDetail> {
  const res = await apiFetch<InstallmentPlanDetail>('/financing', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function getFinancingPlanByIdApi(id: string): Promise<InstallmentPlanDetail> {
  const res = await apiFetch<InstallmentPlanDetail>(`/financing/${id}`);
  return res.data;
}

export async function activateFinancingPlanApi(id: string): Promise<InstallmentPlanDetail> {
  const res = await apiFetch<InstallmentPlanDetail>(`/financing/${id}/activate`, {
    method: 'PATCH',
  });
  return res.data;
}

export async function getPlanInstallmentsApi(id: string): Promise<InstallmentSummary[]> {
  const res = await apiFetch<InstallmentSummary[]>(`/financing/${id}/installments`);
  return res.data;
}

export async function restructureFinancingPlanApi(
  id: string,
  input: FinancingPlanRestructureInput,
  options?: ApiFetchOptions,
): Promise<InstallmentPlanDetail> {
  const res = await apiFetch<InstallmentPlanDetail>(`/financing/${id}/restructure`, {
    ...options,
    method: 'POST',
    nonIdempotent: true,
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function listInstallmentsApi(query: Partial<InstallmentQueryInput> = {}): Promise<{
  installments: InstallmentSummary[];
  meta?: { total: number; page: number; limit: number; totalPages: number };
}> {
  const params = new URLSearchParams();
  if (query.installmentPlanId) params.append('installmentPlanId', query.installmentPlanId);
  if (query.saleId) params.append('saleId', query.saleId);
  if (query.customerId) params.append('customerId', query.customerId);
  if (query.installmentStatus) params.append('installmentStatus', query.installmentStatus);
  if (query.overdueOnly !== undefined) params.append('overdueOnly', String(query.overdueOnly));
  if (query.fromDate) params.append('fromDate', query.fromDate);
  if (query.toDate) params.append('toDate', query.toDate);
  if (query.page) params.append('page', String(query.page));
  if (query.limit) params.append('limit', String(query.limit));

  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch<InstallmentSummary[]>(`/installments${qs}`);
  return {
    installments: res.data,
    meta: res.meta as
      { total: number; page: number; limit: number; totalPages: number } | undefined,
  };
}

export async function waiveInstallmentApi(
  id: string,
  input: InstallmentWaiveInput,
  options?: ApiFetchOptions,
): Promise<InstallmentSummary> {
  const res = await apiFetch<InstallmentSummary>(`/installments/${id}/waive`, {
    ...options,
    method: 'PATCH',
    nonIdempotent: true,
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function recordPaymentApi(
  input: PaymentCreateInput,
  options?: ApiFetchOptions,
): Promise<PaymentDetail> {
  const res = await apiFetch<PaymentDetail>('/payments', {
    ...options,
    method: 'POST',
    nonIdempotent: true,
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function listPaymentsApi(query: Partial<PaymentQueryInput> = {}): Promise<{
  payments: PaymentSummary[];
  meta?: { total: number; page: number; limit: number; totalPages: number };
}> {
  const params = new URLSearchParams();
  if (query.search) params.append('search', query.search);
  if (query.customerId) params.append('customerId', query.customerId);
  if (query.saleId) params.append('saleId', query.saleId);
  if (query.installmentPlanId) params.append('installmentPlanId', query.installmentPlanId);
  if (query.paymentMethod) params.append('paymentMethod', query.paymentMethod);
  if (query.paymentStatus) params.append('paymentStatus', query.paymentStatus);
  if (query.paymentPurpose) params.append('paymentPurpose', query.paymentPurpose);
  if (query.fromDate) params.append('fromDate', query.fromDate);
  if (query.toDate) params.append('toDate', query.toDate);
  if (query.page) params.append('page', String(query.page));
  if (query.limit) params.append('limit', String(query.limit));
  if (query.sortBy) params.append('sortBy', query.sortBy);
  if (query.sortOrder) params.append('sortOrder', query.sortOrder);

  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch<PaymentSummary[]>(`/payments${qs}`);
  return {
    payments: res.data,
    meta: res.meta as
      { total: number; page: number; limit: number; totalPages: number } | undefined,
  };
}

export async function getPaymentByIdApi(id: string): Promise<PaymentDetail> {
  const res = await apiFetch<PaymentDetail>(`/payments/${id}`);
  return res.data;
}

export async function reversePaymentApi(
  id: string,
  input: PaymentReverseInput,
  options?: ApiFetchOptions,
): Promise<PaymentDetail> {
  const res = await apiFetch<PaymentDetail>(`/payments/${id}/reverse`, {
    ...options,
    method: 'POST',
    nonIdempotent: true,
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function downloadPaymentReceiptPdfApi(
  paymentId: string,
  receiptNumber: string,
  options?: ApiDownloadOptions,
): Promise<void> {
  const blob = await authenticatedBlobFetch(`/payments/${paymentId}/receipt/download`, {
    timeoutMs: DEFAULT_DOWNLOAD_TIMEOUT_MS,
    ...options,
  });
  triggerBrowserDownload(blob, `${receiptNumber}.pdf`);
}

// ── Module 06B: Centralized Document Vault APIs ─────────────────────────────

export async function getVaultSummaryApi(): Promise<VaultSummaryStats> {
  const res = await apiFetch<VaultSummaryStats>('/vault/documents/summary');
  return res.data;
}

export async function listVaultDocumentsApi(query: Partial<VaultDocumentQuery> = {}): Promise<{
  items: VaultDocumentSummary[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const params = new URLSearchParams();
  if (query.search) params.append('search', query.search);
  if (query.category) params.append('category', query.category);
  if (query.status) params.append('status', query.status);
  if (query.source) params.append('source', query.source);
  if (query.customerId) params.append('customerId', query.customerId);
  if (query.vehicleInventoryId) params.append('vehicleInventoryId', query.vehicleInventoryId);
  if (query.saleId) params.append('saleId', query.saleId);
  if (query.fromDate) params.append('fromDate', query.fromDate);
  if (query.toDate) params.append('toDate', query.toDate);
  if (query.expiringWithinDays)
    params.append('expiringWithinDays', String(query.expiringWithinDays));
  if (query.archivedFilter) params.append('archivedFilter', query.archivedFilter);
  if (query.sortBy) params.append('sortBy', query.sortBy);
  if (query.sortOrder) params.append('sortOrder', query.sortOrder);
  if (query.page) params.append('page', String(query.page));
  if (query.limit) params.append('limit', String(query.limit));

  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch<{
    items: VaultDocumentSummary[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }>(`/vault/documents${qs}`);
  return res.data;
}

export async function uploadVaultDocumentApi(formData: FormData): Promise<VaultDocumentDetail> {
  const res = await apiFetch<VaultDocumentDetail>('/vault/documents', {
    method: 'POST',
    body: formData,
  });
  return res.data;
}

export async function getVaultDocumentByIdApi(
  id: string,
  source?: VaultDocumentSource,
): Promise<VaultDocumentDetail> {
  const qs = source ? `?source=${encodeURIComponent(source)}` : '';
  const res = await apiFetch<VaultDocumentDetail>(`/vault/documents/${id}${qs}`);
  return res.data;
}

export async function downloadVaultDocumentApi(
  id: string,
  source?: VaultDocumentSource,
): Promise<{ downloadUrl: string; expiresInSeconds: number; document: VaultDocumentDetail }> {
  const qs = source ? `?source=${encodeURIComponent(source)}` : '';
  const res = await apiFetch<{
    downloadUrl: string;
    expiresInSeconds: number;
    document: VaultDocumentDetail;
  }>(`/vault/documents/${id}/download${qs}`);
  return res.data;
}

export async function reviewVaultDocumentApi(
  id: string,
  input: VaultDocumentReviewInput,
  source?: VaultDocumentSource,
): Promise<VaultDocumentDetail> {
  const qs = source ? `?source=${encodeURIComponent(source)}` : '';
  const res = await apiFetch<VaultDocumentDetail>(`/vault/documents/${id}/status${qs}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function archiveVaultDocumentApi(
  id: string,
  reason?: string,
  source?: VaultDocumentSource,
): Promise<VaultDocumentDetail> {
  const res = await apiFetch<VaultDocumentDetail>(`/vault/documents/${id}/archive`, {
    method: 'PATCH',
    body: JSON.stringify({ reason, source }),
  });
  return res.data;
}

export async function restoreVaultDocumentApi(
  id: string,
  source?: VaultDocumentSource,
): Promise<VaultDocumentDetail> {
  const res = await apiFetch<VaultDocumentDetail>(`/vault/documents/${id}/restore`, {
    method: 'PATCH',
    body: JSON.stringify({ source }),
  });
  return res.data;
}

export async function deleteVaultDocumentApi(
  id: string,
  source?: VaultDocumentSource,
): Promise<{ deletedId: string; documentCode: string; source: VaultDocumentSource }> {
  const qs = source ? `?source=${encodeURIComponent(source)}` : '';
  const res = await apiFetch<{
    deletedId: string;
    documentCode: string;
    source: VaultDocumentSource;
  }>(`/vault/documents/${id}${qs}`, {
    method: 'DELETE',
  });
  return res.data;
}

// ── Module 06C: Security Audit Log APIs (ADMIN-only) ────────────────────────

function buildSecurityAuditParams(query: Partial<SecurityAuditQueryInput>): string {
  const params = new URLSearchParams();
  if (query.action) params.append('action', query.action);
  if (query.performedByUserId) params.append('performedByUserId', query.performedByUserId);
  if (query.targetEntity) params.append('targetEntity', query.targetEntity);
  if (query.targetEntityId) params.append('targetEntityId', query.targetEntityId);
  if (query.startDate) params.append('startDate', query.startDate);
  if (query.endDate) params.append('endDate', query.endDate);
  if (query.status) params.append('status', query.status);
  if (query.search) params.append('search', query.search);
  if (query.sortBy) params.append('sortBy', query.sortBy);
  if (query.sortOrder) params.append('sortOrder', query.sortOrder);
  if (query.page) params.append('page', String(query.page));
  if (query.limit) params.append('limit', String(query.limit));
  return params.toString() ? `?${params.toString()}` : '';
}

export async function getSecurityAuditSummaryApi(
  query: Partial<SecurityAuditSummaryQueryInput> = {},
): Promise<SecurityAuditSummary> {
  const params = new URLSearchParams();
  if (query.startDate) params.append('startDate', query.startDate);
  if (query.endDate) params.append('endDate', query.endDate);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch<SecurityAuditSummary>(`/audit/security/summary${qs}`);
  return res.data;
}

export async function listSecurityAuditLogsApi(
  query: Partial<SecurityAuditQueryInput> = {},
): Promise<{
  items: SecurityAuditLogView[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const qs = buildSecurityAuditParams(query);
  const res = await apiFetch<{
    items: SecurityAuditLogView[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }>(`/audit/security${qs}`);
  return res.data;
}

export async function getSecurityAuditLogByIdApi(id: string): Promise<SecurityAuditLogView> {
  const res = await apiFetch<SecurityAuditLogView>(`/audit/security/${id}`);
  return res.data;
}

export async function exportSecurityAuditCsvApi(
  query: Partial<SecurityAuditQueryInput> = {},
  options?: ApiDownloadOptions,
): Promise<void> {
  const qs = buildSecurityAuditParams({ ...query, page: undefined, limit: 1000 });
  const blob = await authenticatedBlobFetch(`/audit/security/export${qs}`, {
    timeoutMs: DEFAULT_DOWNLOAD_TIMEOUT_MS,
    ...options,
  });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerBrowserDownload(blob, `autodesk-security-audit-${stamp}.csv`);
}

// ── Module 06D: Financial Audit Trail APIs (ADMIN-only) ─────────────────────

function buildFinancialAuditParams(query: Partial<FinancialAuditQueryInput>): string {
  const params = new URLSearchParams();
  if (query.action) params.append('action', query.action);
  if (query.entityType) params.append('entityType', query.entityType);
  if (query.saleId) params.append('saleId', query.saleId);
  if (query.customerId) params.append('customerId', query.customerId);
  if (query.paymentId) params.append('paymentId', query.paymentId);
  if (query.installmentId) params.append('installmentId', query.installmentId);
  if (query.installmentPlanId) params.append('installmentPlanId', query.installmentPlanId);
  if (query.performedBy) params.append('performedBy', query.performedBy);
  if (query.startDate) params.append('startDate', query.startDate);
  if (query.endDate) params.append('endDate', query.endDate);
  if (query.search) params.append('search', query.search);
  if (query.sortBy) params.append('sortBy', query.sortBy);
  if (query.sortOrder) params.append('sortOrder', query.sortOrder);
  if (query.page) params.append('page', String(query.page));
  if (query.limit) params.append('limit', String(query.limit));
  return params.toString() ? `?${params.toString()}` : '';
}

export async function getFinancialAuditDashboardApi(
  query: Partial<FinancialAuditDashboardQueryInput> = {},
): Promise<FinancialAuditDashboardSummary> {
  const params = new URLSearchParams();
  if (query.startDate) params.append('startDate', query.startDate);
  if (query.endDate) params.append('endDate', query.endDate);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch<FinancialAuditDashboardSummary>(`/audit/financial/dashboard${qs}`);
  return res.data;
}

export async function listFinancialAuditLogsApi(
  query: Partial<FinancialAuditQueryInput> = {},
): Promise<{
  items: FinancialAuditLogView[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const qs = buildFinancialAuditParams(query);
  const res = await apiFetch<{
    items: FinancialAuditLogView[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }>(`/audit/financial${qs}`);
  return res.data;
}

export async function getFinancialAuditLogByIdApi(id: string): Promise<FinancialAuditLogView> {
  const res = await apiFetch<FinancialAuditLogView>(`/audit/financial/${id}`);
  return res.data;
}

export async function exportFinancialAuditCsvApi(
  query: Partial<FinancialAuditQueryInput> = {},
  options?: ApiDownloadOptions,
): Promise<void> {
  const qs = buildFinancialAuditParams({ ...query, page: undefined, limit: 1000 });
  const blob = await authenticatedBlobFetch(`/audit/financial/export${qs}`, {
    timeoutMs: DEFAULT_DOWNLOAD_TIMEOUT_MS,
    ...options,
  });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerBrowserDownload(blob, `autodesk-financial-audit-${stamp}.csv`);
}

export { API_BASE_URL };
