import React from 'react';
import { TypedVaultList } from '../../src/components/TypedVaultList';

export default function CardsVaultScreen() {
  return (
    <TypedVaultList
      itemType="card"
      title="Cards Vault"
      subtitle="Payment cards encrypted locally with AES-256-GCM"
      emptyLabel="No Payment Cards Stored"
      showBack
    />
  );
}

