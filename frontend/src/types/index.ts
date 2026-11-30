/**
 * Vaultify Global Frontend Type Definitions
 */

export interface ApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta?: {
    timestamp: string;
    version: string;
  };
}

export interface User {
  id: string;
  name: string;
  email: string;
  twoFactorEnabled?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type VaultItemType = 'login' | 'card' | 'note' | 'identity';

export * from './password';
export * from './notes';
export * from './identity';
export * from './card';
export * from './vault';

export interface VaultItem {
  id: string;
  type: VaultItemType;
  title: string;
  username?: string;
  password?: string;
  url?: string;
  notes?: string;
  tags?: string[];
  favorite?: boolean;
  // Card fields
  cardholderName?: string;
  cardNumber?: string;
  cardExpiry?: string;
  cardExpirationMonth?: string;
  cardExpirationYear?: string;
  cardCvv?: string;
  cardType?: string;
  // Identity fields
  fullName?: string;
  address?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  phone?: string;
  email?: string;
  dateOfBirth?: string;
  category?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EncryptedVaultPayload {
  version: number;
  kdf?: {
    algorithm: string;
    hash: string;
    iterations: number;
    salt: string;
  };
  encryption: {
    algorithm: 'AES-256-GCM';
    iv: string;
    ciphertext: string;
    tag?: string;
    aad?: string;
  };
}

export interface VaultMetadata {
  id: string;
  userId: string;
  version: number;
  encryptedPayload: EncryptedVaultPayload | any;
  createdAt: string;
  updatedAt: string;
}

export interface SessionItem {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  expiresAt: string;
  lastActiveAt?: string;
  createdAt: string;
  isCurrent: boolean;
}

export interface SecurityEventItem {
  id: string;
  eventType: string;
  timestamp: string;
  metadata?: unknown;
}
