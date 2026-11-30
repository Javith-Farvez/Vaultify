import { toast } from '../store/useToastStore';

let clearTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Copies sensitive credential data to the clipboard using navigator.clipboard.writeText()
 * and schedules a best-effort automatic clear after a short delay.
 *
 * Note: Clipboard clearing is best-effort and cannot guarantee removal from OS
 * clipboard history managers or third-party applications that read the clipboard immediately.
 */
export async function copyToClipboardWithAutoClear(
  text: string,
  label = 'Credential',
  clearAfterSeconds = 30
): Promise<boolean> {
  if (!text) return false;

  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    toast.warning(
      'Insecure Context',
      'Clipboard access requires HTTPS or localhost.'
    );
    return false;
  }

  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    toast.error('Copy Failed', 'Clipboard API is unavailable in this browser.');
    return false;
  }

  try {
    await navigator.clipboard.writeText(text);
    // Never include secret values in notifications or logs
    toast.success(
      `${label} Copied`,
      `Best-effort clipboard clear scheduled in ${clearAfterSeconds}s.`
    );

    if (clearTimer) {
      clearTimeout(clearTimer);
    }

    clearTimer = setTimeout(async () => {
      try {
        if (navigator.clipboard?.readText) {
          const current = await navigator.clipboard.readText();
          if (current === text) {
            await navigator.clipboard.writeText('');
          }
        } else {
          await navigator.clipboard.writeText('');
        }
      } catch {
        // Best-effort clear; browsers may restrict background clipboard read/write
      }
    }, clearAfterSeconds * 1000);

    return true;
  } catch {
    toast.error('Copy Failed', 'Unable to write to clipboard.');
    return false;
  }
}
