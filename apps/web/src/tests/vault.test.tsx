// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import { hasPermission } from '@autodesk/shared-types';
import {
  vaultDocumentQuerySchema,
  vaultDocumentReviewSchema,
  vaultDocumentUploadBodySchema,
} from '@autodesk/validation';
import * as AuthContextModule from '../context/AuthContext';
import * as ApiModule from '../services/api';
import { DocumentVaultPage } from '../pages/vault/DocumentVaultPage';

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
  totalDocuments: 4,
  pendingReviews: 1,
  approvedDocuments: 2,
  rejectedDocuments: 1,
  expiringDocuments: 1,
  archivedDocuments: 1,
  byCategory: [{ category: 'DEALERSHIP_LICENSE' as const, count: 2 }],
  bySource: [{ source: 'VAULT' as const, count: 4 }],
};

const sampleDocs = [
  {
    id: '507f1f77bcf86cd799439011',
    documentCode: 'DOC-20260401-AA11BB',
    source: 'VAULT' as const,
    category: 'DEALERSHIP_LICENSE' as const,
    subType: 'Trade Certificate',
    originalFileName: 'sultanpur-trade-cert.pdf',
    mimeType: 'application/pdf',
    fileSize: 204800,
    checksum: 'a'.repeat(64),
    documentStatus: 'UPLOADED' as const,
    tags: ['trade', 'sultanpur'],
    uploadedBy: { id: 'u1', name: 'Owner Admin' },
    uploadedAt: '2026-04-01T10:00:00.000Z',
    isArchived: false,
  },
];

describe('Module 06B: Centralized Document Vault Validation, RBAC & UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('validates Vault upload, review, and query schemas cleanly', () => {
    const validUpload = vaultDocumentUploadBodySchema.safeParse({
      category: 'GST_CERTIFICATE',
      tags: 'gst, up, 2026',
      allowDuplicate: 'true',
    });
    expect(validUpload.success).toBe(true);
    if (validUpload.success) {
      expect(validUpload.data.tags).toEqual(['gst', 'up', '2026']);
      expect(validUpload.data.allowDuplicate).toBe(true);
    }

    const rejectedWithoutReason = vaultDocumentReviewSchema.safeParse({
      status: 'REJECTED',
      remarks: 'no',
    });
    expect(rejectedWithoutReason.success).toBe(false);

    const parsedQuery = vaultDocumentQuerySchema.safeParse({
      page: '2',
      limit: '15',
      archivedFilter: 'ARCHIVED',
    });
    expect(parsedQuery.success).toBe(true);
  });

  it('enforces centralized RBAC document permissions across ADMIN, MANAGER, and STAFF', () => {
    expect(hasPermission('ADMIN', 'documents:delete')).toBe(true);
    expect(hasPermission('ADMIN', 'documents:archive')).toBe(true);
    expect(hasPermission('MANAGER', 'documents:archive')).toBe(true);
    expect(hasPermission('MANAGER', 'documents:delete')).toBe(false);
    expect(hasPermission('STAFF', 'documents:read')).toBe(true);
    expect(hasPermission('STAFF', 'documents:upload')).toBe(true);
    expect(hasPermission('STAFF', 'documents:review')).toBe(false);
    expect(hasPermission('STAFF', 'documents:archive')).toBe(false);
    expect(hasPermission('STAFF', 'documents:delete')).toBe(false);
  });

  it('renders KPI stats, document list, and full ADMIN actions on DocumentVaultPage', async () => {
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
    vi.spyOn(ApiModule, 'getVaultSummaryApi').mockResolvedValue(sampleSummary);
    vi.spyOn(ApiModule, 'listVaultDocumentsApi').mockResolvedValue({
      items: sampleDocs,
      total: 1,
      page: 1,
      limit: 15,
      totalPages: 1,
    });

    render(<DocumentVaultPage />);

    await waitFor(() => {
      expect(screen.getAllByText('DOC-20260401-AA11BB').length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText('sultanpur-trade-cert.pdf').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Inspect DOC-20260401-AA11BB')).toBeTruthy();
    expect(screen.getByLabelText('Download DOC-20260401-AA11BB')).toBeTruthy();
    expect(screen.getByLabelText('Review DOC-20260401-AA11BB')).toBeTruthy();
    expect(screen.getByLabelText('Archive DOC-20260401-AA11BB')).toBeTruthy();
    expect(screen.getByLabelText('Delete DOC-20260401-AA11BB')).toBeTruthy();
    expect(screen.getByText('Upload Document')).toBeTruthy();
  });

  it('hides review, archive, and delete buttons when logged in as STAFF and opens Upload modal cleanly', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: makeUser('STAFF'),
      isAuthenticated: true,
      isLoading: false,
      isSessionExpired: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshSession: vi.fn(),
      closeSessionExpiredModal: vi.fn(),
      setUser: vi.fn(),
    });
    vi.spyOn(ApiModule, 'getVaultSummaryApi').mockResolvedValue(sampleSummary);
    vi.spyOn(ApiModule, 'listVaultDocumentsApi').mockResolvedValue({
      items: sampleDocs,
      total: 1,
      page: 1,
      limit: 15,
      totalPages: 1,
    });
    vi.spyOn(ApiModule, 'listCustomersApi').mockResolvedValue({ customers: [] });
    vi.spyOn(ApiModule, 'listInventoryVehiclesApi').mockResolvedValue({
      vehicles: [],
      total: 0,
      page: 1,
      totalPages: 1,
    });
    vi.spyOn(ApiModule, 'listSalesApi').mockResolvedValue({ sales: [] });

    render(<DocumentVaultPage />);

    await waitFor(() => {
      expect(screen.getAllByText('DOC-20260401-AA11BB').length).toBeGreaterThan(0);
    });

    expect(screen.getByLabelText('Download DOC-20260401-AA11BB')).toBeTruthy();
    expect(screen.queryByLabelText('Review DOC-20260401-AA11BB')).toBeNull();
    expect(screen.queryByLabelText('Archive DOC-20260401-AA11BB')).toBeNull();
    expect(screen.queryByLabelText('Delete DOC-20260401-AA11BB')).toBeNull();

    fireEvent.click(screen.getByText('Upload Document'));
    await waitFor(() => {
      expect(screen.getByText('Upload Document to Encrypted S3 Vault')).toBeTruthy();
    });
  });
});
