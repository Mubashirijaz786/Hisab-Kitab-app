import React, { createContext, useContext, useState, useEffect } from 'react';
import { UserProfile } from '../types';
import { authService } from '../services/authService';
import { mockStore } from '../services/mockDataStore';

interface AuthContextType {
  user: UserProfile | null;
  realUser: UserProfile | null;
  isViewingAsMember: boolean;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error: string | null }>;
  signUp: (email: string, password: string, fullName: string, username: string, phone?: string) => Promise<{ success: boolean; error: string | null }>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<{ success: boolean; error: string | null }>;
  refreshUser: () => Promise<void>;
  switchDemoUser: (userId: string) => Promise<void>;
  returnToSuperAdmin: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [realUser, setRealUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const isViewingAsMember = Boolean(
    realUser?.role === 'super_admin' && user?.id && user.id !== realUser.id
  );

  const loadUser = async () => {
    try {
      setLoading(true);
      const r = await authService.getRealUser();
      setRealUser(r);
      const u = await authService.getCurrentUser();
      setUser(u);
    } catch (e) {
      console.error('Failed to load user', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUser();

    // Subscribe to mockStore changes in demo mode
    const unsubscribe = mockStore.subscribe(() => {
      authService.getCurrentUser().then(u => setUser(u));
      authService.getRealUser().then(r => setRealUser(r));
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const res = await authService.signIn(email, password);
    if (res.user) {
      setUser(res.user);
      setRealUser(res.user);
      return { success: true, error: null };
    }
    return { success: false, error: res.error };
  };

  const signUp = async (email: string, password: string, fullName: string, username: string, phone?: string) => {
    const res = await authService.signUp(email, password, fullName, username, phone);
    if (res.user) {
      setUser(res.user);
      setRealUser(res.user);
      return { success: true, error: null };
    }
    return { success: false, error: res.error };
  };

  const signOut = async () => {
    await authService.signOut();
    setUser(null);
    setRealUser(null);
  };

  const deleteAccount = async () => {
    const res = await authService.deleteAccount();
    if (res.success) {
      setUser(null);
      setRealUser(null);
    }
    return res;
  };

  const refreshUser = async () => {
    const r = await authService.getRealUser();
    setRealUser(r);
    const u = await authService.getCurrentUser();
    setUser(u);
  };

  const switchDemoUser = async (userId: string) => {
    const u = await authService.switchDemoUser(userId);
    if (u) {
      setUser(u);
    }
  };

  const returnToSuperAdmin = async () => {
    const admin = await authService.returnToSuperAdmin();
    if (admin) {
      setUser(admin);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        realUser,
        isViewingAsMember,
        loading,
        signIn,
        signUp,
        signOut,
        deleteAccount,
        refreshUser,
        switchDemoUser,
        returnToSuperAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
