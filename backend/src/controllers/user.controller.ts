import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import prisma from '../config/database.js';
import { sendSuccess } from '../utils/responses.js';
import { NotFoundError, UnauthorizedError, ValidationError } from '../utils/errors.js';

export const DEFAULT_NOTIFICATION_PREFS = {
  newLogin: true,
  newSession: true,
  twoFactorChanges: true,
  sharingEvents: true,
  emergencyRequests: true,
  syncFailures: true,
  weakPasswords: true,
};

const notificationPrefsSchema = z.object({
  newLogin: z.boolean().optional(),
  newSession: z.boolean().optional(),
  twoFactorChanges: z.boolean().optional(),
  sharingEvents: z.boolean().optional(),
  emergencyRequests: z.boolean().optional(),
  syncFailures: z.boolean().optional(),
  weakPasswords: z.boolean().optional(),
});

export class UserController {
  /**
   * GET /api/user/profile
   * Returns user's profile without exposing authentication verifiers or salts.
   */
  public static async getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const user = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: {
          id: true,
          name: true,
          email: true,
          twoFactorEnabled: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (!user) {
        throw new NotFoundError('User not found');
      }

      sendSuccess(res, user, 200);
    } catch (err) {
      next(err);
    }
  }

  /**
   * PUT /api/user/profile
   * Updates non-sensitive user profile details.
   */
  public static async updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const { name } = req.body;
      if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
        throw new ValidationError('Name must be between 2 and 100 characters');
      }

      const updatedUser = await prisma.user.update({
        where: { id: req.user.id },
        data: { name: name.trim() },
        select: {
          id: true,
          name: true,
          email: true,
          twoFactorEnabled: true,
          updatedAt: true,
        },
      });

      sendSuccess(res, updatedUser, 200, 'Profile updated successfully');
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/user/security
   * Returns security summary without exposing any cryptographic secrets.
   */
  public static async getSecurityOverview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const activeSessionsCount = await prisma.session.count({
        where: {
          userId: req.user.id,
          expiresAt: { gt: new Date() },
        },
      });

      const lastSecurityEvent = await prisma.securityEvent.findFirst({
        where: { userId: req.user.id },
        orderBy: { timestamp: 'desc' },
        select: {
          eventType: true,
          timestamp: true,
        },
      });

      const user = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: {
          twoFactorEnabled: true,
          createdAt: true,
        },
      });

      sendSuccess(res, {
        twoFactorEnabled: user?.twoFactorEnabled ?? false,
        accountCreatedAt: user?.createdAt,
        activeSessionsCount,
        lastSecurityEvent,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/user/notifications/preferences
   */
  public static async getNotificationPreferences(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const user = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { notificationPrefs: true },
      });
      if (!user) throw new NotFoundError('User not found');

      let parsed = {};
      if (user.notificationPrefs) {
        try {
          parsed = JSON.parse(user.notificationPrefs);
        } catch {
          parsed = {};
        }
      }
      sendSuccess(res, { ...DEFAULT_NOTIFICATION_PREFS, ...parsed }, 200);
    } catch (err) {
      next(err);
    }
  }

  /**
   * PUT /api/user/notifications/preferences
   */
  public static async updateNotificationPreferences(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError('Authentication required');
      const parsedBody = notificationPrefsSchema.safeParse(req.body);
      if (!parsedBody.success) {
        throw new ValidationError('Invalid notification preferences payload');
      }

      const user = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { notificationPrefs: true },
      });
      if (!user) throw new NotFoundError('User not found');

      let existing = {};
      if (user.notificationPrefs) {
        try {
          existing = JSON.parse(user.notificationPrefs);
        } catch {
          existing = {};
        }
      }

      const merged = {
        ...DEFAULT_NOTIFICATION_PREFS,
        ...existing,
        ...parsedBody.data,
      };

      await prisma.user.update({
        where: { id: req.user.id },
        data: { notificationPrefs: JSON.stringify(merged) },
      });

      sendSuccess(res, merged, 200, 'Notification preferences saved');
    } catch (err) {
      next(err);
    }
  }
}

