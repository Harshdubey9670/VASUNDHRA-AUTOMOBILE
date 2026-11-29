import type { ApiResponse, HealthCheckResponse } from '@autodesk/shared-types';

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

export async function fetchHealth(): Promise<HealthCheckResponse> {
  try {
    const res = await fetch('/health', {
      headers: {
        Accept: 'application/json',
      },
    });

    const body = (await res.json()) as ApiResponse<HealthCheckResponse>;

    if (!body.success) {
      throw new ApiError(body.error.message, body.error.code, body.error.details);
    }

    return body.data;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(
      error instanceof Error ? error.message : 'Failed to reach API server',
      'NETWORK_ERROR',
    );
  }
}

export { API_BASE_URL };
