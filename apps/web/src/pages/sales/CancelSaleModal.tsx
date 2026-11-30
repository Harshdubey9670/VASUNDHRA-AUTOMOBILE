import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { cancelSaleApi } from '../../services/api';

interface CancelSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  saleId: string;
  saleCode: string;
  saleStatus: string;
  onSuccess: () => void;
}

export const CancelSaleModal: React.FC<CancelSaleModalProps> = ({
  isOpen,
  onClose,
  saleId,
  saleCode,
  saleStatus,
  onSuccess,
}) => {
  const [cancellationReason, setCancellationReason] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cancellationReason.trim().length < 5) {
      setError('Cancellation reason is required (minimum 5 characters)');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      await cancelSaleApi(saleId, { cancellationReason: cancellationReason.trim() });
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to cancel sale');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Cancel Sale (${saleCode})`}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 text-sm text-red-600 bg-red-50 dark:bg-red-900/20 rounded-md">
            {error}
          </div>
        )}

        <div className="p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-md text-sm text-amber-800 dark:text-amber-200">
          <p className="font-semibold mb-1">Cancellation Policy</p>
          <p>
            {saleStatus === 'RESERVED' && (
              <>
                Cancelling this sale will automatically release the vehicle reservation back to{' '}
                <strong>IN STOCK</strong>.
              </>
            )}
            {saleStatus === 'CONFIRMED' && (
              <>
                Only an Administrator can cancel a confirmed sale. The historical invoice and audit
                records are permanently retained.
              </>
            )}
            {saleStatus === 'DRAFT' && (
              <>The draft sale record will be marked as cancelled in the dealership audit log.</>
            )}
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
            Cancellation Reason (Required, min 5 chars) *
          </label>
          <textarea
            value={cancellationReason}
            onChange={(e) => setCancellationReason(e.target.value)}
            rows={3}
            placeholder="e.g. Customer finance rejected by bank / customer opted out"
            className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            required
          />
        </div>

        <div className="flex justify-end gap-3 pt-3">
          <Button variant="secondary" onClick={onClose} type="button">
            Go Back
          </Button>
          <Button
            variant="danger"
            type="submit"
            disabled={isLoading || cancellationReason.trim().length < 5}
          >
            {isLoading ? 'Cancelling...' : 'Confirm Cancellation'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
