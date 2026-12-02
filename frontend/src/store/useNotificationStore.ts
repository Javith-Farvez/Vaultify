import { create } from 'zustand';

export type SecurityNotificationType =
  | 'weak_password'
  | 'reused_password'
  | 'exposed_password'
  | 'two_factor_disabled'
  | 'new_session'
  | 'security_settings_changed';

export interface SecurityNotification {
  id: string;
  type: SecurityNotificationType;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  read: boolean;
  createdAt: string;
}

interface NotificationState {
  notifications: SecurityNotification[];
  addNotification: (
    n: Omit<SecurityNotification, 'id' | 'read' | 'createdAt'> & { dedupeKey?: string }
  ) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  clearAll: () => void;
}

export const useNotificationStore = create<NotificationState>((set) => ({
  notifications: [],

  addNotification: ({ dedupeKey, ...rest }) =>
    set((state) => {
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

