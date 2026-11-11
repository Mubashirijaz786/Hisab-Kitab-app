import { supabase, isLiveSupabaseConfigured } from './supabase';
import { mockStore } from './mockDataStore';
import { authService } from './authService';
import { Connection, ConnectionRequest, UserProfile } from '../types';
import { generateUUID } from '../utils/helpers';

export const connectionService = {
  /**
   * Search registered users by username or name (privacy-preserving)
   */
  searchUsers: async (query: string): Promise<Pick<UserProfile, 'id' | 'full_name' | 'username' | 'avatar_url'>[]> => {
    const q = query.trim();
    if (!q) return [];

    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return [];

    if (isLiveSupabaseConfigured) {
      const cleanQ = q.replace(/[%,"'()]/g, '').trim();
      if (!cleanQ) return [];

      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name, username, avatar_url')
          .neq('id', currentUser.id)
          .or(`username.ilike.%${cleanQ}%,full_name.ilike.%${cleanQ}%`)
          .limit(20);

        if (error) {
          console.warn('Search users or query failed, trying username ilike fallback:', error.message);
          const { data: fallbackData } = await supabase
            .from('profiles')
            .select('id, full_name, username, avatar_url')
            .neq('id', currentUser.id)
            .ilike('username', `%${cleanQ}%`)
            .limit(20);
          return fallbackData || [];
        }
        return data || [];
      } catch (err) {
        console.error('Search users error:', err);
        return [];
      }
    }

    // Demo Mode
    const state = mockStore.getState();
    const lowerQ = q.toLowerCase();
    return state.profiles
      .filter(p => p.id !== currentUser.id && (
        p.username.toLowerCase().includes(lowerQ) ||
        p.full_name.toLowerCase().includes(lowerQ)
      ))
      .map(p => ({
        id: p.id,
        full_name: p.full_name,
        username: p.username,
        avatar_url: p.avatar_url,
      }));
  },

  /**
   * Get available registered users (excluding current user) without needing to search
   */
  getAvailableUsers: async (): Promise<Pick<UserProfile, 'id' | 'full_name' | 'username' | 'avatar_url'>[]> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return [];

    if (isLiveSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name, username, avatar_url')
          .neq('id', currentUser.id)
          .order('created_at', { ascending: false })
          .limit(50);

        if (error) {
          console.warn('getAvailableUsers error, falling back:', error.message);
          const { data: fallback } = await supabase
            .from('profiles')
            .select('id, full_name, username, avatar_url')
            .neq('id', currentUser.id)
            .limit(50);
          return fallback || [];
        }
        return data || [];
      } catch (err) {
        console.error('getAvailableUsers error:', err);
        return [];
      }
    }

    // Demo Mode
    const state = mockStore.getState();
    return state.profiles
      .filter(p => p.id !== currentUser.id)
      .map(p => ({
        id: p.id,
        full_name: p.full_name,
        username: p.username,
        avatar_url: p.avatar_url,
      }));
  },

  /**
   * Get IDs of users already connected with current user
   */
  getConnectedUserIds: async (): Promise<string[]> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return [];

    if (isLiveSupabaseConfigured) {
      try {
        const { data } = await supabase
          .from('connections')
          .select('user_a_id, user_b_id')
          .or(`user_a_id.eq.${currentUser.id},user_b_id.eq.${currentUser.id}`);
        return (data || []).map((c: any) =>
          c.user_a_id === currentUser.id ? c.user_b_id : c.user_a_id
        );
      } catch {
        return [];
      }
    }

    const state = mockStore.getState();
    return state.connections
      .filter(c => c.user_a_id === currentUser.id || c.user_b_id === currentUser.id)
      .map(c => (c.user_a_id === currentUser.id ? c.user_b_id : c.user_a_id));
  },

  /**
   * Get IDs of users whom current user sent pending request to
   */
  getOutgoingPendingUserIds: async (): Promise<string[]> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return [];

    if (isLiveSupabaseConfigured) {
      try {
        const { data } = await supabase
          .from('connection_requests')
          .select('receiver_id')
          .eq('sender_id', currentUser.id)
          .eq('status', 'pending');
        return (data || []).map((r: any) => r.receiver_id);
      } catch {
        return [];
      }
    }

    const state = mockStore.getState();
    return state.connectionRequests
      .filter(r => r.sender_id === currentUser.id && r.status === 'pending')
      .map(r => r.receiver_id);
  },

  /**
   * Get all active connections for current user
   */
  getConnections: async (): Promise<Connection[]> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return [];

    if (isLiveSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('connections')
          .select(`
            id,
            user_a_id,
            user_b_id,
            created_at,
            user_a:profiles!connections_user_a_id_fkey(id, full_name, username, email, phone, avatar_url, currency, status, created_at),
            user_b:profiles!connections_user_b_id_fkey(id, full_name, username, email, phone, avatar_url, currency, status, created_at)
          `)
          .or(`user_a_id.eq.${currentUser.id},user_b_id.eq.${currentUser.id}`);

        if (error) {
          console.warn('getConnections join query failed, using manual fallback:', error.message);
          const { data: rawConns } = await supabase
            .from('connections')
            .select('id, user_a_id, user_b_id, created_at')
            .or(`user_a_id.eq.${currentUser.id},user_b_id.eq.${currentUser.id}`);

          if (!rawConns || rawConns.length === 0) return [];

          const friendIds = rawConns.map((c: any) => c.user_a_id === currentUser.id ? c.user_b_id : c.user_a_id);
          const { data: friendProfiles } = await supabase
            .from('profiles')
            .select('*')
            .in('id', friendIds);

          const profileMap = new Map((friendProfiles || []).map((p: any) => [p.id, p]));
          return rawConns.map((c: any) => ({
            id: c.id,
            user_a_id: c.user_a_id,
            user_b_id: c.user_b_id,
            friend: profileMap.get(c.user_a_id === currentUser.id ? c.user_b_id : c.user_a_id),
            created_at: c.created_at,
          }));
        }

        return (data || []).map((row: any) => {
          const isUserA = row.user_a_id === currentUser.id;
          const friend = isUserA ? row.user_b : row.user_a;
          return {
            id: row.id,
            user_a_id: row.user_a_id,
            user_b_id: row.user_b_id,
            friend,
            created_at: row.created_at,
          };
        });
      } catch (err) {
        console.error('getConnections error:', err);
        return [];
      }
    }

    // Demo Mode
    const state = mockStore.getState();
    return state.connections
      .filter(c => c.user_a_id === currentUser.id || c.user_b_id === currentUser.id)
      .map(c => {
        const isUserA = c.user_a_id === currentUser.id;
        const friendId = isUserA ? c.user_b_id : c.user_a_id;
        const friend = state.profiles.find(p => p.id === friendId) || c.friend;
        return {
          ...c,
          friend,
        };
      });
  },

  /**
   * Send a Connection Request
   */
  sendConnectionRequest: async (receiverId: string): Promise<{ success: boolean; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return { success: false, error: 'Not authenticated' };

    if (currentUser.id === receiverId) {
      return { success: false, error: 'You cannot connect with yourself.' };
    }

    if (isLiveSupabaseConfigured) {
      // Check existing connection
      const { data: existingConn } = await supabase
        .from('connections')
        .select('id')
        .or(`and(user_a_id.eq.${currentUser.id},user_b_id.eq.${receiverId}),and(user_a_id.eq.${receiverId},user_b_id.eq.${currentUser.id})`)
        .maybeSingle();

      if (existingConn) {
        return { success: false, error: 'Already connected with this user.' };
      }

      // Check existing pending request
      const { data: existingReq } = await supabase
        .from('connection_requests')
        .select('id, status')
        .eq('status', 'pending')
        .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${receiverId}),and(sender_id.eq.${receiverId},receiver_id.eq.${currentUser.id})`)
        .maybeSingle();

      if (existingReq) {
        return { success: false, error: 'A pending connection request already exists.' };
      }

      const { error } = await supabase.from('connection_requests').insert({
        sender_id: currentUser.id,
        receiver_id: receiverId,
        status: 'pending',
      });

      if (error) return { success: false, error: error.message };

      // Send notification to recipient
      try {
        await supabase.from('notifications').insert({
          user_id: receiverId,
          sender_id: currentUser.id,
          title: 'New Connection Request',
          body: `${currentUser.full_name} sent you a connection request.`,
          type: 'connection_request',
        });
      } catch {}

      return { success: true, error: null };
    }

    // Demo Mode
    const state = mockStore.getState();
    const isAlreadyConnected = state.connections.some(c =>
      (c.user_a_id === currentUser.id && c.user_b_id === receiverId) ||
      (c.user_a_id === receiverId && c.user_b_id === currentUser.id)
    );

    if (isAlreadyConnected) {
      return { success: false, error: 'Already connected with this user.' };
    }

    const pendingExists = state.connectionRequests.some(r =>
      r.status === 'pending' &&
      ((r.sender_id === currentUser.id && r.receiver_id === receiverId) ||
       (r.sender_id === receiverId && r.receiver_id === currentUser.id))
    );

    if (pendingExists) {
      return { success: false, error: 'A pending connection request already exists.' };
    }

    const newReq: ConnectionRequest = {
      id: generateUUID(),
      sender_id: currentUser.id,
      receiver_id: receiverId,
      sender: currentUser,
      receiver: state.profiles.find(p => p.id === receiverId),
      status: 'pending',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    await mockStore.setState(prev => ({
      ...prev,
      connectionRequests: [newReq, ...prev.connectionRequests],
    }));

    return { success: true, error: null };
  },

  /**
   * Get Incoming Pending Requests
   */
  getIncomingRequests: async (): Promise<ConnectionRequest[]> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return [];

    if (isLiveSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('connection_requests')
          .select(`
            id,
            sender_id,
            receiver_id,
            status,
            created_at,
            updated_at,
            sender:profiles!connection_requests_sender_id_fkey(*)
          `)
          .eq('receiver_id', currentUser.id)
          .eq('status', 'pending');

        if (error) {
          // Fallback manual join
          const { data: rawReqs } = await supabase
            .from('connection_requests')
            .select('*')
            .eq('receiver_id', currentUser.id)
            .eq('status', 'pending');
          if (!rawReqs || rawReqs.length === 0) return [];

          const senderIds = rawReqs.map((r: any) => r.sender_id);
          const { data: senders } = await supabase.from('profiles').select('*').in('id', senderIds);
          const senderMap = new Map((senders || []).map((s: any) => [s.id, s]));
          return rawReqs.map((r: any) => ({
            ...r,
            sender: senderMap.get(r.sender_id),
          }));
        }
        return (data || []) as unknown as ConnectionRequest[];
      } catch {
        return [];
      }
    }

    // Demo Mode
    const state = mockStore.getState();
    return state.connectionRequests.filter(
      r => r.receiver_id === currentUser.id && r.status === 'pending'
    );
  },

  /**
   * Accept Connection Request
   */
  acceptRequest: async (requestId: string): Promise<{ success: boolean; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return { success: false, error: 'Not authenticated' };

    if (isLiveSupabaseConfigured) {
      const { data: req, error: fetchErr } = await supabase
        .from('connection_requests')
        .select('*')
        .eq('id', requestId)
        .eq('receiver_id', currentUser.id)
        .single();

      if (fetchErr || !req) return { success: false, error: 'Request not found' };

      // Update status
      await supabase
        .from('connection_requests')
        .update({ status: 'accepted', updated_at: new Date().toISOString() })
        .eq('id', requestId);

      // Insert connection with canonical order (user_a_id < user_b_id)
      const userA = req.sender_id < req.receiver_id ? req.sender_id : req.receiver_id;
      const userB = req.sender_id < req.receiver_id ? req.receiver_id : req.sender_id;

      const { error: connErr } = await supabase.from('connections').insert({
        user_a_id: userA,
        user_b_id: userB,
      });

      if (connErr && !connErr.message.includes('unique_connection_pair')) {
        console.error('Insert connection error:', connErr);
      }

      // Notify sender
      try {
        await supabase.from('notifications').insert({
          user_id: req.sender_id,
          sender_id: currentUser.id,
          title: 'Connection Accepted',
          body: `${currentUser.full_name} accepted your connection request!`,
          type: 'connection_accepted',
        });
      } catch {}

      return { success: true, error: null };
    }

    // Demo Mode
    const state = mockStore.getState();
    const req = state.connectionRequests.find(r => r.id === requestId);
    if (!req) return { success: false, error: 'Request not found' };

    const userA = req.sender_id < req.receiver_id ? req.sender_id : req.receiver_id;
    const userB = req.sender_id < req.receiver_id ? req.receiver_id : req.sender_id;
    const friend = state.profiles.find(p => p.id === req.sender_id)!;

    const newConnection: Connection = {
      id: generateUUID(),
      user_a_id: userA,
      user_b_id: userB,
      friend,
      created_at: new Date().toISOString(),
    };

    await mockStore.setState(prev => ({
      ...prev,
      connectionRequests: prev.connectionRequests.map(r => r.id === requestId ? { ...r, status: 'accepted' } : r),
      connections: [newConnection, ...prev.connections],
    }));

    return { success: true, error: null };
  },

  /**
   * Reject Connection Request
   */
  rejectRequest: async (requestId: string): Promise<void> => {
    if (isLiveSupabaseConfigured) {
      await supabase
        .from('connection_requests')
        .update({ status: 'rejected', updated_at: new Date().toISOString() })
        .eq('id', requestId);
      return;
    }

    await mockStore.setState(prev => ({
      ...prev,
      connectionRequests: prev.connectionRequests.map(r => r.id === requestId ? { ...r, status: 'rejected' } : r),
    }));
  },

  /**
   * Remove a Connection
   */
  removeConnection: async (connectionId: string): Promise<void> => {
    if (isLiveSupabaseConfigured) {
      await supabase.from('connections').delete().eq('id', connectionId);
      return;
    }

    await mockStore.setState(prev => ({
      ...prev,
      connections: prev.connections.filter(c => c.id !== connectionId),
    }));
  },
};
