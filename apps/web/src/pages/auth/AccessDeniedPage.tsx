import React from 'react';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { Button } from '../../components/ui/Button';

interface AccessDeniedPageProps {
  onNavigate: (view: string) => void;
}

export const AccessDeniedPage: React.FC<AccessDeniedPageProps> = ({ onNavigate }) => {
  return (
    <div className="max-w-md mx-auto py-12 text-center space-y-4">
      <div className="inline-flex p-3 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
        <ShieldAlert className="w-10 h-10" />
      </div>
      <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
        Access Denied (403 Forbidden)
      </h2>
      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
        Your current role does not have permission to view or manage this administrative resource.
        Please contact the Dealership Owner (ADMIN) for permission adjustments.
      </p>

      <div className="pt-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onNavigate('foundation')}
          leftIcon={<ArrowLeft className="w-4 h-4" />}
        >
          Return to Overview
        </Button>
      </div>
    </div>
  );
};
