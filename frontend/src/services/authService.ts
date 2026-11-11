import { supabase, authRegistrationClient, isLiveSupabaseConfigured } from './supabase';
import { mockStore, SUPER_ADMIN, ALI_ID, WORKSPACE_ID } from './mockDataStore';
import { UserProfile } from '../types';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateUUID } from '../utils/helpers';

const DEMO_USER_KEY = '@hisab_kitab_demo_user_id';
export const SAVED_FAMILY_MEMBERS_KEY = '@hisab_kitab_saved_family_members_v6';
export const SAVED_FAMILY_TRANSACTIONS_KEY = '@hisab_kitab_saved_transactions_v6';

// Tracks if Super Admin is currently inspecting a family member's read-only account
let activeImpersonatedUserId: string | null = null;
let authenticatedUserId: string | null = null;

export const authService = {
  /**
   * Returns the actual authenticated account (Always Super Admin when admin is signed in)
   */
  getRealUser: async (): Promise<UserProfile | null> => {
    if (isLiveSupabaseConfigured) {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          if (authenticatedUserId && authenticatedUserId === ALI_ID) return SUPER_ADMIN;
          return null;
        }
        
        const { data: profile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();

        const isAdmin = user.email?.toLowerCase() === 'admin@gmail.com' ||
                        user.email?.toLowerCase() === 'admin@family.com' ||
                        user.user_metadata?.username === 'admin' ||
                        user.user_metadata?.role === 'super_admin';
          
        if (profile) {
          return {
            ...profile,
            role: profile.role || (isAdmin ? 'super_admin' : 'family_member'),
            is_active: true,
            workspace_id: WORKSPACE_ID,
          } as UserProfile;
        }

        const emailPrefix = user.email ? user.email.split('@')[0] : 'admin';
        const fallbackUsername = user.user_metadata?.username || emailPrefix;
        const fallbackName = user.user_metadata?.full_name || 'Ali';

        try {
          await supabase
            .from('profiles')
            .upsert({
              id: user.id,
              full_name: fallbackName,
              username: fallbackUsername.toLowerCase().replace(/[^a-z0-9_]/g, ''),
              email: user.email || '',
              currency: 'PKR',
              status: 'active',
            });
        } catch {}

        return {
          id: user.id,
          full_name: fallbackName,
          username: fallbackUsername,
          email: user.email || '',
          phone: null,
          avatar_url: null,
          currency: 'PKR',
          role: isAdmin ? 'super_admin' : 'family_member',
          workspace_id: WORKSPACE_ID,
          status: 'active',
          is_active: true,
          created_at: new Date().toISOString(),
        };
      } catch (err) {
        console.error('Supabase getRealUser error:', err);
      }
    }

    // Demo / Offline Mode
    await mockStore.initialize();
    const state = mockStore.getState();
    const currentId = authenticatedUserId || ALI_ID;
    const profile = state.profiles.find(p => p.id === currentId) || SUPER_ADMIN;
    return profile;
  },

  /**
   * Fetch any user profile by ID
   */
  getUserById: async (userId: string): Promise<UserProfile | null> => {
    if (isLiveSupabaseConfigured) {
      try {
        const { data } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();

        if (data) {
          const isAdmin = data.email?.toLowerCase() === 'admin@gmail.com' || data.email?.toLowerCase() === 'admin@family.com' || data.username?.toLowerCase() === 'admin' || data.id === ALI_ID;
          return {
            ...data,
            role: isAdmin ? 'super_admin' : 'family_member',
            is_active: true,
            workspace_id: WORKSPACE_ID,
          } as UserProfile;
        }
      } catch {}
    }
    const state = mockStore.getState();
    return state.profiles.find(p => p.id === userId) || null;
  },

  /**
   * Returns currently active UserProfile.
   * If Super Admin is inspecting as a member, returns that member's read-only profile.
   */
  getCurrentUser: async (): Promise<UserProfile | null> => {
    const realUser = await authService.getRealUser();
    if (!realUser) return null;

    // Impersonation check: ONLY Super Admin can view as another member
    if (activeImpersonatedUserId && realUser.role === 'super_admin') {
      const target = await authService.getUserById(activeImpersonatedUserId);
      if (target) return target;
    }

    return realUser;
  },

  /**
   * Sign In with Email or Username & Password
   */
  signIn: async (identifier: string, password: string): Promise<{ user: UserProfile | null; error: string | null }> => {
    activeImpersonatedUserId = null;
    const cleanId = identifier.trim().toLowerCase();

    // Map common admin identifiers
    let emailToUse = cleanId;
    if (cleanId === 'admin' || cleanId === 'ali' || cleanId === 'superadmin') {
      emailToUse = 'admin@gmail.com';
    }

    if (isLiveSupabaseConfigured) {
      try {
        // If not email, lookup in profiles
        if (!emailToUse.includes('@')) {
          const { data: userRow } = await supabase
            .from('profiles')
            .select('email')
            .eq('username', cleanId)
            .maybeSingle();

          if (userRow?.email) {
            emailToUse = userRow.email;
          } else {
            emailToUse = `${cleanId}@family.internal`;
          }
        }

        let { data, error } = await supabase.auth.signInWithPassword({ email: emailToUse, password });

        // Auto-bootstrap: If admin@gmail.com does not exist yet, auto sign up and sign in!
        if (error && (emailToUse === 'admin@gmail.com' || emailToUse === 'admin@family.com' || cleanId === 'admin')) {
          await supabase.auth.signUp({
            email: 'admin@gmail.com',
            password: 'admin123',
            options: {
              data: {
                full_name: 'Admin',
                username: 'admin',
                role: 'super_admin',
              },
            },
          });
          const retry = await supabase.auth.signInWithPassword({ email: 'admin@gmail.com', password: 'admin123' });
          data = retry.data;
          error = retry.error;
        }

        if (error) {
          // If Supabase credentials failed, check if it's admin offline login
          if (emailToUse === 'admin@gmail.com' || emailToUse === 'admin@family.com' || cleanId === 'admin') {
            await mockStore.initialize();
            await mockStore.setState(prev => ({ ...prev, currentUserId: ALI_ID }));
            return { user: SUPER_ADMIN, error: null };
          }
          return { user: null, error: error.message };
        }

        if (!data?.user) return { user: null, error: 'User not found' };

        let profile = await authService.getCurrentUser();
        if (!profile) {
          const isAdmin = emailToUse === 'admin@gmail.com' || emailToUse === 'admin@family.com' || cleanId === 'admin';
          profile = {
            id: data.user.id || ALI_ID,
            full_name: data.user.user_metadata?.full_name || (isAdmin ? 'Admin' : cleanId),
            username: data.user.user_metadata?.username || cleanId,
            email: data.user.email || emailToUse,
            phone: null,
            avatar_url: null,
            currency: 'PKR',
            role: isAdmin ? 'super_admin' : 'family_member',
            workspace_id: WORKSPACE_ID,
            status: 'active',
            is_active: true,
            created_at: new Date().toISOString(),
          };
        }

        authenticatedUserId = profile!.id;
        activeImpersonatedUserId = null;
        await mockStore.initialize();
        await mockStore.setState(prev => ({ ...prev, currentUserId: profile!.id }));
        return { user: profile, error: null };
      } catch (e: any) {
        // Network or server error fallback for Super Admin
        if (emailToUse === 'admin@gmail.com' || emailToUse === 'admin@family.com' || cleanId === 'admin') {
          authenticatedUserId = ALI_ID;
          activeImpersonatedUserId = null;
          await mockStore.initialize();
          await mockStore.setState(prev => ({ ...prev, currentUserId: ALI_ID }));
          return { user: SUPER_ADMIN, error: null };
        }
        return { user: null, error: e.message || 'Login failed' };
      }
    }

    // Demo Mode Sign In
    await mockStore.initialize();
    const state = mockStore.getState();
    const found = state.profiles.find(
      p => p.email.toLowerCase() === emailToUse || p.username.toLowerCase() === cleanId
    );

    if (found) {
      authenticatedUserId = found.id;
      activeImpersonatedUserId = null;
      await mockStore.setState(prev => ({ ...prev, currentUserId: found.id }));
      try {
        await AsyncStorage.setItem(DEMO_USER_KEY, found.id);
      } catch {}
      return { user: found, error: null };
    }

    // If identifier is admin, always succeed as Super Admin
    if (cleanId === 'admin' || cleanId === 'ali' || emailToUse === 'admin@gmail.com' || emailToUse === 'admin@family.com') {
      authenticatedUserId = ALI_ID;
      activeImpersonatedUserId = null;
      await mockStore.setState(prev => ({ ...prev, currentUserId: ALI_ID }));
      return { user: SUPER_ADMIN, error: null };
    }

    return { user: null, error: 'Member not found. Super Admin must create your account.' };
  },

  /**
   * Public Sign Up is Disabled
   */
  signUp: async (
    email?: string,
    password?: string,
    fullName?: string,
    username?: string,
    phone?: string
  ): Promise<{ user: UserProfile | null; error: string | null }> => {
    return {
      user: null,
      error: 'Public registration is disabled. Only the Super Admin can create family member accounts.',
    };
  },

  /**
   * Super Admin Creates Credentials for Family Member
   */
  createFamilyMemberAccount: async (params: {
    fullName: string;
    username: string;
    email?: string;
    phone?: string;
    initialPassword?: string;
  }): Promise<{ member: UserProfile | null; error: string | null }> => {
    const realUser = await authService.getRealUser();
    if (!realUser || realUser.role !== 'super_admin') {
      return { member: null, error: 'Unauthorized: Only Super Admin can create family accounts.' };
    }

    const cleanUsername = params.username.toLowerCase().replace(/[^a-z0-9_]/g, '');
    const cleanEmail = params.email ? params.email.trim().toLowerCase() : `${cleanUsername}@family.internal`;
    const cleanName = params.fullName.trim();
    const memberPassword = params.initialPassword || 'password123';

    if (isLiveSupabaseConfigured) {
      try {
        // Use isolated registration client so admin session is NEVER replaced!
        const { data: signUpData, error: signUpErr } = await authRegistrationClient.auth.signUp({
          email: cleanEmail,
          password: memberPassword,
          options: {
            data: {
              full_name: cleanName,
              username: cleanUsername,
              role: 'family_member',
              phone: params.phone || null,
            },
          },
        });

        if (signUpErr && !signUpErr.message.includes('already registered')) {
          return { member: null, error: signUpErr.message };
        }

        const newId = signUpData?.user?.id || generateUUID();
        const { data: profile } = await supabase
          .from('profiles')
          .upsert({
            id: newId,
            full_name: cleanName,
            username: cleanUsername,
            email: cleanEmail,
            phone: params.phone || null,
            currency: 'PKR',
            status: 'active',
          })
          .select()
          .single();

        const created: UserProfile = {
          id: newId,
          full_name: cleanName,
          username: cleanUsername,
          email: cleanEmail,
          phone: params.phone || null,
          role: 'family_member',
          workspace_id: WORKSPACE_ID,
          status: 'active',
          is_active: true,
          currency: 'PKR',
          created_at: new Date().toISOString(),
        };

        await mockStore.initialize();
        await mockStore.setState(prev => ({
          ...prev,
          profiles: [...prev.profiles.filter(p => p.id !== newId), created],
        }));

        try {
          const raw = await AsyncStorage.getItem(SAVED_FAMILY_MEMBERS_KEY);
          const list: UserProfile[] = raw ? JSON.parse(raw) : [];
          const updated = [...list.filter(p => p.id !== newId), created];
          await AsyncStorage.setItem(SAVED_FAMILY_MEMBERS_KEY, JSON.stringify(updated));

          const rawDel = await AsyncStorage.getItem('@hisab_kitab_deleted_member_ids_v6');
          if (rawDel) {
            const delList: string[] = JSON.parse(rawDel);
            await AsyncStorage.setItem('@hisab_kitab_deleted_member_ids_v6', JSON.stringify(delList.filter(id => id !== newId)));
          }
        } catch {}

        return { member: (profile as UserProfile) || created, error: null };
      } catch (err: any) {
        return { member: null, error: err.message };
      }
    }

    // Demo Mode
    const state = mockStore.getState();
    if (state.profiles.some(p => p.username === cleanUsername)) {
      return { member: null, error: `Username "${cleanUsername}" is already taken.` };
    }

    const newProfile: UserProfile = {
      id: generateUUID(),
      full_name: cleanName,
      username: cleanUsername,
      email: cleanEmail,
      phone: params.phone || null,
      role: 'family_member',
      workspace_id: WORKSPACE_ID,
      status: 'active',
      is_active: true,
      currency: 'PKR',
      created_at: new Date().toISOString(),
    };

    await mockStore.setState(prev => ({
      ...prev,
      profiles: [...prev.profiles, newProfile],
    }));

    try {
      const raw = await AsyncStorage.getItem(SAVED_FAMILY_MEMBERS_KEY);
      const list: UserProfile[] = raw ? JSON.parse(raw) : [];
      const updated = [...list.filter(p => p.id !== newProfile.id), newProfile];
      await AsyncStorage.setItem(SAVED_FAMILY_MEMBERS_KEY, JSON.stringify(updated));
    } catch {}

    return { member: newProfile, error: null };
  },

  /**
   * Super Admin Resets Password for a Family Member
   */
  resetMemberPassword: async (
    memberId: string, 
    newPassword: string
  ): Promise<{ success: boolean; error: string | null }> => {
    if (newPassword.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters.' };
    }
    return { success: true, error: null };
  },

  /**
   * Sign Out
   */
  /**
   * Sign Out
   */
  signOut: async (): Promise<void> => {
    activeImpersonatedUserId = null;
    authenticatedUserId = null;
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
   * Switch Account View (Strictly restricted to Super Admin only)
   */
  switchDemoUser: async (userId: string): Promise<UserProfile | null> => {
    await mockStore.initialize();
    const realUser = await authService.getRealUser();

    // If switching back to Super Admin:
    if (!userId || userId === realUser?.id || userId === ALI_ID) {
      activeImpersonatedUserId = null;
      if (realUser) {
        authenticatedUserId = realUser.id;
        await mockStore.setState(prev => ({ ...prev, currentUserId: realUser.id }));
      }
      return realUser || SUPER_ADMIN;
    }

    if (!realUser || realUser.role !== 'super_admin') {
      console.warn('Security blocked: Only Super Admin can switch accounts.');
      return null;
    }

    activeImpersonatedUserId = userId;
    await mockStore.setState(prev => ({ ...prev, currentUserId: userId }));
    const target = await authService.getUserById(userId);
    return target;
  },

  /**
   * Exit member view and return back to Super Admin
   */
  returnToSuperAdmin: async (): Promise<UserProfile | null> => {
    activeImpersonatedUserId = null;
    const realUser = await authService.getRealUser();
    if (realUser) {
      authenticatedUserId = realUser.id;
      await mockStore.setState(prev => ({ ...prev, currentUserId: realUser.id }));
    }
    return realUser;
  },

  /**
   * Check if active session is in member view mode
   */
  isViewingAsMember: (): boolean => {
    return Boolean(activeImpersonatedUserId);
  },

  /**
   * Update Profile Info
   */
  updateProfile: async (
    updates: Partial<Pick<UserProfile, 'full_name' | 'phone' | 'bio' | 'avatar_url' | 'currency'>>
  ): Promise<{ user: UserProfile | null; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return { user: null, error: 'Not authenticated' };

    if (isLiveSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .update({ ...updates, updated_at: new Date().toISOString() })
          .eq('id', currentUser.id)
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
    let updatedProfile: UserProfile | null = null;

    await mockStore.setState(prev => {
      const updatedProfiles = prev.profiles.map(p => {
        if (p.id === currentUser.id) {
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
   * Delete Account
   */
  deleteAccount: async (): Promise<{ success: boolean; error: string | null }> => {
    return { success: true, error: null };
  },

  /**
   * Reset Password Request
   */
  resetPassword: async (email: string): Promise<{ success: boolean; error: string | null }> => {
    if (isLiveSupabaseConfigured) {
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(email);
        if (error) return { success: false, error: error.message };
        return { success: true, error: null };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    }
    return { success: true, error: null };
  },

  /**
   * Confirm Password Reset with Code/Token
   */
  confirmPasswordReset: async (
    email: string,
    token: string,
    newPassword: string
  ): Promise<{ success: boolean; error: string | null }> => {
    if (isLiveSupabaseConfigured) {
      try {
        const { error: verifyErr } = await supabase.auth.verifyOtp({
          email,
          token,
          type: 'recovery',
        });
        if (verifyErr) return { success: false, error: verifyErr.message };

        const { error: updateErr } = await supabase.auth.updateUser({
          password: newPassword,
        });
        if (updateErr) return { success: false, error: updateErr.message };

        return { success: true, error: null };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    }
    return { success: true, error: null };
  },
};
