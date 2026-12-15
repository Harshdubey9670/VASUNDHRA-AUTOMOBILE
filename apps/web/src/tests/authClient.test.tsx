// @vitest-environment jsdom
import * as matchers from '@testing-library/jest-dom/matchers';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
expect.extend(matchers);
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import {
  apiFetch,
  loginApi,
  clearInMemoryAuthTokens,
  registerSessionExpiredHandler,
  downloadInvoicePdfApi,
  downloadPaymentReceiptPdfApi,
} from '../services/api';
import * as AuthContextModule from '../context/AuthContext';
import { Sidebar } from '../components/layout/Sidebar';
import { CustomerDetailPage } from '../pages/customer/CustomerDetailPage';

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

describe('Phase A & Phase B Stabilization Tests (Auth Refresh, PDF Downloads, Sidebar & CustomerDetail)', () => {
  beforeEach(() => {
    clearInMemoryAuthTokens();
    registerSessionExpiredHandler(null);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    clearInMemoryAuthTokens();
    registerSessionExpiredHandler(null);
  });

  describe('apiFetch Single-Flight Token Refresh & PDF Download Auth', () => {
    it('stores accessToken in memory (never localStorage) and deduplicates concurrent 401 refreshes', async () => {
      let refreshCalls = 0;
      let protectedCalls = 0;

      const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const headers = new Headers(init?.headers);

        if (url.endsWith('/auth/login')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                user: mockAdminUser,
                accessToken: 'initial-jwt-token',
                csrfToken: 'csrf-1',
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }

        if (url.endsWith('/auth/refresh')) {
          refreshCalls += 1;
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                user: mockAdminUser,
                accessToken: 'rotated-jwt-token',
                csrfToken: 'csrf-2',
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }

        if (url.endsWith('/customers')) {
          protectedCalls += 1;
          const auth = headers.get('Authorization');
          if (auth === 'Bearer initial-jwt-token') {
            return new Response(
              JSON.stringify({
                success: false,
                error: { code: 'UNAUTHORIZED', message: 'Access token expired' },
              }),
              { status: 401, headers: { 'Content-Type': 'application/json' } },
            );
          }

          expect(auth).toBe('Bearer rotated-jwt-token');
          return new Response(
            JSON.stringify({
              success: true,
              data: [{ id: 'c1' }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }

        return new Response('Not found', { status: 404 });
      });

      vi.stubGlobal('fetch', fetchMock);

      const setItemSpy = vi.fn();
      vi.stubGlobal('localStorage', {
        getItem: vi.fn(() => null),
        setItem: setItemSpy,
        removeItem: vi.fn(),
        clear: vi.fn(),
      });

      await loginApi({ email: 'owner@autodesk.in', password: 'Password123!' });
      expect(setItemSpy).not.toHaveBeenCalled();

      // Fire 3 concurrent requests that all initially fail with 401
      const results = await Promise.all([
        apiFetch('/customers'),
        apiFetch('/customers'),
        apiFetch('/customers'),
      ]);

      expect(results).toHaveLength(3);
      expect(refreshCalls).toBe(1); // Single-flight deduplication prevented 3 refresh rotations!
      expect(protectedCalls).toBe(6); // 3 initial 401s + 3 retried 200s
    });

    it('invokes sessionExpiredHandler and stops retrying when /auth/refresh fails', async () => {
      let expiredCalls = 0;
      let refreshAttempts = 0;

      registerSessionExpiredHandler(() => {
        expiredCalls += 1;
      });

      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/login')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                user: mockAdminUser,
                accessToken: 'expired-token',
                csrfToken: 'csrf-1',
              },
            }),
            { status: 200 },
          );
        }
        if (url.endsWith('/auth/refresh')) {
          refreshAttempts += 1;
          return new Response(
            JSON.stringify({
              success: false,
              error: { code: 'UNAUTHORIZED', message: 'Refresh token revoked' },
            }),
            { status: 401 },
          );
        }
        return new Response(
          JSON.stringify({
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'Expired' },
          }),
          { status: 401 },
        );
      });

      vi.stubGlobal('fetch', fetchMock);

      await loginApi({ email: 'owner@autodesk.in', password: 'Password123!' });
      await expect(apiFetch('/sales')).rejects.toThrow('Expired');

      expect(refreshAttempts).toBe(1);
      expect(expiredCalls).toBe(1);
    });

    it('downloads Invoice and Payment Receipt PDFs using authenticated memory token + refresh retry (no localStorage)', async () => {
      const createUrlSpy = vi.fn(() => 'blob:mock');
      const revokeUrlSpy = vi.fn();
      window.URL.createObjectURL = createUrlSpy;
      window.URL.revokeObjectURL = revokeUrlSpy;

      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

      const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const headers = new Headers(init?.headers);

        if (url.endsWith('/auth/login')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: { user: mockAdminUser, accessToken: 'tok-1', csrfToken: 'csrf-1' },
            }),
            { status: 200 },
          );
        }
        if (url.endsWith('/auth/refresh')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: { user: mockAdminUser, accessToken: 'tok-2', csrfToken: 'csrf-2' },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/invoice/download') || url.includes('/receipt/download')) {
          if (headers.get('Authorization') === 'Bearer tok-1') {
            return new Response(JSON.stringify({ success: false, error: { message: 'Expired' } }), {
              status: 401,
            });
          }
          expect(headers.get('Authorization')).toBe('Bearer tok-2');
          expect(init?.credentials).toBe('include');
          return new Response(new Blob(['%PDF-1.4 mock'], { type: 'application/pdf' }), {
            status: 200,
          });
        }
        return new Response('Not found', { status: 404 });
      });

      vi.stubGlobal('fetch', fetchMock);

      await loginApi({ email: 'owner@autodesk.in', password: 'Password123!' });
      await downloadInvoicePdfApi('sale123', 'INV-001');
      await downloadPaymentReceiptPdfApi('pay123', 'RCPT-001');

      expect(clickSpy).toHaveBeenCalledTimes(2);
      expect(createUrlSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('Sidebar Active-State & RBAC Regression', () => {
    it('highlights ONLY Customers & KYC when viewing customer-detail (never highlighting other items)', () => {
      vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
        user: mockAdminUser,
        isAuthenticated: true,
        isLoading: false,
        isSessionExpired: false,
        login: vi.fn(),
        logout: vi.fn(),
        refreshSession: vi.fn(),
        closeSessionExpiredModal: vi.fn(),
        setUser: vi.fn(),
      });

      render(<Sidebar activeTab="customer-detail" onSelectTab={vi.fn()} />);

      const customersBtn = screen.getByText('Customers & KYC').closest('button');
      const salesBtn = screen.getByText('Sales & Invoices').closest('button');
      const financingBtn = screen.getByText('Financing Plans').closest('button');

      expect(customersBtn?.className).toContain('bg-brand-50');
      expect(salesBtn?.className).not.toContain('bg-brand-50');
      expect(financingBtn?.className).not.toContain('bg-brand-50');
    });

    it('hides Finance & EMI Dashboard and User Management from STAFF users', () => {
      vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
        user: { ...mockAdminUser, role: 'STAFF', name: 'Amit Staff' },
        isAuthenticated: true,
        isLoading: false,
        isSessionExpired: false,
        login: vi.fn(),
        logout: vi.fn(),
        refreshSession: vi.fn(),
        closeSessionExpiredModal: vi.fn(),
        setUser: vi.fn(),
      });

      render(<Sidebar activeTab="financing" onSelectTab={vi.fn()} />);

      expect(screen.queryByText('Finance & EMI')).toBeNull();
      expect(screen.queryByText('User Management')).toBeNull();
      expect(screen.getByText('Financing Plans')).toBeTruthy();
      expect(screen.getByText('Payment Receipts')).toBeTruthy();
    });
  });

  describe('CustomerDetailPage Real Sales & Financing Integration', () => {
    it('renders live customer sales, financing plans, and payments instead of static placeholder', async () => {
      vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
        user: mockAdminUser,
        isAuthenticated: true,
        isLoading: false,
        isSessionExpired: false,
        login: vi.fn(),
        logout: vi.fn(),
        refreshSession: vi.fn(),
        closeSessionExpiredModal: vi.fn(),
        setUser: vi.fn(),
      });

      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/customers/cust-1')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                id: 'cust-1',
                customerCode: 'CUST-2026-0001',
                fullName: 'Mohan Yadav',
                customerType: 'INDIVIDUAL',
                primaryPhone: '9876543210',
                address: {
                  district: 'Sultanpur',
                  state: 'Uttar Pradesh',
                  pincode: '228001',
                },
                kycStatus: 'VERIFIED',
                isArchived: false,
                documents: [],
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                createdBy: { id: 'u1', name: 'Owner' },
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/sales?')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: [
                {
                  id: 'sale-1',
                  saleCode: 'SALE-2026-0009',
                  invoiceNumber: 'INV-2026-0009',
                  customerId: 'cust-1',
                  customerName: 'Mohan Yadav',
                  customerPhone: '9876543210',
                  vehicleInventoryId: 'veh-1',
                  vehicleModelName: 'Yatri Deluxe EV',
                  chassisNumber: 'CHS999111',
                  vehicleType: 'E_RICKSHAW',
                  saleType: 'INSTALLMENT',
                  saleStatus: 'CONFIRMED',
                  invoiceDate: new Date().toISOString(),
                  grandTotal: 150000,
                  amountPaidAtSale: 50000,
                  balanceAmount: 100000,
                  paymentStatus: 'PARTIALLY_PAID',
                  paymentMode: 'UPI',
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes('/financing?')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: [
                {
                  id: 'plan-1',
                  planCode: 'PLAN-2026-0004',
                  saleId: 'sale-1',
                  saleCode: 'SALE-2026-0009',
                  customerId: 'cust-1',
                  customerName: 'Mohan Yadav',
                  customerPhone: '9876543210',
                  principalAmount: 100000,
                  interestRateAnnualPercent: 0,
                  interestMethod: 'ZERO_INTEREST',
                  totalInterestAmount: 0,
                  totalPayableAmount: 100000,
                  downPaymentAmount: 50000,
                  installmentCount: 10,
                  installmentFrequency: 'MONTHLY',
                  firstDueDate: new Date().toISOString(),
                  lastDueDate: new Date().toISOString(),
                  amountCollected: 10000,
                  outstandingAmount: 90000,
                  planStatus: 'ACTIVE',
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes('/payments?')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: [
                {
                  id: 'pay-1',
                  paymentCode: 'PAY-2026-0002',
                  receiptNumber: 'RCPT-2026-0002',
                  saleId: 'sale-1',
                  saleCode: 'SALE-2026-0009',
                  installmentPlanId: 'plan-1',
                  planCode: 'PLAN-2026-0004',
                  customerId: 'cust-1',
                  customerName: 'Mohan Yadav',
                  customerPhone: '9876543210',
                  paymentAmount: 10000,
                  paymentDate: new Date().toISOString(),
                  paymentMethod: 'CASH',
                  paymentStatus: 'COMPLETED',
                  paymentPurpose: 'INSTALLMENT',
                  allocatedAmount: 10000,
                  unallocatedAmount: 0,
                  collectedBy: { id: 'u1', name: 'Owner' },
                  createdAt: new Date().toISOString(),
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response('Not found', { status: 404 });
      });

      vi.stubGlobal('fetch', fetchMock);

      render(
        <CustomerDetailPage
          customerId="cust-1"
          onBack={vi.fn()}
          onSelectSale={vi.fn()}
          onSelectPlan={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getAllByText('SALE-2026-0009').length).toBeGreaterThanOrEqual(2);
      });

      expect(screen.getByText('Yatri Deluxe EV')).toBeTruthy();
      expect(screen.getByText('PLAN-2026-0004')).toBeTruthy();
      expect(screen.getByText('RCPT-2026-0002')).toBeTruthy();
      expect(screen.queryByText(/will automatically be listed here/i)).toBeNull();
    });
  });
});
