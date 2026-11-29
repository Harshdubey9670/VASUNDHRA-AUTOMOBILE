import React, { useEffect, useState } from 'react';
import {
  Activity,
  RefreshCw,
  Database,
  HardDrive,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Alert } from '../components/ui/Alert';
import { fetchHealth } from '../services/api';
import type { HealthCheckResponse } from '@autodesk/shared-types';

export const SystemHealth: React.FC = () => {
  const [healthData, setHealthData] = useState<HealthCheckResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastCheckTime, setLastCheckTime] = useState<string | null>(null);

  const loadHealth = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHealth();
      setHealthData(data);
      setLastCheckTime(new Date().toLocaleTimeString());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach API health endpoint');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHealth();
  }, []);

  const getDbBadge = (status?: string) => {
    switch (status) {
      case 'connected':
        return (
          <Badge variant="success" dot>
            Connected
          </Badge>
        );
      case 'connecting':
        return (
          <Badge variant="warning" dot>
            Connecting
          </Badge>
        );
      case 'disconnected':
        return (
          <Badge variant="error" dot>
            Disconnected
          </Badge>
        );
      default:
        return <Badge variant="neutral">Not Initialized</Badge>;
    }
  };

  const getStorageBadge = (status?: string) => {
    switch (status) {
      case 'ready':
        return (
          <Badge variant="success" dot>
            Active
          </Badge>
        );
      case 'not_configured':
        return (
          <Badge variant="warning" dot>
            Config Required
          </Badge>
        );
      case 'error':
        return (
          <Badge variant="error" dot>
            Error
          </Badge>
        );
      default:
        return <Badge variant="neutral">Standby</Badge>;
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Activity className="w-5 h-5 text-brand-600 dark:text-brand-400" />
            Backend & Database Health Probe
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time diagnostics against Express API, MongoDB Atlas, and private storage
          </p>
        </div>

        <div className="flex items-center gap-3">
          {lastCheckTime && (
            <span className="text-xs text-slate-400 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> Checked: {lastCheckTime}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={loadHealth}
            isLoading={loading}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Probe Health Now
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="error" title="Health Probe Warning">
          {error}. Verify that the backend service is running on port 5000 (`npm run dev:api`).
        </Alert>
      )}

      {/* Main Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Express Server Health */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm">Express API Service</CardTitle>
              {healthData?.status === 'ok' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              ) : healthData?.status === 'degraded' ? (
                <AlertTriangle className="w-5 h-5 text-amber-500" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-500" />
              )}
            </div>
            <CardDescription>Core backend runtime</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Service:</span>
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {healthData?.service || 'AutoDesk DMS API'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Environment:</span>
              <Badge variant="neutral" size="sm">
                {healthData?.environment || 'development'}
              </Badge>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Uptime:</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {healthData?.uptimeSeconds !== undefined ? `${healthData.uptimeSeconds}s` : '--'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">API Prefix:</span>
              <code className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                /api/v1
              </code>
            </div>
          </CardContent>
        </Card>

        {/* MongoDB Atlas Health */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm flex items-center gap-1.5">
                <Database className="w-4 h-4 text-emerald-500" />
                MongoDB Atlas
              </CardTitle>
              {getDbBadge(healthData?.checks.database.status)}
            </div>
            <CardDescription>Dealership database connection</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Connection State:</span>
              <span className="font-medium capitalize text-slate-800 dark:text-slate-200">
                {healthData?.checks.database.status || 'Checking...'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Roundtrip Latency:</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {healthData?.checks.database.responseTimeMs !== undefined
                  ? `${healthData.checks.database.responseTimeMs} ms`
                  : 'N/A'}
              </span>
            </div>
            {healthData?.checks.database.error && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-2 bg-amber-50 dark:bg-amber-950/40 p-2 rounded">
                Note: {healthData.checks.database.error}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Private S3 Document Storage */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm flex items-center gap-1.5">
                <HardDrive className="w-4 h-4 text-blue-500" />
                Encrypted Storage
              </CardTitle>
              {getStorageBadge(healthData?.checks.storage?.status)}
            </div>
            <CardDescription>Customer KYC & vehicle papers</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Provider:</span>
              <span className="font-medium uppercase text-slate-800 dark:text-slate-200">
                {healthData?.checks.storage?.provider || 'S3'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Access Policy:</span>
              <span className="font-medium text-emerald-600 dark:text-emerald-400">
                Private / Presigned URLs Only
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Encryption:</span>
              <span className="font-medium text-slate-800 dark:text-slate-200">
                AES-256 Server-Side
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Raw Health Probe Response Viewer */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Live Probe Response Payload</CardTitle>
          <CardDescription>
            Validates standard API envelope adherence from GET /health
          </CardDescription>
        </CardHeader>
        <CardContent>
          <pre className="p-4 rounded-lg bg-slate-900 text-slate-200 text-xs overflow-x-auto font-mono leading-relaxed">
            {JSON.stringify(healthData || { status: 'waiting_for_probe' }, null, 2)}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
};
