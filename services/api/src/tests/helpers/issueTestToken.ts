import crypto from 'crypto';
import type { UserRole } from '@autodesk/shared-types';
import { Session } from '../../models/session.model.js';
import { TokenService } from '../../services/token.service.js';

export async function issueTestAccessToken(params: {
  userId: string;
  role: UserRole;
  tokenFamilyId: string;
  branch?: string;
}): Promise<string> {
  await Session.create({
    userId: params.userId,
    tokenFamilyId: params.tokenFamilyId,
    refreshTokenHash: TokenService.hashToken(crypto.randomBytes(24).toString('hex')),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    revokedAt: null,
  });

  return TokenService.generateAccessToken({
    userId: params.userId,
    role: params.role,
    tokenFamilyId: params.tokenFamilyId,
    branch: params.branch || 'Sultanpur Central',
  });
}
