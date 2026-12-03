import React from 'react';
import { TypedVaultList } from '../../src/components/TypedVaultList';

export default function SecureNotesScreen() {
  return (
    <TypedVaultList
      itemType="note"
      title="Secure Notes"
      subtitle="End-to-end encrypted private notes"
      emptyLabel="No Secure Notes Yet"
      showBack
    />
  );
}

