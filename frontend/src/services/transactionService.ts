import { supabase, isLiveSupabaseConfigured } from './supabase';
import { mockStore, ALI_ID, WORKSPACE_ID } from './mockDataStore';
import { authService, SAVED_FAMILY_TRANSACTIONS_KEY, SAVED_FAMILY_MEMBERS_KEY } from './authService';
import { familyService } from './familyService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { 
  Transaction, 
  TransactionType, 
  FamilyTransactionType,
  TransactionStatus, 
  ManualContactDirection,
  PersonBalanceSummary, 
  OverallBalanceSummary,
  TransactionEvent,
  Dispute,
  UserProfile,
  ManualContact
} from '../types';
import { generateUUID } from '../utils/helpers';

export type { Transaction, TransactionType, FamilyTransactionType };

export interface CreateTransactionParams {
  contactId: string;
  isManual?: boolean;
  direction: 'GIVE' | 'RECEIVE'; // from the perspective of the logged in user or admin
  amount: number;
  type?: TransactionType; // default 'TRANSACTION'
  transaction_type?: FamilyTransactionType;
  date?: string;
  dueDate?: string;
  categoryId?: string;
  notes?: string;
  attachmentUrl?: string;
  parentLoanId?: string;
  settled_tx_ids?: string[];
  settled_period_start?: string;
  settled_period_end?: string;
}

export interface CreateFamilyLoanParams {
  lenderId: string;
  borrowerId: string;
  amount: number;
  date?: string;
  dueDate?: string;
  categoryId?: string;
  notes?: string;
}

export interface CreateFamilyLoansBatchParams {
  lenderId: string;
  borrowerId: string;
  items: Array<{
    amount: number;
    notes?: string;
  }>;
  date?: string;
  dueDate?: string;
  categoryId?: string;
}

export interface CreateFamilyRepaymentParams {
  lenderId: string; // The original lender receiving the repayment
  borrowerId: string; // The borrower returning the funds
  amount: number;
  parentLoanId?: string;
  date?: string;
  notes?: string;
}

export interface TransactionFilters {
  contactId?: string;
  isManual?: boolean;
  type?: TransactionType | 'ALL';
  transaction_type?: FamilyTransactionType | 'ALL';
  status?: TransactionStatus | 'ALL';
  startDate?: string;
  endDate?: string;
  categoryId?: string;
}

const inFlightLocks = new Set<string>();

const acquireLock = (key: string): boolean => {
  if (inFlightLocks.has(key)) return false;
  inFlightLocks.add(key);
  setTimeout(() => {
    inFlightLocks.delete(key);
  }, 1000);
  return true;
};

const releaseLock = (key: string) => {
  inFlightLocks.delete(key);
};

