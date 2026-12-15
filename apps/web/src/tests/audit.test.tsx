// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import { hasPermission } from '@autodesk/shared-types';
import { securityAuditExportQuerySchema, securityAuditQuerySchema } from '@autodesk/validation';
import * as AuthContextModule from '../context/AuthContext';
import * as ApiModule from '../services/api';
import { SecurityAuditPage } from '../pages/audit/SecurityAuditPage';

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

const sampleSummary = {
  totalEvents: 28,
  failedLogins: 3,
  successfulLogins: 10,
  tokenReuseAlerts: 1,
  securityAlerts: 4,
  userManagementEvents: 5,
  customerKycDocEvents: 4,
  vehicleDocEvents: 2,
  vaultDocEvents: {
    uploads: 2,
    downloads: 1,
    reviews: 1,
    archivesRestores: 0,
    deletions: 0,
  },
  recentSensitiveActions: [
    {
      id: '507f1f77bcf86cd799439021',
      action: 'AUTH_LOGIN_FAILURE' as const,
      resultStatus: 'FAILURE' as const,
      actor: { id: 'anonymous', name: 'Anonymous / Unauthenticated', isDeleted: false },
      targetEntity: 'Auth',
      targetEntityId: 'bad@autodesk.in',
      ipAddress: '127.0.0.1',
      metadata: { reason: 'User not found' },
      timestamp: '2026-06-15T09:00:00.000Z',
    },
  ],
};

describe('Module 06C: Security Audit Log Validation, RBAC & Admin Dashboard UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('validates security audit query & export schemas and enforces ADMIN-only permission', () => {
    const validQuery = securityAuditQuerySchema.safeParse({
      page: '2',
      limit: '20',
      status: 'FAILURE',
      startDate: '2026-06-01',
    });
    expect(validQuery.success).toBe(true);

    const exportTooHigh = securityAuditExportQuerySchema.safeParse({ limit: '5000' });
    expect(exportTooHigh.success).toBe(false);

    expect(hasPermission('ADMIN', 'audit:read')).toBe(true);
    expect(hasPermission('MANAGER', 'audit:read')).toBe(false);
    expect(hasPermission('STAFF', 'audit:read')).toBe(false);
  });

  it('denies access immediately for MANAGER and STAFF without making audit API requests', () => {
    const summarySpy = vi.spyOn(ApiModule, 'getSecurityAuditSummaryApi');
    const listSpy = vi.spyOn(ApiModule, 'listSecurityAuditLogsApi');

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

    render(<SecurityAuditPage onNavigate={vi.fn()} />);
    expect(screen.getByText(/Access Denied/i)).toBeTruthy();
    expect(summarySpy).not.toHaveBeenCalled();
    expect(listSpy).not.toHaveBeenCalled();
  });

  it('renders live dashboard cards, filter bar, expandable metadata, details modal & CSV export for ADMIN', async () => {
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
    vi.spyOn(ApiModule, 'getSecurityAuditSummaryApi').mockResolvedValue(sampleSummary);
    vi.spyOn(ApiModule, 'listSecurityAuditLogsApi').mockResolvedValue({
      items: sampleSummary.recentSensitiveActions,
      total: 25,
      page: 1,
      limit: 20,
      totalPages: 2,
    });
    const detailSpy = vi
      .spyOn(ApiModule, 'getSecurityAuditLogByIdApi')
      .mockResolvedValue(sampleSummary.recentSensitiveActions[0]!);
    const exportSpy = vi.spyOn(ApiModule, 'exportSecurityAuditCsvApi').mockResolvedValue();

    render(<SecurityAuditPage onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('28')).toBeTruthy();
    });

    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('4')).toBeTruthy();
    expect(screen.getAllByText('AUTH_LOGIN_FAILURE').length).toBeGreaterThan(0);

    // Toggle inline metadata inspector
    fireEvent.click(screen.getByLabelText('Toggle metadata 507f1f77bcf86cd799439021'));
    expect(screen.getByText(/User not found/)).toBeTruthy();

    // Open event details modal
    fireEvent.click(screen.getByLabelText('Inspect audit 507f1f77bcf86cd799439021'));
    await waitFor(() => {
      expect(detailSpy).toHaveBeenCalledWith('507f1f77bcf86cd799439021');
    });
    expect(screen.getByText('Redacted Metadata Payload')).toBeTruthy();

    // Export CSV button
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    await waitFor(() => {
      expect(exportSpy).toHaveBeenCalledTimes(1);
    });

    // Pagination Next button advances page
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => {
      expect(ApiModule.listSecurityAuditLogsApi).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2 }),
      );
    });
  });

  it('renders empty and error states cleanly when backend fails or returns zero events', async () => {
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
    vi.spyOn(ApiModule, 'getSecurityAuditSummaryApi').mockRejectedValueOnce(
      new Error('MongoDB timeout'),
    );
    vi.spyOn(ApiModule, 'listSecurityAuditLogsApi').mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 1,
    });

    render(<SecurityAuditPage onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('MongoDB timeout')).toBeTruthy();
    });
    expect(screen.getByText('No audit events matched the selected filters')).toBeTruthy();
  });
});
