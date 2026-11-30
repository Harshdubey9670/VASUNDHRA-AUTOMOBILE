import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { confirmSaleApi } from '../../services/api';
import type { PaymentMode } from '@autodesk/shared-types';

interface ConfirmSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  saleId: string;
  saleCode: string;
  grandTotal: number;
  initialPaid: number;
  onSuccess: () => void;
}

export const ConfirmSaleModal: React.FC<ConfirmSaleModalProps> = ({
  isOpen,
  onClose,
  saleId,
  saleCode,
  grandTotal,
  initialPaid,
  onSuccess,
}) => {
  const [amountPaidAtSale, setAmountPaidAtSale] = useState(initialPaid);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('CASH');
  const [paymentReference, setPaymentReference] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      await confirmSaleApi(saleId, {
        amountPaidAtSale: Number(amountPaidAtSale),
        paymentMode,
        paymentReference: paymentReference.trim() || undefined,
        deliveryDate,
        notes: notes.trim() || undefined,
      });
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to confirm sale');
    } finally {
      setIsLoading(false);
    }
  };

  const balance = Math.max(0, grandTotal - amountPaidAtSale);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Confirm Sale & Issue Tax Invoice (${saleCode})`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 text-sm text-red-600 bg-red-50 dark:bg-red-900/20 rounded-md">
            {error}
          </div>
        )}

        <div className="p-3 bg-sky-50 dark:bg-sky-900/20 border border-sky-200 dark:border-sky-800 rounded-md text-sm text-sky-800 dark:text-sky-200">
          <p className="font-semibold mb-1">Invoice Generation Notice</p>
          <p>
            Confirming this sale will permanently transition the vehicle to{' '}
            <strong className="text-emerald-700 dark:text-emerald-400">SOLD</strong>, generate a
            unique serial <strong>TAX INVOICE</strong>, and freeze customer/vehicle snapshots.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-md">
          <div>
            <span className="text-xs text-slate-500">Invoice Grand Total</span>
            <div className="text-lg font-bold text-slate-800 dark:text-slate-100">
              ₹{grandTotal.toLocaleString('en-IN')}
            </div>
          </div>
          <div>
            <span className="text-xs text-slate-500">Remaining Balance</span>
            <div
              className={`text-lg font-bold ${balance > 0 ? 'text-amber-600' : 'text-emerald-600'}`}
            >
              ₹{balance.toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
              Amount Paid at Sale (₹) *
            </label>
            <Input
              type="number"
              min={0}
              max={grandTotal}
              value={amountPaidAtSale}
              onChange={(e) => setAmountPaidAtSale(Number(e.target.value))}
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
              Payment Mode
            </label>
            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
              className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            >
              <option value="CASH">CASH</option>
              <option value="UPI">UPI</option>
              <option value="BANK_TRANSFER">BANK TRANSFER (NEFT/RTGS)</option>
              <option value="CHEQUE">CHEQUE</option>
              <option value="OTHER">OTHER</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
              Transaction / Reference No.
            </label>
            <Input
              type="text"
              placeholder="e.g. UTR or UPI ref"
              value={paymentReference}
              onChange={(e) => setPaymentReference(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
              Delivery Date
            </label>
            <Input
              type="date"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
            Confirmation Notes
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Vehicle delivered with toolkit, warranty booklet, battery certificate"
            className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex justify-end gap-3 pt-3">
          <Button variant="secondary" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={isLoading}>
            {isLoading ? 'Confirming...' : 'Confirm Sale & Generate Invoice'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
