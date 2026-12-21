import React, { useState, useEffect } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { Alert } from '../../components/ui/Alert';
import { updateCustomerApi } from '../../services/api';
import type { CustomerDetail, CustomerSummary } from '@autodesk/shared-types';
import type { CustomerUpdateInput } from '@autodesk/validation';
import { Save } from 'lucide-react';

interface EditCustomerModalProps {
  isOpen: boolean;
  customer: CustomerDetail | CustomerSummary | null;
  onClose: () => void;
  onSuccess: (updated: CustomerSummary) => void;
}

export const EditCustomerModal: React.FC<EditCustomerModalProps> = ({
  isOpen,
  customer,
  onClose,
  onSuccess,
}) => {
  const [fullName, setFullName] = useState('');
  const [customerType, setCustomerType] = useState<'INDIVIDUAL' | 'BUSINESS'>('INDIVIDUAL');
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
  const [allowDuplicatePhone, setAllowDuplicatePhone] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDuplicatePhoneError, setIsDuplicatePhoneError] = useState(false);

  useEffect(() => {
    if (customer) {
      const detail = customer as Partial<CustomerDetail>;
      setFullName(customer.fullName || '');
      setCustomerType(customer.customerType || 'INDIVIDUAL');
      setBusinessName(customer.businessName || '');
      setFatherOrGuardianName(detail.fatherOrGuardianName || '');
      setDateOfBirth(detail.dateOfBirth || '');
      setOccupation(detail.occupation || '');
      setPrimaryPhone(customer.primaryPhone || customer.phone || '');
      setAlternatePhone(customer.alternatePhone || '');
      setEmail(customer.email || '');

      setHouseOrVillage(customer.address?.houseOrVillage || '');
      setLocality(customer.address?.locality || '');
      setStreet(customer.address?.street || '');
      setCity(customer.address?.city || 'Sultanpur');
      setDistrict(customer.address?.district || 'Sultanpur');
      setState(customer.address?.state || 'Uttar Pradesh');
      setPincode(customer.address?.pincode || '228001');

      setAadhaarLastFour(detail.aadhaarLastFour || '');
      setPanNumber('');
      setNotes(detail.notes || '');
      setAllowDuplicatePhone(false);
      setIsDuplicatePhoneError(false);
      setError(null);
    }
  }, [customer]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer) return;

    setError(null);

    if (!fullName.trim()) {
      setError('Full name is required.');
      return;
    }

    if (!primaryPhone.trim() || !/^[6-9]\d{9}$/.test(primaryPhone.trim())) {
      setError('Primary phone must be a valid 10-digit Indian mobile number.');
      return;
    }

    if (!pincode.trim() || !/^\d{6}$/.test(pincode.trim())) {
      setError('Pincode must be 6 digits.');
      return;
    }

    setLoading(true);

    try {
      const payload: CustomerUpdateInput = {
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
          city: city.trim() || undefined,
          district: district.trim() || undefined,
          state: state.trim() || undefined,
          pincode: pincode.trim(),
        },
        aadhaarLastFour: aadhaarLastFour.trim() || undefined,
        panNumber: panNumber.trim().toUpperCase() || undefined,
        notes: notes.trim() || undefined,
        allowDuplicatePhone,
      };

      const result = await updateCustomerApi(customer.id, payload);
      onSuccess(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update customer details.';
      setError(msg);
      if (msg.includes('already exists') || msg.includes('allowDuplicatePhone')) {
        setIsDuplicatePhoneError(true);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Edit Customer Profile"
      description={`Update profile details for ${customer?.customerCode || 'Customer'}`}
      maxWidth="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <Alert variant="error" title="Update Error">
            <div>{error}</div>
            {isDuplicatePhoneError && (
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="checkbox"
                  id="editAllowDuplicateCheckbox"
                  checked={allowDuplicatePhone}
                  onChange={(e) => setAllowDuplicatePhone(e.target.checked)}
                  className="rounded border-rose-300 text-brand-600 focus:ring-brand-500"
                />
                <label
                  htmlFor="editAllowDuplicateCheckbox"
                  className="text-xs font-medium cursor-pointer"
                >
                  Confirm shared family/business phone number &amp; retry update
                </label>
              </div>
            )}
          </Alert>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input
            label="Full Name *"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
          {customerType === 'BUSINESS' ? (
            <Input
              label="Business Name *"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              required
            />
          ) : (
            <Input
              label="Father's / Guardian's Name"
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
            value={occupation}
            onChange={(e) => setOccupation(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Input
            type="tel"
            label="Primary Phone *"
            value={primaryPhone}
            onChange={(e) => setPrimaryPhone(e.target.value)}
            required
          />
          <Input
            type="tel"
            label="Alternate Phone"
            value={alternatePhone}
            onChange={(e) => setAlternatePhone(e.target.value)}
          />
          <Input
            type="email"
            label="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input
            label="House / Village"
            value={houseOrVillage}
            onChange={(e) => setHouseOrVillage(e.target.value)}
          />
          <Input
            label="Locality / Street"
            value={locality}
            onChange={(e) => setLocality(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          <Input label="City / Town" value={city} onChange={(e) => setCity(e.target.value)} />
          <Input label="District" value={district} onChange={(e) => setDistrict(e.target.value)} />
          <Input label="State" value={state} onChange={(e) => setState(e.target.value)} />
          <Input
            label="PIN Code *"
            value={pincode}
            onChange={(e) => setPincode(e.target.value)}
            required
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input
            label="Aadhaar Last 4"
            maxLength={4}
            value={aadhaarLastFour}
            onChange={(e) => setAadhaarLastFour(e.target.value)}
          />
          <Input
            label="PAN Number"
            placeholder="Update PAN if needed"
            maxLength={10}
            value={panNumber}
            onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
          />
        </div>

        <div>
          <label
            htmlFor="customer-notes-edit"
            className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Notes / Relevant Information
          </label>
          <textarea
            id="customer-notes-edit"
            rows={2}
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500 text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <Button variant="secondary" type="button" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" isLoading={loading}>
            <Save className="w-4 h-4 mr-1.5" />
            Save Changes
          </Button>
        </div>
      </form>
    </Modal>
  );
};
