import React from 'react';
import { hasPermission } from '@autodesk/shared-types';
import {
  ShieldAlert,
  Activity,
  Layers,
  LayoutDashboard,
  Users,
  Car,
  Receipt,
  FileCheck2,
  Lock,
  HardDrive,
  Info,
  Shield,
  KeyRound,
  TrendingUp,
  FileSpreadsheet,
  Building2,
  IndianRupee,
  AlertTriangle,
  BarChart3,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Badge } from '../ui/Badge';

interface SidebarProps {
  activeTab: string;
  onSelectTab: (tabId: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, onSelectTab }) => {
  const { user, isAuthenticated } = useAuth();

  const foundationNavItems = [
    {
      id: 'foundation',
      label: 'Architecture Overview',
      icon: <LayoutDashboard className="w-4 h-4" />,
      badge: 'Active',
    },
    {
      id: 'health',
      label: 'System & DB Health',
      icon: <Activity className="w-4 h-4" />,
      badge: 'Live Probe',
    },
    {
      id: 'gallery',
      label: 'UI Design System',
      icon: <Layers className="w-4 h-4" />,
      badge: 'Foundation',
    },
  ];

  // Auth & RBAC navigation items
  const authNavItems = [
    ...(isAuthenticated && user?.role === 'ADMIN'
      ? [
          {
            id: 'users',
            label: 'User Management',
            icon: <Users className="w-4 h-4" />,
            badge: 'ADMIN',
          },
        ]
      : []),
    ...(isAuthenticated && user && hasPermission(user.role, 'audit:read')
      ? [
          {
            id: 'security-audit',
            label: 'Security Audit',
            icon: <ShieldAlert className="w-4 h-4" />,
            badge: 'ADMIN',
          },
        ]
      : []),
    ...(isAuthenticated && user && hasPermission(user.role, 'finance:audit:read')
      ? [
          {
            id: 'financial-audit',
            label: 'Financial Audit',
            icon: <FileSpreadsheet className="w-4 h-4" />,
            badge: 'ADMIN',
          },
        ]
      : []),
    ...(isAuthenticated
      ? [
          {
            id: 'sessions',
            label: 'Active Sessions',
            icon: <Shield className="w-4 h-4" />,
            badge: 'Security',
          },
          {
            id: 'change-password',
            label: 'Change Password',
            icon: <KeyRound className="w-4 h-4" />,
            badge: 'Auth',
          },
        ]
      : []),
  ];

  // Module 02 & Module 03 Dealership operations navigation items
  const dealershipNavItems = [
    ...(isAuthenticated
      ? [
          {
            id: 'customers',
            label: 'Customers & KYC',
            icon: <Users className="w-4 h-4" />,
            badge: 'Module 02',
          },
          {
            id: 'inventory-dashboard',
            label: 'Stock Operations',
            icon: <TrendingUp className="w-4 h-4" />,
            badge: 'Module 03',
          },
          {
            id: 'inventory',
            label: 'Rickshaw Inventory',
            icon: <Car className="w-4 h-4" />,
          },
          {
            id: 'purchases',
            label: 'Purchase Orders',
            icon: <FileSpreadsheet className="w-4 h-4" />,
          },
          {
            id: 'vehicle-models',
            label: 'Vehicle Catalogue',
            icon: <Layers className="w-4 h-4" />,
          },
          {
            id: 'suppliers',
            label: 'Suppliers & Dist.',
            icon: <Building2 className="w-4 h-4" />,
          },
          {
            id: 'sales',
            label: 'Sales & Invoices',
            icon: <Receipt className="w-4 h-4" />,
            badge: 'Module 04',
          },
          ...(user?.role === 'ADMIN' || user?.role === 'MANAGER'
            ? [
                {
                  id: 'finance-dashboard',
                  label: 'Finance & EMI',
                  icon: <IndianRupee className="w-4 h-4" />,
                  badge: 'Module 05',
                },
                {
                  id: 'finance-reports',
                  label: 'Dealership Reports',
                  icon: <BarChart3 className="w-4 h-4" />,
                },
              ]
            : []),
          {
            id: 'financing',
            label: 'Financing Plans',
            icon: <FileCheck2 className="w-4 h-4" />,
            badge: user?.role === 'STAFF' ? 'Module 05' : undefined,
          },
          {
            id: 'payments',
            label: 'Payment Receipts',
            icon: <Receipt className="w-4 h-4" />,
          },
          ...(user?.role === 'ADMIN' || user?.role === 'MANAGER'
            ? [
                {
                  id: 'overdue-installments',
                  label: 'Overdue EMIs',
                  icon: <AlertTriangle className="w-4 h-4" />,
                },
              ]
            : []),
          {
            id: 'documents',
            label: 'Encrypted S3 Vault',
            icon: <Lock className="w-4 h-4" />,
          },
        ]
      : []),
  ];

  const futureModules: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    tag: string;
  }> = [];

  return (
    <aside className="hidden lg:flex w-64 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {/* Dealership Info Box */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/80 dark:border-slate-800">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Sultanpur Dealership
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Auto & E-Rickshaw Division
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Active Staff:</span>
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {user ? (
                <span className="flex items-center gap-1 font-semibold text-brand-600 dark:text-brand-400">
                  {user.name.split(' ')[0]} ({user.role})
                </span>
              ) : (
                'Unauthenticated'
              )}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] mt-1">
            <span className="text-slate-500">Account Status:</span>
            {user ? (
              <Badge variant="success" size="sm">
                {user.status}
              </Badge>
            ) : (
              <span className="text-slate-400">Guest</span>
            )}
          </div>
        </div>

        {/* Module 02: Dealership Operations */}
        {dealershipNavItems.length > 0 && (
          <div className="space-y-1">
            <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center justify-between">
              <span>Dealership Registry</span>
              <span className="text-[9px] text-brand-600 dark:text-brand-400 font-semibold">
                Live Module
              </span>
            </div>
            {dealershipNavItems.map((item) => {
              const parentTabMap: Record<string, string> = {
                'customer-detail': 'customers',
                'supplier-detail': 'suppliers',
                'model-detail': 'vehicle-models',
                'purchase-detail': 'purchases',
                'vehicle-detail': 'inventory',
                'sale-detail': 'sales',
                'create-sale': 'sales',
                'sales-dashboard': 'sales',
                'tax-rules': 'sales',
                'financing-detail': 'financing',
                'finance-reports': 'finance-dashboard',
              };
              const isActive = activeTab === item.id || parentTabMap[activeTab] === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
                    isActive
                      ? 'bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={isActive ? 'text-brand-600 dark:text-brand-400' : 'text-slate-400'}
                    >
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </div>
                  {item.badge && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-100 dark:bg-brand-950 text-brand-700 dark:text-brand-300 font-medium">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Module 01: Auth & User Administration */}
        {authNavItems.length > 0 && (
          <div className="space-y-1">
            <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center justify-between">
              <span>Security & Users</span>
              <span className="text-[9px] text-brand-600 dark:text-brand-400 font-semibold">
                Module 01
              </span>
            </div>
            {authNavItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
                    isActive
                      ? 'bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={isActive ? 'text-brand-600 dark:text-brand-400' : 'text-slate-400'}
                    >
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </div>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                    {item.badge}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Phase 0 Foundation Navigation */}
        <div className="space-y-1">
          <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Phase 0 Foundation
          </div>
          {foundationNavItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
                  isActive
                    ? 'bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={isActive ? 'text-brand-600 dark:text-brand-400' : 'text-slate-400'}
                  >
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </div>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                  {item.badge}
                </span>
              </button>
            );
          })}
        </div>

        {/* Planned Business Modules */}
        {futureModules.length > 0 && (
          <div className="space-y-1">
            <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center justify-between">
              <span>Upcoming Modules</span>
              <span className="text-[9px] text-amber-600 dark:text-amber-400 font-normal">
                Pending Modules
              </span>
            </div>
            {futureModules.map((item) => (
              <div
                key={item.id}
                className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg text-slate-400 dark:text-slate-600 cursor-not-allowed select-none opacity-70"
              >
                <div className="flex items-center gap-2.5">
                  <span>{item.icon}</span>
                  <span>{item.label}</span>
                </div>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800/50 text-slate-400 dark:text-slate-600 border border-dashed border-slate-200 dark:border-slate-800">
                  {item.tag}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <HardDrive className="w-3.5 h-3.5" />
          <span>MongoDB Atlas + S3</span>
        </div>
        <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-400 dark:text-slate-500">
          <Info className="w-3 h-3" />
          <span>RBAC Enforcement Active</span>
        </div>
      </div>
    </aside>
  );
};
