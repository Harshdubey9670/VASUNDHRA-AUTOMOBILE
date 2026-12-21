import type { NextFunction, Request, Response } from 'express';
import type {
  VaultDocumentQuery,
  VaultDocumentReviewInput,
  VaultDocumentUploadBody,
  VaultDocumentArchiveInput,
} from '@autodesk/validation';
import type { VaultDocumentSource } from '@autodesk/shared-types';
import { VaultService } from './vault.service.js';
import { sendCreated, sendSuccess } from '../../utils/apiResponse.js';

export class VaultController {
  public async getSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const summary = await VaultService.getSummaryStats(req.user!.role);
      sendSuccess(res, summary, 200, 'Vault summary retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public async listDocuments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await VaultService.listDocuments(
        req.query as unknown as VaultDocumentQuery,
        req.user!.role,
      );
      sendSuccess(res, result, 200, 'Vault documents retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public async uploadDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const doc = await VaultService.uploadDocument(
        req.file,
        req.body as VaultDocumentUploadBody,
        req.user!.id,
        {
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        },
        req.user!.role,
      );
      sendCreated(res, doc, 'Document uploaded to encrypted vault successfully');
    } catch (error) {
      next(error);
    }
  }

  public async getDocumentById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const q = req.query as {
        source?: VaultDocumentSource;
        customerId?: string;
        vehicleInventoryId?: string;
        saleId?: string;
      };
      const doc = await VaultService.getDocumentById(req.params.id as string, req.user!.role, {
        source: q.source,
        customerId: q.customerId,
        vehicleInventoryId: q.vehicleInventoryId,
        saleId: q.saleId,
      });
      sendSuccess(res, doc, 200, 'Vault document retrieved successfully');
    } catch (error) {
      next(error);
    }
  }

  public async getDownloadUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const q = req.query as {
        source?: VaultDocumentSource;
        customerId?: string;
        vehicleInventoryId?: string;
        saleId?: string;
      };
      const result = await VaultService.getDownloadUrl(
        req.params.id as string,
        req.user!.id,
        req.user!.role,
        {
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        },
        {
          source: q.source,
          customerId: q.customerId,
          vehicleInventoryId: q.vehicleInventoryId,
          saleId: q.saleId,
        },
      );
      sendSuccess(res, result, 200, 'Authorized presigned download URL generated');
    } catch (error) {
      next(error);
    }
  }

  public async reviewDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const q = req.query as { source?: VaultDocumentSource };
      const updated = await VaultService.reviewDocument(
        req.params.id as string,
        req.body as VaultDocumentReviewInput,
        req.user!.id,
        req.user!.role,
        {
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        },
        q.source,
      );
      sendSuccess(res, updated, 200, 'Document review status updated');
    } catch (error) {
      next(error);
    }
  }

  public async archiveDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const body = req.body as VaultDocumentArchiveInput;
      const q = req.query as { source?: VaultDocumentSource };
      const updated = await VaultService.archiveDocument(
        req.params.id as string,
        req.user!.id,
        req.user!.role,
        {
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        },
        body.reason,
        body.source || q.source,
      );
      sendSuccess(res, updated, 200, 'Document archived successfully');
    } catch (error) {
      next(error);
    }
  }

  public async restoreDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const body = req.body as VaultDocumentArchiveInput;
      const q = req.query as { source?: VaultDocumentSource };
      const updated = await VaultService.restoreDocument(
        req.params.id as string,
        req.user!.id,
        req.user!.role,
        {
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        },
        body.source || q.source,
      );
      sendSuccess(res, updated, 200, 'Document restored from archive');
    } catch (error) {
      next(error);
    }
  }

  public async deleteDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const q = req.query as { source?: VaultDocumentSource };
      const result = await VaultService.deleteDocument(
        req.params.id as string,
        req.user!.id,
        req.user!.role,
        {
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        },
        q.source,
      );
      sendSuccess(res, result, 200, 'Document permanently deleted from vault and storage');
    } catch (error) {
      next(error);
    }
  }
}

export const vaultController = new VaultController();
