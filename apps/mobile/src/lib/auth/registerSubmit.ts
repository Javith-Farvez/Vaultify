import { FieldErrors } from 'react-hook-form';
import { RegisterFormValues } from '../validation/registerSchema';
import { logRegistrationStage } from '../diagnostics/devLogger';

export interface RegisterSubmitCallbacks {
  submittingRef: { current: boolean };
  isBusy: () => boolean;
  setBusy: (busy: boolean) => void;
  setServerError: (msg: string | null) => void;
  setSuccessNotice: (msg: string | null) => void;
  setProgressText: (msg: string | null) => void;
  setShowServerConfig: (open: boolean) => void;
  registerAccount: (input: {
    name: string;
    email: string;
    masterPassword: string;
    onProgress?: (stage: string) => void;
  }) => Promise<void>;
  isUnlocked: () => boolean;
  onNavigateDashboard: () => void;
  yieldUiFrame?: () => Promise<void>;
}

export function extractFirstValidationMessage(
  fieldErrors: FieldErrors<RegisterFormValues>
): string {
  logRegistrationStage('ui.create_account.validation_failed', {
    fields: Object.keys(fieldErrors),
  });
  return (
    fieldErrors.name?.message ||
    fieldErrors.email?.message ||
    fieldErrors.masterPassword?.message ||
    fieldErrors.confirmPassword?.message ||
    'Please check all required registration fields.'
  );
}

const defaultYieldUiFrame = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/**
 * Executes Create Account button submission with duplicate-tap protection,
 * pre-work UI frame yielding, visible error reporting, and guaranteed finally cleanup.
 */
export async function executeCreateAccountSubmit(
  values: RegisterFormValues,
  cb: RegisterSubmitCallbacks
): Promise<boolean> {
  if (cb.submittingRef.current || cb.isBusy()) {
    logRegistrationStage('ui.create_account.duplicate_blocked');
    return false;
  }

  logRegistrationStage('ui.create_account.submit_start');
  cb.submittingRef.current = true;
  cb.setBusy(true);
  cb.setServerError(null);
  cb.setSuccessNotice(null);
  cb.setProgressText('Preparing local security setup...');

  try {
    await (cb.yieldUiFrame ?? defaultYieldUiFrame)();

    await cb.registerAccount({
      name: values.name,
      email: values.email,
      masterPassword: values.masterPassword,
      onProgress: (stage) => cb.setProgressText(stage),
    });

    cb.setSuccessNotice('Account created and encrypted vault ready.');
    if (cb.isUnlocked()) {
      logRegistrationStage('ui.create_account.navigate_dashboard');
      cb.onNavigateDashboard();
    }
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Registration failed';
    logRegistrationStage('ui.create_account.submit_error', { message });
    cb.setServerError(message);
    const lower = message.toLowerCase();
    if (
      lower.includes('server url') ||
      lower.includes('localhost') ||
      lower.includes('unable to reach')
    ) {
      cb.setShowServerConfig(true);
    }
    return false;
  } finally {
    cb.submittingRef.current = false;
    cb.setBusy(false);
    cb.setProgressText(null);
    logRegistrationStage('ui.create_account.submit_finally');
  }
}