export const transactionService = {
  /**
   * Universal Unified Transactions Fetcher
   * Seamlessly merges:
   * 1. Persistent custom family transactions stored in AsyncStorage
   * 2. In-memory & persisted state from mockStore
   * 3. Live remote Supabase transactions (if configured)
   * Deduplicates by transaction ID, populates member profiles, and preserves void status.
   */
  getUnifiedTransactions: async (): Promise<Transaction[]> => {
    await mockStore.initialize();
    const state = mockStore.getState();

    // 1. Fetch custom saved transactions from AsyncStorage
    let customSavedTxs: Transaction[] = [];
    try {
      const raw = await AsyncStorage.getItem(SAVED_FAMILY_TRANSACTIONS_KEY);
      if (raw) {
        customSavedTxs = JSON.parse(raw);
      }
    } catch {}

    // 2. Fetch from Supabase (if live)
    let remoteTxs: Transaction[] = [];
    if (isLiveSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('transactions')
          .select('*')
          .order('date', { ascending: false });
        if (!error && data) {
          remoteTxs = data as Transaction[];
        }
      } catch {}
    }

    // 3. Merge all sources into map
    const txMap = new Map<string, Transaction>();

    // Remote first
    remoteTxs.forEach(t => {
      txMap.set(t.id, t);
    });

    // Merge mockStore
    (state.transactions || []).forEach(t => {
      if (!txMap.has(t.id)) {
        txMap.set(t.id, t);
      } else {
        const existing = txMap.get(t.id)!;
        if (t.is_voided || t.status === 'cancelled') {
          txMap.set(t.id, { ...existing, is_voided: true, status: 'cancelled' });
        }
      }
    });

    // Merge custom saved transactions (highest priority for offline/fallback writes)
    customSavedTxs.forEach(t => {
      if (!txMap.has(t.id)) {
        txMap.set(t.id, t);
      } else {
        const existing = txMap.get(t.id)!;
        txMap.set(t.id, {
          ...existing,
          ...t,
          is_voided: existing.is_voided || t.is_voided || t.status === 'cancelled' || existing.status === 'cancelled',
        });
      }
    });

    // 4. Enrich transactions with Member Profiles
    const allProfiles = await familyService.getFamilyMembers();
    const pMap = new Map(allProfiles.map(p => [p.id, p]));

    const merged = Array.from(txMap.values()).map(t => {
      const isRepay = t.transaction_type === 'REPAYMENT' || t.type === 'SETTLEMENT';
      const lenderId = t.lender_id || (isRepay ? t.receiver_id : t.payer_id);
      const borrowerId = t.borrower_id || (isRepay ? t.payer_id : t.receiver_id);
      const lender = lenderId ? pMap.get(lenderId) : t.lender;
      const borrower = borrowerId ? pMap.get(borrowerId) : t.borrower;
      const payer = t.payer_id ? pMap.get(t.payer_id) : t.payer;
      const receiver = t.receiver_id ? pMap.get(t.receiver_id) : t.receiver;

      return {
        ...t,
        transaction_type: (isRepay ? 'REPAYMENT' : 'LOAN') as FamilyTransactionType,
        lender_id: lenderId,
        borrower_id: borrowerId,
        lender,
        borrower,
        payer,
        receiver,
        is_voided: t.is_voided === true || t.status === 'cancelled',
      };
    });

    return merged.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  },

  /**
   * Helper to persist multiple transactions into both AsyncStorage & mockStore atomically
   */
  persistTransactionsBatchLocally: async (txs: Transaction[]): Promise<void> => {
    if (!txs || txs.length === 0) return;
    const ids = new Set(txs.map(t => t.id));
    try {
      const raw = await AsyncStorage.getItem(SAVED_FAMILY_TRANSACTIONS_KEY);
      const existing: Transaction[] = raw ? JSON.parse(raw) : [];
      const updated = [...txs, ...existing.filter(t => !ids.has(t.id))];
      await AsyncStorage.setItem(SAVED_FAMILY_TRANSACTIONS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error('AsyncStorage persistTransactionsBatchLocally notice:', e);
    }

    await mockStore.setState(prev => ({
      ...prev,
      transactions: [...txs, ...prev.transactions.filter(t => !ids.has(t.id))],
    }));
  },

  /**
   * Helper to persist a single transaction into both AsyncStorage & mockStore
   */
  persistTransactionLocally: async (tx: Transaction): Promise<void> => {
    return transactionService.persistTransactionsBatchLocally([tx]);
  },

  /**
   * Record a Family Loan (Only Super Admin)
   * Lender gives funds to Borrower.
   */
  createFamilyLoan: async (params: CreateFamilyLoanParams): Promise<{
    transaction: Transaction | null;
    error: string | null;
  }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { transaction: null, error: 'Unauthorized: Only Super Admin can record loans.' };
    }

    const { lenderId, borrowerId, amount, date = new Date().toISOString(), dueDate, categoryId = 'loan', notes } = params;

    if (amount <= 0 || isNaN(amount)) {
      return { transaction: null, error: 'Loan amount must be greater than zero.' };
    }
    if (lenderId === borrowerId) {
      return { transaction: null, error: 'Lender and Borrower must be different family members.' };
    }

    // Find or ensure financial relationship
    let relationshipId: string | null = null;
    const rels = await familyService.getFamilyRelationships();
    const existingRel = rels.find(
      r => (r.member_a_id === lenderId && r.member_b_id === borrowerId) ||
           (r.member_a_id === borrowerId && r.member_b_id === lenderId)
    );

    if (existingRel) {
      relationshipId = existingRel.id;
    } else {
      const createdRel = await familyService.createFamilyRelationship(lenderId, borrowerId);
      if (createdRel.relationship) {
        relationshipId = createdRel.relationship.id;
      }
    }

    const allProfiles = await familyService.getFamilyMembers();
    const lender = allProfiles.find(p => p.id === lenderId);
    const borrower = allProfiles.find(p => p.id === borrowerId);

    const generatedId = generateUUID();
    const createdAt = new Date().toISOString();

    const createdTx: Transaction = {
      id: generatedId,
      creator_id: currentUser.id,
      relationship_id: relationshipId,
      lender_id: lenderId,
      borrower_id: borrowerId,
      payer_id: lenderId,
      receiver_id: borrowerId,
      lender,
      borrower,
      payer: lender,
      receiver: borrower,
      type: 'TRANSACTION',
      transaction_type: 'LOAN',
      amount,
      currency: 'PKR',
      status: 'confirmed',
      date,
      due_date: dueDate || null,
      category_id: categoryId,
      notes: notes ? notes.trim() : null,
      is_voided: false,
      created_at: createdAt,
    };

    if (isLiveSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('transactions')
          .insert({
            creator_id: currentUser.id,
            payer_id: lenderId,
            receiver_id: borrowerId,
            type: 'TRANSACTION',
            amount,
            currency: 'PKR',
            status: 'confirmed',
            date,
            due_date: dueDate || null,
            category_id: categoryId,
            notes: notes ? notes.trim() : null,
          })
          .select()
          .maybeSingle();

        if (error) {
          console.log('Notice: Supabase insert restricted by RLS, saved to local store:', error.message);
        } else if (data) {
          createdTx.id = data.id;
          createdTx.created_at = data.created_at || createdAt;
        }
      } catch (err: any) {
        console.warn('Notice: Supabase create loan caught error:', err);
      }
    }

    await transactionService.persistTransactionLocally(createdTx);

    await familyService.logAudit({
      action: 'create_loan',
      entityType: 'transaction',
      entityId: createdTx.id,
      details: { lenderId, borrowerId, amount },
    });

    return { transaction: createdTx, error: null };
  },

  /**
   * Record Multiple Family Loan Items at Once (Batch Create)
   * Super Admin can record 5-6 items (e.g. groceries, medicine, cash) in a single operation.
   */
  createFamilyLoansBatch: async (params: CreateFamilyLoansBatchParams): Promise<{
    transactions: Transaction[];
    error: string | null;
  }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { transactions: [], error: 'Unauthorized: Only Super Admin can record loans.' };
    }

    const { lenderId, borrowerId, items, date = new Date().toISOString(), dueDate, categoryId = 'loan' } = params;

    if (!items || items.length === 0) {
      return { transactions: [], error: 'Please provide at least one loan item.' };
    }

    const validItems = items.filter(it => it.amount > 0 && !isNaN(it.amount));
    if (validItems.length === 0) {
      return { transactions: [], error: 'Loan amounts must be greater than zero.' };
    }

    if (lenderId === borrowerId) {
      return { transactions: [], error: 'Lender and Borrower must be different family members.' };
    }

    // Find or ensure financial relationship
    let relationshipId: string | null = null;
    const rels = await familyService.getFamilyRelationships();
    const existingRel = rels.find(
      r => (r.member_a_id === lenderId && r.member_b_id === borrowerId) ||
           (r.member_a_id === borrowerId && r.member_b_id === lenderId)
    );

    if (existingRel) {
      relationshipId = existingRel.id;
    } else {
      const createdRel = await familyService.createFamilyRelationship(lenderId, borrowerId);
      if (createdRel.relationship) {
        relationshipId = createdRel.relationship.id;
      }
    }

    const allProfiles = await familyService.getFamilyMembers();
    const lender = allProfiles.find(p => p.id === lenderId);
    const borrower = allProfiles.find(p => p.id === borrowerId);

    const createdTxs: Transaction[] = [];
    const baseDate = date ? new Date(date).toISOString() : new Date().toISOString();

    for (let i = 0; i < validItems.length; i++) {
      const it = validItems[i];
      const generatedId = generateUUID();
      // Keep millisecond ordering so items appear sequentially
      const itemTimestamp = new Date(new Date(baseDate).getTime() + i * 1000).toISOString();

      const createdTx: Transaction = {
        id: generatedId,
        creator_id: currentUser.id,
        relationship_id: relationshipId,
        lender_id: lenderId,
        borrower_id: borrowerId,
        payer_id: lenderId,
        receiver_id: borrowerId,
        lender,
        borrower,
        payer: lender,
        receiver: borrower,
        type: 'TRANSACTION',
        transaction_type: 'LOAN',
        amount: it.amount,
        currency: 'PKR',
        status: 'confirmed',
        date: itemTimestamp,
        due_date: dueDate || null,
        category_id: categoryId,
        notes: it.notes ? it.notes.trim() : null,
        is_voided: false,
        created_at: itemTimestamp,
      };

      if (isLiveSupabaseConfigured) {
        try {
          const { data, error } = await supabase
            .from('transactions')
            .insert({
              creator_id: currentUser.id,
              payer_id: lenderId,
              receiver_id: borrowerId,
              type: 'TRANSACTION',
              amount: it.amount,
              currency: 'PKR',
              status: 'confirmed',
              date: itemTimestamp,
              due_date: dueDate || null,
              category_id: categoryId,
              notes: it.notes ? it.notes.trim() : null,
            })
            .select()
            .maybeSingle();

          if (!error && data) {
            createdTx.id = data.id;
            createdTx.created_at = data.created_at || itemTimestamp;
          }
        } catch (err: any) {
          console.warn('Notice: Supabase create loan item caught error:', err);
        }
      }

      createdTxs.push(createdTx);
    }

    // Persist all transactions locally in one atomic operation
    await transactionService.persistTransactionsBatchLocally(createdTxs);

    for (const tx of createdTxs) {
      await familyService.logAudit({
        action: 'create_loan',
        entityType: 'transaction',
        entityId: tx.id,
        details: { lenderId, borrowerId, amount: tx.amount, notes: tx.notes },
      });
    }

    return { transactions: createdTxs, error: null };
  },

  /**
   * Record a Family Repayment (Only Super Admin)
   * Borrower returns funds to Lender.
   * Prevents repayments exceeding outstanding debt.
   */
  createFamilyRepayment: async (params: CreateFamilyRepaymentParams): Promise<{
    transaction: Transaction | null;
    error: string | null;
  }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { transaction: null, error: 'Unauthorized: Only Super Admin can record repayments.' };
    }

    const { lenderId, borrowerId, amount, parentLoanId, date = new Date().toISOString(), notes } = params;

    if (amount <= 0 || isNaN(amount)) {
      return { transaction: null, error: 'Repayment amount must be greater than zero.' };
    }
    if (lenderId === borrowerId) {
      return { transaction: null, error: 'Lender and Borrower must be different family members.' };
    }

    // Check outstanding balance to prevent over-repayment
    if (parentLoanId) {
      const remainingOnLoan = await transactionService.calculateRemainingLoanBalance(parentLoanId);
      if (amount > remainingOnLoan) {
        return {
          transaction: null,
          error: `Repayment amount (Rs. ${amount.toLocaleString()}) exceeds the outstanding balance on this loan (Rs. ${remainingOnLoan.toLocaleString()}).`,
        };
      }
    } else {
      // Check total directional debt: Borrower owes Lender
      const directionalDebt = await transactionService.getDirectionalOutstanding(lenderId, borrowerId);
      if (amount > directionalDebt) {
        return {
          transaction: null,
          error: `Repayment amount (Rs. ${amount.toLocaleString()}) exceeds total outstanding debt owed (Rs. ${directionalDebt.toLocaleString()}).`,
        };
      }
    }

    // Find relationship
    const rels = await familyService.getFamilyRelationships();
    const existingRel = rels.find(
      r => (r.member_a_id === lenderId && r.member_b_id === borrowerId) ||
           (r.member_a_id === borrowerId && r.member_b_id === lenderId)
    );
    const relationshipId = existingRel?.id || null;

    const allProfiles = await familyService.getFamilyMembers();
    const lender = allProfiles.find(p => p.id === lenderId);
    const borrower = allProfiles.find(p => p.id === borrowerId);

    const generatedId = generateUUID();
    const createdAt = new Date().toISOString();

    const createdTx: Transaction = {
      id: generatedId,
      creator_id: currentUser.id,
      relationship_id: relationshipId,
      lender_id: lenderId,
      borrower_id: borrowerId,
      payer_id: borrowerId, // Borrower pays back
      receiver_id: lenderId, // Lender receives
      lender,
      borrower,
      payer: borrower,
      receiver: lender,
      parent_loan_id: parentLoanId || null,
      type: 'SETTLEMENT',
      transaction_type: 'REPAYMENT',
      amount,
      currency: 'PKR',
      status: 'confirmed',
      date,
      category_id: 'loan',
      notes: notes ? notes.trim() : null,
      is_voided: false,
      created_at: createdAt,
    };

    if (isLiveSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('transactions')
          .insert({
            creator_id: currentUser.id,
            payer_id: borrowerId,
            receiver_id: lenderId,
            type: 'SETTLEMENT',
            amount,
            currency: 'PKR',
            status: 'confirmed',
            date,
            category_id: 'loan',
            notes: notes ? notes.trim() : null,
          })
          .select()
          .maybeSingle();

        if (error) {
          console.log('Notice: Supabase repayment notice, saved to local store:', error.message);
        } else if (data) {
          createdTx.id = data.id;
          createdTx.created_at = data.created_at || createdAt;
        }
      } catch (err: any) {
        console.warn('Notice: Supabase create repayment caught error:', err);
      }
    }

    await transactionService.persistTransactionLocally(createdTx);

    await familyService.logAudit({
      action: 'create_repayment',
      entityType: 'transaction',
      entityId: createdTx.id,
      details: { lenderId, borrowerId, amount, parentLoanId },
    });

    return { transaction: createdTx, error: null };
  },

  /**
   * Void or Reverse an incorrect transaction (Only Super Admin)
   */
  voidTransaction: async (transactionId: string, reason: string): Promise<{
    success: boolean;
    error: string | null;
  }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { success: false, error: 'Unauthorized: Only Super Admin can void transactions.' };
    }

    if (!reason || !reason.trim()) {
      return { success: false, error: 'A void reason is required for audit traceability.' };
    }

    const now = new Date().toISOString();

    if (isLiveSupabaseConfigured) {
      try {
        await supabase
          .from('transactions')
          .update({
            status: 'cancelled',
            updated_at: now,
          })
          .eq('id', transactionId);
      } catch (err: any) {
        console.warn('Notice: Supabase voidTransaction error:', err);
      }
    }

    // Update in AsyncStorage
    try {
      const raw = await AsyncStorage.getItem(SAVED_FAMILY_TRANSACTIONS_KEY);
      if (raw) {
        const existing: Transaction[] = JSON.parse(raw);
        const updated = existing.map(t =>
          t.id === transactionId
            ? {
                ...t,
                is_voided: true,
                void_reason: reason.trim(),
                voided_at: now,
                voided_by_id: currentUser.id,
                status: 'cancelled',
                updated_at: now,
              }
            : t
        );
        await AsyncStorage.setItem(SAVED_FAMILY_TRANSACTIONS_KEY, JSON.stringify(updated));
      }
    } catch {}

    // Update in mockStore
    await mockStore.setState(prev => ({
      ...prev,
      transactions: prev.transactions.map(t =>
        t.id === transactionId
          ? {
              ...t,
              is_voided: true,
              void_reason: reason.trim(),
              voided_at: now,
              voided_by_id: currentUser.id,
              status: 'cancelled',
              updated_at: now,
            }
          : t
      ),
    }));

    await familyService.logAudit({
      action: 'void_transaction',
      entityType: 'transaction',
      entityId: transactionId,
      details: { reason: reason.trim() },
    });

    return { success: true, error: null };
  },

  /**
   * Calculate Remaining Balance on a Specific Loan
   */
  calculateRemainingLoanBalance: async (loanId: string): Promise<number> => {
    const allTxs = await transactionService.getUnifiedTransactions();
    const loan = allTxs.find(t => t.id === loanId && !t.is_voided);
    if (!loan) return 0;

    const repayments = allTxs.filter(
      t => !t.is_voided &&
           (t.transaction_type === 'REPAYMENT' || t.type === 'SETTLEMENT') &&
           ((t.parent_loan_id && t.parent_loan_id === loanId) ||
            (t.payer_id === loan.receiver_id && t.receiver_id === loan.payer_id))
    );

    const totalRepaid = repayments.reduce((s, r) => s + Number(r.amount), 0);
    return Math.max(0, Number(loan.amount) - totalRepaid);
  },

  /**
   * Get Total Directional Outstanding Debt (Lender lent to Borrower)
   */
  getDirectionalOutstanding: async (lenderId: string, borrowerId: string): Promise<number> => {
    const allTxs = await transactionService.getUnifiedTransactions();
    let totalLent = 0;
    let totalRepaid = 0;

    allTxs.forEach(t => {
      if (t.is_voided) return;
      const isRepayment = t.transaction_type === 'REPAYMENT' || t.type === 'SETTLEMENT';
      const lender = t.lender_id || t.payer_id;
      const borrower = t.borrower_id || t.receiver_id;

      if (!isRepayment) {
        if (lender === lenderId && borrower === borrowerId) {
          totalLent += Number(t.amount);
        }
      } else {
        if (t.payer_id === borrowerId && t.receiver_id === lenderId) {
          totalRepaid += Number(t.amount);
        }
      }
    });

    return Math.max(0, totalLent - totalRepaid);
  },

  /**
   * Get List of Active Outstanding Loans between Lender and Borrower
   * Returns each loan with originalAmount, totalRepaid, and remainingBalance (> 0).
   */
  getOutstandingLoansForPair: async (
    lenderId: string,
    borrowerId: string
  ): Promise<Array<{
    loan: Transaction;
    originalAmount: number;
    totalRepaid: number;
    remainingBalance: number;
  }>> => {
    const allTxs = await transactionService.getUnifiedTransactions();
    const candidateLoans = allTxs.filter(
      t =>
        !t.is_voided &&
        (t.transaction_type === 'LOAN' || (!t.transaction_type && t.type === 'TRANSACTION')) &&
        (t.lender_id === lenderId || t.payer_id === lenderId) &&
        (t.borrower_id === borrowerId || t.receiver_id === borrowerId)
    );

    const results: Array<{
      loan: Transaction;
      originalAmount: number;
      totalRepaid: number;
      remainingBalance: number;
    }> = [];

    for (const loan of candidateLoans) {
      const remainingBalance = await transactionService.calculateRemainingLoanBalance(loan.id);
      if (remainingBalance > 0) {
        const originalAmount = Number(loan.amount);
        const totalRepaid = Math.max(0, originalAmount - remainingBalance);
        results.push({
          loan,
          originalAmount,
          totalRepaid,
          remainingBalance,
        });
      }
    }

    return results.sort((a, b) => new Date(a.loan.date).getTime() - new Date(b.loan.date).getTime());
  },

  /**
   * Create Transaction (Used by AddTransactionScreen, compatible with both Super Admin and test harness)
   */
  createTransaction: async (params: CreateTransactionParams): Promise<{ transaction: Transaction | null; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return { transaction: null, error: 'Not authenticated' };

    // Read-only permission check: Family members cannot create financial records
    if (currentUser.role === 'family_member') {
      return { transaction: null, error: 'Unauthorized: Family members have read-only access and cannot create transactions.' };
    }

    const {
      contactId,
      isManual = false,
      direction,
      amount,
      type = 'TRANSACTION',
      date = new Date().toISOString(),
      dueDate,
      categoryId = 'loan',
      notes,
      parentLoanId,
    } = params;

    if (amount <= 0 || isNaN(amount)) {
      return { transaction: null, error: 'Amount must be greater than zero' };
    }

    // Determine lender & borrower
    let lenderId = '';
    let borrowerId = '';

    if (type === 'SETTLEMENT' || params.transaction_type === 'REPAYMENT') {
      // Repayment
      if (direction === 'RECEIVE') {
        // Admin received repayment from contact -> Admin is Lender, Contact is Borrower
        lenderId = currentUser.id;
        borrowerId = contactId;
      } else {
        // Admin gave repayment to contact -> Contact is Lender, Admin is Borrower
        lenderId = contactId;
        borrowerId = currentUser.id;
      }
      return transactionService.createFamilyRepayment({
        lenderId,
        borrowerId,
        amount,
        parentLoanId,
        date,
        notes,
      });
    }

    // Loan:
    if (direction === 'GIVE') {
      lenderId = currentUser.id;
      borrowerId = contactId;
    } else {
      lenderId = contactId;
      borrowerId = currentUser.id;
    }

    return transactionService.createFamilyLoan({
      lenderId,
      borrowerId,
      amount,
      date,
      dueDate,
      categoryId,
      notes,
    });
  },

  /**
   * Update an existing transaction (Only Super Admin)
   */
  updateTransaction: async (
    transactionId: string,
    updates: {
      amount?: number;
      categoryId?: string;
      notes?: string;
      date?: string;
    }
  ): Promise<{ success: boolean; transaction: Transaction | null; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { success: false, transaction: null, error: 'Unauthorized: Only Super Admin can edit transactions.' };
    }

    if (updates.amount !== undefined && (isNaN(updates.amount) || updates.amount <= 0)) {
      return { success: false, transaction: null, error: 'Amount must be greater than zero' };
    }

    const now = new Date().toISOString();

    if (isLiveSupabaseConfigured) {
      try {
        const payload: any = { updated_at: now, is_edited: true };
        if (updates.amount !== undefined) payload.amount = updates.amount;
        if (updates.categoryId !== undefined) payload.category_id = updates.categoryId;
        if (updates.notes !== undefined) payload.notes = updates.notes ? updates.notes.trim() : null;
        if (updates.date !== undefined) payload.date = updates.date;

        await supabase
          .from('transactions')
          .update(payload)
          .eq('id', transactionId);
      } catch (err: any) {
        console.warn('Notice: Remote transaction update notice:', err.message);
      }
    }

    // Update in AsyncStorage
    let updatedTx: Transaction | null = null;
    try {
      const raw = await AsyncStorage.getItem(SAVED_FAMILY_TRANSACTIONS_KEY);
      if (raw) {
        const existing: Transaction[] = JSON.parse(raw);
        const updated = existing.map(t => {
          if (t.id === transactionId) {
            updatedTx = {
              ...t,
              ...(updates.amount !== undefined ? { amount: updates.amount } : {}),
              ...(updates.categoryId !== undefined ? { category_id: updates.categoryId } : {}),
              ...(updates.notes !== undefined ? { notes: updates.notes ? updates.notes.trim() : null } : {}),
              ...(updates.date !== undefined ? { date: updates.date } : {}),
              is_edited: true,
              updated_at: now,
            };
            return updatedTx;
          }
          return t;
        });
        await AsyncStorage.setItem(SAVED_FAMILY_TRANSACTIONS_KEY, JSON.stringify(updated));
      }
    } catch {}

    // Update in mockStore
    const state = mockStore.getState();
    const existingMock = state.transactions.find(t => t.id === transactionId);
    if (!updatedTx && existingMock) {
      updatedTx = {
        ...existingMock,
        ...(updates.amount !== undefined ? { amount: updates.amount } : {}),
        ...(updates.categoryId !== undefined ? { category_id: updates.categoryId } : {}),
        ...(updates.notes !== undefined ? { notes: updates.notes ? updates.notes.trim() : null } : {}),
        ...(updates.date !== undefined ? { date: updates.date } : {}),
        is_edited: true,
        updated_at: now,
      };
    }

    await mockStore.setState(prev => ({
      ...prev,
      transactions: prev.transactions.map(t => (t.id === transactionId ? (updatedTx || t) : t)),
    }));

    await familyService.logAudit({
      action: 'edit_transaction',
      entityType: 'transaction',
      entityId: transactionId,
      details: updates,
    });

    return { success: true, transaction: updatedTx, error: null };
  },

  /**
   * Get all transactions involving current user and contact, with running balance computed
   * Strict Privacy: If family member, can only access if they participate in the relationship!
   * Super Admin: Sees member's complete transactions or mutual link between A and B!
   */
  getPersonTransactions: async (
    contactId: string,
    isManual?: boolean,
    options?: { memberAId?: string; memberBId?: string },
    targetViewerUser?: UserProfile
  ): Promise<Transaction[]> => {
    const currentUser = targetViewerUser || (await authService.getCurrentUser());
    if (!currentUser) return [];

    // Privacy rule check for family members
    if (currentUser.role !== 'super_admin' && contactId !== currentUser.id) {
      const rels = await familyService.getFamilyRelationships();
      const connected = rels.some(
        r => (r.member_a_id === currentUser.id && r.member_b_id === contactId) ||
             (r.member_b_id === currentUser.id && r.member_a_id === contactId)
      );
      if (!connected) {
        const allTransCheck = await transactionService.getUnifiedTransactions();
        const hasMutual = allTransCheck.some(t =>
          !t.is_voided &&
          ((t.lender_id === currentUser.id && t.borrower_id === contactId) ||
           (t.lender_id === contactId && t.borrower_id === currentUser.id) ||
           (t.payer_id === currentUser.id && t.receiver_id === contactId) ||
           (t.payer_id === contactId && t.receiver_id === currentUser.id))
        );
        if (!hasMutual) {
          return []; // Access denied to other family members' private connections
        }
      }
    }

    const allTrans = await transactionService.getUnifiedTransactions();
    let filtered: Transaction[] = [];

    const memberA = options?.memberAId;
    const memberB = options?.memberBId;

    if (memberA && memberB) {
      // Viewing a specific mutual relationship pair
      filtered = allTrans.filter(
        t => !t.is_voided && (
          (t.lender_id === memberA && t.borrower_id === memberB) ||
          (t.lender_id === memberB && t.borrower_id === memberA) ||
          (t.payer_id === memberA && t.receiver_id === memberB) ||
          (t.payer_id === memberB && t.receiver_id === memberA)
        )
      );
    } else if (currentUser.role === 'super_admin') {
      // Super Admin viewing a member's complete ledger (all records involving this member)
      filtered = allTrans.filter(
        t => !t.is_voided && (
          t.lender_id === contactId ||
          t.borrower_id === contactId ||
          t.payer_id === contactId ||
          t.receiver_id === contactId
        )
      );
    } else {
      // Regular family member viewing their shared ledger with contactId
      filtered = allTrans.filter(
        t => !t.is_voided && (
          (t.payer_id === currentUser.id && t.receiver_id === contactId) ||
          (t.payer_id === contactId && t.receiver_id === currentUser.id) ||
          (t.lender_id === currentUser.id && t.borrower_id === contactId) ||
          (t.lender_id === contactId && t.borrower_id === currentUser.id)
        )
      );
    }

    filtered.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    // Perspective ID:
    // If Super Admin viewing Member X -> perspective is Member X
    // If regular family member -> perspective is currentUser
    const perspectiveId = (currentUser.role === 'super_admin') ? contactId : currentUser.id;

    // For loans, calculate repayment status
    const allRepayments = allTrans.filter(
      r => !r.is_voided && (r.transaction_type === 'REPAYMENT' || r.type === 'SETTLEMENT')
    );

    let running = 0;
    const withRunning = filtered.map(t => {
      const isRepayment = t.transaction_type === 'REPAYMENT' || t.type === 'SETTLEMENT';
      const amt = Number(t.amount);

      const isLender = t.lender_id === perspectiveId || t.payer_id === perspectiveId;
      const isBorrower = t.borrower_id === perspectiveId || t.receiver_id === perspectiveId;

      if (!isRepayment) {
        if (isLender) {
          running += amt;
        } else if (isBorrower) {
          running -= amt;
        }
      } else {
        if (t.receiver_id === perspectiveId || t.lender_id === perspectiveId) {
          running -= amt;
        } else if (t.payer_id === perspectiveId || t.borrower_id === perspectiveId) {
          running += amt;
        }
      }

      let repaid_amount = 0;
      let remaining_amount = amt;
      let loan_status: 'PAID' | 'PARTIAL' | 'UNPAID' | undefined = undefined;

      if (!isRepayment) {
        const directRepayments = allRepayments.filter(r => r.parent_loan_id === t.id);
        if (directRepayments.length > 0) {
          repaid_amount = directRepayments.reduce((sum, r) => sum + Number(r.amount), 0);
        } else {
          // If no parent_loan_id is specified, check settlements between borrower and lender
          const pairRepayments = allRepayments.filter(
            r => (r.payer_id === (t.borrower_id || t.receiver_id) && r.receiver_id === (t.lender_id || t.payer_id))
          );
          repaid_amount = pairRepayments.reduce((sum, r) => sum + Number(r.amount), 0);
        }
        remaining_amount = Math.max(0, amt - repaid_amount);
        if (repaid_amount >= amt) {
          loan_status = 'PAID';
        } else if (repaid_amount > 0) {
          loan_status = 'PARTIAL';
        } else {
          loan_status = 'UNPAID';
        }
      }

      return {
        ...t,
        running_balance: running,
        repaid_amount,
        remaining_amount,
        loan_status,
      };
    });

    return withRunning.reverse();
  },

  /**
   * Get Balance Summary for a specific person
   */
  getPersonBalanceSummary: async (
    contactId: string,
    isManual?: boolean,
    options?: { memberAId?: string; memberBId?: string },
    targetViewerUser?: UserProfile
  ): Promise<PersonBalanceSummary | null> => {
    const currentUser = targetViewerUser || (await authService.getCurrentUser());
    if (!currentUser) return null;

    const allMembers = await familyService.getFamilyMembers();
    const isTargetAdmin = contactId === ALI_ID || allMembers.find(m => m.id === contactId)?.role === 'super_admin';

    // Privacy check: Super Admin or Family Head is always accessible to family members
    if (currentUser.role !== 'super_admin' && contactId !== currentUser.id && !isTargetAdmin) {
      const rels = await familyService.getFamilyRelationships();
      const connected = rels.some(
        r => (r.member_a_id === currentUser.id && r.member_b_id === contactId) ||
             (r.member_b_id === currentUser.id && r.member_a_id === contactId)
      );
      if (!connected) {
        const allTransCheck = await transactionService.getUnifiedTransactions();
        const hasMutual = allTransCheck.some(t =>
          !t.is_voided &&
          ((t.lender_id === currentUser.id && t.borrower_id === contactId) ||
           (t.lender_id === contactId && t.borrower_id === currentUser.id) ||
           (t.payer_id === currentUser.id && t.receiver_id === contactId) ||
           (t.payer_id === contactId && t.receiver_id === currentUser.id))
        );
        if (!hasMutual) return null;
      }
    }

    let contactProfile: UserProfile | null = allMembers.find(p => p.id === contactId) || null;

    if (!contactProfile && isLiveSupabaseConfigured) {
      try {
        const { data } = await supabase.from('profiles').select('*').eq('id', contactId).maybeSingle();
        contactProfile = data as UserProfile | null;
      } catch {}
    }

    if (!contactProfile) {
      const state = mockStore.getState();
      contactProfile = state.profiles.find(p => p.id === contactId) || null;
    }

    if (!contactProfile) {
      try {
        const raw = await AsyncStorage.getItem(SAVED_FAMILY_MEMBERS_KEY);
        if (raw) {
          const list: UserProfile[] = JSON.parse(raw);
          contactProfile = list.find(p => p.id === contactId) || null;
        }
      } catch {}
    }

    if (!contactProfile) {
      const allTrans = await transactionService.getUnifiedTransactions();
      const matchTx = allTrans.find(t => 
        (t.borrower_id === contactId && t.borrower?.full_name) ||
        (t.lender_id === contactId && t.lender?.full_name) ||
        (t.receiver_id === contactId && t.receiver?.full_name) ||
        (t.payer_id === contactId && t.payer?.full_name)
      );
      if (matchTx) {
        const pObj = (matchTx.borrower_id === contactId ? matchTx.borrower : null) ||
                     (matchTx.lender_id === contactId ? matchTx.lender : null) ||
                     (matchTx.receiver_id === contactId ? matchTx.receiver : null) ||
                     (matchTx.payer_id === contactId ? matchTx.payer : null);
        if (pObj) contactProfile = pObj;
      }
    }

    if (!contactProfile) {
      if (contactId === ALI_ID) {
        contactProfile = {
          id: ALI_ID,
          full_name: 'Admin',
          username: 'admin',
          email: 'admin@gmail.com',
          role: 'super_admin',
          currency: 'PKR',
          is_active: true,
          status: 'active',
          created_at: new Date().toISOString(),
        };
      } else {
        contactProfile = {
          id: contactId,
          full_name: 'Family Member',
          username: 'member',
          email: '',
          role: 'family_member',
          currency: 'PKR',
          is_active: true,
          status: 'active',
          created_at: new Date().toISOString(),
        };
      }
    }

    const finalProfile: UserProfile = contactProfile;

    const txs = await transactionService.getPersonTransactions(contactId, isManual, options, currentUser);

    const perspectiveId = (currentUser.role === 'super_admin') ? contactId : currentUser.id;

    let loansGiven = 0;
    let repaymentsReceived = 0;
    let loansTaken = 0;
    let repaymentsPaid = 0;

    txs.forEach(t => {
      const isRepayment = t.transaction_type === 'REPAYMENT' || t.type === 'SETTLEMENT';
      const amt = Number(t.amount);

      const isLender = t.lender_id === perspectiveId || t.payer_id === perspectiveId;
      const isBorrower = t.borrower_id === perspectiveId || t.receiver_id === perspectiveId;

      if (!isRepayment) {
        if (isLender) {
          loansGiven += amt;
        } else if (isBorrower) {
          loansTaken += amt;
        }
      } else {
        if (t.receiver_id === perspectiveId || t.lender_id === perspectiveId) {
          repaymentsReceived += amt;
        } else if (t.payer_id === perspectiveId || t.borrower_id === perspectiveId) {
          repaymentsPaid += amt;
        }
      }
    });

    const receivable = Math.max(0, loansGiven - repaymentsReceived);
    const payable = Math.max(0, loansTaken - repaymentsPaid);
    const netBalance = receivable - payable;

    return {
      id: contactId,
      name: finalProfile.full_name,
      username: finalProfile.username,
      isManual: false,
      phone: finalProfile.phone || null,
      avatarUrl: finalProfile.avatar_url || null,
      receivable,
      payable,
      netBalance,
      lastTransactionDate: txs.length > 0 ? txs[0].date : undefined,
      pendingCount: 0,
      totalLent: loansGiven,
      totalBorrowed: loansTaken,
      totalRepayments: repaymentsReceived + repaymentsPaid,
    };
  },

  /**
   * Settle all transactions in a custom date range (Part 2)
   */
  settleDateRange: async (params: {
    borrowerId: string;
    lenderId: string;
    startDate: string;
    endDate: string;
    notes?: string;
  }): Promise<{ transaction: Transaction | null; settledAmount: number; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser || currentUser.role !== 'super_admin') {
      return { transaction: null, settledAmount: 0, error: 'Unauthorized: Only Super Admin can record settlements.' };
    }

    const { borrowerId, lenderId, startDate, endDate, notes } = params;
    const allTxs = await transactionService.getUnifiedTransactions();

    const startTs = new Date(startDate).getTime();
    const endTs = new Date(endDate).getTime() + (24 * 60 * 60 * 1000) - 1;

    const periodLoans = allTxs.filter(t => {
      if (t.is_voided) return false;
      const isLoan = t.transaction_type === 'LOAN' || (!t.transaction_type && t.type === 'TRANSACTION');
      if (!isLoan) return false;
      const isL = t.lender_id === lenderId || t.payer_id === lenderId;
      const isB = t.borrower_id === borrowerId || t.receiver_id === borrowerId;
      if (!isL || !isB) return false;
      const tTs = new Date(t.date).getTime();
      return tTs >= startTs && tTs <= endTs;
    });

    if (periodLoans.length === 0) {
      return { transaction: null, settledAmount: 0, error: 'No loans found in the selected date range.' };
    }

    let totalDueInPeriod = 0;
    const settledTxIds: string[] = [];

    for (const loan of periodLoans) {
      const rem = await transactionService.calculateRemainingLoanBalance(loan.id);
      if (rem > 0) {
        totalDueInPeriod += rem;
        settledTxIds.push(loan.id);
      }
    }

    if (totalDueInPeriod <= 0) {
      return { transaction: null, settledAmount: 0, error: 'All transactions in this date range are already cleared.' };
    }

    const noteText = notes
      ? `${notes} (Cleared balance from ${startDate} to ${endDate})`
      : `Cleared balance from ${startDate} to ${endDate} (${settledTxIds.length} records settled)`;

    const res = await transactionService.createFamilyRepayment({
      lenderId,
      borrowerId,
      amount: totalDueInPeriod,
      notes: noteText,
    });

    return {
      transaction: res.transaction,
      settledAmount: totalDueInPeriod,
      error: res.error,
    };
  },

  /**
   * Get Dashboard Summary (Scoper for logged in Super Admin or Family Member)
   */
  getDashboardSummary: async (
    targetUserId?: string,
    targetUserObj?: UserProfile
  ): Promise<{
    overall: OverallBalanceSummary;
    people: PersonBalanceSummary[];
  }> => {
    let currentUser = targetUserObj;
    if (!currentUser && targetUserId) {
      currentUser = (await authService.getUserById(targetUserId)) || undefined;
    }
    if (!currentUser) {
      currentUser = (await authService.getCurrentUser()) || undefined;
    }
    if (!currentUser) {
      return {
        overall: { totalReceivable: 0, totalPayable: 0, netBalance: 0, pendingReceivable: 0, pendingPayable: 0, totalSettled: 0 },
        people: [],
      };
    }

    const rels = await familyService.getFamilyRelationships();
    const allTxs = await transactionService.getUnifiedTransactions();
    const allMembers = await familyService.getFamilyMembers();
    const connectedPartnerIds = new Set<string>();

    // 1. Include partners from active relationships
    rels.forEach(r => {
      if (r.status === 'archived') return;
      if (r.member_a_id === currentUser!.id && r.member_b_id !== currentUser!.id) connectedPartnerIds.add(r.member_b_id);
      if (r.member_b_id === currentUser!.id && r.member_a_id !== currentUser!.id) connectedPartnerIds.add(r.member_a_id);
    });

    // 2. Automatically include any partner with transactions involving currentUser
    allTxs.forEach(t => {
      if (t.is_voided || t.status === 'cancelled') return;
      const lender = t.lender_id || t.payer_id;
      const borrower = t.borrower_id || t.receiver_id;

      if (lender === currentUser!.id && borrower && borrower !== currentUser!.id) {
        connectedPartnerIds.add(borrower);
      }
      if (borrower === currentUser!.id && lender && lender !== currentUser!.id) {
        connectedPartnerIds.add(lender);
      }
    });

    // 3. For family members: ALWAYS include Super Admin (Ali / family head / admin)
    if (currentUser.role !== 'super_admin') {
      const adminMember = allMembers.find(m => m.role === 'super_admin' || m.id === ALI_ID);
      const adminId = adminMember?.id || ALI_ID;
      if (adminId !== currentUser.id) {
        connectedPartnerIds.add(adminId);
      }
    } else {
      // For Super Admin: include all members as selectable partners
      allMembers.forEach(m => {
        if (m.id !== currentUser!.id) connectedPartnerIds.add(m.id);
      });
    }

    const peoplePromises = Array.from(connectedPartnerIds).map(id =>
      transactionService.getPersonBalanceSummary(id, false, undefined, currentUser)
    );
    const peopleResults = await Promise.all(peoplePromises);
    const people = peopleResults.filter((p): p is PersonBalanceSummary => !!p);

    // Derive overall receivable and payable directly from individual breakdown
    const totalReceivable = people.reduce((sum, p) => sum + (p.receivable || 0), 0);
    const totalPayable = people.reduce((sum, p) => sum + (p.payable || 0), 0);
    const netBalance = totalReceivable - totalPayable;

    let summedSettled = 0;
    people.forEach(p => {
      if (p.netBalance === 0) summedSettled++;
    });

    return {
      overall: {
        totalReceivable,
        totalPayable,
        netBalance,
        pendingReceivable: 0,
        pendingPayable: 0,
        totalSettled: summedSettled,
      },
      people,
    };
  },

  /**
   * Universal Ledger Transactions
   */
  getAllUserTransactions: async (filters?: TransactionFilters): Promise<Transaction[]> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return [];

    let txs = (await transactionService.getUnifiedTransactions()).filter(t => !t.is_voided);

    if (currentUser.role !== 'super_admin') {
      txs = txs.filter(
        t => t.lender_id === currentUser.id ||
             t.borrower_id === currentUser.id ||
             t.payer_id === currentUser.id ||
             t.receiver_id === currentUser.id
      );
    }

    if (filters?.contactId) {
      txs = txs.filter(
        t => t.lender_id === filters.contactId ||
             t.borrower_id === filters.contactId ||
             t.payer_id === filters.contactId ||
             t.receiver_id === filters.contactId
      );
    }

    return txs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  },

  /**
   * Get Recent Transactions
   */
  getRecentTransactions: async (limit = 10): Promise<Transaction[]> => {
    const all = await transactionService.getUnifiedTransactions();
    return all.filter(t => !t.is_voided).slice(0, limit);
  },

  // Confirm/Reject/Dispute stubs for backward compatibility
  confirmTransaction: async (txId: string) => ({ success: false, error: 'Peer confirmations not used in centralized family ledger.' }),
  rejectTransaction: async (txId: string) => ({ success: false, error: 'Peer rejections not used in centralized family ledger.' }),
  disputeTransaction: async (txId: string, reason?: string) => ({ success: false, error: 'Disputes not used in centralized family ledger.' }),
  settleFullBalance: async (contactId: string) => {
    const summary = await transactionService.getPersonBalanceSummary(contactId);
    if (!summary || summary.netBalance === 0) return { success: false, error: 'Already settled.' };
    const currentUser = await authService.getCurrentUser();
    if (!currentUser || currentUser.role !== 'super_admin') return { success: false, error: 'Unauthorized.' };

    if (summary.netBalance > 0) {
      // Contact owes current user -> Contact repays current user
      return transactionService.createFamilyRepayment({
        lenderId: currentUser.id,
        borrowerId: contactId,
        amount: summary.netBalance,
        notes: 'Full balance settlement',
      });
    } else {
      // Current user owes contact -> Current user repays contact
      return transactionService.createFamilyRepayment({
        lenderId: contactId,
        borrowerId: currentUser.id,
        amount: Math.abs(summary.netBalance),
        notes: 'Full balance settlement',
      });
    }
  },
  recordPartialSettlement: async (contactId: string, isManual: boolean, amount: number, direction: 'GIVE' | 'RECEIVE', notes?: string) => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser || currentUser.role !== 'super_admin') return { success: false, error: 'Unauthorized.' };
    return transactionService.createTransaction({
      contactId,
      amount,
      direction,
      type: 'SETTLEMENT',
      notes,
    });
  },
  createTransactionsBatch: async () => ({ transactions: [], count: 0, error: null }),
  getSettledTransactionsForSettlement: async () => [],
  settleTransactionsForPeriod: async () => ({ success: true, settledCount: 0, error: null }),
};
