import { toast } from '../store/useToastStore';

let clearTimer: any = null;

/**
 * Copies sensitive credential data to clipboard and arms an automatic memory clearing timer
 * to scrub clipboard contents after 30 seconds.
 */
export async function copyToClipboardWithAutoClear(
  text: string,
  label = 'Credential',
  clearAfterSeconds = 30
): Promise<void> {
  if (!text) return;

  try {
    await navigator.clipboard.writeText(text);
    toast.success(
      `${label} Copied`,
      `Clipboard will automatically clear in ${clearAfterSeconds} seconds for your security.`
    );

    if (clearTimer) {
      clearTimeout(clearTimer);
    }

    clearTimer = setTimeout(async () => {
      try {
        // Read current clipboard to see if our text is still there before clearing
        const current = await navigator.clipboard.readText();
        if (current === text) {
          await navigator.clipboard.writeText('');
          toast.info('Clipboard Cleared', 'Sensitive secret scrubbed from clipboard memory.');
        }
      } catch {
        // Fallback clear
        await navigator.clipboard.writeText('').catch(() => {});
      }
    }, clearAfterSeconds * 1000);
  } catch (err) {
    toast.error('Copy Failed', 'Unable to write to clipboard.');
  }
}

