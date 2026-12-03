import { ContentMessage } from '../types/extension';

/**
 * Checks whether an input element is genuinely visible to the user (guards against
 * phishing forms with hidden off-screen or opacity:0 harvesting fields).
 */
export function isVisibleInput(el: HTMLInputElement, doc: Document = document): boolean {
  if (!el || el.disabled || el.readOnly) return false;
  if (el.type === 'hidden') return false;

  const win = doc.defaultView;
  if (win && typeof win.getComputedStyle === 'function') {
    const style = win.getComputedStyle(el);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.opacity === '0'
    ) {
      return false;
    }
  }

  const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
  if (rect && rect.width === 0 && rect.height === 0 && el.offsetParent === null) {
    // Allow synthetic happy-dom test elements where getBoundingClientRect returns all-0
    const isRealLayout = Boolean(doc.body?.getClientRects?.()?.length);
    if (isRealLayout) return false;
  }

  return true;
}

function isUsernameCandidate(el: HTMLInputElement): boolean {
  const type = (el.type || 'text').toLowerCase();
  if (type === 'email') return true;
  if (type !== 'text' && type !== 'tel' && type !== '') return false;

  const hint = `${el.autocomplete || ''} ${el.name || ''} ${el.id || ''} ${el.placeholder || ''}`.toLowerCase();
  if (hint.includes('search') || hint.includes('otp') || hint.includes('code') || hint.includes('captcha')) {
    return false;
  }
  return true;
}

export function detectLoginFields(doc: Document = document): {
  usernameInput: HTMLInputElement | null;
  passwordInput: HTMLInputElement | null;
} {
  const inputs = Array.from(doc.querySelectorAll('input')).filter((el) =>
    isVisibleInput(el, doc)
  );

  const passwordInput =
    inputs.find((el) => el.type.toLowerCase() === 'password') || null;

  if (!passwordInput) {
    const emailOnly = inputs.find((el) => el.type.toLowerCase() === 'email') || null;
    return { usernameInput: emailOnly, passwordInput: null };
  }

  const formInputs = passwordInput.form
    ? Array.from(passwordInput.form.querySelectorAll('input')).filter((el) =>
        isVisibleInput(el, doc)
      )
    : inputs;

  const pwIndex = formInputs.indexOf(passwordInput);
  const candidates = (pwIndex > 0 ? formInputs.slice(0, pwIndex) : formInputs).filter(
    (el) => el !== passwordInput && isUsernameCandidate(el)
  );

  // Pick closest preceding email/username input
  const prioritized =
    [...candidates]
      .reverse()
      .find((el) => {
        const hint = `${el.type} ${el.autocomplete} ${el.name} ${el.id}`.toLowerCase();
        return /email|user|login|account/.test(hint);
      }) || candidates[candidates.length - 1] || null;

  return {
    usernameInput: prioritized,
    passwordInput,
  };
}

function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const proto = Object.getPrototypeOf(input);
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor && typeof descriptor.set === 'function') {
    descriptor.set.call(input, value);
  } else {
    input.value = value;
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * Populates ONLY explicit username and password fields after user-triggered autofill.
 * Never attaches decrypted values to DOM attributes, never dispatches custom page events,
 * and NEVER submits the login form automatically.
 */
export function fillLoginForm(
  username: string,
  password: string,
  doc: Document = document
): { filled: boolean; message: string } {
  const win = doc.defaultView;
  if (win && win !== win.top) {
    return { filled: false, message: 'Blocked autofill inside non-top-level iframe' };
  }

  const { usernameInput, passwordInput } = detectLoginFields(doc);
  if (!usernameInput && !passwordInput) {
    return { filled: false, message: 'No visible login fields found on this page' };
  }

  if (usernameInput && username) {
    setNativeInputValue(usernameInput, username);
  }
  if (passwordInput && password) {
    setNativeInputValue(passwordInput, password);
  }

  return {
    filled: true,
    message: passwordInput
      ? 'Credentials filled cleanly (never auto-submitted)'
      : 'Username filled (no password field visible)',
  };
}

// Register Chrome isolated-world listener when running inside Chromium extension context
if (
  typeof window !== 'undefined' &&
  typeof chrome !== 'undefined' &&
  chrome.runtime?.onMessage &&
  !(window as any).__VAULTIFY_CS_LOADED__
) {
  (window as any).__VAULTIFY_CS_LOADED__ = true;

  chrome.runtime.onMessage.addListener((message: ContentMessage, sender, sendResponse) => {
    // Reject messages not coming from our own extension runtime OR running inside third-party frames
    if (sender.id !== chrome.runtime.id || window !== window.top) {
      sendResponse({ filled: false, message: 'Rejected untrusted sender or nested iframe' });
      return;
    }

    if (message?.type === 'VAULTIFY_CS_DETECT_FORM') {
      const { usernameInput, passwordInput } = detectLoginFields(document);
      sendResponse({
        hasLoginForm: Boolean(usernameInput || passwordInput),
        hasPasswordField: Boolean(passwordInput),
      });
      return;
    }

    if (message?.type === 'VAULTIFY_CS_FILL_FORM') {
      const result = fillLoginForm(message.username || '', message.password || '', document);
      sendResponse(result);
    }
  });
}

