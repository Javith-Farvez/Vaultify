import prisma from '../config/database.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.js';
import { CreateShareInput, RegisterKeysInput } from '../validators/sharing.validator.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ShareStatus = 'active' | 'expired' | 'revoked';

function computeShareStatus(revokedAt: Date | null, expiresAt: Date | null): ShareStatus {
  if (revokedAt) return 'revoked';
  if (expiresAt && expiresAt.getTime() <= Date.now()) return 'expired';
  return 'active';
}

export class SharingService {
  public static async getMyKeys(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        ecdhPublicKey: true,
        encryptedEcdhPrivateKey: true,
        keyFingerprint: true,
      },
    });
    if (!user) throw new NotFoundError('User not found');
    return {
      initialized: Boolean(user.ecdhPublicKey && user.encryptedEcdhPrivateKey),
      ecdhPublicKey: user.ecdhPublicKey,
      encryptedEcdhPrivateKey: user.encryptedEcdhPrivateKey,
      keyFingerprint: user.keyFingerprint,
    };
  }

  public static async saveMyKeys(userId: string, input: RegisterKeysInput) {
    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: { ecdhPublicKey: true },
    });
    if (!existing) throw new NotFoundError('User not found');

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ecdhPublicKey: input.ecdhPublicKey,
        encryptedEcdhPrivateKey: input.encryptedEcdhPrivateKey,
        keyFingerprint: input.keyFingerprint.toLowerCase(),
      },
      select: {
        ecdhPublicKey: true,
        keyFingerprint: true,
      },
    });

    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: 'SHARING_KEY_INITIALIZED',
        metadata: JSON.stringify({ keyFingerprint: updated.keyFingerprint }),
      },
    });

    return updated;
  }

  public static async getRecipientPublicKey(requesterId: string, rawEmail: string) {
    const email = rawEmail.trim().toLowerCase();
    if (!email) {
      throw new ValidationError('Recipient email is required');
    }

    const recipient = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        ecdhPublicKey: true,
        keyFingerprint: true,
      },
    });

    if (!recipient) {
      throw new NotFoundError('No Vaultify account found for that email address');
    }

    if (recipient.id === requesterId) {
      throw new ValidationError('Cannot share a credential with your own account');
    }

    if (!recipient.ecdhPublicKey) {
      throw new ValidationError(
        'Recipient has not initialized encrypted sharing keys yet. Ask them to unlock their Vaultify vault once.'
      );
    }

    return recipient;
  }

  public static async createShare(senderId: string, input: CreateShareInput) {
    const recipient = await this.getRecipientPublicKey(senderId, input.recipientEmail);
    const sender = await prisma.user.findUnique({
      where: { id: senderId },
      select: { email: true },
    });

    const expiresAt =
      input.expiresInHours && input.expiresInHours > 0
        ? new Date(Date.now() + Math.round(input.expiresInHours * 3600_000))
        : null;

    const share = await prisma.credentialShare.create({
      data: {
        senderId,
        recipientId: recipient.id,
        vaultItemId: input.vaultItemId,
        ephemeralPublicKey: input.ephemeralPublicKey,
        hkdfSalt: input.hkdfSalt,
        iv: input.iv,
        ciphertext: input.ciphertext,
        shareNonce: input.shareNonce,
        senderSummaryBlob: input.senderSummaryBlob,
        expiresAt,
      },
      select: {
        id: true,
        vaultItemId: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
        recipient: {
          select: { id: true, name: true, email: true, keyFingerprint: true },
        },
      },
    });

    await prisma.$transaction([
      prisma.securityEvent.create({
        data: {
          userId: senderId,
          eventType: 'SHARE_CREATED',
          metadata: JSON.stringify({
            shareId: share.id,
            recipientEmail: recipient.email,
            expiresAt: share.expiresAt?.toISOString() ?? null,
          }),
        },
      }),
      prisma.securityEvent.create({
        data: {
          userId: recipient.id,
          eventType: 'SHARE_RECEIVED',
          metadata: JSON.stringify({
            shareId: share.id,
            senderEmail: sender?.email ?? 'unknown',
          }),
        },
      }),
    ]);

    return {
      ...share,
      status: 'active' as ShareStatus,
    };
  }

  public static async listSentShares(senderId: string) {
    const rows = await prisma.credentialShare.findMany({
      where: { senderId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        vaultItemId: true,
        senderSummaryBlob: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
        recipient: {
          select: { id: true, name: true, email: true, keyFingerprint: true },
        },
      },
    });

    return rows.map((row) => ({
      ...row,
      status: computeShareStatus(row.revokedAt, row.expiresAt),
    }));
  }

  public static async listReceivedShares(recipientId: string) {
    const rows = await prisma.credentialShare.findMany({
      where: { recipientId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        ephemeralPublicKey: true,
        hkdfSalt: true,
        iv: true,
        ciphertext: true,
        shareNonce: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
        sender: {
          select: { id: true, name: true, email: true, keyFingerprint: true },
        },
      },
    });

    return rows.map((row) => {
      const status = computeShareStatus(row.revokedAt, row.expiresAt);
      const isActive = status === 'active';
      return {
        id: row.id,
        status,
        sender: row.sender,
        expiresAt: row.expiresAt,
        revokedAt: row.revokedAt,
        createdAt: row.createdAt,
        // Never serve encrypted ciphertext for expired or revoked shares
        ephemeralPublicKey: isActive ? row.ephemeralPublicKey : null,
        hkdfSalt: isActive ? row.hkdfSalt : null,
        iv: isActive ? row.iv : null,
        ciphertext: isActive ? row.ciphertext : null,
        shareNonce: isActive ? row.shareNonce : null,
      };
    });
  }

  public static async revokeShare(senderId: string, shareId: string) {
    if (!UUID_REGEX.test(shareId)) {
      throw new ValidationError('Invalid share identifier');
    }

    const share = await prisma.credentialShare.findUnique({
      where: { id: shareId },
      select: { id: true, senderId: true, recipientId: true, revokedAt: true },
    });

    if (!share) {
      throw new NotFoundError('Share not found');
    }

    if (share.senderId !== senderId) {
      throw new ForbiddenError('Only the share sender can revoke access');
    }

    if (share.revokedAt) {
      return { id: share.id, status: 'revoked' as ShareStatus, revokedAt: share.revokedAt };
    }

    const revokedAt = new Date();
    await prisma.credentialShare.update({
      where: { id: shareId },
      data: {
        revokedAt,
        ciphertext: '',
        ephemeralPublicKey: '',
      },
    });

    await prisma.securityEvent.create({
      data: {
        userId: senderId,
        eventType: 'SHARE_REVOKED',
        metadata: JSON.stringify({ shareId }),
      },
    });

    return { id: share.id, status: 'revoked' as ShareStatus, revokedAt };
  }
}

