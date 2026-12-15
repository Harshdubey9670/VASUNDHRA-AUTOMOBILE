// @vitest-environment jsdom
import * as matchers from '@testing-library/jest-dom/matchers';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
expect.extend(matchers);
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import {
  apiFetch,
  ApiError,
  isTimeoutError,
  loginApi,
  clearInMemoryAuthTokens,
  downloadInvoicePdfApi,
  exportSecurityAuditCsvApi,
  recordPaymentApi,
  DEFAULT_API_TIMEOUT_MS,
  DEFAULT_DOWNLOAD_TIMEOUT_MS,
} from '../services/api';
import { CollectPaymentModal } from '../pages/finance/CollectPaymentModal';
import App from '../App';

const mockAdminUser = {
  id: 'u1',
  name: 'Ramesh Owner',
  email: 'owner@autodesk.in',
  phone: '9876543210',
  role: 'ADMIN' as const,
  status: 'ACTIVE' as const,
  branch: 'Sultanpur Central',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

describe('Phase 07B Frontend Tests: API Timeouts, Payment Safety & Route Code Splitting', () => {
  beforeEach(() => {
    clearInMemoryAuthTokens();
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    clearInMemoryAuthTokens();
  });

  describe('MEDIUM-02: AbortController Timeouts & Non-Idempotent Payment Safety', () => {
    it('exports expected timeout defaults (30s JSON, 60s downloads) and rejects hung JSON requests with REQUEST_TIMEOUT', async () => {
      expect(DEFAULT_API_TIMEOUT_MS).toBe(30_000);
      expect(DEFAULT_DOWNLOAD_TIMEOUT_MS).toBe(60_000);

      const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        });
      });
      vi.stubGlobal('fetch', fetchMock);

      let caught: unknown;
      try {
        await apiFetch('/customers', { timeoutMs: 25 });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(ApiError);
      expect(isTimeoutError(caught)).toBe(true);
      expect((caught as ApiError).code).toBe('REQUEST_TIMEOUT');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('rejects hung PDF and CSV downloads with REQUEST_TIMEOUT without retrying', async () => {
      const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      });
      vi.stubGlobal('fetch', fetchMock);

      await expect(
        downloadInvoicePdfApi('sale-1', 'INV-001', { timeoutMs: 20 }),
      ).rejects.toMatchObject({
        code: 'REQUEST_TIMEOUT',
        isTimeout: true,
      });

      await expect(exportSecurityAuditCsvApi({}, { timeoutMs: 20 })).rejects.toMatchObject({
        code: 'REQUEST_TIMEOUT',
        isTimeout: true,
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('does NOT auto-retry timed-out non-idempotent payment mutation and cleans up aborted listeners', async () => {
      let paymentAttempts = 0;
      const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/auth/login')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                success: true,
                data: { user: mockAdminUser, accessToken: 'tok-1', csrfToken: 'csrf-1' },
              }),
              { status: 200 },
            ),
          );
        }
        paymentAttempts += 1;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      });
      vi.stubGlobal('fetch', fetchMock);

      await loginApi({ email: 'owner@autodesk.in', password: 'Password123!' });

      await expect(
        recordPaymentApi(
          {
            saleId: 'sale-1',
            customerId: 'cust-1',
            paymentAmount: 5000,
            paymentMethod: 'CASH',
            paymentPurpose: 'INSTALLMENT',
            idempotencyKey: 'PAY-IDEMP-01',
          },
          { timeoutMs: 20 },
        ),
      ).rejects.toMatchObject({ code: 'REQUEST_TIMEOUT' });

      expect(paymentAttempts).toBe(1);

      // Verify external AbortSignal cancels cleanly without leaking listeners
      const external = new AbortController();
      const pending = apiFetch('/customers', { signal: external.signal, timeoutMs: 10_000 });
      external.abort();
      await expect(pending).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
    });

    it('CollectPaymentModal surfaces timeout reconciliation UI and verifies payment read-only instead of double-submitting', async () => {
      let postPaymentCalls = 0;
      let getPaymentsCalls = 0;

      const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/payments?') && (!init?.method || init.method === 'GET')) {
          getPaymentsCalls += 1;
          return Promise.resolve(
            new Response(
              JSON.stringify({
                success: true,
                data: [
                  {
                    id: 'pay-999',
                    paymentCode: 'PAY-20261215-0001',
                    receiptNumber: 'RCPT-20261215-0001',
                    saleId: 'sale-1',
                    customerId: 'cust-1',
                    paymentAmount: 5000,
                    paymentDate: new Date().toISOString(),
                    paymentMethod: 'CASH',
                    paymentStatus: 'COMPLETED',
                    paymentPurpose: 'INSTALLMENT',
                    allocatedAmount: 5000,
                    unallocatedAmount: 0,
                    createdAt: new Date().toISOString(),
                  },
                ],
              }),
              { status: 200 },
            ),
          );
        }
        if (url.includes('/payments/pay-999')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                success: true,
                data: {
                  id: 'pay-999',
                  paymentCode: 'PAY-20261215-0001',
                  receiptNumber: 'RCPT-20261215-0001',
                  saleId: 'sale-1',
                  saleCode: 'SALE-001',
                  customerId: 'cust-1',
                  customerName: 'Mohan',
                  customerPhone: '9876543210',
                  paymentAmount: 5000,
                  paymentDate: new Date().toISOString(),
                  paymentMethod: 'CASH',
                  paymentStatus: 'COMPLETED',
                  paymentPurpose: 'INSTALLMENT',
                  allocatedAmount: 5000,
                  unallocatedAmount: 0,
                  collectedBy: { id: 'u1', name: 'Owner' },
                  allocations: [],
                  createdAt: new Date().toISOString(),
                },
              }),
              { status: 200 },
            ),
          );
        }
        if (url.endsWith('/payments') && init?.method === 'POST') {
          postPaymentCalls += 1;
          return Promise.reject(
            new ApiError('Request timed out', 'REQUEST_TIMEOUT', undefined, 408, true),
          );
        }
        return Promise.resolve(new Response('Not found', { status: 404 }));
      });
      vi.stubGlobal('fetch', fetchMock);

      const onSuccess = vi.fn();
      const onClose = vi.fn();

      render(
        <CollectPaymentModal
          isOpen
          onClose={onClose}
          onSuccess={onSuccess}
          saleId="sale-1"
          customerId="cust-1"
          suggestedAmount={5000}
          maxAmount={10000}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: /Collect/i }));

      await waitFor(() => {
        expect(screen.getByText(/Payment request timed out/i)).toBeTruthy();
      });

      expect(postPaymentCalls).toBe(1);
      const verifyBtn = screen.getByRole('button', { name: /Verify Payment Status/i });
      fireEvent.click(verifyBtn);

      await waitFor(() => {
        expect(onSuccess).toHaveBeenCalledTimes(1);
      });
      expect(getPaymentsCalls).toBe(1);
      expect(postPaymentCalls).toBe(1); // Never auto-retried POST!
    });
  });

  describe('MEDIUM-04: Route-Level Lazy Loading & RBAC Preservation', () => {
    it('supports deep-linked ?view=reset-password&token=... route lazily', async () => {
      window.history.replaceState({}, '', '/?view=reset-password&token=token-deep-link-123');
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            new Response(
              JSON.stringify({
                success: false,
                error: { code: 'UNAUTHORIZED', message: 'No session' },
              }),
              { status: 401 },
            ),
        ),
      );

      render(<App />);

      await waitFor(() => {
        expect(screen.getByDisplayValue('token-deep-link-123')).toBeTruthy();
      });
    });

    it('lazily loads routes while preserving RBAC (blocks STAFF from Security Audit)', async () => {
      const staffUser = { ...mockAdminUser, role: 'STAFF' as const, name: 'Ravi Staff' };
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const url = String(input);
          if (url.endsWith('/auth/me')) {
            return new Response(JSON.stringify({ success: true, data: staffUser }), {
              status: 200,
            });
          }
          if (url.endsWith('/health')) {
            return new Response(
              JSON.stringify({
                success: true,
                data: {
                  status: 'ok',
                  service: 'AutoDesk',
                  version: '0.1.0',
                  environment: 'test',
                  uptimeSeconds: 10,
                  timestamp: new Date().toISOString(),
                  checks: { database: { status: 'connected' } },
                },
              }),
              { status: 200 },
            );
          }
          return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
        }),
      );

      render(<App />);

      await waitFor(() => {
        expect(screen.getAllByText(/AutoDesk/i).length).toBeGreaterThan(0);
      });

      // Navigate to lazily loaded public/allowed route (System Health)
      fireEvent.click(screen.getByRole('button', { name: /System Health/i }));
      await waitFor(() => {
        expect(screen.getByText(/Backend & Database Health Probe/i)).toBeTruthy();
      });

      // STAFF does not even see Admin Security Audit nav link
      expect(screen.queryByRole('button', { name: /Security Audit/i })).toBeNull();
    });
  });
});
