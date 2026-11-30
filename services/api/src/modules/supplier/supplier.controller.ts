import type { Request, Response, NextFunction } from 'express';
import { SupplierService } from './supplier.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import type { SupplierQuery } from '@autodesk/validation';

export class SupplierController {
  public async createSupplier(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const supplier = await SupplierService.createSupplier(
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, supplier, 201, 'Supplier registered successfully');
    } catch (error) {
      next(error);
    }
  }

  public async listSuppliers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await SupplierService.listSuppliers(req.query as unknown as SupplierQuery);
      sendSuccess(res, result.suppliers, 200, undefined, {
        page: result.page,
        total: result.total,
        totalPages: result.totalPages,
        limit: result.limit,
      });
    } catch (error) {
      next(error);
    }
  }

  public async getSupplierById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const supplier = await SupplierService.getSupplierById(req.params.id as string);
      sendSuccess(res, supplier, 200);
    } catch (error) {
      next(error);
    }
  }

  public async updateSupplier(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const supplier = await SupplierService.updateSupplier(
        req.params.id as string,
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, supplier, 200, 'Supplier details updated successfully');
    } catch (error) {
      next(error);
    }
  }

  public async updateSupplierStatus(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const supplier = await SupplierService.updateSupplierStatus(
        req.params.id as string,
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, supplier, 200, 'Supplier status updated successfully');
    } catch (error) {
      next(error);
    }
  }

  public async deleteSupplier(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await SupplierService.deleteSupplier(
        req.params.id as string,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, { deleted: true }, 200, 'Supplier deleted successfully');
    } catch (error) {
      next(error);
    }
  }
}

export const supplierController = new SupplierController();
