import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Alert } from '../../components/ui/Alert';
import { updateKycStatusApi } from '../../services/api';
import type { KycStatus, CustomerSummary } from '@autodesk/shared-types';
import { ShieldCheck, ShieldAlert, Clock, CheckCircle } from 'lucide-react';

interface KycReviewModalProps {
  isOpen: boolean;
  customerId: string;
  customerName: string;
  currentStatus: KycStatus;
  onClose: () => void;
  onSuccess: (updated: CustomerSummary) => void;
}

export const KycReviewModal: React.FC<KycReviewModalProps> = ({
  isOpen,
  customerId,
  customerName,
  currentStatus,
  onClose,
  onSuccess,
}) => {
  const [status, setStatus] = useState<KycStatus>('VERIFIED');
  const [remarks, setRemarks] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (status === 'REJECTED' && !remarks.trim()) {
      setError('Please provide remarks explaining why the customer KYC is rejected.');
      return;
    }

    setLoading(true);

    try {
      const result = await updateKycStatusApi(customerId, {
        kycStatus: status as Exclude<KycStatus, 'NOT_STARTED'>,
        remarks: remarks.trim() || undefined,
      });
      onSuccess(result);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update KYC status.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Review Customer KYC Status"
      description={`Update KYC verification status for ${customerName} (Current: ${currentStatus})`}
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <Alert variant="error" title="Review Error">
            {error}
          </Alert>
        )}

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            Verification Decision
          </label>
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setStatus('VERIFIED')}
              className={`p-3 rounded-lg border text-center text-xs font-medium flex flex-col items-center gap-1.5 transition-all ${
                status === 'VERIFIED'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-500 dark:text-emerald-300 ring-2 ring-emerald-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              <CheckCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <span>Verify / Approve</span>
            </button>

            <button
              type="button"
              onClick={() => setStatus('PENDING')}
              className={`p-3 rounded-lg border text-center text-xs font-medium flex flex-col items-center gap-1.5 transition-all ${
                status === 'PENDING'
                  ? 'border-amber-600 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:border-amber-500 dark:text-amber-300 ring-2 ring-amber-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              <span>Pending Review</span>
            </button>

            <button
              type="button"
              onClick={() => setStatus('REJECTED')}
              className={`p-3 rounded-lg border text-center text-xs font-medium flex flex-col items-center gap-1.5 transition-all ${
                status === 'REJECTED'
                  ? 'border-rose-600 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:border-rose-500 dark:text-rose-300 ring-2 ring-rose-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              <span>Reject KYC</span>
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Review Remarks & Audit Notes {status === 'REJECTED' ? '*' : '(Optional)'}
          </label>
          <textarea
            rows={3}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder={
              status === 'REJECTED'
                ? 'Explain the rejection reason (e.g. invalid document, mismatched address)...'
                : 'Enter verification remarks (e.g. physical Aadhaar card and PAN verified in person)...'
            }
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
            required={status === 'REJECTED'}
          />
        </div>

        <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <Button variant="secondary" type="button" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" isLoading={loading}>
            <ShieldCheck className="w-4 h-4 mr-1.5" />
            Submit KYC Review
          </Button>
        </div>
      </form>
    </Modal>
  );
};
