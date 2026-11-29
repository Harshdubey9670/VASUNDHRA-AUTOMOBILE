import type { Request, Response, NextFunction } from 'express';
import { CustomerService } from './customer.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import type { CustomerQuery } from '@autodesk/validation';
import type { CustomerDocumentType } from '@autodesk/shared-types';

export class CustomerController {
  public async createCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const customer = await CustomerService.createCustomer(
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, customer, 201, 'Customer registered successfully');
    } catch (error) {
      next(error);
    }
  }

  public async listCustomers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await CustomerService.listCustomers(req.query as unknown as CustomerQuery);
      sendSuccess(res, result.customers, 200, undefined, {
        page: result.page,
        total: result.total,
        totalPages: result.totalPages,
        limit: result.limit,
      });
    } catch (error) {
      next(error);
    }
  }

  public async getCustomerById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const customer = await CustomerService.getCustomerById(req.params.id as string);
      sendSuccess(res, customer, 200);
    } catch (error) {
      next(error);
    }
  }

  public async updateCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const customer = await CustomerService.updateCustomer(
        req.params.id as string,
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, customer, 200, 'Customer details updated successfully');
    } catch (error) {
      next(error);
    }
  }

  public async archiveCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await CustomerService.archiveCustomer(
        req.params.id as string,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, null, 200, 'Customer record archived successfully');
    } catch (error) {
      next(error);
    }
  }

  public async updateKycStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const customer = await CustomerService.updateKycStatus(
        req.params.id as string,
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, customer, 200, 'Customer KYC status updated successfully');
    } catch (error) {
      next(error);
    }
  }

  public async uploadDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const customerId = req.params.customerId as string;
      const documentType = req.body.documentType as CustomerDocumentType;
      const file = req.file;

      const doc = await CustomerService.uploadCustomerDocument(
        customerId,
        file!,
        documentType,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );

      sendSuccess(res, doc, 201, 'Document uploaded and stored securely');
    } catch (error) {
      next(error);
    }
  }

  public async listDocuments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const docs = await CustomerService.listCustomerDocuments(req.params.customerId as string);
      sendSuccess(res, docs, 200);
    } catch (error) {
      next(error);
    }
  }

  public async getDocumentById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const doc = await CustomerService.getCustomerDocumentById(
        req.params.customerId as string,
        req.params.documentId as string,
      );
      sendSuccess(res, doc, 200);
    } catch (error) {
      next(error);
    }
  }

  public async getDownloadUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await CustomerService.getPresignedDownloadUrl(
        req.params.customerId as string,
        req.params.documentId as string,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, result, 200, 'Presigned download URL generated successfully');
    } catch (error) {
      next(error);
    }
  }

  public async updateDocumentStatus(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const doc = await CustomerService.updateDocumentStatus(
        req.params.customerId as string,
        req.params.documentId as string,
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, doc, 200, 'Document review status updated successfully');
    } catch (error) {
      next(error);
    }
  }

  public async deleteDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await CustomerService.deleteCustomerDocument(
        req.params.customerId as string,
        req.params.documentId as string,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, null, 200, 'Document deleted successfully');
    } catch (error) {
      next(error);
    }
  }
}

export const customerController = new CustomerController();
