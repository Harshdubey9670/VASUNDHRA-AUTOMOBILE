import React, { useState, useEffect } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { listTaxRulesApi, createTaxRuleApi, updateTaxRuleApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import type { TaxRuleSummary, VehicleType, FuelType, PricingMode } from '@autodesk/shared-types';
import { Plus, Percent, ShieldAlert, ArrowLeft } from 'lucide-react';

interface TaxRuleManagementPageProps {
  onBack?: () => void;
}

export const TaxRuleManagementPage: React.FC<TaxRuleManagementPageProps> = ({ onBack }) => {
  const { user } = useAuth();
  const [rules, setRules] = useState<TaxRuleSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType | 'ALL'>('ALL');
  const [fuelType, setFuelType] = useState<FuelType | 'ALL'>('ALL');
  const [hsnCode, setHsnCode] = useState('8703');
  const [taxRate, setTaxRate] = useState<number>(5);
  const [pricingMode, setPricingMode] = useState<PricingMode>('TAX_EXCLUSIVE');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const isAdmin = user?.role === 'ADMIN';

  const fetchRules = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await listTaxRulesApi();
      setRules(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load tax rules');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRules();
  }, []);

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setModalError(null);

    try {
      await createTaxRuleApi({
        ruleName: ruleName.trim(),
        vehicleType,
        fuelType,
        hsnCode: hsnCode.trim(),
        taxRate: Number(taxRate),
        pricingMode,
        isInterStateDefault: false,
        description: description.trim() || undefined,
        status: 'ACTIVE',
      });
      setIsModalOpen(false);
      resetForm();
      fetchRules();
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Failed to create tax rule');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (rule: TaxRuleSummary) => {
    if (!isAdmin) return;
    try {
      const newStatus = rule.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await updateTaxRuleApi(rule.id, { status: newStatus });
      fetchRules();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to update rule status');
    }
  };

  const resetForm = () => {
    setRuleName('');
    setVehicleType('ALL');
    setFuelType('ALL');
    setHsnCode('8703');
    setTaxRate(5);
    setPricingMode('TAX_EXCLUSIVE');
    setDescription('');
    setModalError(null);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          {onBack && (
            <Button variant="secondary" size="sm" className="p-2" onClick={onBack}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
          )}
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Percent className="w-6 h-6 text-sky-600" />
              GST Tax Rules & HSN Master
            </h1>
            <p className="text-sm text-slate-500">
              Manage GST tax rates, HSN codes, and place-of-supply tax splits for dealership
              vehicles.
            </p>
          </div>
        </div>

        {isAdmin && (
          <Button
            variant="primary"
            onClick={() => {
              resetForm();
              setIsModalOpen(true);
            }}
            className="flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Add Tax Rule
          </Button>
        )}
      </div>

      {!isAdmin && (
        <div className="p-3 bg-amber-50 dark:bg-amber-900/20 text-xs text-amber-800 dark:text-amber-200 rounded-md flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 flex-shrink-0" />
          Only Administrators can add or edit GST rules. You have read-only access.
        </div>
      )}

      {/* Rules List */}
      <Card>
        {isLoading ? (
          <div className="p-12 flex justify-center">
            <LoadingSpinner size="md" />
          </div>
        ) : error ? (
          <div className="p-6 text-center text-red-600 bg-red-50 dark:bg-red-900/10 rounded-md">
            {error}
          </div>
        ) : rules.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            <Percent className="w-12 h-12 mx-auto mb-3 text-slate-300" />
            <p className="font-semibold">No custom tax rules found</p>
            <p className="text-sm">
              Default statutory GST rates apply (5% for EVs, 28% for ICE auto-rickshaws).
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-4 py-3">Rule Name</th>
                  <th className="px-4 py-3">Category / Fuel</th>
                  <th className="px-4 py-3">HSN Code</th>
                  <th className="px-4 py-3 text-right">GST Rate</th>
                  <th className="px-4 py-3 text-right">CGST / SGST</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rules.map((rule) => (
                  <tr key={rule.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      {rule.ruleName}
                      {rule.description && (
                        <div className="text-xs text-slate-400 font-normal">{rule.description}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {rule.vehicleType} • {rule.fuelType}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{rule.hsnCode}</td>
                    <td className="px-4 py-3 text-right font-bold text-sky-600">{rule.taxRate}%</td>
                    <td className="px-4 py-3 text-right text-xs text-slate-500">
                      {rule.cgstRate}% + {rule.sgstRate}% (IGST {rule.igstRate}%)
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge variant={rule.status === 'ACTIVE' ? 'success' : 'neutral'}>
                        {rule.status}
                      </Badge>
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleToggleStatus(rule)}
                        >
                          {rule.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Add Tax Rule Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Configure New GST Tax Rule"
      >
        <form onSubmit={handleCreateRule} className="space-y-4">
          {modalError && (
            <div className="p-3 text-sm text-red-600 bg-red-50 dark:bg-red-900/20 rounded-md">
              {modalError}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
              Rule Name *
            </label>
            <Input
              type="text"
              placeholder="e.g. Electric Rickshaw 5% Statutory GST"
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
                Vehicle Type
              </label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value as VehicleType | 'ALL')}
                className="w-full text-sm border rounded-md px-3 py-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All Categories</option>
                <option value="E_RICKSHAW">E-Rickshaw</option>
                <option value="AUTO_RICKSHAW">Auto-Rickshaw</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
                Fuel / Powertrain
              </label>
              <select
                value={fuelType}
                onChange={(e) => setFuelType(e.target.value as FuelType | 'ALL')}
                className="w-full text-sm border rounded-md px-3 py-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All Powertrains</option>
                <option value="ELECTRIC">Electric</option>
                <option value="CNG">CNG</option>
                <option value="PETROL">Petrol</option>
                <option value="DIESEL">Diesel</option>
                <option value="LPG">LPG</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
                HSN / SAC Code *
              </label>
              <Input
                type="text"
                placeholder="e.g. 870380 or 8703"
                value={hsnCode}
                onChange={(e) => setHsnCode(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
                Total GST Rate (%) *
              </label>
              <Input
                type="number"
                min={0}
                max={100}
                value={taxRate}
                onChange={(e) => setTaxRate(Number(e.target.value))}
                required
              />
              <span className="text-xs text-slate-400">
                Split equally: CGST {taxRate / 2}% + SGST {taxRate / 2}%
              </span>
            </div>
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
              <option value="TAX_EXCLUSIVE">Tax Exclusive (Base Price + GST added)</option>
              <option value="TAX_INCLUSIVE">Tax Inclusive (Gross Price includes GST)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
              Description / Statutory Reference
            </label>
            <Input
              type="text"
              placeholder="e.g. As per Notification No. 12/2017-CT Rate"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-3 pt-3">
            <Button variant="secondary" onClick={() => setIsModalOpen(false)} type="button">
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating...' : 'Save Tax Rule'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
