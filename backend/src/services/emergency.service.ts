import prisma from '../config/database.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';
import {
  ConfirmEmergencyGrantInput,
  InviteEmergencyContactInput,
} from '../validators/emergency.validator.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertUuid(id: string) {
  if (!UUID_REGEX.test(id)) {
    throw new ValidationError('Invalid emergency grant identifier');
  }
}

export class EmergencyService {
  private static async refreshElapsedStatus<
    T extends { id: string; status: string; unlocksAt: Date | null }
  >(grant: T): Promise<T> {
    if (
      grant.status === 'REQUESTED' &&
      grant.unlocksAt &&
      grant.unlocksAt.getTime() <= Date.now()
    ) {
      await prisma.emergencyGrant.update({
        where: { id: grant.id },
        data: { status: 'GRANTED', grantedAt: new Date() },
      });
      return { ...grant, status: 'GRANTED' };
    }
    return grant;
  }

  public static async inviteContact(ownerId: string, input: InviteEmergencyContactInput) {
    const contact = await prisma.user.findUnique({
      where: { email: input.contactEmail },
      select: { id: true, name: true, email: true, ecdhPublicKey: true },
    });

    if (!contact) {
      throw new NotFoundError('No Vaultify account found for that email address');
    }

    if (contact.id === ownerId) {
      throw new ValidationError('Cannot designate yourself as an emergency contact');
    }

    const existing = await prisma.emergencyGrant.findFirst({
      where: {
        ownerId,
        contactId: contact.id,
        status: { not: 'REVOKED' },
      },
    });
    if (existing) {
      throw new ConflictError('An active emergency grant already exists for this contact');
    }

    const grant = await prisma.emergencyGrant.create({
      data: {
        ownerId,
        contactId: contact.id,
        waitingPeriodSeconds: input.waitingPeriodSeconds,
        status: 'PENDING_ACCEPTANCE',
      },
      include: {
        contact: {
          select: { id: true, name: true, email: true, ecdhPublicKey: true, keyFingerprint: true },
        },
      },
    });

    await prisma.$transaction([
      prisma.securityEvent.create({
        data: {
          userId: ownerId,
          eventType: 'EMERGENCY_CONTACT_INVITED',
          metadata: JSON.stringify({
            grantId: grant.id,
            contactEmail: contact.email,
            waitingPeriodSeconds: input.waitingPeriodSeconds,
          }),
        },
      }),
      prisma.securityEvent.create({
        data: {
          userId: contact.id,
          eventType: 'EMERGENCY_INVITATION_RECEIVED',
          metadata: JSON.stringify({ grantId: grant.id }),
        },
      }),
    ]);

    return grant;
  }

