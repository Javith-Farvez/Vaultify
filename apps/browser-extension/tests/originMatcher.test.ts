import { describe, it, expect } from 'vitest';
import { matchCredentialToTabUrl, findMatchingCredentials } from '../src/lib/originMatcher';
import { ExtensionCredential } from '../src/types/extension';

describe('Extension Strict Origin & Credential Matching', () => {
  it('matches exact HTTPS origins and rejects loose substring / phishing domains', () => {
    expect(
      matchCredentialToTabUrl('https://github.com/login', 'https://github.com/settings').matched
    ).toBe(true);

    // Substring traps MUST be rejected
    expect(
      matchCredentialToTabUrl('https://github.com', 'https://evil-github.com').matched
    ).toBe(false);
    expect(
      matchCredentialToTabUrl('https://github.com', 'https://github.com.attacker.tld').matched
    ).toBe(false);

    // HTTP downgrade rejected
    expect(
      matchCredentialToTabUrl('https://github.com', 'http://github.com').matched
    ).toBe(false);

    // Non-loopback plain HTTP rejected even if exact match
    expect(
      matchCredentialToTabUrl('http://bank.example.com', 'http://bank.example.com').matched
    ).toBe(false);

    // Localhost HTTP permitted for local dev on matching port ONLY
    expect(
      matchCredentialToTabUrl('http://localhost:5173/login', 'http://localhost:5173/auth').matched
    ).toBe(true);
    expect(
      matchCredentialToTabUrl('http://localhost:5173', 'http://localhost:8080').matched
    ).toBe(false);
  });

  it('handles subdomain matching strictly when enabled and rejects IP / localhost abuse', () => {
    expect(
      matchCredentialToTabUrl('https://example.com', 'https://login.example.com', false).matched
    ).toBe(false);

    const sub = matchCredentialToTabUrl('https://example.com', 'https://login.example.com', true);
    expect(sub.matched).toBe(true);
    expect(sub.matchType).toBe('same_site_subdomain');

    expect(
      matchCredentialToTabUrl('https://192.168.1.1', 'https://192.168.1.2', true).matched
    ).toBe(false);
  });

  it('returns multiple saved accounts matching a single website', () => {
    const creds: ExtensionCredential[] = [
      { id: '1', title: 'GitHub Work', username: 'work@corp.dev', password: 'pw1', url: 'https://github.com', updatedAt: '' },
      { id: '2', title: 'GitHub Personal', username: 'me@home.dev', password: 'pw2', url: 'https://github.com/login', updatedAt: '' },
      { id: '3', title: 'Other Site', username: 'other', password: 'pw3', url: 'https://gitlab.com', updatedAt: '' },
    ];
    const matches = findMatchingCredentials(creds, 'https://github.com/sessions/new');
    expect(matches.map((m) => m.id)).toEqual(['1', '2']);
  });
});

