import { describe, it, expect, vi } from 'vitest';
import { detectLoginFields, fillLoginForm } from '../src/content/index';

describe('Extension Content Script Isolated Autofill', () => {
  it('detects visible login inputs, ignores hidden/search inputs, fills cleanly, and never auto-submits', () => {
    document.body.innerHTML = `
      <form id="searchForm">
        <input type="text" name="q" placeholder="Search site..." />
      </form>
      <form id="loginForm">
        <input type="hidden" name="csrf" value="abc" />
        <input type="text" name="honeypot" style="display: none" />
        <input type="email" id="user_email" name="email" autocomplete="username" />
        <input type="password" id="user_pass" name="password" />
        <button type="submit">Log In</button>
      </form>
    `;

    const form = document.getElementById('loginForm') as HTMLFormElement;
    const submitSpy = vi.fn((e: Event) => e.preventDefault());
    form.addEventListener('submit', submitSpy);

    const detected = detectLoginFields(document);
    expect(detected.usernameInput?.id).toBe('user_email');
    expect(detected.passwordInput?.id).toBe('user_pass');

    const res = fillLoginForm('alice@example.com', 'SuperSecret#2026!', document);
    expect(res.filled).toBe(true);
    expect((document.getElementById('user_email') as HTMLInputElement).value).toBe(
      'alice@example.com'
    );
    expect((document.getElementById('user_pass') as HTMLInputElement).value).toBe(
      'SuperSecret#2026!'
    );

    // Must NEVER auto-submit or leak values into data-* attributes
    expect(submitSpy).not.toHaveBeenCalled();
    expect(document.body.innerHTML).not.toContain('SuperSecret#2026!');
  });

  it('blocks autofill inside non-top-level iframes', () => {
    const fakeDoc = {
      defaultView: { top: {} },
      querySelectorAll: () => [],
    } as unknown as Document;

    const res = fillLoginForm('alice', 'secret', fakeDoc);
    expect(res.filled).toBe(false);
    expect(res.message).toMatch(/iframe/i);
  });
});

