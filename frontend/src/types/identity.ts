import { VaultCategory } from './password';

export interface IdentityEntry {
  id: string;
  title: string;
  fullName: string;
  dateOfBirth?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  category: VaultCategory | string;
  notes?: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

