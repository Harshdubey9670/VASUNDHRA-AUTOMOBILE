import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { Alert } from '../../components/ui/Alert';
import { createCustomerApi } from '../../services/api';
import type { CustomerSummary } from '@autodesk/shared-types';
import type { CustomerCreateInput } from '@autodesk/validation';
import { UserCheck, Building2, User } from 'lucide-react';

interface AddCustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (customer: CustomerSummary) => void;
}

export const AddCustomerModal: React.FC<AddCustomerModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [customerType, setCustomerType] = useState<'INDIVIDUAL' | 'BUSINESS'>('INDIVIDUAL');
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [fatherOrGuardianName, setFatherOrGuardianName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [occupation, setOccupation] = useState('');
  const [primaryPhone, setPrimaryPhone] = useState('');
  const [alternatePhone, setAlternatePhone] = useState('');
  const [email, setEmail] = useState('');

  const [houseOrVillage, setHouseOrVillage] = useState('');
  const [locality, setLocality] = useState('');
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('Sultanpur');
  const [district, setDistrict] = useState('Sultanpur');
  const [state, setState] = useState('Uttar Pradesh');
  const [pincode, setPincode] = useState('228001');

  const [aadhaarLastFour, setAadhaarLastFour] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [consentGiven, setConsentGiven] = useState(true);
  const [allowDuplicatePhone, setAllowDuplicatePhone] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDuplicatePhoneError, setIsDuplicatePhoneError] = useState(false);

  const resetForm = () => {
    setCustomerType('INDIVIDUAL');
    setFullName('');
    setBusinessName('');
    setFatherOrGuardianName('');
    setDateOfBirth('');
    setOccupation('');
    setPrimaryPhone('');
    setAlternatePhone('');
    setEmail('');
    setHouseOrVillage('');
    setLocality('');
    setStreet('');
    setCity('Sultanpur');
    setDistrict('Sultanpur');
    setState('Uttar Pradesh');
    setPincode('228001');
    setAadhaarLastFour('');
    setPanNumber('');
    setNotes('');
    setConsentGiven(true);
    setAllowDuplicatePhone(false);
    setError(null);
    setIsDuplicatePhoneError(false);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsDuplicatePhoneError(false);

    if (!fullName.trim()) {
      setError('Full name is required.');
      return;
    }

    if (!primaryPhone.trim() || !/^[6-9]\d{9}$/.test(primaryPhone.trim())) {
      setError('Primary phone must be a valid 10-digit Indian mobile number starting with 6-9.');
      return;
    }

    if (customerType === 'BUSINESS' && !businessName.trim()) {
      setError('Business name is required when customer type is BUSINESS.');
      return;
    }

    if (!pincode.trim() || !/^\d{6}$/.test(pincode.trim())) {
      setError('Pincode must be exactly 6 digits.');
      return;
    }

    if (aadhaarLastFour.trim() && !/^\d{4}$/.test(aadhaarLastFour.trim())) {
      setError('Aadhaar must be the last 4 digits only (e.g. 1234).');
      return;
    }

    setLoading(true);

    try {
      const payload: CustomerCreateInput = {
        fullName: fullName.trim(),
        customerType,
        businessName: customerType === 'BUSINESS' ? businessName.trim() : undefined,
        fatherOrGuardianName: fatherOrGuardianName.trim() || undefined,
        dateOfBirth: dateOfBirth || undefined,
        occupation: occupation.trim() || undefined,
        primaryPhone: primaryPhone.trim(),
        phone: primaryPhone.trim(),
        alternatePhone: alternatePhone.trim() || undefined,
        email: email.trim().toLowerCase() || undefined,
        address: {
          houseOrVillage: houseOrVillage.trim() || undefined,
          locality: locality.trim() || undefined,
          street: street.trim() || undefined,
          city,
          district,
          state,
          pincode: pincode.trim(),
          addressType: customerType === 'BUSINESS' ? 'BUSINESS' : 'PRESENT',
        },
        aadhaarLastFour: aadhaarLastFour.trim() || undefined,
        panNumber: panNumber.trim().toUpperCase() || undefined,
        notes: notes.trim() || undefined,
        consentGiven,
        consentPurpose: 'Vehicle purchase & KYC verification at Sultanpur dealership',
        allowDuplicatePhone,
      };

      const result = await createCustomerApi(payload);
      resetForm();
      onSuccess(result);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Failed to register customer.';
      setError(errMsg);
      if (errMsg.includes('already exists') || errMsg.includes('allowDuplicatePhone')) {
        setIsDuplicatePhoneError(true);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Register New Customer"
      description="Enter customer profile details, address, and optional KYC identity information."
      maxWidth="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <Alert
            variant={isDuplicatePhoneError ? 'warning' : 'error'}
            title={
              isDuplicatePhoneError ? 'Existing Customer Phone Detected' : 'Registration Error'
            }
          >
            <div>{error}</div>
            {isDuplicatePhoneError && (
              <div className="mt-2 pt-2 border-t border-amber-300 dark:border-amber-800 flex items-center gap-2">
                <input
                  type="checkbox"
                  id="confirmDuplicatePhone"
                  checked={allowDuplicatePhone}
                  onChange={(e) => setAllowDuplicatePhone(e.target.checked)}
                  className="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                />
                <label
                  htmlFor="confirmDuplicatePhone"
                  className="text-xs font-semibold text-amber-900 dark:text-amber-200 cursor-pointer"
                >
                  I confirm this is a separate customer profile sharing the same contact number.
                </label>
              </div>
            )}
          </Alert>
        )}

        {/* Customer Type Selector */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            Customer Category
          </label>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setCustomerType('INDIVIDUAL')}
              className={`flex items-center justify-center gap-2.5 p-3 rounded-lg border text-sm font-medium transition-all ${
                customerType === 'INDIVIDUAL'
                  ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:border-brand-500 dark:text-brand-300 ring-2 ring-brand-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-750'
              }`}
            >
              <User className="w-4 h-4" />
              <span>Individual / Driver</span>
            </button>
            <button
              type="button"
              onClick={() => setCustomerType('BUSINESS')}
              className={`flex items-center justify-center gap-2.5 p-3 rounded-lg border text-sm font-medium transition-all ${
                customerType === 'BUSINESS'
                  ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:border-brand-500 dark:text-brand-300 ring-2 ring-brand-500/20'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-750'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>Business / Fleet Operator</span>
            </button>
          </div>
        </div>

        {/* Basic Information */}
        <div className="space-y-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 pb-1">
            Personal & Identity Details
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label="Full Name *"
              placeholder="e.g. Ramesh Chandra Verma"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
            {customerType === 'BUSINESS' ? (
              <Input
                label="Enterprise / Business Name *"
                placeholder="e.g. Awadh Rickshaw Services"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                required
              />
            ) : (
              <Input
                label="Father's / Guardian's Name"
                placeholder="e.g. Ram Dulare Verma"
                value={fatherOrGuardianName}
                onChange={(e) => setFatherOrGuardianName(e.target.value)}
              />
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              type="date"
              label="Date of Birth"
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
            />
            <Input
              label="Occupation / Trade"
              placeholder="e.g. Commercial Driver, Farmer, Trader"
              value={occupation}
              onChange={(e) => setOccupation(e.target.value)}
            />
          </div>
        </div>

        {/* Contact Information */}
        <div className="space-y-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 pb-1">
            Contact Coordinates
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Input
              type="tel"
              label="Primary Mobile Number *"
              placeholder="10 digits (e.g. 9876543210)"
              value={primaryPhone}
              onChange={(e) => setPrimaryPhone(e.target.value)}
              required
              helperText="Indian mobile starting with 6, 7, 8, or 9"
            />
            <Input
              type="tel"
              label="Alternate Contact No."
              placeholder="Optional alternate mobile"
              value={alternatePhone}
              onChange={(e) => setAlternatePhone(e.target.value)}
            />
            <Input
              type="email"
              label="Email Address"
              placeholder="customer@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>

        {/* Address */}
        <div className="space-y-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 pb-1">
            Residential / Operating Address
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label="Village / House / Mohalla"
              placeholder="e.g. Village Hasanpur or House 42"
              value={houseOrVillage}
              onChange={(e) => setHouseOrVillage(e.target.value)}
            />
            <Input
              label="Locality / Street / Landmark"
              placeholder="e.g. Near Bus Stand, Station Road"
              value={locality}
              onChange={(e) => setLocality(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <Input label="City / Town" value={city} onChange={(e) => setCity(e.target.value)} />
            <Input
              label="District"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
            />
            <Input label="State" value={state} onChange={(e) => setState(e.target.value)} />
            <Input
              label="PIN Code *"
              placeholder="6 digits (e.g. 228001)"
              value={pincode}
              onChange={(e) => setPincode(e.target.value)}
              required
            />
          </div>
        </div>

        {/* Optional KYC Numbers (Privacy Safe) */}
        <div className="space-y-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 pb-1 flex items-center justify-between">
            <span>Identity & KYC Proofs (Optional)</span>
            <span className="text-[10px] text-brand-600 dark:text-brand-400 font-normal">
              Privacy-Conscious / Masked Storage
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label="Aadhaar Last 4 Digits"
              placeholder="Last 4 digits only (e.g. 4321)"
              maxLength={4}
              value={aadhaarLastFour}
              onChange={(e) => setAadhaarLastFour(e.target.value)}
              helperText="Never enter full 12 digits. Only last 4 are stored."
            />
            <Input
              label="PAN Card Number"
              placeholder="e.g. ABCDE1234F"
              maxLength={10}
              value={panNumber}
              onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
              helperText="Stored masked (e.g. ABCDE****F) for privacy."
            />
          </div>

          <div>
            <label
              htmlFor="customer-notes-add"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Notes / Relevant Information
            </label>
            <textarea
              id="customer-notes-add"
              rows={2}
              maxLength={1000}
              placeholder="Reference person, route/stand details, or delivery notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-850 rounded-lg border border-slate-200 dark:border-slate-800 flex items-start gap-2.5">
            <input
              type="checkbox"
              id="consentCheckbox"
              checked={consentGiven}
              onChange={(e) => setConsentGiven(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            <label
              htmlFor="consentCheckbox"
              className="text-xs text-slate-600 dark:text-slate-400 cursor-pointer"
            >
              Customer has explicitly consented to identity record retention and document
              verification for vehicle sales and registration at AutoDesk Sultanpur.
            </label>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <Button variant="secondary" type="button" onClick={handleClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" isLoading={loading}>
            <UserCheck className="w-4 h-4 mr-1.5" />
            Complete Registration
          </Button>
        </div>
      </form>
    </Modal>
  );
};
