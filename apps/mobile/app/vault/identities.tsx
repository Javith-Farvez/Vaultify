import React from 'react';
import { TypedVaultList } from '../../src/components/TypedVaultList';

export default function IdentityVaultScreen() {
  return (
    <TypedVaultList
      itemType="identity"
      title="Identity Vault"
      subtitle="Encrypted personal profiles and contact details"
      emptyLabel="No Identities Stored"
      showBack
    />
  );
}

