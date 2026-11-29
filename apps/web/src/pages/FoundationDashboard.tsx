import React from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  Server,
  Database,
  Lock,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';

export const FoundationDashboard: React.FC<{ onNavigate: (tab: string) => void }> = ({
  onNavigate,
}) => {
  const foundationHighlights = [
    {
      title: 'Monorepo Architecture',
      desc: 'Clean npm workspaces dividing apps/web, services/api, packages/shared-types, packages/validation.',
      status: 'Ready',
      icon: <Server className="w-5 h-5 text-emerald-500" />,
    },
    {
      title: 'Safe Database Layer',
      desc: 'Mongoose connection manager with auto-reconnection, health telemetry, and connection state handlers.',
      status: 'Ready',
      icon: <Database className="w-5 h-5 text-blue-500" />,
    },
    {
      title: 'Centralized Redaction Logger',
      desc: 'Strict masking for passwords, tokens, 12-digit Indian Aadhaar numbers, and 10-char PAN credentials.',
      status: 'Enforced',
      icon: <ShieldCheck className="w-5 h-5 text-purple-500" />,
    },
    {
      title: 'Private S3 Document Storage',
      desc: 'Encrypted object storage abstraction with presigned URLs; zero public document exposure.',
      status: 'Configured',
      icon: <Lock className="w-5 h-5 text-amber-500" />,
    },
  ];

  const businessSpecs = [
    { label: 'Dealership Location', value: 'Sultanpur, Uttar Pradesh, India' },
    { label: 'Vehicle Inventory Scope', value: 'Auto-Rickshaw & E-Rickshaw Categories' },
    { label: 'Authorized Dealership Staff', value: '2–3 Users (Owner/Admin, Manager, Staff)' },
    { label: 'Regulatory / Identity Docs', value: 'Aadhaar, PAN, Voter ID, Driving License' },
    { label: 'Financial Workflows', value: 'Full Payment, Down Payment & Installments (EMI)' },
    { label: 'Multi-device Target', value: 'Desktop, Tablet & Mobile web support' },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Welcome Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-850 to-slate-800 text-white p-6 sm:p-8 shadow-sm relative overflow-hidden border border-slate-700">
        <div className="relative z-10 space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-500/20 text-brand-300 border border-brand-500/30 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>AutoDesk Dealership Management System</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Sultanpur Branch Foundation Layer
          </h2>
          <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
            Enterprise foundation for auto and e-rickshaw dealership operations. Built with strict
            TypeScript, Zod validation, standardized API envelopes, and sensitive data redaction.
          </p>

          <div className="pt-2 flex flex-wrap gap-3">
            <Button
              variant="primary"
              size="sm"
              onClick={() => onNavigate('health')}
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              Verify Live System Health
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="bg-slate-800/80 text-slate-200 border-slate-600 hover:bg-slate-700"
              onClick={() => onNavigate('gallery')}
            >
              Explore UI Component Library
            </Button>
          </div>
        </div>
      </div>

      {/* Dealership Business Profile & Foundation Status */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Dealership Business Specification</CardTitle>
              <Badge variant="info">Sultanpur, UP</Badge>
            </div>
            <CardDescription>
              Operational parameters for the local dealership branch
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {businessSpecs.map((spec, i) => (
              <div
                key={i}
                className="flex items-start justify-between py-2 border-b border-slate-100 dark:border-slate-800/60 last:border-0 text-xs"
              >
                <span className="text-slate-500 dark:text-slate-400">{spec.label}</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200 text-right">
                  {spec.value}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Architectural Foundation Status</CardTitle>
              <Badge variant="success" dot>
                Phase 0 Completed
              </Badge>
            </div>
            <CardDescription>
              Core platform pillars and security controls initialized
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {foundationHighlights.map((pillar, idx) => (
              <div key={idx} className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-850 shrink-0">
                  {pillar.icon}
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {pillar.title}
                    </span>
                    <Badge variant="success" size="sm">
                      {pillar.status}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {pillar.desc}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Working Principle: No Dummy Business Data */}
      <Card>
        <CardContent className="p-5">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-brand-600 dark:text-brand-400 shrink-0" />
            <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <strong>Strict Engineering Principle:</strong> This foundation avoids mock customer
              records, fake transactions, or mock analytics counters. Actual dealership workflows
              will be introduced strictly module-by-module (Module 01: Auth & RBAC, Module 02:
              Customers & KYC, Module 03: Inventory) once this foundation is audited and verified.
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
