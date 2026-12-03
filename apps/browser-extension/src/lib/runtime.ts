import { ExtensionMessage } from '../types/extension';

export async function sendExtensionMessage<T = any>(message: ExtensionMessage): Promise<T> {
  const response = await chrome.runtime.sendMessage(message);
  if (!response || !response.success) {
    throw new Error(response?.error || 'Extension communication failed');
  }
  return response.data as T;
}

let clipboardTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Copies text to clipboard and schedules best-effort clearing after delaySeconds.
 * Note: In MV3 popups, closing the popup halts popup timers; we explicitly state best-effort semantics.
 */
export async function copyToClipboardBestEffort(
  value: string,
  delaySeconds = 30
): Promise<boolean> {
  if (!value || !navigator?.clipboard?.writeText) return false;
  await navigator.clipboard.writeText(value);
  if (clipboardTimer) clearTimeout(clipboardTimer);
  clipboardTimer = setTimeout(async () => {
    try {
      if (navigator.clipboard.readText) {
        const current = await navigator.clipboard.readText();
        if (current === value) {
          await navigator.clipboard.writeText('');
        }
      } else {
        await navigator.clipboard.writeText('');
      }
    } catch {
      // Best-effort clear; clipboard permissions may block background read/write
    }
  }, delaySeconds * 1000);
  return true;
}

