import prisma from '../config/database.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.js';
import { CreateAttachmentInput } from '../validators/attachment.validator.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const MAX_ATTACHMENTS_PER_USER = 25;

export class AttachmentService {
  public static async createAttachment(userId: string, input: CreateAttachmentInput) {
    const existingCount = await prisma.vaultAttachment.count({ where: { userId } });
    if (existingCount >= MAX_ATTACHMENTS_PER_USER) {
      throw new ValidationError(
        `Attachment quota reached (${MAX_ATTACHMENTS_PER_USER} encrypted files maximum per vault)`
      );
    }

    const attachment = await prisma.vaultAttachment.create({
      data: {
        userId,
        vaultItemId: input.vaultItemId,
        encryptedMetadata: input.encryptedMetadata,
        ciphertextBlob: input.ciphertextBlob,
        iv: input.iv,
        encryptedSizeBytes: input.encryptedSizeBytes,
      },
      select: {
        id: true,
        vaultItemId: true,
        encryptedMetadata: true,
        iv: true,
        encryptedSizeBytes: true,
        createdAt: true,
      },
    });

    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: 'ATTACHMENT_UPLOADED',
        metadata: JSON.stringify({
          attachmentId: attachment.id,
          vaultItemId: attachment.vaultItemId,
          encryptedSizeBytes: attachment.encryptedSizeBytes,
        }),
      },
    });

    return attachment;
  }

  public static async listByItem(userId: string, vaultItemId: string) {
    return prisma.vaultAttachment.findMany({
      where: { userId, vaultItemId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        vaultItemId: true,
        encryptedMetadata: true,
        iv: true,
        encryptedSizeBytes: true,
        createdAt: true,
      },
    });
  }

  public static async downloadAttachment(userId: string, attachmentId: string) {
    if (!UUID_REGEX.test(attachmentId)) {
      throw new ValidationError('Invalid attachment identifier');
    }

    const attachment = await prisma.vaultAttachment.findUnique({
      where: { id: attachmentId },
    });

    if (!attachment) throw new NotFoundError('Attachment not found');
    if (attachment.userId !== userId) {
      throw new ForbiddenError('Access denied: attachment belongs to another user');
    }

    return attachment;
  }

  public static async deleteAttachment(userId: string, attachmentId: string) {
    if (!UUID_REGEX.test(attachmentId)) {
      throw new ValidationError('Invalid attachment identifier');
    }

    const attachment = await prisma.vaultAttachment.findUnique({
      where: { id: attachmentId },
      select: { id: true, userId: true, vaultItemId: true },
    });

    if (!attachment) throw new NotFoundError('Attachment not found');
    if (attachment.userId !== userId) {
      throw new ForbiddenError('Access denied: cannot delete another user attachment');
    }

    await prisma.vaultAttachment.delete({ where: { id: attachmentId } });

    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: 'ATTACHMENT_DELETED',
        metadata: JSON.stringify({ attachmentId }),
      },
    });

    return { id: attachmentId, deleted: true };
  }
}

