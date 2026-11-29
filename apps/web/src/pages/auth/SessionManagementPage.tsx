import React, { useEffect, useState } from 'react';
import { Smartphone, Monitor, Globe, Shield, RefreshCw, Trash2, CheckCircle2 } from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Alert } from '../../components/ui/Alert';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { getSessionsApi, revokeSessionApi, ApiError } from '../../services/api';
import type { SessionSummary } from '@autodesk/shared-types';

export const SessionManagementPage: React.FC = () => {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadSessions = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getSessionsApi();
      setSessions(data);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Failed to load active sessions.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadSessions();
  }, []);

  const handleRevoke = async (sessionId: string) => {
    setRevokingId(sessionId);
    setError(null);
    setSuccess(null);
    try {
      await revokeSessionApi(sessionId);
      setSuccess('Session was successfully terminated.');
      await loadSessions();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Failed to revoke session.');
      }
    } finally {
      setRevokingId(null);
    }
  };

  const getDeviceIcon = (ua?: string) => {
    if (!ua) return <Globe className="w-5 h-5 text-slate-400" />;
    if (/mobile|android|iphone|ipad/i.test(ua)) {
      return <Smartphone className="w-5 h-5 text-brand-600" />;
    }
    return <Monitor className="w-5 h-5 text-blue-600" />;
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Shield className="w-5 h-5 text-brand-600 dark:text-brand-400" />
            Active Login Sessions
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Monitor and revoke active devices authenticated to your dealership account
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={loadSessions}
          isLoading={isLoading}
          leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
        >
          Refresh Sessions
        </Button>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && (
        <Alert variant="success">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{success}</span>
          </div>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Connected Devices & Browser Sessions</CardTitle>
          <CardDescription>
            Sessions are managed using cryptographically rotated refresh tokens stored in HttpOnly
            cookies.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="py-8 flex justify-center">
              <LoadingSpinner size="md" label="Loading sessions..." />
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">No active sessions found.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {sessions.map((sess) => (
                <div
                  key={sess.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-850 shrink-0">
                      {getDeviceIcon(sess.userAgent)}
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {sess.userAgent || 'Unknown Device / Browser'}
                        </span>
                        {sess.isCurrent && (
                          <Badge variant="success" size="sm" dot>
                            Current Device
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>IP: {sess.ipAddress || '127.0.0.1'}</span>
                        <span>Signed In: {new Date(sess.createdAt).toLocaleString()}</span>
                        <span>Expires: {new Date(sess.expiresAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  {!sess.isCurrent && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-red-600 hover:text-red-700 border-red-200 dark:border-red-900 dark:text-red-400 shrink-0 self-end sm:self-center"
                      onClick={() => handleRevoke(sess.id)}
                      isLoading={revokingId === sess.id}
                      leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
