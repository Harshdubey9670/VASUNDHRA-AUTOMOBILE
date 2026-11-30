import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { reserveVehicleForSaleApi } from '../../services/api';

interface ReserveVehicleModalProps {
  isOpen: boolean;
  onClose: () => void;
  saleId: string;
  saleCode: string;
  onSuccess: () => void;
}

export const ReserveVehicleModal: React.FC<ReserveVehicleModalProps> = ({
  isOpen,
  onClose,
  saleId,
  saleCode,
  onSuccess,
}) => {
  const [hours, setHours] = useState(48);
  const [notes, setNotes] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      await reserveVehicleForSaleApi(saleId, {
        reservationHours: Number(hours),
        notes: notes.trim() || undefined,
      });
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to reserve vehicle');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Reserve Vehicle for Sale (${saleCode})`}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 text-sm text-red-600 bg-red-50 dark:bg-red-900/20 rounded-md">
            {error}
          </div>
        )}

        <p className="text-sm text-slate-600 dark:text-slate-300">
          Reserving this vehicle transitions its inventory status from{' '}
          <strong className="text-emerald-600">IN STOCK</strong> to{' '}
          <strong className="text-amber-600">RESERVED</strong>. Other sales cannot claim this unit
          while reserved.
        </p>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
            Reservation Window (Hours) *
          </label>
          <Input
            type="number"
            min={1}
            max={720}
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            required
          />
          <span className="text-xs text-slate-500">
            Default is 48 hours. After this window, reservation can be safely released.
          </span>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
            Reservation Notes
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="e.g. Customer waiting for bank transfer / token advance paid"
            className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex justify-end gap-3 pt-3">
          <Button variant="secondary" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={isLoading}>
            {isLoading ? 'Reserving...' : 'Confirm Reservation'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
