import { supabase, isLiveSupabaseConfigured } from './supabase';
import { mockStore } from './mockDataStore';
import { authService } from './authService';
import { AppNotification } from '../types';

export const notificationService = {
  getNotifications: async (): Promise<AppNotification[]> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return [];

    if (isLiveSupabaseConfigured) {
      const { data, error } = await supabase
        .from('notifications')
        .select(`
          id,
          user_id,
          sender_id,
          title,
          body,
          type,
          data,
          is_read,
          created_at,
          sender:profiles!notifications_sender_id_fkey(*)
        `)
        .eq('user_id', currentUser.id)
        .order('created_at', { ascending: false });

      if (error) return [];
      return (data || []) as unknown as AppNotification[];
    }

    // Demo Mode
    const state = mockStore.getState();
    return state.notifications
      .filter(n => n.user_id === currentUser.id)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  },

  getUnreadCount: async (): Promise<number> => {
    const notifs = await notificationService.getNotifications();
    return notifs.filter(n => !n.is_read).length;
  },

  markAsRead: async (notificationId: string): Promise<void> => {
    if (isLiveSupabaseConfigured) {
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', notificationId);
      return;
    }

    await mockStore.setState(prev => ({
      ...prev,
      notifications: prev.notifications.map(n =>
        n.id === notificationId ? { ...n, is_read: true } : n
      ),
    }));
  },

  markAllAsRead: async (): Promise<void> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return;

    if (isLiveSupabaseConfigured) {
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', currentUser.id);
      return;
    }

    await mockStore.setState(prev => ({
      ...prev,
      notifications: prev.notifications.map(n =>
        n.user_id === currentUser.id ? { ...n, is_read: true } : n
      ),
    }));
  },
};
