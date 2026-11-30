import type { Request, Response, NextFunction } from 'express';
import { InventoryService } from './inventory.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { BadRequestError } from '../../utils/apiError.js';
import type { PurchaseQuery, VehicleInventoryQuery, VehicleModelQuery } from '@autodesk/validation';
import type { VehicleDocumentType } from '@autodesk/shared-types';

export class InventoryController {
  // =========================================================================
  // VEHICLE MODEL (CATALOGUE)
  // =========================================================================

  public async createVehicleModel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const model = await InventoryService.createVehicleModel(
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, model, 201, 'Vehicle model added to catalogue successfully');
    } catch (error) {
      next(error);
    }
  }

  public async listVehicleModels(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await InventoryService.listVehicleModels(
        req.query as unknown as VehicleModelQuery,
      );
      sendSuccess(res, result.models, 200, undefined, {
        page: result.page,
        total: result.total,
        totalPages: result.totalPages,
        limit: result.limit,
      });
    } catch (error) {
      next(error);
    }
  }

  public async getVehicleModelById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const model = await InventoryService.getVehicleModelById(req.params.id as string);
      sendSuccess(res, model, 200);
    } catch (error) {
      next(error);
    }
  }

  public async updateVehicleModel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const model = await InventoryService.updateVehicleModel(
        req.params.id as string,
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, model, 200, 'Vehicle model updated successfully');
    } catch (error) {
      next(error);
    }
  }

  public async updateVehicleModelStatus(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const model = await InventoryService.updateVehicleModelStatus(
        req.params.id as string,
        req.body.status,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, model, 200, 'Vehicle model status updated successfully');
    } catch (error) {
      next(error);
    }
  }

  public async deleteVehicleModel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await InventoryService.deleteVehicleModel(
        req.params.id as string,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, { deleted: true }, 200, 'Vehicle model deleted successfully');
    } catch (error) {
      next(error);
    }
  }

  // =========================================================================
  // PURCHASE ENTRIES & RECEIVING
  // =========================================================================

  public async createPurchaseEntry(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const purchase = await InventoryService.createPurchaseEntry(
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, purchase, 201, 'Purchase order recorded successfully');
    } catch (error) {
      next(error);
    }
  }

  public async listPurchaseEntries(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await InventoryService.listPurchaseEntries(
        req.query as unknown as PurchaseQuery,
      );
      sendSuccess(res, result.purchases, 200, undefined, {
        page: result.page,
        total: result.total,
        totalPages: result.totalPages,
        limit: result.limit,
      });
    } catch (error) {
      next(error);
    }
  }

  public async getPurchaseEntryById(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const purchase = await InventoryService.getPurchaseEntryById(req.params.id as string);
      sendSuccess(res, purchase, 200);
    } catch (error) {
      next(error);
    }
  }

  public async receiveStock(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await InventoryService.receiveStock(
        req.params.id as string,
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(
        res,
        result,
        200,
        `Successfully received ${result.receivedVehicles.length} vehicle(s) into inventory`,
      );
    } catch (error) {
      next(error);
    }
  }

  // =========================================================================
  // INDIVIDUAL VEHICLE INVENTORY
  // =========================================================================

  public async createSingleVehicleStock(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const vehicle = await InventoryService.createSingleVehicleStock(
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, vehicle, 201, 'Vehicle added directly to stock inventory');
    } catch (error) {
      next(error);
    }
  }

  public async listInventory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await InventoryService.listInventory(
        req.query as unknown as VehicleInventoryQuery,
      );
      sendSuccess(res, result.vehicles, 200, undefined, {
        page: result.page,
        total: result.total,
        totalPages: result.totalPages,
        limit: result.limit,
      });
    } catch (error) {
      next(error);
    }
  }

  public async getVehicleById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const vehicle = await InventoryService.getVehicleById(req.params.id as string);
      sendSuccess(res, vehicle, 200);
    } catch (error) {
      next(error);
    }
  }

  public async updateVehicleStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const vehicle = await InventoryService.updateVehicleStatus(
        req.params.id as string,
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, vehicle, 200, `Vehicle status updated to '${req.body.newStatus}'`);
    } catch (error) {
      next(error);
    }
  }

  // =========================================================================
  // VEHICLE DOCUMENTS & PHOTOS
  // =========================================================================

  public async uploadVehicleDocument(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      if (!req.file) {
        throw new BadRequestError('No document file uploaded');
      }

      const documentType = req.body.documentType as VehicleDocumentType;
      if (!documentType) {
        throw new BadRequestError('Document type is required');
      }

      const document = await InventoryService.uploadVehicleDocument(
        req.params.id as string,
        req.file,
        documentType,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );

      sendSuccess(res, document, 201, 'Vehicle document uploaded successfully');
    } catch (error) {
      next(error);
    }
  }

  public async getVehicleDocumentDownloadUrl(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const result = await InventoryService.getVehicleDocumentDownloadUrl(
        req.params.id as string,
        req.params.docId as string,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, result, 200);
    } catch (error) {
      next(error);
    }
  }

  public async deleteVehicleDocument(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      await InventoryService.deleteVehicleDocument(
        req.params.id as string,
        req.params.docId as string,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, { deleted: true }, 200, 'Vehicle document deleted successfully');
    } catch (error) {
      next(error);
    }
  }

  // =========================================================================
  // DASHBOARD & REPORTS
  // =========================================================================

  public async getDashboardSummary(
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const summary = await InventoryService.getInventoryDashboardSummary();
      sendSuccess(res, summary, 200);
    } catch (error) {
      next(error);
    }
  }

  public async getReports(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const reports = await InventoryService.getInventoryReports();
      sendSuccess(res, reports, 200);
    } catch (error) {
      next(error);
    }
  }
}

export const inventoryController = new InventoryController();
