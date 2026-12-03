import { describe, it, expect } from 'vitest';
import { deriveEncryptionKey } from './deriveKey';
import { generateSalt } from './random';
import {
  generateSharingKeyBundle,
  unlockSharingPrivateKey,
  encryptForRecipient,
  decryptFromSender,
  computeKeyFingerprint,
} from './sharing';

describe('Phase 12 Cryptographic Key Exchange & ECIES Sharing Foundation', () => {
  it('generates ECDH P-256 keypair, wraps private key under MEK, and unwraps non-extractably', async () => {
    const mek = await deriveEncryptionKey('SenderMasterPass#2026!', generateSalt(32), 1000);
    const wrongMek = await deriveEncryptionKey('WrongMasterPass#2026!', generateSalt(32), 1000);

    const bundle = await generateSharingKeyBundle(mek, 'user-alice-123');
    expect(bundle.publicKeySpkiBase64.length).toBeGreaterThan(40);
    expect(bundle.keyFingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(bundle.privateKey.extractable).toBe(false);
    expect(await computeKeyFingerprint(bundle.publicKeySpkiBase64)).toBe(bundle.keyFingerprint);

    // Wrong MEK or wrong userId must fail unwrap
    await expect(
      unlockSharingPrivateKey(bundle.encryptedPrivateKey, wrongMek, 'user-alice-123')
    ).rejects.toThrow();
    await expect(
      unlockSharingPrivateKey(bundle.encryptedPrivateKey, mek, 'user-mallory-999')
    ).rejects.toThrow();

    const unwrapped = await unlockSharingPrivateKey(bundle.encryptedPrivateKey, mek, 'user-alice-123');
    expect(unwrapped.extractable).toBe(false);
    expect(unwrapped.algorithm.name).toBe('ECDH');
  });

  it('encrypts credential exclusively for recipient via ephemeral ECDH + HKDF + AES-GCM and rejects tampering/wrong key', async () => {
    const aliceMek = await deriveEncryptionKey('AliceMaster#2026!', generateSalt(32), 1000);
    const bobMek = await deriveEncryptionKey('BobMaster#2026!', generateSalt(32), 1000);
    const eveMek = await deriveEncryptionKey('EveMaster#2026!', generateSalt(32), 1000);

    const aliceKeys = await generateSharingKeyBundle(aliceMek, 'alice-id');
    const bobKeys = await generateSharingKeyBundle(bobMek, 'bob-id');
    const eveKeys = await generateSharingKeyBundle(eveMek, 'eve-id');

    const secretPayload = {
      title: 'Prod AWS Root',
      username: 'ops@example.com',
      password: 'SuperSecret!Value#99',
      url: 'https://aws.amazon.com',
    };

    const envelope = await encryptForRecipient(
      secretPayload,
      bobKeys.publicKeySpkiBase64,
      'bob-id',
      'share'
    );

    expect(envelope.ciphertext).not.toContain('SuperSecret!Value#99');
    expect(envelope.ciphertext).not.toContain('ops@example.com');

    // Bob decrypts successfully
    const bobUnlockedPriv = await unlockSharingPrivateKey(bobKeys.encryptedPrivateKey, bobMek, 'bob-id');
    const decrypted = await decryptFromSender<typeof secretPayload>(
      envelope,
      bobUnlockedPriv,
      'bob-id',
      'share'
    );
    expect(decrypted).toEqual(secretPayload);

    // Alice & Eve cannot decrypt Bob's share
    await expect(
      decryptFromSender(envelope, aliceKeys.privateKey, 'bob-id', 'share')
    ).rejects.toThrow(/Decryption failed/);
    await expect(
      decryptFromSender(envelope, eveKeys.privateKey, 'eve-id', 'share')
    ).rejects.toThrow(/Decryption failed/);

    // Domain separation: share payload cannot be decrypted as emergency payload
    await expect(
      decryptFromSender(envelope, bobUnlockedPriv, 'bob-id', 'emergency')
    ).rejects.toThrow(/Decryption failed/);

    // Tampered ciphertext rejected
    const tampered = {
      ...envelope,
      ciphertext: envelope.ciphertext.slice(0, -4) + 'AAAA',
    };
    await expect(
      decryptFromSender(tampered, bobUnlockedPriv, 'bob-id', 'share')
    ).rejects.toThrow(/Decryption failed/);
  });
});

