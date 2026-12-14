import type { AuthStatus } from '../../store/useAppStore';

export type AuthRedirectTarget =
  | '/welcome'
  | '/(auth)/two-factor'
  | '/(auth)/unlock'
  | '/(tabs)/dashboard';

/**
 * Resolves the navigation redirect target for the current authentication status
 * and Expo Router route segments, returning null if no redirect is needed.
 */
export function resolveAuthRedirectTarget(
  status: AuthStatus,
  segments: readonly string[]
): AuthRedirectTarget | null {
  if (status === 'booting') return null;

  const rootSeg = segments[0];
  const subSeg = segments[1];
  const isSplashIndex = !rootSeg || rootSeg === 'index';
  const inAuthGroup = rootSeg === '(auth)';

  if (status === 'logged_out') {
    const onWelcome = rootSeg === 'welcome';
    const onPublicAuthForm = inAuthGroup && (subSeg === 'login' || subSeg === 'register');
    if (!onWelcome && !onPublicAuthForm) {
      return '/welcome';
    }
    return null;
  }

  if (status === 'requires_2fa') {
    if (!(inAuthGroup && subSeg === 'two-factor')) {
      return '/(auth)/two-factor';
    }
    return null;
  }

  if (status === 'locked') {
    if (!(inAuthGroup && subSeg === 'unlock')) {
      return '/(auth)/unlock';
    }
    return null;
  }

  if (status === 'unlocked' && (isSplashIndex || rootSeg === 'welcome' || inAuthGroup)) {
    return '/(tabs)/dashboard';
  }

  return null;
}

