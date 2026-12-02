import React, { useState, useEffect, useCallback } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import {
  listPaymentsApi,
  reversePaymentApi,
  downloadPaymentReceiptPdfApi,
} from '../../services/api';
import type {
  PaymentSummary,
  PaymentMethod,
  PaymentTransactionStatus,
} from '@autodesk/shared-types';
import { Search, ArrowLeft, Download, RotateCcw, Receipt, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface PaymentHistoryPageProps {
  onBack: () => void;
}

export const PaymentHistoryPage: React.FC<PaymentHistoryPageProps> = ({ onBack }) => {
  const { user } = useAuth();
  const [payments, setPayments] = useState<PaymentSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [reverseTarget, setReverseTarget] = useState<PaymentSummary | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [isReversing, setIsReversing] = useState(false);

  const canReverse = user?.role === 'ADMIN';

  const fetchPayments = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await listPaymentsApi({
        search: search || undefined,
        paymentMethod: (methodFilter as PaymentMethod) || undefined,
        paymentStatus: (statusFilter as PaymentTransactionStatus) || undefined,
        page,
        limit: 20,
      });
      setPayments(res.payments);
      setTotalPages(res.meta?.totalPages || 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch payments');
    } finally {
      setIsLoading(false);
    }
  }, [search, methodFilter, statusFilter, page]);

  useEffect(() => {
    fetchPayments();
  }, [fetchPayments]);

  const handleReverseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setIsReversing(true);
    try {
      await reversePaymentApi(reverseTarget.id, { reversalReason });
      setReverseTarget(null);
      setReversalReason('');
      await fetchPayments();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to reverse payment');
    } finally {
      setIsReversing(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" className="p-2" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Receipt className="w-6 h-6 text-emerald-600" />
              Payment Receipts & Ledger
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Complete immutable transaction log with downloadable A4 PDF receipts
            </p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              placeholder="Search by Receipt # (RCPT-...) or UTR Reference..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <select
            value={methodFilter}
            onChange={(e) => {
              setMethodFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md"
          >
            <option value="">All Payment Modes</option>
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
            <option value="CHEQUE">Cheque</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md"
          >
            <option value="">All Statuses</option>
            <option value="COMPLETED">Completed</option>
            <option value="REVERSED">Reversed</option>
          </select>
        </div>
      </Card>

      {/* Payments Table */}
      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="p-12 flex justify-center">
            <LoadingSpinner size="lg" />
          </div>
        ) : error ? (
          <div className="p-8 text-center text-red-600">
            <p>{error}</p>
            <Button variant="secondary" size="sm" onClick={fetchPayments} className="mt-2">
              Retry
            </Button>
          </div>
        ) : payments.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            No payment receipts found matching your criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-4 py-3">Receipt & Code</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Sale / Purpose</th>
                  <th className="px-4 py-3">Mode & Ref</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {payments.map((p) => (
                  <tr
                    key={p.id}
                    className={
                      p.paymentStatus === 'REVERSED' ? 'bg-red-50/30 dark:bg-red-900/10' : ''
                    }
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {p.receiptNumber}
                      </div>
                      <div className="text-xs text-slate-500">{p.paymentCode}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{p.customerName || 'Customer'}</div>
                      <div className="text-xs text-slate-500">{p.customerPhone}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-800 dark:text-slate-200">{p.saleCode}</div>
                      <div className="text-xs text-slate-500">
                        {p.paymentPurpose.replace('_', ' ')}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="neutral">{p.paymentMethod}</Badge>
                      {p.transactionReference && (
                        <div className="text-xs text-slate-500 mt-1">
                          Ref: {p.transactionReference}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {new Date(p.paymentDate).toLocaleDateString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-slate-900 dark:text-slate-100">
                      ₹{p.paymentAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={p.paymentStatus === 'REVERSED' ? 'error' : 'success'}>
                        {p.paymentStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => downloadPaymentReceiptPdfApi(p.id, p.receiptNumber)}
                          title="Download A4 Receipt PDF"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </Button>
                        {canReverse && p.paymentStatus === 'COMPLETED' && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setReverseTarget(p)}
                            title="Reverse Payment"
                          >
                            <RotateCcw className="w-3.5 h-3.5 text-red-500" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Reverse Payment Modal */}
      <Modal
        isOpen={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title={`Reverse Payment (${reverseTarget?.receiptNumber})`}
      >
        <form onSubmit={handleReverseSubmit} className="space-y-4">
          <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-md text-sm text-red-800 dark:text-red-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Reversing ₹{reverseTarget?.paymentAmount.toLocaleString('en-IN')} automatically
              restores settled installment balances and increases the customer’s outstanding balance
              on Sale <strong>{reverseTarget?.saleCode}</strong>.
            </span>
          </div>
          <Input
            label="Reversal Reason (Mandatory)"
            value={reversalReason}
            onChange={(e) => setReversalReason(e.target.value)}
            required
            minLength={5}
            placeholder="e.g. Cheque dishonored due to insufficient funds"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setReverseTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isReversing}>
              Confirm Reversal
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
