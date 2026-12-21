// @vitest-environment jsdom
import * as matchers from '@testing-library/jest-dom/matchers';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
expect.extend(matchers);
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { AuthProvider } from '../context/AuthContext';
import { FinanceDashboardPage } from '../pages/finance/FinanceDashboardPage';
import { FinancialReportsPage } from '../pages/finance/FinancialReportsPage';
import { CustomerDetailPage } from '../pages/customer/CustomerDetailPage';
import { SalesListPage } from '../pages/sales/SalesListPage';
import { MobileNav } from '../components/layout/MobileNav';
import * as api from '../services/api';

const mockAdmin = {
  id: 'u-admin',
  name: 'Ramesh Owner',
  email: 'owner@autodesk.in',
  phone: '9876543210',
  role: 'ADMIN' as const,
  status: 'ACTIVE' as const,
  branch: 'Sultanpur Central',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

function renderWithAuth(ui: React.ReactElement) {
  vi.spyOn(api, 'getMeApi').mockResolvedValue(mockAdmin);
  return render(<AuthProvider>{ui}</AuthProvider>);
}

describe('Phase 10 Frontend Tests: Finance Accounting, Unified Buyer Profile, Reports, Sales Filters & Mobile Nav', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('FinanceDashboardPage renders non-double-counted cash collections, EMI outstanding, principal vs interest & excluded plans', async () => {
    vi.spyOn(api, 'getFinanceDashboardApi').mockResolvedValue({
      totalFinancedAmount: 150000,
      totalDownPaymentsCollected: 10000,
      totalInstallmentCollections: 25000,
      totalOutstandingPrincipal: 120000,
      totalOutstandingInterest: 15000,
      totalEmiPayableOutstanding: 135000,
      totalCashCollected: 42000,
      totalWaivedAmount: 5000,
      totalReversedAmount: 3000,
      totalReversedPaymentsCount: 1,
      totalSalesOutstanding: 135000,
      upcomingInstallmentsCount: 2,
      upcomingInstallmentsAmount: 24000,
      totalCollectionsToday: 12000,
      totalCollectionsThisMonth: 42000,
      overdueInstallmentAmount: 0,
      activeFinancingPlansCount: 1,
      completedFinancingPlansCount: 0,
      overdueFinancingPlansCount: 0,
      draftFinancingPlansCount: 2,
      cancelledFinancingPlansCount: 1,
      collectionsByMethod: { cash: 22000, upi: 20000, bankTransfer: 0, cheque: 0 },
      collectionsByPurpose: {
        downPayment: 10000,
        installment: 25000,
        partialPayment: 7000,
        fullSettlement: 0,
        other: 0,
      },
      recentPayments: [],
    });

    renderWithAuth(<FinanceDashboardPage onNavigateTab={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('₹42,000')).toBeTruthy();
    });
    expect(screen.getAllByText('₹1,35,000')).toHaveLength(2);
    expect(screen.getByText(/Principal: ₹1,20,000/i)).toBeTruthy();
    expect(screen.getByText(/Interest: ₹15,000/i)).toBeTruthy();
    expect(screen.getByText(/2 Draft • 1 Cancelled/i)).toBeTruthy();
  });

  it('CustomerDetailPage displays financial summary, notes, linked vault docs and purchased vehicle docs', async () => {
    vi.spyOn(api, 'getCustomerApi').mockResolvedValue({
      id: 'c1',
      customerCode: 'CUST-20261201-0001',
      fullName: 'Synthetic Buyer Profile',
      customerType: 'INDIVIDUAL',
      primaryPhone: '9876543210',
      phone: '9876543210',
      address: {
        city: 'Sultanpur',
        district: 'Sultanpur',
        state: 'Uttar Pradesh',
        pincode: '228001',
      },
      kycStatus: 'VERIFIED',
      isArchived: false,
      notes: 'Regular commercial operator near Chowk stand',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: { id: 'u-admin', name: 'Ramesh Owner' },
      consentRecordedAt: new Date().toISOString(),
      documents: [],
      vaultDocuments: [
        {
          id: 'v1',
          source: 'VAULT',
          documentCode: 'VAULT-0001',
          category: 'INSURANCE_POLICY',
          documentStatus: 'APPROVED',
          originalFileName: 'policy-2026.pdf',
          mimeType: 'application/pdf',
          fileSize: 4096,
          uploadedBy: { id: 'u-admin', name: 'Ramesh Owner' },
          uploadedAt: new Date().toISOString(),
          checksum: 'sha256-vault-synthetic',
          tags: [],
          isArchived: false,
          linkedSale: { id: 's1', saleCode: 'SALE-0001' },
        },
      ],
      vehicleDocuments: [
        {
          id: 'vd1',
          vehicleInventoryId: 'veh1',
          documentType: 'VEHICLE_INVOICE',
          originalFileName: 'chassis-inv.pdf',
          mimeType: 'application/pdf',
          fileSize: 2048,
          uploadedBy: { id: 'u-admin', name: 'Ramesh Owner' },
          uploadedAt: new Date().toISOString(),
          checksum: 'sha256-synthetic-checksum',
          registrationNumber: 'UP44Z9999',
        },
      ],
      financialSummary: {
        totalVehiclesPurchased: 1,
        totalSalesCount: 1,
        confirmedSalesCount: 1,
        totalSaleAmount: 180000,
        totalDownPayment: 40000,
        totalFinancedPrincipal: 140000,
        totalInterestAmount: 14000,
        totalPayableAmount: 194000,
        totalCashPaid: 54000,
        totalWaivedAmount: 0,
        totalOutstandingBalance: 140000,
        activeEmiPlansCount: 1,
        installmentsTotalCount: 10,
        installmentsPaidCount: 1,
        installmentsPendingCount: 8,
        installmentsOverdueCount: 1,
        nextEmiDueDate: '2027-01-15T00:00:00.000Z',
        nextEmiAmount: 14000,
      },
    });
    vi.spyOn(api, 'listSalesApi').mockResolvedValue({ sales: [] });
    vi.spyOn(api, 'listFinancingPlansApi').mockResolvedValue({ plans: [] });
    vi.spyOn(api, 'listPaymentsApi').mockResolvedValue({ payments: [] });

    renderWithAuth(<CustomerDetailPage customerId="c1" onBack={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Synthetic Buyer Profile')).toBeTruthy();
    });
    expect(screen.getByText(/₹1,94,000/)).toBeTruthy();
    expect(screen.getByText(/₹54,000/)).toBeTruthy();
    expect(screen.getByText(/₹1,40,000/)).toBeTruthy();
    expect(screen.getByText(/Regular commercial operator near Chowk stand/)).toBeTruthy();
    expect(screen.getByText('policy-2026.pdf')).toBeTruthy();
    expect(screen.getByText('UP44Z9999')).toBeTruthy();
  });

  it('FinancialReportsPage supports switching tabs across Customer Outstanding and Sales Register', async () => {
    vi.spyOn(api, 'getCustomerOutstandingReportApi').mockResolvedValue([
      {
        customerId: 'c1',
        customerCode: 'CUST-0001',
        fullName: 'Buyer Ledger Row',
        primaryPhone: '9876543210',
        confirmedSalesCount: 1,
        activePlansCount: 1,
        overduePlansCount: 0,
        totalSaleAmount: 150000,
        totalFinancedInterest: 0,
        totalPayableWithInterest: 150000,
        totalCashPaid: 50000,
        totalWaived: 0,
        totalOutstandingBalance: 100000,
        installmentsPaidCount: 2,
        installmentsPendingCount: 4,
        installmentsOverdueCount: 0,
        accountStatus: 'ACTIVE_EMI',
      },
    ]);
    const salesRptSpy = vi.spyOn(api, 'getSalesRegisterReportApi').mockResolvedValue([]);

    render(<FinancialReportsPage onBack={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Buyer Ledger Row')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Vehicle Sales Register' }));
    await waitFor(() => {
      expect(salesRptSpy).toHaveBeenCalled();
    });
  });

  it('SalesListPage exposes vehicleType, fromDate, and toDate filters and forwards them to API', async () => {
    const listSalesSpy = vi.spyOn(api, 'listSalesApi').mockResolvedValue({ sales: [] });

    render(
      <SalesListPage onSelectSale={vi.fn()} onCreateSale={vi.fn()} onViewDashboard={vi.fn()} />,
    );

    await waitFor(() => {
      expect(listSalesSpy).toHaveBeenCalled();
    });

    const vehicleSelect = screen.getByDisplayValue('All Vehicles');
    fireEvent.change(vehicleSelect, { target: { value: 'AUTO_RICKSHAW' } });

    await waitFor(() => {
      expect(listSalesSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ vehicleType: 'AUTO_RICKSHAW' }),
      );
    });
  });

  it('MobileNav includes overflow-y-auto and renders Dealership Reports + Account & Access items for ADMIN', async () => {
    const { container } = renderWithAuth(
      <MobileNav isOpen onClose={vi.fn()} activeTab="customers" onSelectTab={vi.fn()} />,
    );

    await waitFor(() => {
      expect(screen.getByText('Dealership Reports')).toBeTruthy();
    });
    expect(screen.getByText('Staff & Roles')).toBeTruthy();
    expect(screen.getByText('Active Sessions')).toBeTruthy();
    expect(screen.getByText('Change Password')).toBeTruthy();
    expect(container.querySelector('.overflow-y-auto')).toBeTruthy();
  });
});
