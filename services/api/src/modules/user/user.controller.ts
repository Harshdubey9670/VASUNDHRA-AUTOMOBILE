import type { Request, Response, NextFunction } from 'express';
import { userService } from './user.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import type { PaginationQuery } from '@autodesk/validation';

export class UserController {
  public async listUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await userService.listUsers(req.query as unknown as PaginationQuery);
      sendSuccess(res, result.users, 200, undefined, {
        page: result.page,
        total: result.total,
        totalPages: result.totalPages,
      });
    } catch (error) {
      next(error);
    }
  }

  public async getUserById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await userService.getUserById(req.params.id as string);
      sendSuccess(res, user, 200);
    } catch (error) {
      next(error);
    }
  }

  public async createUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await userService.createUser(
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, user, 201, 'User created successfully');
    } catch (error) {
      next(error);
    }
  }

  public async updateUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await userService.updateUser(
        req.params.id as string,
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, user, 200, 'User profile updated successfully');
    } catch (error) {
      next(error);
    }
  }

  public async updateUserStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await userService.updateUserStatus(
        req.params.id as string,
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, user, 200, `User status updated to ${user.status}`);
    } catch (error) {
      next(error);
    }
  }

  public async updateUserRole(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await userService.updateUserRole(
        req.params.id as string,
        req.body,
        req.user!.id,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, user, 200, `User role updated to ${user.role}`);
    } catch (error) {
      next(error);
    }
  }
}

export const userController = new UserController();
