import React from 'react';
import { hasPermission } from '@autodesk/shared-types';
import {
  ShieldAlert,
  X,
  LayoutDashboard,
  Activity,
  Layers,
  Users,
  Car,
  FileSpreadsheet,
  Building2,
  TrendingUp,
  Receipt,
  IndianRupee,
  FileCheck2,
  AlertTriangle,
  Lock,
  BarChart3,
  Shield,
  KeyRound,
  UserCog,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface MobileNavProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: string;
  onSelectTab: (tabId: string) => void;
}

export const MobileNav: React.FC<MobileNavProps> = ({
  isOpen,
  onClose,
  activeTab,
  onSelectTab,
}) => {
  const { user, isAuthenticated } = useAuth();
  if (!isOpen) return null;

  const dealershipItems = [
    ...(isAuthenticated
      ? [
          {
            id: 'customers',
            label: 'Customers & KYC',
            icon: <Users className="w-5 h-5" />,
          },
          {
            id: 'inventory-dashboard',
            label: 'Stock Operations',
            icon: <TrendingUp className="w-5 h-5" />,
          },
          {
            id: 'inventory',
            label: 'Rickshaw Inventory',
            icon: <Car className="w-5 h-5" />,
          },
          {
            id: 'purchases',
            label: 'Purchase Orders',
            icon: <FileSpreadsheet className="w-5 h-5" />,
          },
          {
            id: 'vehicle-models',
            label: 'Vehicle Catalogue',
            icon: <Layers className="w-5 h-5" />,
          },
          {
            id: 'suppliers',
            label: 'Suppliers & Dist.',
            icon: <Building2 className="w-5 h-5" />,
          },
          {
            id: 'sales',
            label: 'Sales & Invoices',
            icon: <Receipt className="w-5 h-5" />,
          },
          ...(user?.role === 'ADMIN' || user?.role === 'MANAGER'
            ? [
                {
                  id: 'finance-dashboard',
                  label: 'Finance & EMI',
                  icon: <IndianRupee className="w-5 h-5" />,
                },
                {
                  id: 'finance-reports',
                  label: 'Dealership Reports',
                  icon: <BarChart3 className="w-5 h-5" />,
                },
              ]
            : []),
          {
            id: 'financing',
            label: 'Financing Plans',
            icon: <FileCheck2 className="w-5 h-5" />,
          },
          {
            id: 'payments',
            label: 'Payment Receipts',
            icon: <Receipt className="w-5 h-5" />,
          },
          ...(user?.role === 'ADMIN' || user?.role === 'MANAGER'
            ? [
                {
                  id: 'overdue-installments',
                  label: 'Overdue EMIs',
                  icon: <AlertTriangle className="w-5 h-5" />,
                },
              ]
            : []),
          {
            id: 'documents',
            label: 'Encrypted S3 Vault',
            icon: <Lock className="w-5 h-5" />,
          },
          ...(user && hasPermission(user.role, 'audit:read')
            ? [
                {
                  id: 'security-audit',
                  label: 'Security Audit',
                  icon: <ShieldAlert className="w-5 h-5" />,
                },
              ]
            : []),
          ...(user && hasPermission(user.role, 'finance:audit:read')
            ? [
                {
                  id: 'financial-audit',
                  label: 'Financial Audit',
                  icon: <FileSpreadsheet className="w-5 h-5" />,
                },
              ]
            : []),
        ]
      : []),
  ];

  const items = [
    {
      id: 'foundation',
      label: 'Architecture Overview',
      icon: <LayoutDashboard className="w-5 h-5" />,
    },
    {
      id: 'health',
      label: 'System & DB Health',
      icon: <Activity className="w-5 h-5" />,
    },
    {
      id: 'gallery',
      label: 'UI Design System',
      icon: <Layers className="w-5 h-5" />,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <div
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 left-0 w-72 max-w-[85vw] overflow-y-auto bg-white dark:bg-slate-900 shadow-xl border-r border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between">
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xl">🛺</span>
              <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                AutoDesk DMS
              </span>
            </div>
            <button
              onClick={onClose}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {dealershipItems.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Dealership Registry
              </div>
              {dealershipItems.map((item) => {
                const isActive =
                  activeTab === item.id ||
                  (item.id === 'customers' && activeTab === 'customer-detail');
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onSelectTab(item.id);
                      onClose();
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                      isActive
                        ? 'bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className={isActive ? 'text-brand-600' : 'text-slate-400'}>
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {isAuthenticated && (
            <div className="space-y-1">
              <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Account &amp; Access
              </div>
              {user && user.role === 'ADMIN' && (
                <button
                  onClick={() => {
                    onSelectTab('users');
                    onClose();
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                    activeTab === 'users'
                      ? 'bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className={activeTab === 'users' ? 'text-brand-600' : 'text-slate-400'}>
                    <UserCog className="w-5 h-5" />
                  </span>
                  <span>Staff &amp; Roles</span>
                </button>
              )}
              <button
                onClick={() => {
                  onSelectTab('sessions');
                  onClose();
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                  activeTab === 'sessions'
                    ? 'bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className={activeTab === 'sessions' ? 'text-brand-600' : 'text-slate-400'}>
                  <Shield className="w-5 h-5" />
                </span>
                <span>Active Sessions</span>
              </button>
              <button
                onClick={() => {
                  onSelectTab('change-password');
                  onClose();
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                  activeTab === 'change-password'
                    ? 'bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  className={activeTab === 'change-password' ? 'text-brand-600' : 'text-slate-400'}
                >
                  <KeyRound className="w-5 h-5" />
                </span>
                <span>Change Password</span>
              </button>
            </div>
          )}

          <div className="space-y-1">
            <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Foundation Navigation
            </div>
            {items.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    onSelectTab(item.id);
                    onClose();
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                    isActive
                      ? 'bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className={isActive ? 'text-brand-600' : 'text-slate-400'}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="text-xs text-slate-400 border-t border-slate-200 dark:border-slate-800 pt-4">
          Sultanpur, UP Dealership
        </div>
      </div>
    </div>
  );
};
