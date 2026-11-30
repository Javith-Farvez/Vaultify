export type VaultCategory =
  | 'General'
  | 'Work'
  | 'Personal'
  | 'Finance'
  | 'Social'
  | 'Development'
  | 'Shopping'
  | 'Other';

export interface PasswordEntry {
  id: string;
  websiteName: string;
  websiteUrl?: string;
  username?: string;
  email?: string;
  password: string;
  category: VaultCategory | string;
  notes?: string;
  tags: string[];
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

