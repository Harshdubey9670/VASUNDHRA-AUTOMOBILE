import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Alert } from '../../components/ui/Alert';
import { updateCustomerDocumentStatusApi } from '../../services/api';
import type { CustomerDocumentStatus, CustomerDocumentSummary } from '@autodesk/shared-types';
import { CheckCircle, XCircle, Clock, ShieldCheck } from 'lucide-react';

interface DocumentReviewModalProps {
  isOpen: boolean;
  customerId: string;
  document: CustomerDocumentSummary | null;
  onClose: () => void;
  onSuccess: (updatedDoc: CustomerDocumentSummary) => void;
}

export const DocumentReviewModal: React.FC<DocumentReviewModalProps> = ({
  isOpen,
  customerId,
  document,
  onClose,
  onSuccess,
}) => {
  const [status, setStatus] = useState<CustomerDocumentStatus>('APPROVED');
  const [rejectionReason, setRejectionReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!document) return;

    setError(null);

    if (status === 'REJECTED' && !rejectionReason.trim()) {
      setError('Rejection reason is required when rejecting a document.');
      return;
    }

    setLoading(true);

    try {
      const result = await updateCustomerDocumentStatusApi(customerId, document.id, {
        documentStatus: status as Exclude<CustomerDocumentStatus, 'UPLOADED'>,
        rejectionReason: status === 'REJECTED' ? rejectionReason.trim() : undefined,
      });
      onSuccess(result);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update document status.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Review Identity Document"
      description={`Review verification status for ${document?.originalFileName || 'document'}`}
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
              onClick={() => setStatus('APPROVED')}
              className={`p-3 rounded-lg border text-center text-xs font-medium flex flex-col items-center gap-1.5 transition-all ${
                status === 'APPROVED'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-500 dark:text-emerald-300 ring-2 ring-emerald-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              <CheckCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <span>Approve Document</span>
            </button>

            <button
              type="button"
              onClick={() => setStatus('UNDER_REVIEW')}
              className={`p-3 rounded-lg border text-center text-xs font-medium flex flex-col items-center gap-1.5 transition-all ${
                status === 'UNDER_REVIEW'
                  ? 'border-amber-600 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:border-amber-500 dark:text-amber-300 ring-2 ring-amber-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              <span>Under Review</span>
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
              <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              <span>Reject Document</span>
            </button>
          </div>
        </div>

        {status === 'REJECTED' && (
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Rejection Reason *
            </label>
            <textarea
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="e.g. Blurry photo, expired license, mismatched name..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
              required
            />
          </div>
        )}

        <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <Button variant="secondary" type="button" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" isLoading={loading}>
            <ShieldCheck className="w-4 h-4 mr-1.5" />
            Save Document Review
          </Button>
        </div>
      </form>
    </Modal>
  );
};
