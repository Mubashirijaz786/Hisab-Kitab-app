import { supabase, isLiveSupabaseConfigured } from './supabase';
import { mockStore, DEMO_PROFILES } from './mockDataStore';
import { UserProfile } from '../types';
import AsyncStorage from '@react-native-async-storage/async-storage';

const DEMO_USER_KEY = '@hisab_kitab_demo_user_id';

export const authService = {
  /**
   * Returns currently logged in UserProfile
   */
  getCurrentUser: async (): Promise<UserProfile | null> => {
    if (isLiveSupabaseConfigured) {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return null;
        
        const { data: profile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();
          
        if (profile) return profile as UserProfile;

        // Fallback self-healing: if auth user exists but profile row was missing, upsert it
        const emailPrefix = user.email ? user.email.split('@')[0] : 'user';
        const fallbackUsername = user.user_metadata?.username || `${emailPrefix}_${user.id.slice(0, 4)}`;
        const fallbackName = user.user_metadata?.full_name || user.user_metadata?.name || emailPrefix;

        const { data: createdProfile } = await supabase
          .from('profiles')
          .upsert({
            id: user.id,
            full_name: fallbackName,
            username: fallbackUsername.toLowerCase().replace(/[^a-z0-9_]/g, ''),
            email: user.email || '',
            phone: user.user_metadata?.phone || null,
            avatar_url: user.user_metadata?.avatar_url || null,
            currency: 'PKR',
            status: 'active',
          })
          .select()
          .maybeSingle();

        if (createdProfile) return createdProfile as UserProfile;

        return {
          id: user.id,
          full_name: fallbackName,
          username: fallbackUsername,
          email: user.email || '',
          phone: user.user_metadata?.phone || null,
          avatar_url: null,
          currency: 'PKR',
          status: 'active',
          created_at: new Date().toISOString(),
        };
      } catch (err) {
        console.error('Supabase getCurrentUser error:', err);
        return null;
      }
    }

    // Demo / Offline Mode
    await mockStore.initialize();
    const state = mockStore.getState();
    const currentId = state.currentUserId;
    if (!currentId) return null;
    const profile = state.profiles.find(p => p.id === currentId) || null;
    return profile;
  },

  /**
   * Sign In with Email & Password
   */
  signIn: async (email: string, password: string): Promise<{ user: UserProfile | null; error: string | null }> => {
    if (isLiveSupabaseConfigured) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) return { user: null, error: error.message };
        if (!data.user) return { user: null, error: 'User not found' };

        const profile = await authService.getCurrentUser();
        return { user: profile, error: null };
      } catch (e: any) {
        return { user: null, error: e.message || 'Login failed' };
      }
    }

    // Demo Mode Sign In
    await mockStore.initialize();
    const state = mockStore.getState();
    const found = state.profiles.find(p => p.email.toLowerCase() === email.toLowerCase());
    if (found) {
      await mockStore.setState(prev => ({ ...prev, currentUserId: found.id }));
      try {
        await AsyncStorage.setItem(DEMO_USER_KEY, found.id);
      } catch {}
      return { user: found, error: null };
    }

    // In demo mode, if email is not found, log in as first user or create a temporary profile
    const fallback = state.profiles[0];
    await mockStore.setState(prev => ({ ...prev, currentUserId: fallback.id }));
    return { user: fallback, error: null };
  },

  /**
   * Sign Up with Email, Password, Name, and Username
   */
  signUp: async (
    email: string,
    password: string,
    fullName: string,
    username: string,
    phone?: string
  ): Promise<{ user: UserProfile | null; error: string | null }> => {
    const cleanUsername = username.toLowerCase().replace(/[^a-z0-9_]/g, '');
    const cleanEmail = email.trim().toLowerCase();

    if (isLiveSupabaseConfigured) {
      try {
        // 1. Explicit check: prevent duplicate accounts with the same email
        const { data: existingEmail } = await supabase
          .from('profiles')
          .select('id, email')
          .ilike('email', cleanEmail)
          .maybeSingle();

        if (existingEmail) {
          return {
            user: null,
            error: 'An account with this email address already exists. Please sign in instead.',
          };
        }

        // 2. Explicit check: prevent duplicate usernames
        const { data: existingUser } = await supabase
          .from('profiles')
          .select('id, username')
          .ilike('username', cleanUsername)
          .maybeSingle();

        if (existingUser) {
          return {
            user: null,
            error: `Username "${cleanUsername}" is already taken. Please choose another username.`,
          };
        }

        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: fullName,
              username: cleanUsername,
              phone: phone || null,
            },
          },
        });
        if (error) {
          if (error.message?.toLowerCase().includes('rate limit')) {
            return {
              user: null,
              error: 'Email rate limit exceeded by Supabase. Please disable "Confirm email" in Supabase Dashboard (Authentication -> Providers -> Email) for immediate logins.',
            };
          }
          if (error.message?.toLowerCase().includes('already registered')) {
            return { user: null, error: 'An account with this email already exists. Please sign in instead.' };
          }
          return { user: null, error: error.message };
        }

        if (!data.user) return { user: null, error: 'Sign up failed' };

        // Supabase returns empty identities array if user already exists
        if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          return {
            user: null,
            error: 'An account with this email already exists. Please sign in instead.',
          };
        }

        // Fetch or wait for profile created by Postgres trigger
        let profile: UserProfile | null = null;
        for (let i = 0; i < 5; i++) {
          const { data: p } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', data.user.id)
            .maybeSingle();
          if (p) {
            profile = p as UserProfile;
            break;
          }
          await new Promise(r => setTimeout(r, 400));
        }

        // Fallback manual upsert if trigger was delayed
        if (!profile && data.user) {
          try {
            const { data: pCreated } = await supabase
              .from('profiles')
              .upsert({
                id: data.user.id,
                full_name: fullName,
                username: cleanUsername || `user_${data.user.id.slice(0, 6)}`,
                email,
                phone: phone || null,
                currency: 'PKR',
                status: 'active',
              })
              .select()
              .maybeSingle();

            if (pCreated) profile = pCreated as UserProfile;
          } catch {}
        }

        // Always guarantee a valid profile object if Supabase user was created
        if (!profile && data.user) {
          profile = {
            id: data.user.id,
            full_name: fullName,
            username: cleanUsername || `user_${data.user.id.slice(0, 6)}`,
            email: data.user.email || email,
            phone: phone || null,
            avatar_url: null,
            currency: 'PKR',
            status: 'active',
            created_at: new Date().toISOString(),
          };
        }

        return { user: profile, error: null };
      } catch (e: any) {
        return { user: null, error: e.message || 'Sign up failed' };
      }
    }

    // Demo Mode Sign Up
    await mockStore.initialize();
    const state = mockStore.getState();
    if (state.profiles.some(p => p.email.toLowerCase() === cleanEmail)) {
      return { user: null, error: 'An account with this email address already exists. Please sign in instead.' };
    }
    if (state.profiles.some(p => p.username.toLowerCase() === cleanUsername)) {
      return { user: null, error: `Username "${cleanUsername}" is already taken. Please choose another username.` };
    }

    const newProfile: UserProfile = {
      id: 'usr-' + Date.now().toString(36),
      full_name: fullName,
      username: cleanUsername,
      email: cleanEmail,
      phone: phone || null,
      avatar_url: null,
      currency: 'PKR',
      status: 'active',
      created_at: new Date().toISOString(),
    };

    await mockStore.setState(prev => ({
      ...prev,
      currentUserId: newProfile.id,
      profiles: [...prev.profiles, newProfile],
    }));

    return { user: newProfile, error: null };
  },

  /**
   * Reset Password Request
   */
  resetPassword: async (email: string): Promise<{ success: boolean; error: string | null }> => {
    if (isLiveSupabaseConfigured) {
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
          redirectTo: 'hisabkitab://reset-password',
        });
        return { success: !error, error: error ? error.message : null };
      } catch (err: any) {
        return { success: false, error: err.message || 'Failed to send reset email' };
      }
    }
    return { success: true, error: null };
  },

  /**
   * Verify Recovery OTP and Update Password directly in-app
   */
  confirmPasswordReset: async (
    email: string,
    token: string,
    newPassword: string
  ): Promise<{ success: boolean; error: string | null }> => {
    if (newPassword.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters.' };
    }

    if (isLiveSupabaseConfigured) {
      try {
        const { data, error } = await supabase.auth.verifyOtp({
          email: email.trim().toLowerCase(),
          token: token.trim(),
          type: 'recovery',
        });

        if (error || !data.session) {
          return { success: false, error: error?.message || 'Invalid or expired verification code.' };
        }

        const { error: updateErr } = await supabase.auth.updateUser({
          password: newPassword,
        });

        if (updateErr) {
          return { success: false, error: updateErr.message };
        }

        try {
          await supabase.auth.signOut();
        } catch {}

        return { success: true, error: null };
      } catch (err: any) {
        return { success: false, error: err.message || 'Failed to update password' };
      }
    }

    // Demo Mode
    return { success: true, error: null };
  },

  /**
   * Sign Out
   */
  signOut: async (): Promise<void> => {
    if (isLiveSupabaseConfigured) {
      try {
        await supabase.auth.signOut();
      } catch {}
    }
    await mockStore.initialize();
    await mockStore.setState(prev => ({
      ...prev,
      currentUserId: '',
    }));
    try {
      await AsyncStorage.removeItem(DEMO_USER_KEY);
    } catch {}
  },

  /**
   * Switch Current Demo User (for testing multi-party ledger approvals easily!)
   */
  switchDemoUser: async (userId: string): Promise<UserProfile | null> => {
    await mockStore.initialize();
    const state = mockStore.getState();
    const target = state.profiles.find(p => p.id === userId);
    if (!target) return null;

    await mockStore.setState(prev => ({
      ...prev,
      currentUserId: userId,
    }));
    try {
      await AsyncStorage.setItem(DEMO_USER_KEY, userId);
    } catch {}
    return target;
  },

  /**
   * Update Profile Info
   */
  updateProfile: async (
    updates: Partial<Pick<UserProfile, 'full_name' | 'phone' | 'bio' | 'avatar_url' | 'currency'>>
  ): Promise<{ user: UserProfile | null; error: string | null }> => {
    if (isLiveSupabaseConfigured) {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return { user: null, error: 'Not authenticated' };

        const { data, error } = await supabase
          .from('profiles')
          .update({ ...updates, updated_at: new Date().toISOString() })
          .eq('id', user.id)
          .select()
          .single();

        if (error) return { user: null, error: error.message };
        return { user: data as UserProfile, error: null };
      } catch (e: any) {
        return { user: null, error: e.message };
      }
    }

    // Demo Mode
    await mockStore.initialize();
    const state = mockStore.getState();
    let updatedProfile: UserProfile | null = null;

    await mockStore.setState(prev => {
      const updatedProfiles = prev.profiles.map(p => {
        if (p.id === prev.currentUserId) {
          updatedProfile = { ...p, ...updates, updated_at: new Date().toISOString() };
          return updatedProfile;
        }
        return p;
      });
      return { ...prev, profiles: updatedProfiles };
    });

    return { user: updatedProfile, error: null };
  },

  /**
   * Delete Current User Account and Associated Data
   */
  deleteAccount: async (): Promise<{ success: boolean; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return { success: false, error: 'Not authenticated' };

    const userId = currentUser.id;

    if (isLiveSupabaseConfigured) {
      try {
        // Delete user notifications, connection requests, connections, transactions, manual contacts, and profile
        await supabase.from('notifications').delete().or(`user_id.eq.${userId},sender_id.eq.${userId}`);
        await supabase.from('connection_requests').delete().or(`sender_id.eq.${userId},receiver_id.eq.${userId}`);
        await supabase.from('connections').delete().or(`user_a_id.eq.${userId},user_b_id.eq.${userId}`);
        await supabase.from('transactions').delete().or(`creator_id.eq.${userId},payer_id.eq.${userId},receiver_id.eq.${userId}`);
        await supabase.from('manual_contacts').delete().eq('owner_id', userId);
        await supabase.from('profiles').delete().eq('id', userId);
      } catch (err: any) {
        console.warn('Supabase delete account note:', err);
      }
      try {
        await supabase.auth.signOut();
      } catch {}
    }

    // Demo Mode Cleanup
    await mockStore.initialize();
    await mockStore.setState(prev => ({
      ...prev,
      profiles: prev.profiles.filter(p => p.id !== userId),
      transactions: prev.transactions.filter(
        t => t.creator_id !== userId && t.payer_id !== userId && t.receiver_id !== userId
      ),
      connections: prev.connections.filter(c => c.user_a_id !== userId && c.user_b_id !== userId),
      connectionRequests: prev.connectionRequests.filter(
        r => r.sender_id !== userId && r.receiver_id !== userId
      ),
      manualContacts: prev.manualContacts.filter(m => m.owner_id !== userId),
      notifications: prev.notifications.filter(n => n.user_id !== userId && n.sender_id !== userId),
      currentUserId: '', // Set empty to cleanly log out to Login screen!
    }));

    try {
      await AsyncStorage.removeItem(DEMO_USER_KEY);
    } catch {}

    return { success: true, error: null };
  },
};
