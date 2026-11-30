import { TaxRule, type ITaxRule } from '../../models/taxRule.model.js';
import type {
  TaxCalculationResult,
  VehicleType,
  FuelType,
  PricingMode,
} from '@autodesk/shared-types';
import { BadRequestError } from '../../utils/apiError.js';

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export class TaxService {
  public static getDefaultDealershipSnapshot() {
    return {
      legalName: process.env.DEALERSHIP_LEGAL_NAME || 'Vasundhra Auto Enterprises',
      tradeName: process.env.DEALERSHIP_TRADE_NAME || 'AutoDesk Sultanpur Dealership',
      address:
        process.env.DEALERSHIP_ADDRESS ||
        'Civil Lines, Near Old Bus Stand, Sultanpur, Uttar Pradesh - 228001',
      city: 'Sultanpur',
      state: 'Uttar Pradesh',
      stateCode: '09',
      pincode: '228001',
      phone: process.env.DEALERSHIP_PHONE || '05362-224455',
      email: process.env.DEALERSHIP_EMAIL || 'sales@autodesk-sultanpur.in',
      gstin: process.env.DEALERSHIP_GSTIN || '09AAECV1234F1Z5',
    };
  }

  public static async findApplicableTaxRule(
    taxRuleId?: string,
    vehicleType?: VehicleType,
    fuelType?: FuelType,
  ): Promise<ITaxRule | null> {
    if (taxRuleId) {
      const rule = await TaxRule.findById(taxRuleId);
      if (rule && rule.status === 'ACTIVE') {
        return rule;
      }
    }

    if (vehicleType) {
      // Find specific match first
      const query: Record<string, unknown> = {
        status: 'ACTIVE',
        vehicleType: { $in: [vehicleType, 'ALL'] },
      };
      if (fuelType) {
        query.fuelType = { $in: [fuelType, 'ALL'] };
      }

      const matchingRules = await TaxRule.find(query).sort({ vehicleType: 1, fuelType: 1 });
      if (matchingRules.length > 0) {
        return matchingRules[0] || null;
      }
    }

    return null;
  }

  public static calculateTaxes(params: {
    basePrice: number;
    discountAmount?: number;
    additionalCharges?: number;
    taxRate: number;
    cgstRate?: number;
    sgstRate?: number;
    igstRate?: number;
    hsnCode?: string;
    isInterState?: boolean;
    pricingMode?: PricingMode;
  }): TaxCalculationResult {
    const {
      basePrice,
      discountAmount = 0,
      additionalCharges = 0,
      taxRate,
      hsnCode = '8703',
      isInterState = false,
      pricingMode = 'TAX_EXCLUSIVE',
    } = params;

    if (basePrice < 0) {
      throw new BadRequestError('Base price cannot be negative');
    }
    if (discountAmount < 0) {
      throw new BadRequestError('Discount cannot be negative');
    }
    if (discountAmount > basePrice) {
      throw new BadRequestError('Discount amount cannot exceed base price');
    }
    if (additionalCharges < 0) {
      throw new BadRequestError('Additional charges cannot be negative');
    }
    if (taxRate < 0 || taxRate > 100) {
      throw new BadRequestError('Tax rate must be between 0 and 100');
    }

    let cgstRate = 0;
    let sgstRate = 0;
    let igstRate = 0;

    if (isInterState) {
      // Inter-state supply uses IGST
      igstRate = params.igstRate !== undefined ? params.igstRate : taxRate;
      cgstRate = 0;
      sgstRate = 0;
    } else {
      // Intra-state supply in Uttar Pradesh uses CGST + SGST (split equally)
      cgstRate = params.cgstRate !== undefined ? params.cgstRate : round2(taxRate / 2);
      sgstRate = params.sgstRate !== undefined ? params.sgstRate : round2(taxRate / 2);
      igstRate = 0;
    }

    let taxableAmount = 0;
    let netTaxableVehicle = 0;
    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;
    let totalTax = 0;
    let rawTotal = 0;

    if (pricingMode === 'TAX_INCLUSIVE') {
      const gross = round2(Math.max(0, basePrice - discountAmount) + additionalCharges);
      taxableAmount = round2(gross / (1 + taxRate / 100));
      netTaxableVehicle = round2(
        taxableAmount - (additionalCharges > 0 ? additionalCharges / (1 + taxRate / 100) : 0),
      );

      if (isInterState) {
        igstAmount = round2(taxableAmount * (igstRate / 100));
      } else {
        cgstAmount = round2(taxableAmount * (cgstRate / 100));
        sgstAmount = round2(taxableAmount * (sgstRate / 100));
      }
      totalTax = round2(cgstAmount + sgstAmount + igstAmount);
      rawTotal = round2(taxableAmount + totalTax);
    } else {
      // TAX_EXCLUSIVE
      netTaxableVehicle = round2(Math.max(0, basePrice - discountAmount));
      taxableAmount = round2(netTaxableVehicle + additionalCharges);

      if (isInterState) {
        igstAmount = round2(taxableAmount * (igstRate / 100));
      } else {
        cgstAmount = round2(taxableAmount * (cgstRate / 100));
        sgstAmount = round2(taxableAmount * (sgstRate / 100));
      }
      totalTax = round2(cgstAmount + sgstAmount + igstAmount);
      rawTotal = round2(taxableAmount + totalTax);
    }

    const grandTotal = Math.round(rawTotal);
    const roundOff = round2(grandTotal - rawTotal);

    return {
      basePrice: round2(basePrice),
      discountAmount: round2(discountAmount),
      netTaxableVehicle,
      additionalCharges: round2(additionalCharges),
      taxableAmount,
      hsnCode,
      taxRate,
      isInterState,
      cgstRate,
      cgstAmount,
      sgstRate,
      sgstAmount,
      igstRate,
      igstAmount,
      totalTax,
      rawTotal,
      roundOff,
      grandTotal,
    };
  }
}
