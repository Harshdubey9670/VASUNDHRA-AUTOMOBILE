import React, { useState } from 'react';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './components/layout/AppLayout';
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

const AppContent: React.FC = () => {
  const [activeTab, setActiveTab] = useState<string>('foundation');
  const [resetToken, setResetToken] = useState<string>('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const { user, isSessionExpired, closeSessionExpiredModal } = useAuth();

  const handleNavigate = (view: string, data?: unknown) => {
    if (view === 'reset-password' && data && typeof data === 'object' && 'token' in data) {
      setResetToken((data as { token: string }).token);
    }
    if (view === 'customer-detail' && typeof data === 'string') {
      setSelectedCustomerId(data);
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
        />
      )}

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
