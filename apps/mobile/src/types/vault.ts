export type VaultItemType = 'login' | 'note' | 'identity' | 'card';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  twoFactorEnabled?: boolean;
  createdAt?: string;
}

export interface EncryptedVaultEnvelope {
  version: number;
  algorithm: 'AES-256-GCM';
  iv: string;
  ciphertext: string;
  tag: string;
  aad?: string;
  encryptedAt: string;
}

export interface PasswordEntry {
  id: string;
  websiteName: string;
  websiteUrl?: string;
  username?: string;
  email?: string;
  password: string;
  category: string;
  notes?: string;
  tags: string[];
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NoteEntry {
  id: string;
  title: string;
  content: string;
  category: string;
  tags: string[];
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface IdentityEntry {
  id: string;
  title: string;
  fullName: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  dateOfBirth?: string;
  category: string;
  notes?: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CardEntry {
  id: string;
  title: string;
  cardholderName: string;
  cardNumber: string;
  expirationMonth: string;
  expirationYear: string;
  cvv: string;
  cardType?: string;
  category: string;
  notes?: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VaultData {
  schemaVersion: 1;
  entries: PasswordEntry[];
  notes: NoteEntry[];
  identities: IdentityEntry[];
  cards: CardEntry[];
  metadata: {
    createdAt: string;
    updatedAt: string;
  };
}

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
  category?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  dateOfBirth?: string;
  cardholderName?: string;
  cardNumber?: string;
  cardExpiry?: string;
  cardExpirationMonth?: string;
  cardExpirationYear?: string;
  cardCvv?: string;
  cardType?: string;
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

export interface MobileSettings {
  apiUrl: string;
  theme: 'dark' | 'light';
  autoLockMinutes: 1 | 5 | 10 | 15 | 30;
  lockOnBackground: boolean;
  screenshotProtection: boolean;
  biometricEnabled: boolean;
  notificationPrefs: {
    enabled: boolean;
    newLogin: boolean;
    securityChanges: boolean;
    sharingEvents: boolean;
    emergencyRequests: boolean;
    syncAlerts: boolean;
  };
}

