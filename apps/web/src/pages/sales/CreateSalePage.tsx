import React, { useState, useEffect } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import {
  searchCustomersApi,
  getAvailableVehiclesApi,
  listTaxRulesApi,
  calculateTaxPreviewApi,
  createSaleApi,
} from '../../services/api';
import type {
  CustomerSummary,
  VehicleInventorySummary,
  TaxRuleSummary,
  TaxCalculationResult,
  SaleType,
  PaymentPlan,
  PaymentMode,
  PricingMode,
} from '@autodesk/shared-types';
import {
  ArrowLeft,
  CheckCircle,
  Search,
  User,
  Car,
  Calculator,
  CreditCard,
  ChevronRight,
} from 'lucide-react';

interface CreateSalePageProps {
  onBack: () => void;
  onSaleCreated: (saleId: string) => void;
}

export const CreateSalePage: React.FC<CreateSalePageProps> = ({ onBack, onSaleCreated }) => {
  // Wizard Step: 1 = Customer, 2 = Vehicle, 3 = Pricing/Tax, 4 = Payment, 5 = Review
  const [currentStep, setCurrentStep] = useState(1);

  // Step 1: Customer Selection
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerResults, setCustomerResults] = useState<CustomerSummary[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerSummary | null>(null);
  const [isSearchingCustomers, setIsSearchingCustomers] = useState(false);

  // Step 2: Vehicle Selection
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [vehicleResults, setVehicleResults] = useState<VehicleInventorySummary[]>([]);
  const [selectedVehicle, setSelectedVehicle] = useState<VehicleInventorySummary | null>(null);
  const [isSearchingVehicles, setIsSearchingVehicles] = useState(false);

  // Step 3: Pricing & Tax Rules
  const [taxRules, setTaxRules] = useState<TaxRuleSummary[]>([]);
  const [selectedTaxRuleId, setSelectedTaxRuleId] = useState<string>('');
  const [vehiclePrice, setVehiclePrice] = useState<number>(150000);
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [additionalCharges, setAdditionalCharges] = useState<number>(0);
  const [isInterState, setIsInterState] = useState<boolean>(false);
  const [pricingMode, setPricingMode] = useState<PricingMode>('TAX_EXCLUSIVE');
  const [taxPreview, setTaxPreview] = useState<TaxCalculationResult | null>(null);
  const [isCalculatingTax, setIsCalculatingTax] = useState(false);

  // Step 4: Payment Plan & Installments
  const [saleType, setSaleType] = useState<SaleType>('FULL_PAYMENT');
  const [paymentPlan, setPaymentPlan] = useState<PaymentPlan>('FULL_PAYMENT');
  const [downPaymentAmount, setDownPaymentAmount] = useState<number>(0);
  const [amountPaidAtSale, setAmountPaidAtSale] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('CASH');
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [installmentCount, setInstallmentCount] = useState<number>(12);
  const [installmentAmount, setInstallmentAmount] = useState<number>(0);
  const [installmentFrequency, setInstallmentFrequency] = useState<'MONTHLY' | 'WEEKLY'>('MONTHLY');
  const [installmentNotes, setInstallmentNotes] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Submission state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Initial load: tax rules and available vehicles
  useEffect(() => {
    listTaxRulesApi()
      .then((rules) => {
        setTaxRules(rules);
        const defaultRule = rules.find((r) => r.status === 'ACTIVE');
        if (defaultRule) {
          setSelectedTaxRuleId(defaultRule.id);
        }
      })
      .catch(() => {});

    loadAvailableVehicles('');
  }, []);

  const loadAvailableVehicles = async (query: string) => {
    setIsSearchingVehicles(true);
    try {
      const vehicles = await getAvailableVehiclesApi(query);
      setVehicleResults(vehicles);
    } catch {
      // Ignore
    } finally {
      setIsSearchingVehicles(false);
    }
  };

  const handleCustomerSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerSearch.trim()) return;
    setIsSearchingCustomers(true);
    try {
      const customers = await searchCustomersApi(customerSearch);
      setCustomerResults(customers);
    } catch {
      // Ignore
    } finally {
      setIsSearchingCustomers(false);
    }
  };

  // Recalculate taxes whenever price/discount/taxRule changes
  useEffect(() => {
    if (vehiclePrice <= 0) return;
    setIsCalculatingTax(true);
    calculateTaxPreviewApi({
      basePrice: Number(vehiclePrice),
      discountAmount: Number(discountAmount || 0),
      additionalCharges: Number(additionalCharges || 0),
      taxRuleId: selectedTaxRuleId || undefined,
      vehicleType: selectedVehicle?.vehicleModel?.vehicleType,
      isInterState,
      pricingMode,
    })
      .then((result) => {
        setTaxPreview(result);
        if (saleType === 'FULL_PAYMENT') {
          setAmountPaidAtSale(result.grandTotal);
        } else if (downPaymentAmount > 0) {
          const financed = Math.max(0, result.grandTotal - downPaymentAmount);
          if (installmentCount > 0) {
            setInstallmentAmount(Math.round(financed / installmentCount));
          }
        }
      })
      .catch(() => {})
      .finally(() => setIsCalculatingTax(false));
  }, [
    vehiclePrice,
    discountAmount,
    additionalCharges,
    selectedTaxRuleId,
    isInterState,
    pricingMode,
    selectedVehicle,
  ]);

  const handleCreateSale = async () => {
    if (!selectedCustomer || !selectedVehicle) return;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const newSale = await createSaleApi({
        customerId: selectedCustomer.id,
        vehicleInventoryId: selectedVehicle.id,
        saleType,
        paymentPlan,
        vehiclePrice: Number(vehiclePrice),
        discountAmount: Number(discountAmount || 0),
        additionalCharges: Number(additionalCharges || 0),
        taxRuleId: selectedTaxRuleId || undefined,
        isInterState,
        pricingMode,
        downPaymentAmount: saleType === 'INSTALLMENT' ? Number(downPaymentAmount) : 0,
        amountPaidAtSale: Number(amountPaidAtSale || 0),
        paymentMode,
        paymentReference: paymentReference.trim() || undefined,
        proposedInstallment:
          saleType === 'INSTALLMENT'
            ? {
                proposedInstallmentCount: Number(installmentCount),
                proposedInstallmentAmount:
                  Number(installmentAmount) > 0
                    ? Number(installmentAmount)
                    : Math.max(
                        1,
                        Math.round(
                          Math.max(0, (taxPreview?.grandTotal || 0) - downPaymentAmount) /
                            Math.max(1, Number(installmentCount)),
                        ),
                      ),
                proposedFrequency: installmentFrequency,
                financedAmount: Math.max(0, (taxPreview?.grandTotal || 0) - downPaymentAmount),
                installmentPlanNotes: installmentNotes.trim() || undefined,
              }
            : undefined,
        notes: notes.trim() || undefined,
      });

      onSaleCreated(newSale.id);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to create sale');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" className="p-2" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              Register New Vehicle Sale
            </h1>
            <p className="text-sm text-slate-500">
              Select customer, vehicle in stock, configure GST calculation, and establish payment
              plan.
            </p>
          </div>
        </div>
      </div>

      {/* Progress Steps Header */}
      <div className="flex sm:grid sm:grid-cols-5 gap-2 overflow-x-auto pb-1 text-center text-xs font-semibold">
        <button
          onClick={() => setCurrentStep(1)}
          className={`whitespace-nowrap shrink-0 px-3 py-2.5 rounded-lg border flex items-center justify-center gap-1.5 transition-colors ${
            currentStep === 1
              ? 'bg-sky-50 border-sky-500 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'
              : selectedCustomer
                ? 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-950/40'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'
          }`}
        >
          <User className="w-3.5 h-3.5" /> 1. Customer
        </button>

        <button
          onClick={() => selectedCustomer && setCurrentStep(2)}
          disabled={!selectedCustomer}
          className={`whitespace-nowrap shrink-0 px-3 py-2.5 rounded-lg border flex items-center justify-center gap-1.5 transition-colors ${
            currentStep === 2
              ? 'bg-sky-50 border-sky-500 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'
              : selectedVehicle
                ? 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-950/40'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-50'
          }`}
        >
          <Car className="w-3.5 h-3.5" /> 2. Vehicle
        </button>

        <button
          onClick={() => selectedCustomer && selectedVehicle && setCurrentStep(3)}
          disabled={!selectedCustomer || !selectedVehicle}
          className={`whitespace-nowrap shrink-0 px-3 py-2.5 rounded-lg border flex items-center justify-center gap-1.5 transition-colors ${
            currentStep === 3
              ? 'bg-sky-50 border-sky-500 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'
              : taxPreview
                ? 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-950/40'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-50'
          }`}
        >
          <Calculator className="w-3.5 h-3.5" /> 3. GST Pricing
        </button>

        <button
          onClick={() => selectedCustomer && selectedVehicle && taxPreview && setCurrentStep(4)}
          disabled={!selectedCustomer || !selectedVehicle || !taxPreview}
          className={`whitespace-nowrap shrink-0 px-3 py-2.5 rounded-lg border flex items-center justify-center gap-1.5 transition-colors ${
            currentStep === 4
              ? 'bg-sky-50 border-sky-500 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'
              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-50'
          }`}
        >
          <CreditCard className="w-3.5 h-3.5" /> 4. Payment Plan
        </button>

        <button
          onClick={() => selectedCustomer && selectedVehicle && taxPreview && setCurrentStep(5)}
          disabled={!selectedCustomer || !selectedVehicle || !taxPreview}
          className={`whitespace-nowrap shrink-0 px-3 py-2.5 rounded-lg border flex items-center justify-center gap-1.5 transition-colors ${
            currentStep === 5
              ? 'bg-sky-50 border-sky-500 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'
              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-50'
          }`}
        >
          <CheckCircle className="w-3.5 h-3.5" /> 5. Review & Save
        </button>
      </div>

      {submitError && (
        <div className="p-4 text-sm text-red-600 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
          {submitError}
        </div>
      )}

      {/* STEP 1: CUSTOMER SELECTION */}
      {currentStep === 1 && (
        <Card>
          <div className="p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Step 1: Select Registered Customer
              </h2>
              <p className="text-sm text-slate-500">
                Search and select an active registered customer. KYC verification details will be
                reviewed separately.
              </p>
            </div>

            <form onSubmit={handleCustomerSearch} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  type="text"
                  placeholder="Search by customer name, mobile number, or customer code..."
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Button type="submit" variant="secondary" disabled={isSearchingCustomers}>
                {isSearchingCustomers ? 'Searching...' : 'Search'}
              </Button>
            </form>

            {customerResults.length > 0 && (
              <div className="border rounded-md divide-y dark:border-slate-700 max-h-64 overflow-y-auto">
                {customerResults.map((cust) => (
                  <div
                    key={cust.id}
                    onClick={() => {
                      setSelectedCustomer(cust);
                      if (
                        cust.address.state?.toLowerCase() !== 'uttar pradesh' &&
                        cust.address.state !== '09'
                      ) {
                        setIsInterState(true);
                      } else {
                        setIsInterState(false);
                      }
                    }}
                    className={`p-3.5 flex justify-between items-center cursor-pointer transition-colors ${
                      selectedCustomer?.id === cust.id
                        ? 'bg-sky-50 dark:bg-sky-950/40 border-l-4 border-sky-600'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                        {cust.fullName}
                        <Badge variant={cust.kycStatus === 'VERIFIED' ? 'success' : 'neutral'}>
                          KYC: {cust.kycStatus}
                        </Badge>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {cust.primaryPhone} • {cust.customerCode} •{' '}
                        {cust.address.city || 'Sultanpur'}, {cust.address.state || 'UP'}
                      </div>
                    </div>
                    {selectedCustomer?.id === cust.id && (
                      <CheckCircle className="w-5 h-5 text-sky-600" />
                    )}
                  </div>
                ))}
              </div>
            )}

            {selectedCustomer && (
              <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-200 dark:border-slate-700 flex justify-between items-center">
                <div>
                  <span className="text-xs text-slate-400 font-semibold uppercase">
                    Selected Customer
                  </span>
                  <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {selectedCustomer.fullName}
                  </div>
                  <div className="text-xs text-slate-500">
                    Phone: {selectedCustomer.primaryPhone} | Code: {selectedCustomer.customerCode}
                  </div>
                </div>
                <Button
                  variant="primary"
                  onClick={() => setCurrentStep(2)}
                  className="flex items-center gap-1.5"
                >
                  Next: Select Vehicle <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* STEP 2: VEHICLE SELECTION */}
      {currentStep === 2 && (
        <Card>
          <div className="p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Step 2: Select Vehicle In Stock
              </h2>
              <p className="text-sm text-slate-500">
                Only physical vehicles in the Sultanpur yard with status <strong>IN STOCK</strong>{' '}
                are eligible for sale.
              </p>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  type="text"
                  placeholder="Filter by chassis number, vehicle code, colour..."
                  value={vehicleSearch}
                  onChange={(e) => {
                    setVehicleSearch(e.target.value);
                    loadAvailableVehicles(e.target.value);
                  }}
                  className="pl-9"
                />
              </div>
            </div>

            {isSearchingVehicles ? (
              <div className="p-8 flex justify-center">
                <LoadingSpinner size="md" />
              </div>
            ) : vehicleResults.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                No vehicles currently IN STOCK match your filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-80 overflow-y-auto">
                {vehicleResults.map((veh) => (
                  <div
                    key={veh.id}
                    onClick={() => {
                      setSelectedVehicle(veh);
                      setVehiclePrice(
                        Math.round((veh.landedCost || veh.purchasePrice || 150000) * 1.15),
                      );
                    }}
                    className={`p-3.5 border rounded-lg cursor-pointer transition-all ${
                      selectedVehicle?.id === veh.id
                        ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/30 ring-2 ring-sky-500/20'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {veh.vehicleModel?.brand} {veh.vehicleModel?.modelName}
                      </div>
                      <Badge variant="success">{veh.vehicleModel?.vehicleType}</Badge>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 font-mono">
                      Chassis: {veh.chassisNumber}
                    </div>
                    <div className="text-xs text-slate-500">
                      Colour: {veh.colour} • Fuel: {veh.vehicleModel?.fuelType}
                    </div>
                    {veh.motorNumber && (
                      <div className="text-xs text-slate-400 font-mono">
                        Motor: {veh.motorNumber}
                      </div>
                    )}
                    {veh.engineNumber && (
                      <div className="text-xs text-slate-400 font-mono">
                        Engine: {veh.engineNumber}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {selectedVehicle && (
              <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-lg border border-slate-200 dark:border-slate-700 flex justify-between items-center">
                <div>
                  <span className="text-xs text-slate-400 font-semibold uppercase">
                    Selected Vehicle
                  </span>
                  <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {selectedVehicle.vehicleModel?.brand} {selectedVehicle.vehicleModel?.modelName}
                  </div>
                  <div className="text-xs text-slate-500 font-mono">
                    Chassis: {selectedVehicle.chassisNumber}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => setCurrentStep(1)}>
                    Back
                  </Button>
                  <Button
                    variant="primary"
                    onClick={() => setCurrentStep(3)}
                    className="flex items-center gap-1.5"
                  >
                    Next: GST Pricing <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* STEP 3: GST PRICING ENGINE */}
      {currentStep === 3 && (
        <Card>
          <div className="p-6 space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Step 3: Pricing & GST Tax Computation
              </h2>
              <p className="text-sm text-slate-500">
                Configure base selling price, discount, dealer accessories/charges, and applicable
                GST rules.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Vehicle Base Price (₹) *
                </label>
                <Input
                  type="number"
                  min={1}
                  value={vehiclePrice}
                  onChange={(e) => setVehiclePrice(Number(e.target.value))}
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Discount Amount (₹)
                </label>
                <Input
                  type="number"
                  min={0}
                  max={vehiclePrice}
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Number(e.target.value))}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Additional Dealer Charges (₹)
                </label>
                <Input
                  type="number"
                  min={0}
                  value={additionalCharges}
                  onChange={(e) => setAdditionalCharges(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Applicable GST Rule
                </label>
                <select
                  value={selectedTaxRuleId}
                  onChange={(e) => setSelectedTaxRuleId(e.target.value)}
                  className="w-full text-sm border rounded-md px-3 py-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="">Default (5% EV / 28% ICE)</option>
                  {taxRules.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.ruleName} ({r.taxRate}% GST - HSN {r.hsnCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Pricing Mode
                </label>
                <select
                  value={pricingMode}
                  onChange={(e) => setPricingMode(e.target.value as PricingMode)}
                  className="w-full text-sm border rounded-md px-3 py-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="TAX_EXCLUSIVE">Tax Exclusive (Base + GST)</option>
                  <option value="TAX_INCLUSIVE">Tax Inclusive (Sticker includes GST)</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Place of Supply
                </label>
                <div className="flex items-center gap-3 pt-2">
                  <label className="flex items-center gap-1.5 text-sm">
                    <input
                      type="radio"
                      name="supply"
                      checked={!isInterState}
                      onChange={() => setIsInterState(false)}
                    />
                    Intra-State UP (CGST + SGST)
                  </label>
                  <label className="flex items-center gap-1.5 text-sm">
                    <input
                      type="radio"
                      name="supply"
                      checked={isInterState}
                      onChange={() => setIsInterState(true)}
                    />
                    Inter-State (IGST)
                  </label>
                </div>
              </div>
            </div>

            {/* Live Calculation Breakdown Box */}
            {taxPreview && (
              <div className="bg-slate-50 dark:bg-slate-800/80 p-5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex justify-between items-center border-b pb-2 dark:border-slate-700">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Live Tax Computation Breakdown
                  </span>
                  {isCalculatingTax && <LoadingSpinner size="sm" />}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                  <div>
                    <span className="text-xs text-slate-500">Taxable Base</span>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      ₹{taxPreview.taxableAmount.toLocaleString('en-IN')}
                    </div>
                  </div>

                  {!isInterState ? (
                    <>
                      <div>
                        <span className="text-xs text-slate-500">
                          CGST ({taxPreview.cgstRate}%)
                        </span>
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          ₹{taxPreview.cgstAmount.toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div>
                        <span className="text-xs text-slate-500">
                          SGST ({taxPreview.sgstRate}%)
                        </span>
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          ₹{taxPreview.sgstAmount.toLocaleString('en-IN')}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div>
                      <span className="text-xs text-slate-500">IGST ({taxPreview.igstRate}%)</span>
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        ₹{taxPreview.igstAmount.toLocaleString('en-IN')}
                      </div>
                    </div>
                  )}

                  <div>
                    <span className="text-xs text-slate-500">Grand Total (Rounded)</span>
                    <div className="text-base font-bold text-sky-600 dark:text-sky-400">
                      ₹{taxPreview.grandTotal.toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-between pt-2">
              <Button variant="secondary" onClick={() => setCurrentStep(2)}>
                Back
              </Button>
              <Button
                variant="primary"
                onClick={() => setCurrentStep(4)}
                className="flex items-center gap-1.5"
              >
                Next: Payment Plan <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* STEP 4: PAYMENT PLAN & INSTALLMENT DETAILS */}
      {currentStep === 4 && (
        <Card>
          <div className="p-6 space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Step 4: Payment Terms & Settlement
              </h2>
              <p className="text-sm text-slate-500">
                Select between full payment sale or down-payment installment plan (handed off to
                Module 05).
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div
                onClick={() => {
                  setSaleType('FULL_PAYMENT');
                  setPaymentPlan('FULL_PAYMENT');
                  setAmountPaidAtSale(taxPreview?.grandTotal || 0);
                  setDownPaymentAmount(0);
                }}
                className={`p-4 border rounded-xl cursor-pointer text-center transition-all ${
                  saleType === 'FULL_PAYMENT'
                    ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/30 ring-2 ring-sky-500/20'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Full Payment Sale
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Single settlement by cash, UPI, or bank transfer
                </div>
              </div>

              <div
                onClick={() => {
                  setSaleType('INSTALLMENT');
                  setPaymentPlan('DOWN_PAYMENT_INSTALLMENT');
                  const dp = Math.round((taxPreview?.grandTotal || 0) * 0.3);
                  setDownPaymentAmount(dp);
                  setAmountPaidAtSale(dp);
                  const financed = Math.max(0, (taxPreview?.grandTotal || 0) - dp);
                  if (installmentCount > 0 && financed > 0) {
                    setInstallmentAmount(Math.round(financed / installmentCount));
                  }
                }}
                className={`p-4 border rounded-xl cursor-pointer text-center transition-all ${
                  saleType === 'INSTALLMENT'
                    ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/30 ring-2 ring-sky-500/20'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Down Payment + Installments
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Part payment advance with financing agreement
                </div>
              </div>
            </div>

            {saleType === 'INSTALLMENT' && (
              <div className="p-4 bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg space-y-4">
                <div className="font-semibold text-amber-900 dark:text-amber-200 text-sm">
                  Proposed Installment Terms (Module 05 Handoff)
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Down Payment (₹)
                    </label>
                    <Input
                      type="number"
                      min={0}
                      max={taxPreview?.grandTotal}
                      value={downPaymentAmount}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setDownPaymentAmount(val);
                        setAmountPaidAtSale(val);
                        const financed = Math.max(0, (taxPreview?.grandTotal || 0) - val);
                        if (installmentCount > 0) {
                          setInstallmentAmount(Math.round(financed / installmentCount));
                        }
                      }}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Tenure (Installments)
                    </label>
                    <Input
                      type="number"
                      min={1}
                      max={60}
                      value={installmentCount}
                      onChange={(e) => {
                        const count = Number(e.target.value);
                        setInstallmentCount(count);
                        const financed = Math.max(
                          0,
                          (taxPreview?.grandTotal || 0) - downPaymentAmount,
                        );
                        if (count > 0) {
                          setInstallmentAmount(Math.round(financed / count));
                        }
                      }}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Frequency
                    </label>
                    <select
                      value={installmentFrequency}
                      onChange={(e) =>
                        setInstallmentFrequency(e.target.value as 'MONTHLY' | 'WEEKLY')
                      }
                      className="w-full text-sm border rounded-md px-3 py-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      <option value="MONTHLY">Monthly EMI</option>
                      <option value="WEEKLY">Weekly Installment</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Agreed Installment Terms Note
                  </label>
                  <Input
                    type="text"
                    placeholder="e.g. 12 monthly installments due on 10th of every month"
                    value={installmentNotes}
                    onChange={(e) => setInstallmentNotes(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Amount Received at Sale (₹) *
                </label>
                <Input
                  type="number"
                  min={0}
                  max={taxPreview?.grandTotal}
                  value={amountPaidAtSale}
                  onChange={(e) => setAmountPaidAtSale(Number(e.target.value))}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Payment Mode
                </label>
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                  className="w-full text-sm border rounded-md px-3 py-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="CASH">CASH</option>
                  <option value="UPI">UPI (Google Pay / PhonePe / Paytm)</option>
                  <option value="BANK_TRANSFER">BANK TRANSFER (NEFT / RTGS)</option>
                  <option value="CHEQUE">CHEQUE</option>
                  <option value="NOT_RECORDED">NOT RECORDED YET</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
                  Reference / Transaction No.
                </label>
                <Input
                  type="text"
                  placeholder="e.g. UTR / UPI Ref / Cheque No"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
                General Sale Notes
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Optional notes or instructions for sales delivery"
                className="w-full px-3 py-2 border rounded-md text-sm border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-between pt-2">
              <Button variant="secondary" onClick={() => setCurrentStep(3)}>
                Back
              </Button>
              <Button
                variant="primary"
                onClick={() => setCurrentStep(5)}
                className="flex items-center gap-1.5"
              >
                Next: Review Sale <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* STEP 5: REVIEW & SAVE */}
      {currentStep === 5 && (
        <Card>
          <div className="p-6 space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Step 5: Review & Save Sale Draft
              </h2>
              <p className="text-sm text-slate-500">
                Review the particulars before recording the sale. Once saved as draft, you can
                reserve the vehicle or confirm and generate the tax invoice.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-lg space-y-1 text-sm border border-slate-200 dark:border-slate-700">
                <span className="text-xs text-slate-400 font-bold uppercase">
                  Customer Particulars
                </span>
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  {selectedCustomer?.fullName}
                </div>
                <div className="text-xs text-slate-500">
                  Phone: {selectedCustomer?.primaryPhone}
                </div>
                <div className="text-xs text-slate-500">
                  Address: {selectedCustomer?.address.houseOrVillage},{' '}
                  {selectedCustomer?.address.city}, {selectedCustomer?.address.state}
                </div>
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-lg space-y-1 text-sm border border-slate-200 dark:border-slate-700">
                <span className="text-xs text-slate-400 font-bold uppercase">
                  Vehicle Particulars
                </span>
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  {selectedVehicle?.vehicleModel?.brand} {selectedVehicle?.vehicleModel?.modelName}
                </div>
                <div className="text-xs text-slate-500 font-mono">
                  Chassis: {selectedVehicle?.chassisNumber}
                </div>
                <div className="text-xs text-slate-500">
                  Colour: {selectedVehicle?.colour} • {selectedVehicle?.vehicleModel?.vehicleType}
                </div>
              </div>
            </div>

            <div className="p-4 bg-sky-50/50 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-800 rounded-lg text-sm space-y-2">
              <span className="text-xs text-sky-800 dark:text-sky-300 font-bold uppercase">
                Financial Summary
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <span className="text-xs text-slate-500">Taxable Value</span>
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    ₹{taxPreview?.taxableAmount.toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Total GST ({taxPreview?.taxRate}%)</span>
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    ₹{taxPreview?.totalTax.toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Grand Total</span>
                  <div className="text-base font-bold text-sky-600 dark:text-sky-400">
                    ₹{taxPreview?.grandTotal.toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Paid / Balance</span>
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    ₹{amountPaidAtSale.toLocaleString('en-IN')} / ₹
                    {Math.max(0, (taxPreview?.grandTotal || 0) - amountPaidAtSale).toLocaleString(
                      'en-IN',
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-between pt-3">
              <Button variant="secondary" onClick={() => setCurrentStep(4)}>
                Back
              </Button>
              <Button variant="primary" onClick={handleCreateSale} disabled={isSubmitting}>
                {isSubmitting ? 'Saving Sale...' : 'Save Sale as Draft'}
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
};
