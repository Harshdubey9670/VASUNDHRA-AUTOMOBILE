import type { Request, Response, NextFunction } from 'express';
import { SalesService } from './sales.service.js';
import { TaxService } from './tax.service.js';
import { InvoicePdfService } from './invoicePdf.service.js';
import { TaxRule } from '../../models/taxRule.model.js';
import { Customer } from '../../models/customer.model.js';
import { VehicleInventory } from '../../models/vehicleInventory.model.js';
import { AuditService } from '../../services/audit.service.js';
import { sendCreated, sendSuccess } from '../../utils/apiResponse.js';
import { NotFoundError } from '../../utils/apiError.js';
import type {
  SaleCreateInput,
  SaleUpdateInput,
  SaleReserveInput,
  SaleConfirmInput,
  SaleCancelInput,
  SaleQueryInput,
  TaxRuleCreateInput,
  TaxRuleUpdateInput,
} from '@autodesk/validation';

export class SalesController {
  public static async customerSearch(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const query = (req.query.query as string) || '';
      const regex = new RegExp(query.trim(), 'i');

      const customers = await Customer.find({
        isArchived: false,
        $or: [{ fullName: regex }, { primaryPhone: regex }, { customerCode: regex }],
      })
        .limit(20)
        .sort({ fullName: 1 });

      sendSuccess(
        res,
        customers.map((c) => c.toSummary()),
        200,
        'Matching customers retrieved',
      );
    } catch (error) {
      next(error);
    }
  }

  public static async availableVehicles(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const query = (req.query.search as string) || '';
      const filter: Record<string, unknown> = { currentStatus: 'IN_STOCK' };

      if (query) {
        const regex = new RegExp(query.trim(), 'i');
        filter.$or = [{ chassisNumber: regex }, { vehicleCode: regex }, { colour: regex }];
      }

      const vehicles = await VehicleInventory.find(filter)
        .populate('vehicleModelId')
        .limit(50)
        .sort({ createdAt: -1 });

      sendSuccess(
        res,
        vehicles.map((v) => v.toSummary()),
        200,
        'Available vehicles in stock retrieved',
      );
    } catch (error) {
      next(error);
    }
  }

  public static async listTaxRules(
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const rules = await TaxRule.find().sort({ createdAt: -1 });
      sendSuccess(
        res,
        rules.map((r) => r.toSummary()),
        200,
        'Tax rules retrieved',
      );
    } catch (error) {
      next(error);
    }
  }

  public static async createTaxRule(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const input = req.body as TaxRuleCreateInput;
      const rule = await TaxRule.create({
        ...input,
        createdBy: req.user!.id,
        updatedBy: req.user!.id,
      });

      await AuditService.record({
        action: 'TAX_RULE_CREATE',
        performedByUserId: req.user!.id,
        targetEntity: 'TaxRule',
        targetEntityId: rule._id.toString(),
        metadata: { ruleName: rule.ruleName, taxRate: rule.taxRate },
      });

      sendCreated(res, rule.toDetail(), 'Tax rule created successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async updateTaxRule(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const id = req.params.id as string;
      const input = req.body as TaxRuleUpdateInput;

      const rule = await TaxRule.findByIdAndUpdate(
        id,
        { ...input, updatedBy: req.user!.id },
        { new: true },
      );
      if (!rule) {
        throw new NotFoundError('Tax rule not found');
      }

      await AuditService.record({
        action: 'TAX_RULE_UPDATE',
        performedByUserId: req.user!.id,
        targetEntity: 'TaxRule',
        targetEntityId: rule._id.toString(),
      });

      sendSuccess(res, rule.toDetail(), 200, 'Tax rule updated successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async calculateTaxPreview(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const {
        basePrice,
        discountAmount,
        additionalCharges,
        taxRuleId,
        vehicleType,
        fuelType,
        taxRate: overrideTaxRate,
        isInterState,
        pricingMode,
      } = req.body;

      const rule = await TaxService.findApplicableTaxRule(taxRuleId, vehicleType, fuelType);
      const taxRate =
        overrideTaxRate !== undefined
          ? overrideTaxRate
          : rule
            ? rule.taxRate
            : vehicleType === 'E_RICKSHAW'
              ? 5
              : 28;
      const hsnCode = rule ? rule.hsnCode : vehicleType === 'E_RICKSHAW' ? '870380' : '8703';

      const result = TaxService.calculateTaxes({
        basePrice: Number(basePrice),
        discountAmount: Number(discountAmount || 0),
        additionalCharges: Number(additionalCharges || 0),
        taxRate: Number(taxRate),
        cgstRate: rule?.cgstRate,
        sgstRate: rule?.sgstRate,
        igstRate: rule?.igstRate,
        hsnCode,
        isInterState: Boolean(isInterState),
        pricingMode: pricingMode || rule?.pricingMode || 'TAX_EXCLUSIVE',
      });

      sendSuccess(res, result, 200, 'Tax calculation preview generated');
    } catch (error) {
      next(error);
    }
  }

  public static async getDashboard(
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const summary = await SalesService.getDashboardSummary();
      sendSuccess(res, summary, 200, 'Sales dashboard metrics retrieved');
    } catch (error) {
      next(error);
    }
  }

  public static async releaseExpiredReservations(
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const result = await SalesService.checkAndReleaseExpiredReservations();
      sendSuccess(
        res,
        result,
        200,
        `Expired reservations checked. Released ${result.releasedCount} vehicles`,
      );
    } catch (error) {
      next(error);
    }
  }

  public static async listSales(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as SaleQueryInput;
      const result = await SalesService.getSales(query);
      sendSuccess(res, result.sales, 200, 'Sales retrieved successfully', {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      });
    } catch (error) {
      next(error);
    }
  }

  public static async createSale(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const input = req.body as SaleCreateInput;
      const sale = await SalesService.createDraftSale(input, req.user!.id, req.user!.role);
      sendCreated(res, sale, 'Draft sale created successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async getSaleById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const sale = await SalesService.getSaleById(id);
      sendSuccess(res, sale, 200, 'Sale details retrieved');
    } catch (error) {
      next(error);
    }
  }

  public static async updateSale(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const input = req.body as SaleUpdateInput;
      const sale = await SalesService.updateDraftSale(id, input, req.user!.id);
      sendSuccess(res, sale, 200, 'Draft sale updated successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async reserveVehicle(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const id = req.params.id as string;
      const input = req.body as SaleReserveInput;
      const sale = await SalesService.reserveVehicleForSale(id, input, req.user!.id);
      sendSuccess(res, sale, 200, 'Vehicle reserved successfully for sale');
    } catch (error) {
      next(error);
    }
  }

  public static async confirmSale(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const input = req.body as SaleConfirmInput;
      const sale = await SalesService.confirmSale(id, input, req.user!.id, req.user!.role);
      sendSuccess(res, sale, 200, 'Sale confirmed and tax invoice issued');
    } catch (error) {
      next(error);
    }
  }

  public static async cancelSale(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const input = req.body as SaleCancelInput;
      const sale = await SalesService.cancelSale(id, input, req.user!.id, req.user!.role);
      sendSuccess(res, sale, 200, 'Sale cancelled successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async getInvoiceData(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const id = req.params.id as string;
      const sale = await SalesService.getSaleById(id);
      sendSuccess(res, sale, 200, 'Invoice data retrieved');
    } catch (error) {
      next(error);
    }
  }

  public static async downloadInvoicePdf(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const id = req.params.id as string;
      const sale = await SalesService.getSaleById(id);

      const pdfBuffer = await InvoicePdfService.generateInvoiceBuffer(sale);

      await AuditService.record({
        action: 'SALE_INVOICE_DOWNLOAD',
        performedByUserId: req.user!.id,
        targetEntity: 'Sale',
        targetEntityId: sale.id,
        metadata: { invoiceNumber: sale.invoiceNumber || sale.saleCode },
      });

      const filename = `${sale.invoiceNumber || sale.saleCode}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      res.end(pdfBuffer);
    } catch (error) {
      next(error);
    }
  }
}