  public static async listOwnedGrants(ownerId: string) {
    const rows = await prisma.emergencyGrant.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        waitingPeriodSeconds: true,
        authorizedItemCount: true,
        requestedAt: true,
        unlocksAt: true,
        grantedAt: true,
        revokedAt: true,
        createdAt: true,
        contact: {
          select: {
            id: true,
            name: true,
            email: true,
            ecdhPublicKey: true,
            keyFingerprint: true,
          },
        },
      },
    });

    return Promise.all(rows.map((r) => this.refreshElapsedStatus(r)));
  }

  public static async listContactGrants(contactId: string) {
    const rows = await prisma.emergencyGrant.findMany({
      where: { contactId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        waitingPeriodSeconds: true,
        authorizedItemCount: true,
        requestedAt: true,
        unlocksAt: true,
        grantedAt: true,
        revokedAt: true,
        createdAt: true,
        owner: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    return Promise.all(rows.map((r) => this.refreshElapsedStatus(r)));
  }

  public static async acceptInvitation(contactId: string, grantId: string) {
    assertUuid(grantId);
    const grant = await prisma.emergencyGrant.findUnique({
      where: { id: grantId },
      select: { id: true, ownerId: true, contactId: true, status: true },
    });

    if (!grant) throw new NotFoundError('Emergency grant not found');
    if (grant.contactId !== contactId) {
      throw new ForbiddenError('Only the invited emergency contact can accept');
    }
    if (grant.status !== 'PENDING_ACCEPTANCE') {
      throw new ValidationError(`Cannot accept invitation in state ${grant.status}`);
    }

    const contactUser = await prisma.user.findUnique({
      where: { id: contactId },
      select: { ecdhPublicKey: true },
    });
    if (!contactUser?.ecdhPublicKey) {
      throw new ValidationError(
        'Unlock your vault once before accepting so your ECDH sharing public key is initialized.'
      );
    }

    const updated = await prisma.emergencyGrant.update({
      where: { id: grantId },
      data: { status: 'ACCEPTED' },
      select: { id: true, status: true },
    });

    await prisma.securityEvent.create({
      data: {
        userId: grant.ownerId,
        eventType: 'EMERGENCY_CONTACT_ACCEPTED',
        metadata: JSON.stringify({ grantId }),
      },
    });

    return updated;
  }

  public static async confirmAndArmGrant(
    ownerId: string,
    grantId: string,
    input: ConfirmEmergencyGrantInput
  ) {
    assertUuid(grantId);
    const grant = await prisma.emergencyGrant.findUnique({
      where: { id: grantId },
      select: { id: true, ownerId: true, status: true },
    });

    if (!grant) throw new NotFoundError('Emergency grant not found');
    if (grant.ownerId !== ownerId) {
      throw new ForbiddenError('Only the vault owner can authorize emergency vault material');
    }
    if (grant.status !== 'ACCEPTED' && grant.status !== 'CONFIRMED') {
      throw new ValidationError(`Grant must be accepted by the contact before authorization (current: ${grant.status})`);
    }

    const updated = await prisma.emergencyGrant.update({
      where: { id: grantId },
      data: {
        status: 'CONFIRMED',
        authorizedItemCount: input.authorizedItemCount,
        ephemeralPublicKey: input.ephemeralPublicKey,
        hkdfSalt: input.hkdfSalt,
        iv: input.iv,
        grantNonce: input.grantNonce,
        encryptedPayload: input.encryptedPayload,
      },
      select: {
        id: true,
        status: true,
        authorizedItemCount: true,
      },
    });

    await prisma.securityEvent.create({
      data: {
        userId: ownerId,
        eventType: 'EMERGENCY_GRANT_CONFIRMED',
        metadata: JSON.stringify({
          grantId,
          authorizedItemCount: input.authorizedItemCount,
        }),
      },
    });

    return updated;
  }

  public static async requestAccess(contactId: string, grantId: string) {
    assertUuid(grantId);
    const grant = await prisma.emergencyGrant.findUnique({
      where: { id: grantId },
      select: {
        id: true,
        ownerId: true,
        contactId: true,
        status: true,
        waitingPeriodSeconds: true,
      },
    });

    if (!grant) throw new NotFoundError('Emergency grant not found');
    if (grant.contactId !== contactId) {
      throw new ForbiddenError('Only the trusted emergency contact can request access');
    }
    if (grant.status !== 'CONFIRMED') {
      throw new ValidationError(
        `Emergency access cannot be requested in current state (${grant.status})`
      );
    }

    const requestedAt = new Date();
    const unlocksAt = new Date(requestedAt.getTime() + grant.waitingPeriodSeconds * 1000);

    const updated = await prisma.emergencyGrant.update({
      where: { id: grantId },
      data: {
        status: 'REQUESTED',
        requestedAt,
        unlocksAt,
      },
      select: {
        id: true,
        status: true,
        requestedAt: true,
        unlocksAt: true,
      },
    });

    await prisma.securityEvent.create({
      data: {
        userId: grant.ownerId,
        eventType: 'EMERGENCY_ACCESS_REQUESTED',
        metadata: JSON.stringify({
          grantId,
          unlocksAt: unlocksAt.toISOString(),
        }),
      },
    });

    return updated;
  }

  public static async approveRequest(ownerId: string, grantId: string) {
    assertUuid(grantId);
    const grant = await prisma.emergencyGrant.findUnique({
      where: { id: grantId },
      select: { id: true, ownerId: true, contactId: true, status: true },
    });

    if (!grant) throw new NotFoundError('Emergency grant not found');
    if (grant.ownerId !== ownerId) {
      throw new ForbiddenError('Only the vault owner can approve emergency access');
    }
    if (grant.status !== 'REQUESTED' && grant.status !== 'CONFIRMED') {
      throw new ValidationError(`Cannot approve grant in state ${grant.status}`);
    }

    const updated = await prisma.emergencyGrant.update({
      where: { id: grantId },
      data: { status: 'GRANTED', grantedAt: new Date() },
      select: { id: true, status: true, grantedAt: true },
    });

    await prisma.$transaction([
      prisma.securityEvent.create({
        data: {
          userId: ownerId,
          eventType: 'EMERGENCY_ACCESS_APPROVED',
          metadata: JSON.stringify({ grantId }),
        },
      }),
      prisma.securityEvent.create({
        data: {
          userId: grant.contactId,
          eventType: 'EMERGENCY_ACCESS_GRANTED',
          metadata: JSON.stringify({ grantId }),
        },
      }),
    ]);

    return updated;
  }

  public static async rejectRequest(ownerId: string, grantId: string) {
    assertUuid(grantId);
    const grant = await prisma.emergencyGrant.findUnique({
      where: { id: grantId },
      select: { id: true, ownerId: true, contactId: true, status: true },
    });

    if (!grant) throw new NotFoundError('Emergency grant not found');
    if (grant.ownerId !== ownerId) {
      throw new ForbiddenError('Only the vault owner can cancel an emergency request');
    }
    if (grant.status !== 'REQUESTED') {
      throw new ValidationError('No active emergency access request to cancel');
    }

    // Cancel pending request and return grant to armed CONFIRMED state
    const updated = await prisma.emergencyGrant.update({
      where: { id: grantId },
      data: {
        status: 'CONFIRMED',
        requestedAt: null,
        unlocksAt: null,
      },
      select: { id: true, status: true },
    });

    await prisma.securityEvent.create({
      data: {
        userId: ownerId,
        eventType: 'EMERGENCY_ACCESS_CANCELLED',
        metadata: JSON.stringify({ grantId }),
      },
    });

    return updated;
  }

  public static async revokeGrant(ownerId: string, grantId: string) {
    assertUuid(grantId);
    const grant = await prisma.emergencyGrant.findUnique({
      where: { id: grantId },
      select: { id: true, ownerId: true },
    });

    if (!grant) throw new NotFoundError('Emergency grant not found');
    if (grant.ownerId !== ownerId) {
      throw new ForbiddenError('Only the vault owner can revoke this emergency grant');
    }

    const updated = await prisma.emergencyGrant.update({
      where: { id: grantId },
      data: {
        status: 'REVOKED',
        revokedAt: new Date(),
        encryptedPayload: null,
        ephemeralPublicKey: null,
        hkdfSalt: null,
        iv: null,
        grantNonce: null,
        authorizedItemCount: 0,
      },
      select: { id: true, status: true, revokedAt: true },
    });

    await prisma.securityEvent.create({
      data: {
        userId: ownerId,
        eventType: 'EMERGENCY_GRANT_REVOKED',
        metadata: JSON.stringify({ grantId }),
      },
    });

    return updated;
  }

  public static async fetchAuthorizedPayload(contactId: string, grantId: string) {
    assertUuid(grantId);
    const grant = await prisma.emergencyGrant.findUnique({
      where: { id: grantId },
      select: {
        id: true,
        ownerId: true,
        contactId: true,
        status: true,
        unlocksAt: true,
        ephemeralPublicKey: true,
        hkdfSalt: true,
        iv: true,
        grantNonce: true,
        encryptedPayload: true,
      },
    });

    if (!grant) throw new NotFoundError('Emergency grant not found');
    if (grant.contactId !== contactId) {
      throw new ForbiddenError('Access denied: not designated emergency contact');
    }

    const refreshed = await this.refreshElapsedStatus(grant);
    if (refreshed.status !== 'GRANTED') {
      if (refreshed.status === 'REQUESTED' && refreshed.unlocksAt) {
        throw new ForbiddenError(
          `Waiting period has not elapsed yet. Unlocks at ${refreshed.unlocksAt.toISOString()}`
        );
      }
      throw new ForbiddenError(`Emergency payload is not accessible in state ${refreshed.status}`);
    }

    if (!grant.encryptedPayload || !grant.ephemeralPublicKey || !grant.hkdfSalt || !grant.iv) {
      throw new NotFoundError('No encrypted emergency payload attached to grant');
    }

    return {
      id: grant.id,
      ownerId: grant.ownerId,
      status: refreshed.status,
      ephemeralPublicKey: grant.ephemeralPublicKey,
      hkdfSalt: grant.hkdfSalt,
      iv: grant.iv,
      grantNonce: grant.grantNonce,
      encryptedPayload: grant.encryptedPayload,
    };
  }
}

