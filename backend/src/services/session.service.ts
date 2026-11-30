import crypto from 'crypto';
import prisma from '../config/database.js';

export const SESSION_COOKIE_NAME = 'vaultify_session';
export const SESSION_DURATION_DAYS = 7;

export class SessionService {
  /**
   * Generates a cryptographically secure 256-bit session token
   * and computes its SHA-256 hash for database storage.
   */
  public static generateSessionToken(): { rawToken: string; tokenHash: string } {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    return { rawToken, tokenHash };
  }

  /**
   * Creates a new session in PostgreSQL.
   */
  public static async createSession(
    userId: string,
    userAgent?: string,
    ipAddress?: string
  ): Promise<{ rawToken: string; expiresAt: Date; sessionId: string }> {
    const { rawToken, tokenHash } = this.generateSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000);

    const session = await prisma.session.create({
      data: {
        userId,
        tokenHash,
        userAgent: userAgent ? userAgent.substring(0, 500) : null,
        ipAddress: ipAddress ? ipAddress.substring(0, 100) : null,
        expiresAt,
      },
    });

    return { rawToken, expiresAt, sessionId: session.id };
  }

  /**
   * Validates a raw session token against stored hashes.
   * Returns session and associated user if valid and unexpired.
   */
  public static async validateSession(rawToken: string) {
    if (!rawToken || typeof rawToken !== 'string') {
      return null;
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            twoFactorEnabled: true,
          },
        },
      },
    });

    if (!session) {
      return null;
    }

    // Check expiration
    if (new Date() > session.expiresAt) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      return null;
    }

    // Update lastActiveAt if more than 30 seconds have elapsed
    if (Date.now() - session.lastActiveAt.getTime() > 30_000) {
      await prisma.session
        .update({
          where: { id: session.id },
          data: { lastActiveAt: new Date() },
        })
        .catch(() => {});
    }

    return session;
  }

  /**
   * Rotates an active session token (defense against session fixation / token theft).
   */
  public static async rotateSession(
    sessionId: string
  ): Promise<{ rawToken: string; expiresAt: Date }> {
    const { rawToken, tokenHash } = this.generateSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000);

    await prisma.session.update({
      where: { id: sessionId },
      data: {
        tokenHash,
        expiresAt,
      },
    });

    return { rawToken, expiresAt };
  }

  /**
   * Invalidates and deletes a session (Logout).
   */
  public static async revokeSession(sessionId: string): Promise<void> {
    await prisma.session.delete({ where: { id: sessionId } }).catch(() => {});
  }

  /**
   * Revokes all sessions for a specific user (Account compromise defense).
   */
  public static async revokeAllUserSessions(userId: string): Promise<void> {
    await prisma.session.deleteMany({ where: { userId } });
  }
}

