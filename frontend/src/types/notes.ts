import { VaultCategory } from './password';

export interface NoteEntry {
  id: string;
  title: string;
  content: string;
  category: VaultCategory | string;
  tags: string[];
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

