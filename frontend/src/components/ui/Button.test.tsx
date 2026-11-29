import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Button } from './Button';

describe('Button Component', () => {
  it('renders children correctly', () => {
    render(<Button>Secure Vault</Button>);
    expect(screen.getByRole('button', { name: /secure vault/i })).toBeTruthy();
  });

  it('renders in disabled state when isLoading is true', () => {
    render(<Button isLoading>Generating Key</Button>);
    const btn = screen.getByRole('button');
    expect(btn.hasAttribute('disabled')).toBe(true);
  });
});

