import type { Request, Response, NextFunction } from 'express';
import { authService } from './auth.service.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { TokenService } from '../../services/token.service.js';

export class AuthController {
  public async bootstrapFirstOwner(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await authService.bootstrapFirstOwner(
        req.body,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, user, 201, 'Dealership first owner created successfully');
    } catch (error) {
      next(error);
    }
  }

  public async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.login(
        req.body,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );

      // Set HttpOnly access & refresh token cookies and CSRF cookie
      res.cookie('accessToken', result.accessToken, TokenService.getAccessTokenCookieOptions());
      res.cookie(
        'autodesk_refresh',
        result.refreshToken,
        TokenService.getRefreshTokenCookieOptions(),
      );
      res.cookie('autodesk_csrf', result.csrfToken, TokenService.getCsrfCookieOptions());

      sendSuccess(
        res,
        {
          user: result.user,
          accessToken: result.accessToken,
          csrfToken: result.csrfToken,
        },
        200,
        'Login successful',
      );
    } catch (error) {
      next(error);
    }
  }

  public async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawRefreshToken = req.cookies?.autodesk_refresh || req.body?.refreshToken;
      const result = await authService.refresh(
        rawRefreshToken,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );

      res.cookie('accessToken', result.accessToken, TokenService.getAccessTokenCookieOptions());
      res.cookie(
        'autodesk_refresh',
        result.refreshToken,
        TokenService.getRefreshTokenCookieOptions(),
      );
      res.cookie('autodesk_csrf', result.csrfToken, TokenService.getCsrfCookieOptions());

      sendSuccess(
        res,
        {
          user: result.user,
          accessToken: result.accessToken,
          csrfToken: result.csrfToken,
        },
        200,
        'Token refreshed successfully',
      );
    } catch (error) {
      next(error);
    }
  }

  public async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawRefreshToken = req.cookies?.autodesk_refresh;
      let currentTokenFamilyId = req.tokenFamilyId;
      let userId = req.user?.id;

      // Extract tokenFamilyId/userId from Bearer header or accessToken cookie if logout is hit directly
      if (!currentTokenFamilyId || !userId) {
        const authHeader = req.headers.authorization;
        const rawAccess =
          authHeader && authHeader.startsWith('Bearer ')
            ? authHeader.substring(7)
            : req.cookies?.accessToken;
        if (rawAccess) {
          try {
            const payload = TokenService.verifyAccessToken(rawAccess);
            currentTokenFamilyId = currentTokenFamilyId || payload.tokenFamilyId;
            userId = userId || payload.userId;
          } catch {
            // Expired/invalid access token still proceeds to cookie & refresh session cleanup
          }
        }
      }

      await authService.logout(
        rawRefreshToken,
        currentTokenFamilyId,
        userId,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );

      res.clearCookie('accessToken', { path: '/' });
      res.clearCookie('autodesk_refresh', { path: '/api/v1/auth' });
      res.clearCookie('autodesk_csrf', { path: '/' });

      sendSuccess(res, { loggedOut: true }, 200, 'Logged out successfully');
    } catch (error) {
      next(error);
    }
  }

  public async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      sendSuccess(res, req.user, 200);
    } catch (error) {
      next(error);
    }
  }

  public async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await authService.changePassword(
        req.user!.id,
        req.body,
        req.tokenFamilyId,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, { success: true }, 200, 'Password changed successfully');
    } catch (error) {
      next(error);
    }
  }

  public async forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.forgotPassword(
        req.body,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, result, 200, result.message);
    } catch (error) {
      next(error);
    }
  }

  public async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await authService.resetPassword(
        req.body,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, result, 200, result.message);
    } catch (error) {
      next(error);
    }
  }

  public async getSessions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const sessions = await authService.getSessions(req.user!.id, req.tokenFamilyId);
      sendSuccess(res, sessions, 200);
    } catch (error) {
      next(error);
    }
  }

  public async revokeSession(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await authService.revokeSession(
        req.user!.id,
        req.params.sessionId as string,
        req.ip || req.socket.remoteAddress,
        req.get('user-agent'),
      );
      sendSuccess(res, { revoked: true }, 200, 'Session revoked successfully');
    } catch (error) {
      next(error);
    }
  }
}

export const authController = new AuthController();
