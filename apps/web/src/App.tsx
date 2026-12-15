import React, { useState } from 'react';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './components/layout/AppLayout';
import { LoadingSpinner } from './components/ui/LoadingSpinner';
import { FoundationDashboard } from './pages/FoundationDashboard';
import { SystemHealth } from './pages/SystemHealth';
import { UIComponentsGallery } from './pages/UIComponentsGallery';
import { LoginPage } from './pages/auth/LoginPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { FirstOwnerSetupPage } from './pages/auth/FirstOwnerSetupPage';
import { ChangePasswordPage } from './pages/auth/ChangePasswordPage';
import { SessionManagementPage } from './pages/auth/SessionManagementPage';
import { UserManagementPage } from './pages/auth/UserManagementPage';
import { AccessDeniedPage } from './pages/auth/AccessDeniedPage';
import { SessionExpiredModal } from './pages/auth/SessionExpiredModal';
import { CustomerListPage } from './pages/customer/CustomerListPage';
import { CustomerDetailPage } from './pages/customer/CustomerDetailPage';
import { SupplierListPage } from './pages/inventory/SupplierListPage';
import { SupplierDetailPage } from './pages/inventory/SupplierDetailPage';
import { VehicleModelListPage } from './pages/inventory/VehicleModelListPage';
import { VehicleModelDetailPage } from './pages/inventory/VehicleModelDetailPage';
import { PurchaseListPage } from './pages/inventory/PurchaseListPage';
import { PurchaseDetailPage } from './pages/inventory/PurchaseDetailPage';
import { InventoryListPage } from './pages/inventory/InventoryListPage';
import { InventoryDetailPage } from './pages/inventory/InventoryDetailPage';
import { InventoryDashboardPage } from './pages/inventory/InventoryDashboardPage';
import { SalesListPage } from './pages/sales/SalesListPage';
import { CreateSalePage } from './pages/sales/CreateSalePage';
import { SaleDetailPage } from './pages/sales/SaleDetailPage';
import { SalesDashboardPage } from './pages/sales/SalesDashboardPage';
import { TaxRuleManagementPage } from './pages/sales/TaxRuleManagementPage';
import { FinanceDashboardPage } from './pages/finance/FinanceDashboardPage';
import { FinancingListPage } from './pages/finance/FinancingListPage';
import { FinancingDetailPage } from './pages/finance/FinancingDetailPage';
import { hasPermission } from '@autodesk/shared-types';
import { PaymentHistoryPage } from './pages/finance/PaymentHistoryPage';
import { DocumentVaultPage } from './pages/vault/DocumentVaultPage';
import { SecurityAuditPage } from './pages/audit/SecurityAuditPage';
import { FinancialAuditPage } from './pages/audit/FinancialAuditPage';
import { OverdueInstallmentsPage } from './pages/finance/OverdueInstallmentsPage';
import { FinancialReportsPage } from './pages/finance/FinancialReportsPage';

const AppContent: React.FC = () => {
  const [activeTab, setActiveTab] = useState<string>('foundation');
  const [resetToken, setResetToken] = useState<string>('');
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
    return <ForgotPasswordPage onNavigate={handleNavigate} />;
  }

  if (activeTab === 'reset-password') {
    return <ResetPasswordPage initialToken={resetToken} onNavigate={handleNavigate} />;
  }

  if (activeTab === 'first-owner-setup') {
    return <FirstOwnerSetupPage onNavigate={handleNavigate} />;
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
