import AsyncStorage from '@react-native-async-storage/async-storage';
import { 
  UserProfile, 
  Connection, 
  ConnectionRequest, 
  ManualContact, 
  Transaction, 
  TransactionEvent, 
  Dispute, 
  AppNotification,
  FamilyWorkspace,
  FamilyRelationship,
  FamilyAuditLog
} from '../types';

// Updated storage key to wipe any previous dummy data
const STORAGE_KEY = '@hisab_kitab_single_admin_v7';

export const WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';
export const ALI_ID = 'a7b78265-e57a-4286-8238-3f541ecce813'; // Matches remote Supabase auth ID

// ONLY SINGLE SUPER ADMIN - NO DUMMY USERS
export const SUPER_ADMIN: UserProfile = {
  id: ALI_ID,
  full_name: 'Admin',
  username: 'admin',
  email: 'admin@gmail.com',
  phone: '+92 300 0000000',
  avatar_url: null,
  currency: 'PKR',
  status: 'active',
  role: 'super_admin',
  workspace_id: WORKSPACE_ID,
  is_active: true,
  created_at: new Date().toISOString(),
};

export const DEMO_PROFILES: UserProfile[] = [SUPER_ADMIN];
export const DEMO_RELATIONSHIPS: FamilyRelationship[] = [];

export interface MockDataState {
  currentUserId: string;
  workspace: FamilyWorkspace | null;
  profiles: UserProfile[];
  relationships: FamilyRelationship[];
  connections: Connection[];
  connectionRequests: ConnectionRequest[];
  manualContacts: ManualContact[];
  transactions: Transaction[];
  transactionEvents: TransactionEvent[];
  auditLogs: FamilyAuditLog[];
  disputes: Dispute[];
  notifications: AppNotification[];
}

const getInitialSeedState = (): MockDataState => {
  const workspace: FamilyWorkspace = {
    id: WORKSPACE_ID,
    name: 'Family Financial Office',
    admin_id: ALI_ID,
    currency: 'PKR',
    created_at: new Date().toISOString(),
  };

  return {
    currentUserId: ALI_ID,
    workspace,
    profiles: [SUPER_ADMIN],
    relationships: [],
    connections: [],
    connectionRequests: [],
    manualContacts: [],
    transactions: [],
    transactionEvents: [],
    auditLogs: [],
    disputes: [],
    notifications: [],
  };
};

const safeStorage = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      return await AsyncStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    try {
      await AsyncStorage.setItem(key, value);
    } catch {}
  },
  removeItem: async (key: string): Promise<void> => {
    try {
      await AsyncStorage.removeItem(key);
    } catch {}
  },
};

class MockStore {
  private state: MockDataState | null = null;
  private listeners: (() => void)[] = [];

  public async initialize(): Promise<MockDataState> {
    if (this.state) return this.state;
    try {
      // Purge all legacy version caches from device storage
      const legacyKeys = [
        '@hisab_kitab_single_admin_v5',
        '@hisab_kitab_single_admin_v4',
        '@hisab_kitab_single_admin_v3',
        '@hisab_kitab_single_admin_v2',
        '@hisab_kitab_single_admin_v1',
        '@hisab_kitab_saved_family_members_v5',
        '@hisab_kitab_saved_family_members_v4',
        '@hisab_kitab_saved_family_members_v3',
        '@hisab_kitab_saved_family_members_v2',
        '@hisab_kitab_saved_family_members_v1',
        '@hisab_kitab_saved_transactions_v5',
        '@hisab_kitab_saved_transactions_v4',
        '@hisab_kitab_saved_transactions_v3',
        '@hisab_kitab_saved_transactions_v2',
        '@hisab_kitab_saved_transactions_v1',
      ];
      for (const k of legacyKeys) {
        await safeStorage.removeItem(k);
      }

      const saved = await safeStorage.getItem(STORAGE_KEY);
      if (saved) {
        this.state = JSON.parse(saved);
      } else {
        this.state = getInitialSeedState();
        await this.persist();
      }
    } catch {
      this.state = getInitialSeedState();
    }
    return this.state!;
  }

  public getState(): MockDataState {
    if (!this.state) {
      this.state = getInitialSeedState();
    }
    return this.state;
  }

  public async setState(updater: (prev: MockDataState) => MockDataState) {
    const current = this.getState();
    this.state = updater(current);
    await this.persist();
    this.notify();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private notify() {
    this.listeners.forEach(l => {
      try {
        l();
      } catch (e) {
        console.error('MockStore listener error', e);
      }
    });
  }

  private async persist() {
    try {
      if (this.state) {
        await safeStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      }
    } catch (e) {
      console.error('MockStore persist error', e);
    }
  }

  public async resetToSeed() {
    this.state = getInitialSeedState();
    await this.persist();
    this.notify();
  }
}

export const mockStore = new MockStore();
