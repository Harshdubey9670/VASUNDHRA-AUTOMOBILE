import React, { useState, useEffect } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { getSaleByIdApi, downloadInvoicePdfApi, listFinancingPlansApi } from '../../services/api';
import { ReserveVehicleModal } from './ReserveVehicleModal';
import { ConfirmSaleModal } from './ConfirmSaleModal';
import { CancelSaleModal } from './CancelSaleModal';
import { CreateFinancingPlanModal } from '../finance/CreateFinancingPlanModal';
import { CollectPaymentModal } from '../finance/CollectPaymentModal';
import { useAuth } from '../../context/AuthContext';
import type {
  SaleDetail,
  SaleStatus,
  PaymentStatus,
  InstallmentPlanSummary,
} from '@autodesk/shared-types';
import {
  ArrowLeft,
  FileText,
  Download,
  User,
  Car,
  Building,
  CheckCircle,
  Clock,
  XCircle,
  Ban,
  CreditCard,
  IndianRupee,
  ExternalLink,
} from 'lucide-react';

interface SaleDetailPageProps {
  saleId: string;
  onBack: () => void;
  onSelectPlan?: (planId: string) => void;
}

export const SaleDetailPage: React.FC<SaleDetailPageProps> = ({ saleId, onBack, onSelectPlan }) => {
  const { user } = useAuth();
  const [sale, setSale] = useState<SaleDetail | null>(null);
  const [linkedPlan, setLinkedPlan] = useState<InstallmentPlanSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modals
  const [isReserveModalOpen, setIsReserveModalOpen] = useState(false);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isCreatePlanModalOpen, setIsCreatePlanModalOpen] = useState(false);
  const [isCollectPaymentOpen, setIsCollectPaymentOpen] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const fetchSale = async () => {
    if (!saleId) return;
    setIsLoading(true);
    setError(null);
    try {
      const [data, plansRes] = await Promise.all([
        getSaleByIdApi(saleId),
        listFinancingPlansApi({ saleId, limit: 5 }).catch(() => ({ plans: [] })),
      ]);
      setSale(data);
      const activeOrLatest =
        plansRes.plans.find((p) => p.planStatus !== 'CANCELLED' && p.planStatus !== 'DEFAULTED') ||
        plansRes.plans[0] ||
        null;
      setLinkedPlan(activeOrLatest);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load sale profile');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchSale();
  }, [saleId]);

  const handleDownloadPdf = async () => {
    if (!sale) return;
    setIsDownloadingPdf(true);
    try {
      await downloadInvoicePdfApi(sale.id, sale.invoiceNumber || sale.saleCode);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to download invoice PDF');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const getStatusBadge = (status: SaleStatus) => {
    switch (status) {
      case 'CONFIRMED':
        return <Badge variant="success">CONFIRMED</Badge>;
      case 'RESERVED':
        return <Badge variant="warning">RESERVED</Badge>;
      case 'DRAFT':
        return <Badge variant="neutral">DRAFT</Badge>;
      case 'CANCELLED':
        return <Badge variant="error">CANCELLED</Badge>;
    }
  };

  const getPaymentBadge = (status: PaymentStatus) => {
    switch (status) {
      case 'PAID':
        return <Badge variant="success">PAID</Badge>;
      case 'PARTIALLY_PAID':
        return <Badge variant="warning">PARTIALLY PAID</Badge>;
      case 'UNPAID':
        return <Badge variant="error">UNPAID</Badge>;
    }
  };

  if (isLoading) {
    return (
      <div className="p-16 flex justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (error || !sale) {
    return (
      <div className="p-8 text-center text-red-600 bg-red-50 dark:bg-red-900/10 rounded-lg">
        <p className="font-semibold">{error || 'Sale profile not found'}</p>
        <div className="mt-3">
          <Button variant="secondary" size="sm" onClick={onBack}>
            Back to Sales Registry
          </Button>
        </div>
      </div>
    );
  }

  const isManagerOrAdmin = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const isAdmin = user?.role === 'ADMIN';

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" className="p-2" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                {sale.saleCode}
              </h1>
              {getStatusBadge(sale.saleStatus)}
              {getPaymentBadge(sale.paymentStatus)}
            </div>
            <p className="text-xs text-slate-500 font-mono mt-0.5">
              Invoice: {sale.invoiceNumber || 'Not Issued Yet'} • Created:{' '}
              {new Date(sale.createdAt).toLocaleDateString('en-IN')}
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap gap-2">
          {sale.saleStatus === 'DRAFT' && isManagerOrAdmin && (
            <Button
              variant="secondary"
              onClick={() => setIsReserveModalOpen(true)}
              className="flex items-center gap-1.5"
            >
              <Clock className="w-4 h-4 text-amber-500" />
              Reserve Vehicle
            </Button>
          )}

          {(sale.saleStatus === 'DRAFT' || sale.saleStatus === 'RESERVED') && isManagerOrAdmin && (
            <Button
              variant="primary"
              onClick={() => setIsConfirmModalOpen(true)}
              className="flex items-center gap-1.5"
            >
              <CheckCircle className="w-4 h-4" />
              Confirm Sale & Issue Invoice
            </Button>
          )}

          {sale.saleStatus === 'CONFIRMED' && (
            <Button
              variant="primary"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              className="flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              {isDownloadingPdf ? 'Downloading PDF...' : 'Download Tax Invoice PDF'}
            </Button>
          )}

          {sale.saleStatus !== 'CANCELLED' &&
            (sale.saleStatus !== 'CONFIRMED' ? isManagerOrAdmin : isAdmin) && (
              <Button
                variant="danger"
                onClick={() => setIsCancelModalOpen(true)}
                className="flex items-center gap-1.5"
              >
                <Ban className="w-4 h-4" />
                Cancel Sale
              </Button>
            )}
        </div>
      </div>

      {/* Cancellation Notice Banner */}
      {sale.saleStatus === 'CANCELLED' && (
        <div className="p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg text-sm text-red-800 dark:text-red-200 flex items-start gap-3">
          <XCircle className="w-5 h-5 flex-shrink-0 text-red-600 mt-0.5" />
          <div>
            <p className="font-bold">Sale Cancelled</p>
            <p className="mt-0.5">Reason: {sale.cancellationReason}</p>
            {sale.cancelledAt && (
              <p className="text-xs text-red-500 mt-1">
                Cancelled on: {new Date(sale.cancelledAt).toLocaleString('en-IN')}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Reservation Status Banner */}
      {sale.saleStatus === 'RESERVED' && sale.reservedUntil && (
        <div className="p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg text-sm text-amber-900 dark:text-amber-200 flex items-start gap-3">
          <Clock className="w-5 h-5 flex-shrink-0 text-amber-600 mt-0.5" />
          <div>
            <p className="font-bold">Vehicle Reserved in Sultanpur Yard</p>
            <p className="mt-0.5">Reference: {sale.reservationReference}</p>
            <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
              Valid until: {new Date(sale.reservedUntil).toLocaleString('en-IN')}
            </p>
          </div>
        </div>
      )}

      {/* 3-Column Snapshots Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Customer Snapshot */}
        <Card>
          <div className="p-5 space-y-3">
            <div className="flex items-center gap-2 text-sky-600 dark:text-sky-400 font-bold text-sm uppercase">
              <User className="w-4 h-4" />
              Customer Snapshot
            </div>
            <div className="space-y-1 text-sm">
              <div className="font-bold text-slate-900 dark:text-slate-100">
                {sale.customerSnapshot.fullName}
              </div>
              <div className="text-xs text-slate-500">Phone: {sale.customerSnapshot.phone}</div>
              {sale.customerSnapshot.businessName && (
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Business: {sale.customerSnapshot.businessName}
                </div>
              )}
              <div className="text-xs text-slate-500 mt-2">
                Address: {sale.customerSnapshot.addressLine || 'Sultanpur, UP'}
              </div>
              <div className="text-xs text-slate-500">
                {sale.customerSnapshot.city}, {sale.customerSnapshot.state} -{' '}
                {sale.customerSnapshot.pincode}
              </div>
              {sale.customerSnapshot.gstin && (
                <div className="text-xs font-mono text-slate-600 mt-1">
                  GSTIN: {sale.customerSnapshot.gstin}
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* Vehicle Snapshot */}
        <Card>
          <div className="p-5 space-y-3">
            <div className="flex items-center gap-2 text-sky-600 dark:text-sky-400 font-bold text-sm uppercase">
              <Car className="w-4 h-4" />
              Vehicle Snapshot
            </div>
            <div className="space-y-1 text-sm">
              <div className="font-bold text-slate-900 dark:text-slate-100">
                {sale.vehicleSnapshot.brand} {sale.vehicleSnapshot.modelName}
              </div>
              <div className="text-xs text-slate-500">
                Variant: {sale.vehicleSnapshot.variant} • Colour: {sale.vehicleSnapshot.colour}
              </div>
              <div className="text-xs text-slate-500">
                Category: {sale.vehicleSnapshot.vehicleType} ({sale.vehicleSnapshot.fuelType})
              </div>
              <div className="text-xs font-mono text-slate-700 dark:text-slate-300 mt-2">
                Chassis: {sale.vehicleSnapshot.chassisNumber}
              </div>
              {sale.vehicleSnapshot.registrationNumber && (
                <div className="text-xs font-mono text-slate-500">
                  Reg #: {sale.vehicleSnapshot.registrationNumber}
                </div>
              )}
              {sale.vehicleSnapshot.motorNumber && (
                <div className="text-xs font-mono text-slate-500">
                  Motor: {sale.vehicleSnapshot.motorNumber}
                </div>
              )}
              {sale.vehicleSnapshot.engineNumber && (
                <div className="text-xs font-mono text-slate-500">
                  Engine: {sale.vehicleSnapshot.engineNumber}
                </div>
              )}
              {sale.vehicleSnapshot.batteryDetails?.capacity && (
                <div className="text-xs text-slate-500">
                  Battery: {sale.vehicleSnapshot.batteryDetails.capacity}
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* Dealership Details */}
        <Card>
          <div className="p-5 space-y-3">
            <div className="flex items-center gap-2 text-sky-600 dark:text-sky-400 font-bold text-sm uppercase">
              <Building className="w-4 h-4" />
              Dealership Branch
            </div>
            <div className="space-y-1 text-sm">
              <div className="font-bold text-slate-900 dark:text-slate-100">
                {sale.dealershipSnapshot.legalName}
              </div>
              <div className="text-xs text-slate-500">{sale.dealershipSnapshot.tradeName}</div>
              <div className="text-xs text-slate-500">{sale.dealershipSnapshot.address}</div>
              <div className="text-xs font-mono text-slate-700 dark:text-slate-300 mt-2">
                GSTIN: {sale.dealershipSnapshot.gstin}
              </div>
              <div className="text-xs text-slate-500">State: Uttar Pradesh (Code 09)</div>
              <div className="text-xs text-slate-500">Phone: {sale.dealershipSnapshot.phone}</div>
            </div>
          </div>
        </Card>
      </div>

      {/* Financial Line Items & Tax Calculation Card */}
      <Card>
        <div className="p-6 space-y-4">
          <div className="flex justify-between items-center border-b pb-3 dark:border-slate-700">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <FileText className="w-5 h-5 text-sky-600" />
                Financial Breakdown & GST Computation
              </h2>
              <p className="text-xs text-slate-500">
                Rule Applied: {sale.taxRuleSnapshot.ruleName} (HSN {sale.taxRuleSnapshot.hsnCode} •{' '}
                {sale.taxRuleSnapshot.taxRate}% GST)
              </p>
            </div>
            {sale.invoiceNumber && (
              <div className="text-right">
                <span className="text-xs text-slate-400">Invoice Number</span>
                <div className="text-sm font-bold font-mono text-sky-600">{sale.invoiceNumber}</div>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 uppercase border-b dark:border-slate-700">
                <tr>
                  <th className="py-2 text-left">Description</th>
                  <th className="py-2 text-left">HSN/SAC</th>
                  <th className="py-2 text-right">Base / Gross</th>
                  <th className="py-2 text-right">Discount</th>
                  <th className="py-2 text-right">Taxable Value</th>
                  <th className="py-2 text-right">GST Rate</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                <tr>
                  <td className="py-3 font-medium text-slate-900 dark:text-slate-100">
                    {sale.vehicleSnapshot.brand} {sale.vehicleSnapshot.modelName} (
                    {sale.vehicleSnapshot.variant})
                  </td>
                  <td className="py-3 font-mono text-xs">
                    {sale.taxRuleSnapshot.hsnCode || '8703'}
                  </td>
                  <td className="py-3 text-right">₹{sale.vehiclePrice.toLocaleString('en-IN')}</td>
                  <td className="py-3 text-right text-emerald-600">
                    {sale.discountAmount > 0
                      ? `-₹${sale.discountAmount.toLocaleString('en-IN')}`
                      : '₹0'}
                  </td>
                  <td className="py-3 text-right font-semibold">
                    ₹{(sale.vehiclePrice - sale.discountAmount).toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 text-right font-medium">{sale.taxRuleSnapshot.taxRate}%</td>
                  <td className="py-3 text-right font-semibold">
                    ₹{(sale.vehiclePrice - sale.discountAmount).toLocaleString('en-IN')}
                  </td>
                </tr>

                {sale.additionalCharges > 0 && (
                  <tr>
                    <td className="py-3 font-medium text-slate-900 dark:text-slate-100">
                      Additional Dealership Accessories & Charges
                    </td>
                    <td className="py-3 font-mono text-xs">9997</td>
                    <td className="py-3 text-right">
                      ₹{sale.additionalCharges.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 text-right">₹0</td>
                    <td className="py-3 text-right font-semibold">
                      ₹{sale.additionalCharges.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 text-right font-medium">{sale.taxRuleSnapshot.taxRate}%</td>
                    <td className="py-3 text-right font-semibold">
                      ₹{sale.additionalCharges.toLocaleString('en-IN')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Tax Summary Sub-grid */}
          <div className="flex justify-end pt-2">
            <div className="w-full sm:w-80 space-y-2 text-sm bg-slate-50 dark:bg-slate-800/60 p-4 rounded-lg">
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Total Taxable Base:</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  ₹{sale.taxableAmount.toLocaleString('en-IN')}
                </span>
              </div>

              {!sale.taxRuleSnapshot.isInterState ? (
                <>
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>CGST ({sale.cgstRate}%):</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      ₹{sale.cgstAmount.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>SGST ({sale.sgstRate}%):</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      ₹{sale.sgstAmount.toLocaleString('en-IN')}
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>IGST ({sale.igstRate}%):</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    ₹{sale.igstAmount.toLocaleString('en-IN')}
                  </span>
                </div>
              )}

              {sale.roundOff !== 0 && (
                <div className="flex justify-between text-slate-500 text-xs">
                  <span>Round-off:</span>
                  <span>₹{sale.roundOff.toFixed(2)}</span>
                </div>
              )}

              <div className="border-t pt-2 flex justify-between text-base font-bold text-sky-600 dark:text-sky-400">
                <span>Grand Total:</span>
                <span>₹{sale.grandTotal.toLocaleString('en-IN')}</span>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Payment Settlement & Module 05 Handoff Card */}
      <Card>
        <div className="p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-emerald-600" />
            Payment Terms & Settlement
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-lg">
            <div>
              <span className="text-xs text-slate-500">Payment Plan</span>
              <div className="font-bold text-slate-900 dark:text-slate-100">
                {sale.saleType === 'INSTALLMENT' ? 'Down Payment + Installments' : 'Full Payment'}
              </div>
            </div>

            <div>
              <span className="text-xs text-slate-500">Amount Paid at Sale</span>
              <div className="font-bold text-emerald-600">
                ₹{sale.amountPaidAtSale.toLocaleString('en-IN')} ({sale.paymentMode})
              </div>
            </div>

            <div>
              <span className="text-xs text-slate-500">Outstanding Balance</span>
              <div
                className={`font-bold ${sale.balanceAmount > 0 ? 'text-amber-600' : 'text-slate-600'}`}
              >
                ₹{sale.balanceAmount.toLocaleString('en-IN')}
              </div>
            </div>

            <div>
              <span className="text-xs text-slate-500">Reference / UTR</span>
              <div className="font-mono text-xs text-slate-700 dark:text-slate-300 mt-1">
                {sale.paymentReference || 'N/A'}
              </div>
            </div>
          </div>

          {sale.proposedInstallment && (
            <div className="p-4 bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg space-y-2">
              <div className="text-xs font-bold uppercase text-amber-800 dark:text-amber-300">
                Module 05 Handoff: Agreed Installment Agreement Proposal
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                <div>
                  <span className="text-xs text-slate-500">Financed Principal</span>
                  <div className="font-bold text-slate-800 dark:text-slate-200">
                    ₹{(sale.proposedInstallment.financedAmount || 0).toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Tenure</span>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    {sale.proposedInstallment.proposedInstallmentCount} Installments
                  </div>
                </div>
                <div>
                  <span className="text-xs text-slate-500">EMI Approx.</span>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    ₹
                    {(sale.proposedInstallment.proposedInstallmentAmount || 0).toLocaleString(
                      'en-IN',
                    )}{' '}
                    ({sale.proposedInstallment.proposedFrequency || 'MONTHLY'})
                  </div>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Status</span>
                  <Badge variant="warning">PENDING EMI SCHEDULE</Badge>
                </div>
              </div>
              {sale.proposedInstallment.installmentPlanNotes && (
                <p className="text-xs text-slate-600 dark:text-slate-400 italic mt-1">
                  Note: {sale.proposedInstallment.installmentPlanNotes}
                </p>
              )}
            </div>
          )}

          {/* Module 05 Live Financing & Payment Actions */}
          {sale.saleStatus === 'CONFIRMED' && (
            <div className="pt-3 border-t dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
              {linkedPlan ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Badge
                    variant={
                      linkedPlan.planStatus === 'COMPLETED'
                        ? 'success'
                        : linkedPlan.planStatus === 'OVERDUE'
                          ? 'error'
                          : 'info'
                    }
                  >
                    EMI Plan {linkedPlan.planCode} ({linkedPlan.planStatus})
                  </Badge>
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    Outstanding:{' '}
                    <strong>₹{linkedPlan.outstandingAmount.toLocaleString('en-IN')}</strong>
                  </span>
                  {onSelectPlan && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onSelectPlan(linkedPlan.id)}
                    >
                      <ExternalLink className="w-3.5 h-3.5 mr-1" />
                      Open EMI Schedule
                    </Button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  {sale.balanceAmount > 0 && isManagerOrAdmin && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setIsCreatePlanModalOpen(true)}
                    >
                      Setup EMI / Financing Plan
                    </Button>
                  )}
                </div>
              )}

              {sale.balanceAmount > 0 && (
                <Button variant="primary" size="sm" onClick={() => setIsCollectPaymentOpen(true)}>
                  <IndianRupee className="w-4 h-4 mr-1" />
                  Collect Payment
                </Button>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Modals */}
      <ReserveVehicleModal
        isOpen={isReserveModalOpen}
        onClose={() => setIsReserveModalOpen(false)}
        saleId={sale.id}
        saleCode={sale.saleCode}
        onSuccess={fetchSale}
      />

      <ConfirmSaleModal
        isOpen={isConfirmModalOpen}
        onClose={() => setIsConfirmModalOpen(false)}
        saleId={sale.id}
        saleCode={sale.saleCode}
        grandTotal={sale.grandTotal}
        initialPaid={sale.amountPaidAtSale}
        onSuccess={fetchSale}
      />

      <CancelSaleModal
        isOpen={isCancelModalOpen}
        onClose={() => setIsCancelModalOpen(false)}
        saleId={sale.id}
        saleCode={sale.saleCode}
        saleStatus={sale.saleStatus}
        onSuccess={fetchSale}
      />

      <CreateFinancingPlanModal
        isOpen={isCreatePlanModalOpen}
        onClose={() => setIsCreatePlanModalOpen(false)}
        onSuccess={(planId) => {
          fetchSale();
          if (onSelectPlan) onSelectPlan(planId);
        }}
        initialSaleId={sale.id}
        initialSaleAmount={sale.grandTotal}
        initialDownPayment={sale.amountPaidAtSale}
      />

      <CollectPaymentModal
        isOpen={isCollectPaymentOpen}
        onClose={() => setIsCollectPaymentOpen(false)}
        onSuccess={() => fetchSale()}
        saleId={sale.id}
        customerId={sale.customerId}
        installmentPlanId={linkedPlan?.id}
        defaultPurpose={linkedPlan ? 'INSTALLMENT' : 'FULL_SETTLEMENT'}
        suggestedAmount={
          linkedPlan && linkedPlan.installmentCount > 0
            ? Math.round(linkedPlan.totalPayableAmount / linkedPlan.installmentCount)
            : sale.balanceAmount
        }
        maxAmount={linkedPlan ? linkedPlan.outstandingAmount : sale.balanceAmount}
      />
    </div>
  );
};
