import mongoose from 'mongoose';
import { User, type IUser } from '../../models/user.model.js';
import { Session } from '../../models/session.model.js';
import { PasswordService } from '../../services/password.service.js';
import { AuditService } from '../../services/audit.service.js';
import {
  NotFoundError,
  ConflictError,
  BadRequestError,
  ForbiddenError,
} from '../../utils/apiError.js';
import type {
  CreateUserInput,
  UpdateUserInput,
  UpdateUserStatusInput,
  UpdateUserRoleInput,
  PaginationQuery,
} from '@autodesk/validation';
import type { UserSummary } from '@autodesk/shared-types';

export class UserService {
  /**
   * Lists users with pagination and search. Restricted to ADMIN.
   */
  public async listUsers(
    query: PaginationQuery,
  ): Promise<{ users: UserSummary[]; total: number; page: number; totalPages: number }> {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const filter: mongoose.FilterQuery<IUser> = {};
    if (query.search) {
      const searchRegex = new RegExp(query.search, 'i');
      filter.$or = [{ name: searchRegex }, { email: searchRegex }, { phone: searchRegex }];
    }

    const [users, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      User.countDocuments(filter),
    ]);

    return {
      users: users.map((u) => u.toSummary()),
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Retrieves single user by ID.
   */
  public async getUserById(userId: string): Promise<UserSummary> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new BadRequestError('Invalid user ID format.');
    }

    const user = await User.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found.');
    }

    return user.toSummary();
  }

  /**
   * Creates a new dealership user (MANAGER or STAFF).
   * Creating another ADMIN via normal API is strictly rejected.
   */
  public async createUser(
    input: CreateUserInput,
    creatorUserId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<UserSummary> {
    const email = input.email.toLowerCase();
    const existing = await User.findOne({ email });
    if (existing) {
      throw new ConflictError('A user with this email address already exists.');
    }

    // Role safety: normal user creation strictly rejects ADMIN role
    if (input.role !== 'MANAGER' && input.role !== 'STAFF') {
      throw new ForbiddenError(
        "Cannot create ADMIN users through normal creation. Only 'MANAGER' or 'STAFF' permitted.",
      );
    }

    const passwordHash = await PasswordService.hashPassword(input.password);

    const user = await User.create({
      name: input.name,
      email,
      phone: input.phone,
      passwordHash,
      role: input.role,
      status: 'ACTIVE',
      branch: input.branch,
      createdBy: new mongoose.Types.ObjectId(creatorUserId),
    });

    await AuditService.record({
      action: 'USER_CREATE',
      performedByUserId: creatorUserId,
      targetEntity: 'User',
      targetEntityId: user._id.toString(),
      ipAddress,
      userAgent,
      metadata: { role: user.role, email: user.email },
    });

    return user.toSummary();
  }

  /**
   * Updates profile fields (name, phone, branch).
   */
  public async updateUser(
    userId: string,
    input: UpdateUserInput,
    operatorUserId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<UserSummary> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new BadRequestError('Invalid user ID format.');
    }

    const user = await User.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found.');
    }

    if (input.name) user.name = input.name;
    if (input.phone) user.phone = input.phone;
    if (input.branch) user.branch = input.branch;

    await user.save();

    await AuditService.record({
      action: 'USER_UPDATE',
      performedByUserId: operatorUserId,
      targetEntity: 'User',
      targetEntityId: userId,
      ipAddress,
      userAgent,
      metadata: input,
    });

    return user.toSummary();
  }

  /**
   * Updates account status.
   * Prevents deactivating or locking the LAST active ADMIN.
   */
  public async updateUserStatus(
    userId: string,
    input: UpdateUserStatusInput,
    operatorUserId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<UserSummary> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new BadRequestError('Invalid user ID format.');
    }

    const user = await User.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found.');
    }

    // Protection: Last active ADMIN cannot be deactivated or locked
    if (user.role === 'ADMIN' && input.status !== 'ACTIVE') {
      const activeAdminCount = await User.countDocuments({
        role: 'ADMIN',
        status: 'ACTIVE',
      });

      if (activeAdminCount <= 1) {
        throw new BadRequestError(
          'Cannot deactivate or lock the only active administrator account.',
        );
      }
    }

    user.status = input.status;
    if (input.status === 'ACTIVE') {
      await user.resetFailedAttempts();
    }
    await user.save();

    // If deactivated or locked, revoke all active sessions for this user
    if (input.status !== 'ACTIVE') {
      await Session.updateMany(
        { userId: user._id, revokedAt: null },
        { $set: { revokedAt: new Date() } },
      );
    }

    await AuditService.record({
      action: 'USER_STATUS_CHANGE',
      performedByUserId: operatorUserId,
      targetEntity: 'User',
      targetEntityId: userId,
      ipAddress,
      userAgent,
      metadata: { newStatus: input.status },
    });

    return user.toSummary();
  }

  /**
   * Updates user role.
   * Prevents role escalation or modifying the LAST active ADMIN.
   */
  public async updateUserRole(
    userId: string,
    input: UpdateUserRoleInput,
    operatorUserId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<UserSummary> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      throw new BadRequestError('Invalid user ID format.');
    }

    const user = await User.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found.');
    }

    // Role escalation protection: cannot set anyone to ADMIN via regular role update
    if (input.role !== 'MANAGER' && input.role !== 'STAFF') {
      throw new ForbiddenError(
        "Cannot assign ADMIN role. Permitted roles are 'MANAGER' or 'STAFF'.",
      );
    }

    // Prevent removing the last ADMIN
    if (user.role === 'ADMIN') {
      const activeAdminCount = await User.countDocuments({
        role: 'ADMIN',
        status: 'ACTIVE',
      });

      if (activeAdminCount <= 1) {
        throw new BadRequestError('Cannot change the role of the only active administrator.');
      }
    }

    user.role = input.role;
    await user.save();

    // Revoke existing sessions so new role takes effect on next login/refresh
    await Session.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );

    await AuditService.record({
      action: 'USER_ROLE_CHANGE',
      performedByUserId: operatorUserId,
      targetEntity: 'User',
      targetEntityId: userId,
      ipAddress,
      userAgent,
      metadata: { newRole: input.role },
    });

    return user.toSummary();
  }
}

export const userService = new UserService();
