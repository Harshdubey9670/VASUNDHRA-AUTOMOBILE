// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import { hasPermission } from '@autodesk/shared-types';
import {
  financialAuditDashboardQuerySchema,
  financialAuditExportQuerySchema,
  financialAuditQuerySchema,
} from '@autodesk/validation';
import * as AuthContextModule from '../context/AuthContext';
import * as ApiModule from '../services/api';
import { FinancialAuditPage } from '../pages/audit/FinancialAuditPage';
import { Sidebar } from '../components/layout/Sidebar';

const makeUser = (role: 'ADMIN' | 'MANAGER' | 'STAFF') => ({
  id: `user-${role.toLowerCase()}`,
  name: `${role} User`,
  email: `${role.toLowerCase()}@autodesk.in`,
  phone: '9876543210',
  role,
  status: 'ACTIVE' as const,
  branch: 'Sultanpur Central',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

const sampleAuditItem = {
  id: '507f1f77bcf86cd799439051',
  action: 'PAYMENT_COLLECT',
  entityType: 'PAYMENT' as const,
  entityId: '507f1f77bcf86cd799439052',
  sale: { id: '507f1f77bcf86cd799439053', saleCode: 'SALE-20260701-0001' },
  customer: {
    id: '507f1f77bcf86cd799439054',
    customerCode: 'CUST-202607-0001',
    fullName: 'Mahesh Yadav',
  },
  paymentId: '507f1f77bcf86cd799439052',
  installmentPlanId: '507f1f77bcf86cd799439055',
  relevantAmount: 12500,
  previousValues: { balanceAmount: 150000, aadhaar: 'XXXX-XXXX-9012' },
  newValues: { paymentAmount: 12500, balanceAmount: 137500 },
  fieldDiffs: [
    { field: 'balanceAmount', previousValue: 150000, newValue: 137500, changed: true },
    { field: 'paymentAmount', previousValue: null, newValue: 12500, changed: true },
    { field: 'aadhaar', previousValue: 'XXXX-XXXX-9012', newValue: null, changed: true },
  ],
  reason: 'EMI #1 paid via UPI',
  performedBy: { id: 'u1', name: 'Staff User', email: 'staff@autodesk.in', role: 'STAFF' as const },
  timestamp: '2026-07-05T10:00:00.000Z',
};

const sampleDashboard = {
  totalEvents: 14,
  paymentEvents: 7,
  paymentReversals: 1,
  installmentWaivers: 1,
  planRestructures: 2,
  planLifecycleEvents: 3,
  adjustments: 0,
  auditedCollectedAmount: 85000,
  auditedReversedAmount: 5000,
  auditedWaivedAmount: 500,
  eventsByAction: [{ action: 'PAYMENT_COLLECT', count: 6 }],
  eventsByUser: [{ userId: 'u1', name: 'Staff User', count: 10 }],
  eventsByDay: [{ date: '2026-07-05', count: 5 }],
  recentChanges: [sampleAuditItem],
};

describe('Module 06D: Financial Audit Validation, RBAC & UI Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('validates Financial Audit query/export schemas and restricts finance:audit:read to ADMIN', () => {
    const valid = financialAuditQuerySchema.safeParse({
      page: '1',
      limit: '20',
      entityType: 'PAYMENT',
      startDate: '2026-07-01',
      endDate: '2026-07-10',
    });
    expect(valid.success).toBe(true);

    const invertedDates = financialAuditDashboardQuerySchema.safeParse({
      startDate: '2026-07-10',
      endDate: '2026-07-01',
    });
    expect(invertedDates.success).toBe(false);

    const excessiveExport = financialAuditExportQuerySchema.safeParse({ limit: '5000' });
    expect(excessiveExport.success).toBe(false);

    expect(hasPermission('ADMIN', 'finance:audit:read')).toBe(true);
    expect(hasPermission('MANAGER', 'finance:audit:read')).toBe(false);
    expect(hasPermission('STAFF', 'finance:audit:read')).toBe(false);
  });

  it('denies MANAGER & STAFF access immediately without calling financial audit APIs and hides Sidebar link', () => {
    const dashSpy = vi.spyOn(ApiModule, 'getFinancialAuditDashboardApi');
    const listSpy = vi.spyOn(ApiModule, 'listFinancialAuditLogsApi');

    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: makeUser('MANAGER'),
      isAuthenticated: true,
      isLoading: false,
      isSessionExpired: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshSession: vi.fn(),
      closeSessionExpiredModal: vi.fn(),
      setUser: vi.fn(),
    });

    render(<Sidebar activeTab="foundation" onSelectTab={vi.fn()} />);
    expect(screen.queryByText('Financial Audit')).toBeNull();
    cleanup();

    render(<FinancialAuditPage onNavigate={vi.fn()} />);
    expect(screen.getByText(/Access Denied/i)).toBeTruthy();
    expect(dashSpy).not.toHaveBeenCalled();
    expect(listSpy).not.toHaveBeenCalled();
  });

  it('renders live KPIs, table, filters, before/after Change Inspector, navigation & CSV export for ADMIN', async () => {
    const onNavigate = vi.fn();
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: makeUser('ADMIN'),
      isAuthenticated: true,
      isLoading: false,
      isSessionExpired: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshSession: vi.fn(),
      closeSessionExpiredModal: vi.fn(),
      setUser: vi.fn(),
    });

    vi.spyOn(ApiModule, 'listUsersApi').mockResolvedValue({
      users: [makeUser('ADMIN')],
      total: 1,
      totalPages: 1,
    });
    vi.spyOn(ApiModule, 'getFinancialAuditDashboardApi').mockResolvedValue(sampleDashboard);
    vi.spyOn(ApiModule, 'listFinancialAuditLogsApi').mockResolvedValue({
      items: [sampleAuditItem],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
    vi.spyOn(ApiModule, 'getFinancialAuditLogByIdApi').mockResolvedValue(sampleAuditItem);
    const exportSpy = vi.spyOn(ApiModule, 'exportFinancialAuditCsvApi').mockResolvedValue();

    render(<FinancialAuditPage onNavigate={onNavigate} />);

    await waitFor(() => {
      expect(screen.getByText('14')).toBeTruthy();
    });

    expect(screen.getByText(/Audited Collected Volume: ₹85,000/i)).toBeTruthy();
    expect(screen.getByText('SALE-20260701-0001')).toBeTruthy();

    // Open Change History Inspector modal
    fireEvent.click(screen.getByLabelText('Inspect financial audit 507f1f77bcf86cd799439051'));
    await waitFor(() => {
      expect(screen.getByText('Before & After Value Comparison')).toBeTruthy();
    });
    expect(screen.getByText('XXXX-XXXX-9012')).toBeTruthy();
    expect(screen.getAllByText(/1,50,000/).length).toBeGreaterThan(0);

    // Navigate to Sale via inspector link
    fireEvent.click(screen.getByRole('button', { name: /Open Sale \(SALE-20260701-0001\)/i }));
    expect(onNavigate).toHaveBeenCalledWith('sale-detail', '507f1f77bcf86cd799439053');

    // Trigger CSV export
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    await waitFor(() => {
      expect(exportSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('handles empty datasets and API failure states gracefully', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: makeUser('ADMIN'),
      isAuthenticated: true,
      isLoading: false,
      isSessionExpired: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshSession: vi.fn(),
      closeSessionExpiredModal: vi.fn(),
      setUser: vi.fn(),
    });
    vi.spyOn(ApiModule, 'listUsersApi').mockResolvedValue({ users: [], total: 0, totalPages: 1 });
    vi.spyOn(ApiModule, 'getFinancialAuditDashboardApi').mockRejectedValueOnce(
      new Error('Audit aggregation unavailable'),
    );
    vi.spyOn(ApiModule, 'listFinancialAuditLogsApi').mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 1,
    });

    render(<FinancialAuditPage onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Audit aggregation unavailable')).toBeTruthy();
    });
    expect(screen.getByText('No financial audit events matched the selected filters')).toBeTruthy();
  });
});
