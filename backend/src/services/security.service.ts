import prisma from '../config/database.js';
import { NotFoundError, ForbiddenError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export class SecurityService {
  /**
   * Retrieves all active sessions for the authenticated user.
   */
  public static async getUserSessions(userId: string, currentSessionId?: string) {
    const sessions = await prisma.session.findMany({
      where: {
        userId,
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        userAgent: true,
        ipAddress: true,
        expiresAt: true,
        lastActiveAt: true,
        createdAt: true,
      },
      orderBy: { lastActiveAt: 'desc' },
    });

    return sessions.map((s) => ({
      ...s,
      isCurrent: s.id === currentSessionId,
    }));
  }

  /**
   * Revokes all active sessions for the user except the current session.
   */
  public static async revokeAllOtherSessions(userId: string, currentSessionId?: string) {
    const result = await prisma.session.deleteMany({
      where: {
        userId,
        ...(currentSessionId ? { id: { not: currentSessionId } } : {}),
      },
    });

    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: 'ALL_OTHER_SESSIONS_REVOKED',
        metadata: JSON.stringify({ revokedCount: result.count }),
      },
    });

    logger.security('All other sessions revoked', { userId, revokedCount: result.count });
    return {
      success: true,
      revokedCount: result.count,
      message: `Revoked ${result.count} other session(s)`,
    };
  }

  /**
   * Records a client-initiated vault lock event without storing any sensitive vault data.
   */
  public static async recordVaultLockedEvent(userId: string, reason: 'manual' | 'auto_lock' = 'manual') {
    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: 'VAULT_LOCKED',
        metadata: JSON.stringify({ reason }),
      },
    });
    return { success: true };
  }

  /**
   * Revokes a specific session, enforcing strict user ownership checks.
   */
  public static async revokeUserSession(userId: string, targetSessionId: string) {
    const session = await prisma.session.findUnique({
      where: { id: targetSessionId },
    });

    if (!session) {
      throw new NotFoundError('Session not found');
    }

    // Strict User Isolation Check
    if (session.userId !== userId) {
      logger.security('Unauthorized attempt to revoke another user session', {
        requestingUserId: userId,
        targetSessionId,
      });
      throw new ForbiddenError('You do not have permission to revoke this session');
    }

    await prisma.session.delete({
      where: { id: targetSessionId },
    });

    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: 'SESSION_REVOKED',
        metadata: JSON.stringify({ revokedSessionId: targetSessionId }),
      },
    });

    return { success: true, message: 'Session revoked successfully' };
  }

  /**
   * Retrieves security audit events for the authenticated user.
   * Excludes any sensitive keys or ciphertext.
   */
  public static async getUserSecurityEvents(userId: string, limit = 50) {
    const events = await prisma.securityEvent.findMany({
      where: { userId },
      select: {
        id: true,
        eventType: true,
        timestamp: true,
        metadata: true,
      },
      orderBy: { timestamp: 'desc' },
      take: Math.min(limit, 100),
    });

    return events.map((ev) => {
      let parsedMeta: unknown = null;
      try {
        parsedMeta = ev.metadata ? JSON.parse(ev.metadata) : null;
      } catch {
        parsedMeta = ev.metadata;
      }
      return {
        id: ev.id,
        eventType: ev.eventType,
        timestamp: ev.timestamp,
        metadata: parsedMeta,
      };
    });
  }
}

