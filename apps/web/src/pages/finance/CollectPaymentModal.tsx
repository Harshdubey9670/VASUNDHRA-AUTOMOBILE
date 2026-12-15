import React, { useState, useEffect } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import {
  recordPaymentApi,
  listPaymentsApi,
  getPaymentByIdApi,
  isTimeoutError,
} from '../../services/api';
import type { PaymentMethod, PaymentPurpose, PaymentDetail } from '@autodesk/shared-types';

interface CollectPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (payment: PaymentDetail) => void;
  saleId: string;
  customerId: string;
  installmentPlanId?: string;
  defaultPurpose?: PaymentPurpose;
  suggestedAmount?: number;
  maxAmount?: number;
}

export const CollectPaymentModal: React.FC<CollectPaymentModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  saleId,
  customerId,
  installmentPlanId,
  defaultPurpose = 'INSTALLMENT',
  suggestedAmount = 0,
  maxAmount,
}) => {
  const [paymentAmount, setPaymentAmount] = useState<number>(suggestedAmount);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [paymentPurpose, setPaymentPurpose] = useState<PaymentPurpose>(defaultPurpose);
  const [transactionReference, setTransactionReference] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [timedOutAt, setTimedOutAt] = useState<number | null>(null);
  const [verifyingTimeout, setVerifyingTimeout] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPaymentAmount(suggestedAmount);
      setPaymentPurpose(defaultPurpose);
      setIdempotencyKey(
        `PAY-${saleId.slice(-6)}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      );
      setError(null);
      setTimedOutAt(null);
      setVerifyingTimeout(false);
      setTransactionReference('');
      setNotes('');
    }
  }, [isOpen, suggestedAmount, defaultPurpose, saleId]);

  const requiresReference =
    paymentMethod === 'UPI' || paymentMethod === 'BANK_TRANSFER' || paymentMethod === 'CHEQUE';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (Number(paymentAmount) <= 0) {
      setError('Payment amount must be greater than zero');
      return;
    }
    if (maxAmount !== undefined && Number(paymentAmount) > maxAmount) {
      setError(
        `Payment amount cannot exceed outstanding balance (₹${maxAmount.toLocaleString('en-IN')})`,
      );
      return;
    }
    if (requiresReference && !transactionReference.trim()) {
      setError(`Transaction reference / UTR / Cheque No. is required for ${paymentMethod}`);
      return;
    }

    setIsLoading(true);
    setError(null);
    setTimedOutAt(null);
    const attemptStartedAt = Date.now();

    try {
      const payment = await recordPaymentApi({
        saleId,
        customerId,
        installmentPlanId,
        paymentAmount: Number(paymentAmount),
        paymentMethod,
        paymentPurpose,
        transactionReference: transactionReference.trim() || undefined,
        notes: notes.trim() || undefined,
        idempotencyKey,
      });

      onSuccess(payment);
      onClose();
    } catch (err: unknown) {
      if (isTimeoutError(err)) {
        setTimedOutAt(attemptStartedAt);
        setError(
          'Payment request timed out. The server may have already saved this transaction. Click "Verify Payment Status" before trying again so cash/EMI is not collected twice.',
        );
      } else {
        setError(err instanceof Error ? err.message : 'Failed to record payment');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyTimedOutPayment = async () => {
    setVerifyingTimeout(true);
    setError(null);
    try {
      const { payments } = await listPaymentsApi({
        saleId,
        customerId,
        limit: 10,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      });
      const candidate = payments.find(
        (p) =>
          Math.abs(p.paymentAmount - Number(paymentAmount)) < 0.01 &&
          p.paymentMethod === paymentMethod &&
          timedOutAt !== null &&
          new Date(p.createdAt).getTime() >= timedOutAt - 10_000,
      );

      if (candidate) {
        const detail = await getPaymentByIdApi(candidate.id);
        onSuccess(detail);
        onClose();
        return;
      }

      setTimedOutAt(null);
      setError(
        `No matching recent payment was found for this sale. Your safe idempotency reference (${idempotencyKey}) is preserved if you decide to submit again.`,
      );
    } catch (verifyErr) {
      setError(
        verifyErr instanceof Error
          ? verifyErr.message
          : 'Unable to verify payment history right now. Please check Payment History before retrying.',
      );
    } finally {
      setVerifyingTimeout(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Collect Payment & Generate Receipt">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 text-sm text-red-600 bg-red-50 dark:bg-red-900/20 rounded-md space-y-2">
            <p>{error}</p>
            {timedOutAt !== null && (
              <div className="pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  isLoading={verifyingTimeout}
                  onClick={handleVerifyTimedOutPayment}
                >
                  Verify Payment Status
                </Button>
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Payment Amount (₹)"
            type="number"
            min="1"
            step="0.01"
            max={maxAmount}
            value={paymentAmount}
            onChange={(e) => setPaymentAmount(Number(e.target.value))}
            required
          />

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
              Payment Purpose
            </label>
            <select
              value={paymentPurpose}
              onChange={(e) => setPaymentPurpose(e.target.value as PaymentPurpose)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md focus:ring-2 focus:ring-sky-500 focus:outline-none"
            >
              <option value="INSTALLMENT">EMI Installment</option>
              <option value="DOWN_PAYMENT">Down Payment</option>
              <option value="PARTIAL_PAYMENT">Partial Payment</option>
              <option value="FULL_SETTLEMENT">Full / Foreclosure Settlement</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
        </div>

        {maxAmount !== undefined && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Maximum collectible balance:{' '}
            <strong>₹{maxAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
          </p>
        )}

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
            Payment Mode
          </label>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md focus:ring-2 focus:ring-sky-500 focus:outline-none"
          >
            <option value="CASH">Cash</option>
            <option value="UPI">UPI (PhonePe / GPay / Paytm / BHIM)</option>
            <option value="BANK_TRANSFER">Bank Transfer (NEFT / IMPS / RTGS)</option>
            <option value="CHEQUE">Cheque</option>
          </select>
        </div>

        {requiresReference && (
          <Input
            label={
              paymentMethod === 'CHEQUE'
                ? 'Cheque Number & Bank Name'
                : paymentMethod === 'UPI'
                  ? 'UPI Transaction ID / Ref No.'
                  : 'UTR / Bank Reference No.'
            }
            value={transactionReference}
            onChange={(e) => setTransactionReference(e.target.value)}
            required
            placeholder="e.g. UTR1234567890"
          />
        )}

        <Input
          label="Notes / Remarks (Optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Collected at showroom counter"
        />

        <div className="p-3 bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-200 dark:border-emerald-800/40 rounded-md text-xs text-emerald-800 dark:text-emerald-300">
          Payments are automatically allocated to overdue & upcoming installments in FIFO order, and
          an official PDF receipt is immediately generated.
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={isLoading}>
            Collect ₹{Number(paymentAmount || 0).toLocaleString('en-IN')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
