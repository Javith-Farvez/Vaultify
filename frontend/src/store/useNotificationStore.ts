import { create } from 'zustand';

export type SecurityNotificationType =
  | 'weak_password'
  | 'reused_password'
  | 'exposed_password'
  | 'two_factor_disabled'
  | 'two_factor_changed'
  | 'new_session'
  | 'new_login'
  | 'security_settings_changed'
  | 'share_event'
  | 'emergency_access'
  | 'vault_sync_failed';

export interface NotificationPreferences {
  newLogin: boolean;
  newSession: boolean;
  twoFactorChanges: boolean;
  sharingEvents: boolean;
  emergencyRequests: boolean;
  syncFailures: boolean;
  weakPasswords: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  newLogin: true,
  newSession: true,
  twoFactorChanges: true,
  sharingEvents: true,
  emergencyRequests: true,
  syncFailures: true,
  weakPasswords: true,
};

export interface SecurityNotification {
  id: string;
  type: SecurityNotificationType;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  read: boolean;
  createdAt: string;
}

function isTypeEnabled(type: SecurityNotificationType, prefs: NotificationPreferences): boolean {
  switch (type) {
    case 'new_login':
      return prefs.newLogin;
    case 'new_session':
      return prefs.newSession;
    case 'two_factor_disabled':
    case 'two_factor_changed':
      return prefs.twoFactorChanges;
    case 'share_event':
      return prefs.sharingEvents;
    case 'emergency_access':
      return prefs.emergencyRequests;
    case 'vault_sync_failed':
      return prefs.syncFailures;
    case 'weak_password':
    case 'reused_password':
    case 'exposed_password':
      return prefs.weakPasswords;
    default:
      return true;
  }
}

interface NotificationState {
  notifications: SecurityNotification[];
  preferences: NotificationPreferences;
  setPreferences: (prefs: Partial<NotificationPreferences>) => void;
  addNotification: (
    n: Omit<SecurityNotification, 'id' | 'read' | 'createdAt'> & { dedupeKey?: string }
  ) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  clearAll: () => void;
}

export const useNotificationStore = create<NotificationState>((set) => ({
  notifications: [],
  preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES },

  setPreferences: (prefs) =>
    set((state) => ({
      preferences: { ...state.preferences, ...prefs },
    })),

  addNotification: ({ dedupeKey, ...rest }) =>
    set((state) => {
      if (!isTypeEnabled(rest.type, state.preferences)) {
        return state;
      }
      const id = dedupeKey || crypto.randomUUID();
      if (dedupeKey && state.notifications.some((n) => n.id === dedupeKey)) {
        return state;
      }
      const item: SecurityNotification = {
        ...rest,
        id,
        read: false,
        createdAt: new Date().toISOString(),
      };
      return {
        notifications: [item, ...state.notifications].slice(0, 30),
      };
    }),

  markAsRead: (id) =>
    set((state) => ({
      notifications: state.notifications.map((n) =>
        n.id === id ? { ...n, read: true } : n
      ),
    })),

  markAllAsRead: () =>
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, read: true })),
    })),

  clearAll: () => set({ notifications: [] }),
}));
