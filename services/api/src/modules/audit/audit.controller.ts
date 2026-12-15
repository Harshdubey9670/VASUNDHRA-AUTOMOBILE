import type { NextFunction, Request, Response } from 'express';
import type {
  FinancialAuditDashboardQueryInput,
  FinancialAuditExportQueryInput,
  FinancialAuditQueryInput,
  SecurityAuditExportQueryInput,
  SecurityAuditQueryInput,
  SecurityAuditSummaryQueryInput,
} from '@autodesk/validation';
import { SecurityAuditService } from './securityAudit.service.js';
import { FinancialAuditService } from './financialAudit.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export class AuditController {
  public async getSecuritySummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const summary = await SecurityAuditService.getSummary(
        req.query as unknown as SecurityAuditSummaryQueryInput,
      );
      sendSuccess(res, summary, 200, 'Security audit summary retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public async listSecurityLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await SecurityAuditService.listLogs(
        req.query as unknown as SecurityAuditQueryInput,
      );
      sendSuccess(res, result, 200, 'Security audit logs retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public async getSecurityLogById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const item = await SecurityAuditService.getById(req.params.id as string);
      sendSuccess(res, item, 200, 'Security audit record retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public async exportSecurityLogsCsv(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const { csv, filename } = await SecurityAuditService.exportCsv(
        req.query as unknown as SecurityAuditExportQueryInput,
        req.user!.id,
        {
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        },
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(csv);
    } catch (error) {
      next(error);
    }
  }

  public async getFinancialDashboard(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const dashboard = await FinancialAuditService.getDashboard(
        req.query as unknown as FinancialAuditDashboardQueryInput,
      );
      sendSuccess(res, dashboard, 200, 'Financial audit dashboard retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public async listFinancialLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await FinancialAuditService.listLogs(
        req.query as unknown as FinancialAuditQueryInput,
      );
      sendSuccess(res, result, 200, 'Financial audit logs retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public async getFinancialLogById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const item = await FinancialAuditService.getById(req.params.id as string);
      sendSuccess(res, item, 200, 'Financial audit record retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public async exportFinancialLogsCsv(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const { csv, filename } = await FinancialAuditService.exportCsv(
        req.query as unknown as FinancialAuditExportQueryInput,
        req.user!.id,
        {
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        },
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(csv);
    } catch (error) {
      next(error);
    }
  }
}

export const auditController = new AuditController();
