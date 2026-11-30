import { VaultCategory } from './password';

export type CardBrand = 'Visa' | 'Mastercard' | 'Amex' | 'Discover' | 'Other';

export interface CardEntry {
  id: string;
  title: string;
  cardholderName: string;
  cardNumber: string;
  expirationMonth: string;
  expirationYear: string;
  cvv?: string;
  cardType: CardBrand | string;
  category: VaultCategory | string;
  notes?: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

