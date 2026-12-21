import { Request, Response, NextFunction } from 'express';
import { InstallmentService } from './installment.service.js';
import { PaymentService } from './payment.service.js';
import { InstallmentSchedulerService } from './installmentScheduler.service.js';
import { PaymentReceiptPdfService } from './paymentReceiptPdf.service.js';
import { ReportService } from './report.service.js';
import { sendSuccess, sendCreated } from '../../utils/apiResponse.js';
import type {
  FinancingPlanCreateInput,
  FinancingPlanRestructureInput,
  FinancingPlanQueryInput,
  InstallmentQueryInput,
  PaymentCreateInput,
  PaymentQueryInput,
  PaymentReverseInput,
  InstallmentWaiveInput,
  ReportQueryInput,
} from '@autodesk/validation';

export class FinanceController {
  // --- Financing Plans ---

  public static async createPlan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const input = req.body as FinancingPlanCreateInput;
      const userId = req.user!.id;
      const plan = await InstallmentService.createFinancingPlan(input, userId);
      sendCreated(res, plan, 'Financing plan created successfully in DRAFT status');
    } catch (error) {
      next(error);
    }
  }

  public static async getPlans(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as FinancingPlanQueryInput;
      const { plans, meta } = await InstallmentService.getPlans(query);
      sendSuccess(res, plans, 200, 'Financing plans retrieved successfully', meta);
    } catch (error) {
      next(error);
    }
  }

  public static async getPlanById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id || '';
      const plan = await InstallmentService.getPlanById(id);
      sendSuccess(res, plan, 200, 'Financing plan retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async activatePlan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id || '';
      const userId = req.user!.id;
      const plan = await InstallmentService.activateFinancingPlan(id, userId);
      sendSuccess(res, plan, 200, 'Financing plan activated and installment schedule generated');
    } catch (error) {
      next(error);
    }
  }

  public static async getPlanInstallments(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const id = req.params.id || '';
      const plan = await InstallmentService.getPlanById(id);
      sendSuccess(res, plan.installments, 200, 'Installment schedule retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async restructurePlan(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const id = req.params.id || '';
      const input = req.body as FinancingPlanRestructureInput;
      const userId = req.user!.id;
      const plan = await InstallmentService.restructurePlan(id, input, userId);
      sendSuccess(res, plan, 200, 'Financing plan restructured successfully');
    } catch (error) {
      next(error);
    }
  }

  // --- Installments ---

  public static async getInstallments(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const query = req.query as unknown as InstallmentQueryInput;
      const { installments, meta } = await InstallmentService.getInstallments(query);
      sendSuccess(res, installments, 200, 'Installments retrieved successfully', meta);
    } catch (error) {
      next(error);
    }
  }

  public static async getOverdueInstallments(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const query = (req.query as unknown as InstallmentQueryInput) || {};
      query.overdueOnly = true;
      const { installments, meta } = await InstallmentService.getInstallments(query);
      sendSuccess(res, installments, 200, 'Overdue installments retrieved successfully', meta);
    } catch (error) {
      next(error);
    }
  }

  public static async waiveInstallment(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const id = req.params.id || '';
      const { waiverReason } = req.body as InstallmentWaiveInput;
      const userId = req.user!.id;
      const installment = await InstallmentService.waiveInstallment(id, waiverReason, userId);
      sendSuccess(res, installment, 200, 'Installment waived successfully');
    } catch (error) {
      next(error);
    }
  }

  // --- Payments ---

  public static async collectPayment(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const input = req.body as PaymentCreateInput;
      const userId = req.user!.id;
      const payment = await PaymentService.collectPayment(input, userId);
      sendCreated(res, payment, 'Payment recorded and allocated successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async getPayments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as PaymentQueryInput;
      const { payments, meta } = await PaymentService.getPayments(query);
      sendSuccess(res, payments, 200, 'Payments history retrieved successfully', meta);
    } catch (error) {
      next(error);
    }
  }

  public static async getPaymentById(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const id = req.params.id || '';
      const payment = await PaymentService.getPaymentById(id);
      sendSuccess(res, payment, 200, 'Payment details retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async reversePayment(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const id = req.params.id || '';
      const { reversalReason } = req.body as PaymentReverseInput;
      const userId = req.user!.id;
      const payment = await PaymentService.reversePayment(id, reversalReason, userId);
      sendSuccess(res, payment, 200, 'Payment transaction reversed successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async downloadReceipt(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const id = req.params.id || '';
      const payment = await PaymentService.getPaymentById(id);
      const pdfBuffer = await PaymentReceiptPdfService.generateReceiptBuffer(payment);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="receipt-${payment.receiptNumber || payment.paymentCode}.pdf"`,
      );
      res.setHeader('Content-Length', pdfBuffer.length);
      res.status(200).send(pdfBuffer);
    } catch (error) {
      next(error);
    }
  }

  public static async getCustomerPayments(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const customerId = req.params.customerId || '';
      const { payments, meta } = await PaymentService.getPayments({
        customerId,
        page: 1,
        limit: 100,
        sortBy: 'paymentDate',
        sortOrder: 'desc',
      });
      sendSuccess(res, payments, 200, 'Customer payment history retrieved successfully', meta);
    } catch (error) {
      next(error);
    }
  }

  // --- Financial Reports & Dashboards ---

  public static async getDashboard(
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const summary = await PaymentService.getFinancialDashboard();
      sendSuccess(res, summary, 200, 'Financial dashboard summary retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async getDailyCollections(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const { fromDate, toDate } = req.query as { fromDate?: string; toDate?: string };
      const report = await PaymentService.getDailyCollectionsReport(fromDate, toDate);
      sendSuccess(res, report, 200, 'Daily collections report retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async getOverdueReport(
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const report = await PaymentService.getOverdueReport();
      sendSuccess(res, report, 200, 'Overdue report retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async triggerOverdueCheck(
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const result = await InstallmentSchedulerService.checkAndMarkOverdueInstallments();
      sendSuccess(res, result, 200, 'Overdue check job executed successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async getCustomerListReport(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const query = req.query as unknown as ReportQueryInput;
      const report = await ReportService.getCustomerListReport(query);
      sendSuccess(res, report, 200, 'Customer list report retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async exportCustomerListCsv(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const query = req.query as unknown as ReportQueryInput;
      const result = await ReportService.exportCustomerListCsv(query, req.user!.id, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.status(200).send(result.csv);
    } catch (error) {
      next(error);
    }
  }

  public static async getSalesRegisterReport(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const query = req.query as unknown as ReportQueryInput;
      const report = await ReportService.getSalesRegisterReport(query);
      sendSuccess(res, report, 200, 'Sales register report retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async exportSalesRegisterCsv(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const query = req.query as unknown as ReportQueryInput;
      const result = await ReportService.exportSalesRegisterCsv(query, req.user!.id, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.status(200).send(result.csv);
    } catch (error) {
      next(error);
    }
  }

  public static async getPaymentRegisterReport(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const query = req.query as unknown as ReportQueryInput;
      const report = await ReportService.getPaymentRegisterReport(query);
      sendSuccess(res, report, 200, 'Payment register report retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async exportPaymentRegisterCsv(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const query = req.query as unknown as ReportQueryInput;
      const result = await ReportService.exportPaymentRegisterCsv(query, req.user!.id, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.status(200).send(result.csv);
    } catch (error) {
      next(error);
    }
  }

  public static async getCustomerOutstandingReport(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const query = req.query as unknown as ReportQueryInput;
      const report = await ReportService.getCustomerOutstandingReport(query);
      sendSuccess(res, report, 200, 'Customer outstanding report retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public static async exportCustomerOutstandingCsv(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const query = req.query as unknown as ReportQueryInput;
      const result = await ReportService.exportCustomerOutstandingCsv(query, req.user!.id, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.status(200).send(result.csv);
    } catch (error) {
      next(error);
    }
  }

  public static async exportDailyCollectionsCsv(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const { fromDate, toDate } = req.query as { fromDate?: string; toDate?: string };
      const result = await ReportService.exportDailyCollectionsCsv(fromDate, toDate, req.user!.id, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.status(200).send(result.csv);
    } catch (error) {
      next(error);
    }
  }

  public static async exportOverdueReportCsv(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const result = await ReportService.exportOverdueReportCsv(req.user!.id, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.status(200).send(result.csv);
    } catch (error) {
      next(error);
    }
  }
}
