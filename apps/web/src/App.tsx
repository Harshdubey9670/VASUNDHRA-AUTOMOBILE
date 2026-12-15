import React, { Suspense, lazy, useState } from 'react';
import { hasPermission } from '@autodesk/shared-types';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './components/layout/AppLayout';
import { LoadingSpinner } from './components/ui/LoadingSpinner';
import { FoundationDashboard } from './pages/FoundationDashboard';
import { LoginPage } from './pages/auth/LoginPage';
import { AccessDeniedPage } from './pages/auth/AccessDeniedPage';
import { SessionExpiredModal } from './pages/auth/SessionExpiredModal';

const SystemHealth = lazy(() =>
  import('./pages/SystemHealth').then((m) => ({ default: m.SystemHealth })),
);
const UIComponentsGallery = lazy(() =>
  import('./pages/UIComponentsGallery').then((m) => ({ default: m.UIComponentsGallery })),
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
);
const ResetPasswordPage = lazy(() =>
  import('./pages/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
);
const FirstOwnerSetupPage = lazy(() =>
  import('./pages/auth/FirstOwnerSetupPage').then((m) => ({ default: m.FirstOwnerSetupPage })),
);
const ChangePasswordPage = lazy(() =>
  import('./pages/auth/ChangePasswordPage').then((m) => ({ default: m.ChangePasswordPage })),
);
const SessionManagementPage = lazy(() =>
  import('./pages/auth/SessionManagementPage').then((m) => ({
    default: m.SessionManagementPage,
  })),
);
const UserManagementPage = lazy(() =>
  import('./pages/auth/UserManagementPage').then((m) => ({ default: m.UserManagementPage })),
);

const CustomerListPage = lazy(() =>
  import('./pages/customer/CustomerListPage').then((m) => ({ default: m.CustomerListPage })),
);
const CustomerDetailPage = lazy(() =>
  import('./pages/customer/CustomerDetailPage').then((m) => ({ default: m.CustomerDetailPage })),
);

const InventoryDashboardPage = lazy(() =>
  import('./pages/inventory/InventoryDashboardPage').then((m) => ({
    default: m.InventoryDashboardPage,
  })),
);
const SupplierListPage = lazy(() =>
  import('./pages/inventory/SupplierListPage').then((m) => ({ default: m.SupplierListPage })),
);
const SupplierDetailPage = lazy(() =>
  import('./pages/inventory/SupplierDetailPage').then((m) => ({
    default: m.SupplierDetailPage,
  })),
);
const VehicleModelListPage = lazy(() =>
  import('./pages/inventory/VehicleModelListPage').then((m) => ({
    default: m.VehicleModelListPage,
  })),
);
const VehicleModelDetailPage = lazy(() =>
  import('./pages/inventory/VehicleModelDetailPage').then((m) => ({
    default: m.VehicleModelDetailPage,
  })),
);
const PurchaseListPage = lazy(() =>
  import('./pages/inventory/PurchaseListPage').then((m) => ({ default: m.PurchaseListPage })),
);
const PurchaseDetailPage = lazy(() =>
  import('./pages/inventory/PurchaseDetailPage').then((m) => ({
    default: m.PurchaseDetailPage,
  })),
);
const InventoryListPage = lazy(() =>
  import('./pages/inventory/InventoryListPage').then((m) => ({ default: m.InventoryListPage })),
);
const InventoryDetailPage = lazy(() =>
  import('./pages/inventory/InventoryDetailPage').then((m) => ({
    default: m.InventoryDetailPage,
  })),
);

const SalesListPage = lazy(() =>
  import('./pages/sales/SalesListPage').then((m) => ({ default: m.SalesListPage })),
);
const CreateSalePage = lazy(() =>
  import('./pages/sales/CreateSalePage').then((m) => ({ default: m.CreateSalePage })),
);
const SaleDetailPage = lazy(() =>
  import('./pages/sales/SaleDetailPage').then((m) => ({ default: m.SaleDetailPage })),
);
const SalesDashboardPage = lazy(() =>
  import('./pages/sales/SalesDashboardPage').then((m) => ({ default: m.SalesDashboardPage })),
);
const TaxRuleManagementPage = lazy(() =>
  import('./pages/sales/TaxRuleManagementPage').then((m) => ({
    default: m.TaxRuleManagementPage,
  })),
);

const FinanceDashboardPage = lazy(() =>
  import('./pages/finance/FinanceDashboardPage').then((m) => ({
    default: m.FinanceDashboardPage,
  })),
);
const FinancingListPage = lazy(() =>
  import('./pages/finance/FinancingListPage').then((m) => ({ default: m.FinancingListPage })),
);
const FinancingDetailPage = lazy(() =>
  import('./pages/finance/FinancingDetailPage').then((m) => ({
    default: m.FinancingDetailPage,
  })),
);
const PaymentHistoryPage = lazy(() =>
  import('./pages/finance/PaymentHistoryPage').then((m) => ({
    default: m.PaymentHistoryPage,
  })),
);
const OverdueInstallmentsPage = lazy(() =>
  import('./pages/finance/OverdueInstallmentsPage').then((m) => ({
    default: m.OverdueInstallmentsPage,
  })),
);
const FinancialReportsPage = lazy(() =>
  import('./pages/finance/FinancialReportsPage').then((m) => ({
    default: m.FinancialReportsPage,
  })),
);

const DocumentVaultPage = lazy(() =>
  import('./pages/vault/DocumentVaultPage').then((m) => ({ default: m.DocumentVaultPage })),
);
const SecurityAuditPage = lazy(() =>
  import('./pages/audit/SecurityAuditPage').then((m) => ({ default: m.SecurityAuditPage })),
);
const FinancialAuditPage = lazy(() =>
  import('./pages/audit/FinancialAuditPage').then((m) => ({ default: m.FinancialAuditPage })),
);

const PageSuspenseFallback: React.FC = () => (
  <div className="p-16 flex flex-col items-center justify-center gap-3">
    <LoadingSpinner size="lg" />
    <span className="text-xs text-slate-500 dark:text-slate-400">Loading module...</span>
  </div>
);

function getInitialRouteState(): { initialTab: string; initialResetToken: string } {
  if (typeof window === 'undefined') {
    return { initialTab: 'foundation', initialResetToken: '' };
  }
  const params = new URLSearchParams(window.location.search);
  const viewParam = params.get('view');
  const tokenParam = params.get('token') || '';
  const allowedInitialViews = new Set([
    'foundation',
    'health',
    'gallery',
    'login',
    'forgot-password',
    'reset-password',
    'first-owner-setup',
  ]);
  const initialTab = viewParam && allowedInitialViews.has(viewParam) ? viewParam : 'foundation';
  return {
    initialTab,
    initialResetToken: initialTab === 'reset-password' ? tokenParam : '',
  };
}

const AppContent: React.FC = () => {
  const initialRoute = getInitialRouteState();
  const [activeTab, setActiveTab] = useState<string>(initialRoute.initialTab);
  const [resetToken, setResetToken] = useState<string>(initialRoute.initialResetToken);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<string>('');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [selectedSaleId, setSelectedSaleId] = useState<string>('');
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const {
    user,
    isAuthenticated,
    isLoading: isAuthLoading,
    isSessionExpired,
    closeSessionExpiredModal,
  } = useAuth();

  const PUBLIC_TABS = new Set(['foundation', 'health', 'gallery']);
  const isProtectedTab = !PUBLIC_TABS.has(activeTab);

  const handleNavigate = (view: string, data?: unknown) => {
    if (view === 'reset-password' && data && typeof data === 'object' && 'token' in data) {
      setResetToken((data as { token: string }).token);
    }
    if (view === 'customer-detail' && typeof data === 'string') {
      setSelectedCustomerId(data);
    }
    if (view === 'supplier-detail' && typeof data === 'string') {
      setSelectedSupplierId(data);
    }
    if (view === 'model-detail' && typeof data === 'string') {
      setSelectedModelId(data);
    }
    if (view === 'purchase-detail' && typeof data === 'string') {
      setSelectedPurchaseId(data);
    }
    if (view === 'vehicle-detail' && typeof data === 'string') {
      setSelectedVehicleId(data);
    }
    if (view === 'sale-detail' && typeof data === 'string') {
      setSelectedSaleId(data);
    }
    if (view === 'financing-detail' && typeof data === 'string') {
      setSelectedPlanId(data);
    }
    setActiveTab(view);
  };

  // Full-page authentication views outside layout
  if (activeTab === 'login') {
    return <LoginPage onNavigate={handleNavigate} />;
  }

  if (activeTab === 'forgot-password') {
    return (
      <Suspense fallback={<PageSuspenseFallback />}>
        <ForgotPasswordPage onNavigate={handleNavigate} />
      </Suspense>
    );
  }

  if (activeTab === 'reset-password') {
    return (
      <Suspense fallback={<PageSuspenseFallback />}>
        <ResetPasswordPage initialToken={resetToken} onNavigate={handleNavigate} />
      </Suspense>
    );
  }

  if (activeTab === 'first-owner-setup') {
    return (
      <Suspense fallback={<PageSuspenseFallback />}>
        <FirstOwnerSetupPage onNavigate={handleNavigate} />
      </Suspense>
    );
  }

  if (isProtectedTab && isAuthLoading) {
    return (
      <AppLayout activeTab={activeTab} onSelectTab={handleNavigate}>
        <div className="p-16 flex justify-center">
          <LoadingSpinner size="lg" />
        </div>
      </AppLayout>
    );
  }

  if (isProtectedTab && !isAuthenticated) {
    return <LoginPage onNavigate={handleNavigate} />;
  }

  return (
    <AppLayout activeTab={activeTab} onSelectTab={handleNavigate}>
      <Suspense fallback={<PageSuspenseFallback />}>
        {activeTab === 'foundation' && <FoundationDashboard onNavigate={handleNavigate} />}
        {activeTab === 'health' && <SystemHealth />}
        {activeTab === 'gallery' && <UIComponentsGallery />}

        {/* Module 02 Customer Registry & KYC Processing Pages */}
        {activeTab === 'customers' && (
          <CustomerListPage
            onSelectCustomer={(id) => {
              setSelectedCustomerId(id);
              setActiveTab('customer-detail');
            }}
          />
        )}
        {activeTab === 'customer-detail' && (
          <CustomerDetailPage
            customerId={selectedCustomerId}
            onBack={() => setActiveTab('customers')}
            onSelectSale={(saleId) => {
              setSelectedSaleId(saleId);
              setActiveTab('sale-detail');
            }}
            onSelectPlan={(planId) => {
              setSelectedPlanId(planId);
              setActiveTab('financing-detail');
            }}
          />
        )}

        {/* Module 03 Inventory & Supplier Management Pages */}
        {activeTab === 'inventory-dashboard' && (
          <InventoryDashboardPage onNavigateTab={handleNavigate} />
        )}

        {activeTab === 'suppliers' && (
          <SupplierListPage
            onSelectSupplier={(id) => {
              setSelectedSupplierId(id);
              setActiveTab('supplier-detail');
            }}
          />
        )}
        {activeTab === 'supplier-detail' && (
          <SupplierDetailPage
            supplierId={selectedSupplierId}
            onBack={() => setActiveTab('suppliers')}
          />
        )}

        {activeTab === 'vehicle-models' && (
          <VehicleModelListPage
            onSelectModel={(id) => {
              setSelectedModelId(id);
              setActiveTab('model-detail');
            }}
          />
        )}
        {activeTab === 'model-detail' && (
          <VehicleModelDetailPage
            modelId={selectedModelId}
            onBack={() => setActiveTab('vehicle-models')}
          />
        )}

        {activeTab === 'purchases' && (
          <PurchaseListPage
            onSelectPurchase={(id) => {
              setSelectedPurchaseId(id);
              setActiveTab('purchase-detail');
            }}
          />
        )}
        {activeTab === 'purchase-detail' && (
          <PurchaseDetailPage
            purchaseId={selectedPurchaseId}
            onBack={() => setActiveTab('purchases')}
            onSelectVehicle={(vehId) => {
              setSelectedVehicleId(vehId);
              setActiveTab('vehicle-detail');
            }}
          />
        )}

        {activeTab === 'inventory' && (
          <InventoryListPage
            onSelectVehicle={(id) => {
              setSelectedVehicleId(id);
              setActiveTab('vehicle-detail');
            }}
          />
        )}
        {activeTab === 'vehicle-detail' && (
          <InventoryDetailPage
            vehicleId={selectedVehicleId}
            onBack={() => setActiveTab('inventory')}
          />
        )}

        {/* Module 04 Sales & Invoices Pages */}
        {activeTab === 'sales' && (
          <SalesListPage
            onSelectSale={(id) => {
              setSelectedSaleId(id);
              setActiveTab('sale-detail');
            }}
            onCreateSale={() => setActiveTab('create-sale')}
            onViewDashboard={() => setActiveTab('sales-dashboard')}
          />
        )}
        {activeTab === 'create-sale' && (
          <CreateSalePage
            onBack={() => setActiveTab('sales')}
            onSaleCreated={(saleId) => {
              setSelectedSaleId(saleId);
              setActiveTab('sale-detail');
            }}
          />
        )}
        {activeTab === 'sale-detail' && (
          <SaleDetailPage
            saleId={selectedSaleId}
            onBack={() => setActiveTab('sales')}
            onSelectPlan={(planId) => {
              setSelectedPlanId(planId);
              setActiveTab('financing-detail');
            }}
          />
        )}
        {activeTab === 'sales-dashboard' && (
          <SalesDashboardPage
            onBack={() => setActiveTab('sales')}
            onNewSale={() => setActiveTab('create-sale')}
            onManageTaxRules={() => setActiveTab('tax-rules')}
          />
        )}
        {activeTab === 'tax-rules' &&
          (user?.role === 'ADMIN' ? (
            <TaxRuleManagementPage onBack={() => setActiveTab('sales-dashboard')} />
          ) : (
            <AccessDeniedPage onNavigate={handleNavigate} />
          ))}

        {/* Module 05 Financing, EMI & Payment Receipts Pages */}
        {activeTab === 'finance-dashboard' &&
          (user?.role === 'ADMIN' || user?.role === 'MANAGER' ? (
            <FinanceDashboardPage onNavigateTab={handleNavigate} />
          ) : (
            <AccessDeniedPage onNavigate={handleNavigate} />
          ))}
        {activeTab === 'financing' && (
          <FinancingListPage
            onSelectPlan={(planId) => {
              setSelectedPlanId(planId);
              setActiveTab('financing-detail');
            }}
            onBack={() => setActiveTab(user?.role === 'STAFF' ? 'foundation' : 'finance-dashboard')}
          />
        )}
        {activeTab === 'financing-detail' && (
          <FinancingDetailPage planId={selectedPlanId} onBack={() => setActiveTab('financing')} />
        )}
        {activeTab === 'payments' && (
          <PaymentHistoryPage
            onBack={() => setActiveTab(user?.role === 'STAFF' ? 'foundation' : 'finance-dashboard')}
          />
        )}
        {activeTab === 'overdue-installments' &&
          (user?.role === 'ADMIN' || user?.role === 'MANAGER' ? (
            <OverdueInstallmentsPage
              onBack={() => setActiveTab('finance-dashboard')}
              onSelectPlan={(planId) => {
                setSelectedPlanId(planId);
                setActiveTab('financing-detail');
              }}
            />
          ) : (
            <AccessDeniedPage onNavigate={handleNavigate} />
          ))}
        {activeTab === 'documents' && <DocumentVaultPage />}
        {activeTab === 'security-audit' &&
          (user && hasPermission(user.role, 'audit:read') ? (
            <SecurityAuditPage onNavigate={handleNavigate} />
          ) : (
            <AccessDeniedPage onNavigate={handleNavigate} />
          ))}
        {activeTab === 'financial-audit' &&
          (user && hasPermission(user.role, 'finance:audit:read') ? (
            <FinancialAuditPage onNavigate={handleNavigate} />
          ) : (
            <AccessDeniedPage onNavigate={handleNavigate} />
          ))}
        {activeTab === 'finance-reports' &&
          (user?.role === 'ADMIN' || user?.role === 'MANAGER' ? (
            <FinancialReportsPage onBack={() => setActiveTab('finance-dashboard')} />
          ) : (
            <AccessDeniedPage onNavigate={handleNavigate} />
          ))}

        {/* Module 01 Auth & User Management Pages */}
        {activeTab === 'users' &&
          (user?.role === 'ADMIN' ? (
            <UserManagementPage />
          ) : (
            <AccessDeniedPage onNavigate={handleNavigate} />
          ))}
        {activeTab === 'sessions' && <SessionManagementPage />}
        {activeTab === 'change-password' && <ChangePasswordPage />}
      </Suspense>

      {/* Session Expired Alert Modal */}
      <SessionExpiredModal
        isOpen={isSessionExpired}
        onClose={closeSessionExpiredModal}
        onLogin={() => {
          closeSessionExpiredModal();
          handleNavigate('login');
        }}
      />
    </AppLayout>
  );
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;
