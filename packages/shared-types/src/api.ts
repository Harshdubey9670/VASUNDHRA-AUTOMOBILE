export interface ApiResponseSuccess<T> {
  success: true;
  message?: string;
  data: T;
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    totalPages?: number;
    [key: string]: unknown;
  };
  timestamp: string;
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
  code?: string;
}

export interface ApiResponseError {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
    stack?: string;
  };
  timestamp: string;
}

export type ApiResponse<T> = ApiResponseSuccess<T> | ApiResponseError;

export interface HealthCheckResponse {
  status: 'ok' | 'degraded' | 'error';
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
  checks: {
    database: {
      status: 'connected' | 'connecting' | 'disconnected' | 'disconnecting' | 'uninitialized';
      responseTimeMs?: number;
      transactionsSupported?: boolean;
      error?: string;
    };
    storage?: {
      status: 'ready' | 'not_configured' | 'error';
      provider: string;
      error?: string;
    };
    scheduler?: {
      enabled: boolean;
      initialized: boolean;
      status: 'running' | 'disabled' | 'stopped' | 'error';
      timezone: string;
    };
    email?: {
      provider: 'smtp' | 'ses' | 'test';
      status: 'ready' | 'not_configured' | 'error';
    };
  };
}
