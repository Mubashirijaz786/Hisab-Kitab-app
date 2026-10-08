import AsyncStorage from '@react-native-async-storage/async-storage';
import { 
  UserProfile, 
  Connection, 
  ConnectionRequest, 
  ManualContact, 
  Transaction, 
  TransactionEvent, 
  Dispute, 
  AppNotification 
} from '../types';
import { generateUUID } from '../utils/helpers';

const STORAGE_KEY = '@hisab_kitab_store_v3_clean';

export const DEMO_PROFILES: UserProfile[] = [];

interface MockDataState {
  currentUserId: string;
  profiles: UserProfile[];
  connections: Connection[];
  connectionRequests: ConnectionRequest[];
  manualContacts: ManualContact[];
  transactions: Transaction[];
  transactionEvents: TransactionEvent[];
  disputes: Dispute[];
  notifications: AppNotification[];
}

const getInitialSeedState = (): MockDataState => {
  return {
    currentUserId: '',
    profiles: [],
    connections: [],
    connectionRequests: [],
    manualContacts: [],
    transactions: [],
    transactionEvents: [],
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
    } catch {
      // In-memory fallback in Node environment
    }
  },
  removeItem: async (key: string): Promise<void> => {
    try {
      await AsyncStorage.removeItem(key);
    } catch {
      // In-memory fallback
    }
  },
};

class MockStore {
  private state: MockDataState | null = null;
  private listeners: (() => void)[] = [];

  public async initialize(): Promise<MockDataState> {
    if (this.state) return this.state;
    try {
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
