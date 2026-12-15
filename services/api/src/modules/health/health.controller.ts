import type { Request, Response, NextFunction } from 'express';
import { healthService } from './health.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';

export class HealthController {
  public async getLiveness(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await healthService.getLiveness();
      sendSuccess(res, data, 200, 'Service is live');
    } catch (error) {
      next(error);
    }
  }

  public async getReadiness(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await healthService.getReadiness();
      const statusCode = data.ready ? 200 : 503;
      const reason =
        data.database.status !== 'connected'
          ? 'Service is not ready - database disconnected'
          : 'Service is not ready - required production dependency check failed';
      sendSuccess(res, data, statusCode, data.ready ? 'Service is ready' : reason);
    } catch (error) {
      next(error);
    }
  }

  public async getHealth(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await healthService.getFullHealth();
      const statusCode = data.status === 'error' ? 503 : 200;
      sendSuccess(res, data, statusCode, `Service health status: ${data.status}`);
    } catch (error) {
      next(error);
    }
  }
}

export const healthController = new HealthController();
