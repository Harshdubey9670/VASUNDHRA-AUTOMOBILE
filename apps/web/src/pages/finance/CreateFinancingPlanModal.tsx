import React, { useState, useEffect } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { createFinancingPlanApi, activateFinancingPlanApi } from '../../services/api';
import type { InterestMethod, InstallmentFrequency } from '@autodesk/shared-types';

interface CreateFinancingPlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (planId: string) => void;
  initialSaleId?: string;
  initialSaleAmount?: number;
  initialDownPayment?: number;
}

export const CreateFinancingPlanModal: React.FC<CreateFinancingPlanModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialSaleId = '',
  initialSaleAmount = 0,
  initialDownPayment = 0,
}) => {
  const [saleId, setSaleId] = useState(initialSaleId);
  const [totalSaleAmount, setTotalSaleAmount] = useState<number>(initialSaleAmount);
  const [downPaymentAmount, setDownPaymentAmount] = useState<number>(initialDownPayment);
  const [interestMethod, setInterestMethod] = useState<InterestMethod>('ZERO_INTEREST');
  const [interestRateAnnualPercent, setInterestRateAnnualPercent] = useState<number>(0);
  const [installmentCount, setInstallmentCount] = useState<number>(12);
  const [installmentFrequency, setInstallmentFrequency] = useState<InstallmentFrequency>('MONTHLY');
  const [firstDueDate, setFirstDueDate] = useState<string>(
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
  );
  const [notes, setNotes] = useState<string>('');
  const [autoActivate, setAutoActivate] = useState<boolean>(true);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialSaleId) setSaleId(initialSaleId);
    if (initialSaleAmount) setTotalSaleAmount(initialSaleAmount);
    if (initialDownPayment) setDownPaymentAmount(initialDownPayment);
  }, [initialSaleId, initialSaleAmount, initialDownPayment]);

  const handleInterestMethodChange = (method: InterestMethod) => {
    setInterestMethod(method);
    if (method === 'ZERO_INTEREST') {
      setInterestRateAnnualPercent(0);
    } else if (interestRateAnnualPercent === 0) {
      setInterestRateAnnualPercent(10.5);
    }
  };

  const principal = Math.max(0, Number(totalSaleAmount || 0) - Number(downPaymentAmount || 0));

  const periodsPerYear =
    installmentFrequency === 'WEEKLY' ? 52 : installmentFrequency === 'BIWEEKLY' ? 26 : 12;

  let estimatedTotalInterest = 0;
  if (interestMethod === 'FLAT_RATE') {
    const years = installmentCount / periodsPerYear;
    estimatedTotalInterest =
      Math.round(principal * (interestRateAnnualPercent / 100) * years * 100) / 100;
  } else if (interestMethod === 'REDUCING_BALANCE') {
    const periodRate = interestRateAnnualPercent / periodsPerYear / 100;
    if (periodRate > 0 && installmentCount > 0) {
      const emi =
        (principal * periodRate * Math.pow(1 + periodRate, installmentCount)) /
        (Math.pow(1 + periodRate, installmentCount) - 1);
      estimatedTotalInterest = Math.round((emi * installmentCount - principal) * 100) / 100;
    }
  }

  const estimatedTotalRepayment = principal + estimatedTotalInterest;
  const estimatedEmi =
    installmentCount > 0 ? Math.round((estimatedTotalRepayment / installmentCount) * 100) / 100 : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saleId) {
      setError('Sale ID is required');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const plan = await createFinancingPlanApi({
        saleId,
        downPaymentAmount: Number(downPaymentAmount),
        interestMethod,
        interestRateAnnualPercent: Number(interestRateAnnualPercent),
        installmentCount: Number(installmentCount),
        installmentFrequency,
        firstDueDate,
        notes: notes.trim() || undefined,
      });

      if (autoActivate) {
        await activateFinancingPlanApi(plan.id);
      }

      onSuccess(plan.id);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create financing plan');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Setup In-House Financing (EMI Plan)">
      <form onSubmit={handleSubmit} className="space-y-4 max-h-[80vh] overflow-y-auto pr-1">
        {error && (
          <div className="p-3 text-sm text-red-600 bg-red-50 dark:bg-red-900/20 rounded-md">
            {error}
          </div>
        )}

        <Input
          label="Sale Order ID"
          value={saleId}
          onChange={(e) => setSaleId(e.target.value)}
          required
          placeholder="e.g. 660f... (Confirmed Sale Mongo ID)"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Total Sale Amount (₹) (Reference)"
            type="number"
            min="0"
            step="0.01"
            value={totalSaleAmount}
            onChange={(e) => setTotalSaleAmount(Number(e.target.value))}
          />
          <Input
            label="Additional Down Payment (₹)"
            type="number"
            min="0"
            step="0.01"
            value={downPaymentAmount}
            onChange={(e) => setDownPaymentAmount(Number(e.target.value))}
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
              Interest Calculation Method
            </label>
            <select
              value={interestMethod}
              onChange={(e) => handleInterestMethodChange(e.target.value as InterestMethod)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md focus:ring-2 focus:ring-sky-500 focus:outline-none"
            >
              <option value="ZERO_INTEREST">0% Interest (Zero-Cost EMI)</option>
              <option value="FLAT_RATE">Flat Interest Rate</option>
              <option value="REDUCING_BALANCE">Reducing Balance Rate</option>
            </select>
          </div>

          <Input
            label="Annual Interest Rate (%)"
            type="number"
            step="0.01"
            min="0"
            max="100"
            value={interestRateAnnualPercent}
            onChange={(e) => setInterestRateAnnualPercent(Number(e.target.value))}
            disabled={interestMethod === 'ZERO_INTEREST'}
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Number of Installments"
            type="number"
            min="1"
            max="120"
            value={installmentCount}
            onChange={(e) => setInstallmentCount(Number(e.target.value))}
            required
          />

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
              Payment Frequency
            </label>
            <select
              value={installmentFrequency}
              onChange={(e) => setInstallmentFrequency(e.target.value as InstallmentFrequency)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md focus:ring-2 focus:ring-sky-500 focus:outline-none"
            >
              <option value="MONTHLY">Monthly</option>
              <option value="WEEKLY">Weekly</option>
              <option value="BIWEEKLY">Bi-Weekly (Every 2 Weeks)</option>
            </select>
          </div>
        </div>

        <Input
          label="First Installment Due Date"
          type="date"
          value={firstDueDate}
          onChange={(e) => setFirstDueDate(e.target.value)}
          required
        />

        <Input
          label="Internal Financing Notes (Optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Approved by dealership owner, guarantor documents verified"
        />

        {totalSaleAmount > 0 && (
          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-200 dark:border-slate-700 text-sm space-y-1.5">
            <div className="font-semibold text-slate-900 dark:text-slate-100 flex justify-between">
              <span>Financed Principal (Approx.):</span>
              <span>₹{principal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>Estimated Total Interest:</span>
              <span>
                ₹{estimatedTotalInterest.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex justify-between items-center">
              <span className="font-bold text-sky-700 dark:text-sky-400">
                Estimated EMI ({installmentCount} payments):
              </span>
              <span className="text-base font-bold text-sky-700 dark:text-sky-400">
                ₹{estimatedEmi.toLocaleString('en-IN', { minimumFractionDigits: 2 })} /{' '}
                {installmentFrequency.toLowerCase()}
              </span>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="autoActivate"
            checked={autoActivate}
            onChange={(e) => setAutoActivate(e.target.checked)}
            className="w-4 h-4 text-sky-600 rounded border-slate-300 focus:ring-sky-500"
          />
          <label htmlFor="autoActivate" className="text-sm text-slate-700 dark:text-slate-300">
            Activate plan immediately and generate schedule
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={isLoading}>
            {autoActivate ? 'Create & Activate Plan' : 'Save Plan as Draft'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
