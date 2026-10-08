import { supabase, isLiveSupabaseConfigured } from './supabase';
import { mockStore } from './mockDataStore';
import { authService } from './authService';
import { connectionService } from './connectionService';
import { manualContactService } from './manualContactService';
import { 
  Transaction, 
  TransactionType, 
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

export type { Transaction, TransactionType };

export interface CreateTransactionParams {
  contactId: string;
  isManual: boolean;
  direction: 'GIVE' | 'RECEIVE'; // from the perspective of the logged in user
  amount: number;
  type?: TransactionType; // default 'TRANSACTION'
  date?: string;
  dueDate?: string;
  categoryId?: string;
  notes?: string;
  attachmentUrl?: string;
  settled_tx_ids?: string[];
  settled_period_start?: string;
  settled_period_end?: string;
}

export interface TransactionFilters {
  contactId?: string;
  isManual?: boolean;
  type?: TransactionType | 'ALL';
  status?: TransactionStatus | 'ALL';
  startDate?: string;
  endDate?: string;
  categoryId?: string;
}

// In-flight operation lock to prevent duplicate clicks / double-submission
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

const dispatchNotification = (notif: any) => {
  try {
    Promise.resolve(supabase.from('notifications').insert(notif)).catch(() => {});
  } catch {}
};

export const transactionService = {
  /**
   * Create a single canonical transaction in the database
   */
  createTransaction: async (params: CreateTransactionParams): Promise<{ transaction: Transaction | null; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return { transaction: null, error: 'Not authenticated' };

    const {
      contactId,
      isManual,
      direction,
      amount,
      type = 'TRANSACTION',
      date = new Date().toISOString(),
      dueDate,
      categoryId = 'loan',
      notes,
      attachmentUrl,
      settled_tx_ids,
      settled_period_start,
      settled_period_end,
    } = params;

    if (amount <= 0 || isNaN(amount)) {
      return { transaction: null, error: 'Amount must be greater than zero' };
    }

    const lockKey = `tx_${contactId}_${direction}_${amount}`;
    if (!acquireLock(lockKey)) {
      return { transaction: null, error: 'Transaction already being processed, please wait.' };
    }

    if (isLiveSupabaseConfigured) {
      try {
        let payer_id: string | null = null;
        let receiver_id: string | null = null;
        let manual_contact_id: string | null = null;
        let manual_contact_direction: ManualContactDirection | null = null;
        let status: TransactionStatus = 'pending';

        if (isManual) {
          manual_contact_id = contactId;
          manual_contact_direction = direction;
          status = 'confirmed'; // Manual contacts don't have accounts, so record is unilaterally confirmed
        } else {
          if (direction === 'GIVE') {
            payer_id = currentUser.id;
            receiver_id = contactId;
          } else {
            payer_id = contactId;
            receiver_id = currentUser.id;
          }
          // Registered transactions start as pending for the counterparty to approve
          status = 'pending';
        }

        const { data, error } = await supabase
          .from('transactions')
          .insert({
            creator_id: currentUser.id,
            payer_id,
            receiver_id,
            manual_contact_id,
            manual_contact_direction,
            type,
            amount,
            status,
            date,
            due_date: dueDate || null,
            category_id: categoryId,
            notes: notes ? notes.trim() : null,
            attachment_url: attachmentUrl || null,
          })
          .select()
          .single();

        if (error) {
          releaseLock(lockKey);
          return { transaction: null, error: error.message };
        }

        // Create notification for counterparty if registered (non-blocking)
        if (!isManual && contactId) {
          const title = type === 'SETTLEMENT' ? 'Settlement Payment Recorded' : 'New Transaction Recorded';
          const actionText = direction === 'GIVE' ? `gave you ${amount} PKR` : `received ${amount} PKR from you`;
          dispatchNotification({
            user_id: contactId,
            sender_id: currentUser.id,
            title,
            body: `${currentUser.full_name} recorded that they ${actionText}. Please review.`,
            type: 'transaction_new',
            data: { transaction_id: data.id },
          });
        }

        return { transaction: data as Transaction, error: null };
      } catch (e: any) {
        releaseLock(lockKey);
        return { transaction: null, error: e.message };
      }
    }

    // Demo Mode
    await mockStore.initialize();
    const state = mockStore.getState();

    let payer_id: string | null = null;
    let receiver_id: string | null = null;
    let manual_contact_id: string | null = null;
    let manual_contact_direction: ManualContactDirection | null = null;
    let status: TransactionStatus = 'pending';

    let payerUser: UserProfile | undefined;
    let receiverUser: UserProfile | undefined;
    let manualContact: ManualContact | undefined;

    if (isManual) {
      manual_contact_id = contactId;
      manual_contact_direction = direction;
      manualContact = state.manualContacts.find(m => m.id === contactId);
      status = 'confirmed';
    } else {
      if (direction === 'GIVE') {
        payer_id = currentUser.id;
        receiver_id = contactId;
        payerUser = currentUser;
        receiverUser = state.profiles.find(p => p.id === contactId);
      } else {
        payer_id = contactId;
        receiver_id = currentUser.id;
        payerUser = state.profiles.find(p => p.id === contactId);
        receiverUser = currentUser;
      }
      status = 'pending';
    }

    const newTx: Transaction = {
      id: generateUUID(),
      creator_id: currentUser.id,
      payer_id,
      receiver_id,
      payer: payerUser,
      receiver: receiverUser,
      manual_contact_id,
      manual_contact: manualContact,
      manual_contact_direction,
      type,
      amount,
      currency: 'PKR',
      status,
      date,
      due_date: dueDate || null,
      category_id: categoryId,
      notes: notes ? notes.trim() : null,
      attachment_url: attachmentUrl || null,
      settled_tx_ids: settled_tx_ids || undefined,
      settled_period_start: settled_period_start || undefined,
      settled_period_end: settled_period_end || undefined,
      created_at: new Date().toISOString(),
    };

    // Audit event
    const auditEvent: TransactionEvent = {
      id: generateUUID(),
      transaction_id: newTx.id,
      actor_id: currentUser.id,
      actor: currentUser,
      action: 'created',
      new_status: status,
      notes: notes || 'Transaction created',
      created_at: new Date().toISOString(),
    };

    // Notification for other user
    let newNotifications = [...state.notifications];
    if (!isManual && contactId) {
      const otherUser = state.profiles.find(p => p.id === contactId);
      if (otherUser) {
        newNotifications.unshift({
          id: generateUUID(),
          user_id: contactId,
          sender_id: currentUser.id,
          sender: currentUser,
          title: type === 'SETTLEMENT' ? 'Settlement Payment Recorded' : 'Approval Required',
          body: `${currentUser.full_name} recorded a transaction of Rs. ${amount.toLocaleString()}. Please confirm.`,
          type: 'transaction_new',
          data: { transaction_id: newTx.id },
          is_read: false,
          created_at: new Date().toISOString(),
        });
      }
    }

    await mockStore.setState(prev => ({
      ...prev,
      transactions: [newTx, ...prev.transactions],
      transactionEvents: [auditEvent, ...prev.transactionEvents],
      notifications: newNotifications,
    }));

    return { transaction: newTx, error: null };
  },

  /**
   * Fast Batch Transaction Creation (All entries created in 1 single Supabase query)
   */
  createTransactionsBatch: async (
    items: {
      amount: number;
      categoryId: string;
      notes?: string;
    }[],
    contactId: string,
    isManual: boolean,
    direction: 'GIVE' | 'RECEIVE'
  ): Promise<{ transactions: Transaction[]; count: number; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return { transactions: [], count: 0, error: 'Not authenticated' };

    const validItems = items.filter(i => i.amount > 0 && !isNaN(i.amount));
    if (validItems.length === 0) {
      return { transactions: [], count: 0, error: 'No valid entries provided' };
    }

    const batchLockKey = `batch_${contactId}_${validItems.length}_${validItems[0].amount}`;
    if (!acquireLock(batchLockKey)) {
      return { transactions: [], count: 0, error: 'Entries are already being processed, please wait.' };
    }

    try {
      if (isLiveSupabaseConfigured) {
        let payer_id: string | null = null;
        let receiver_id: string | null = null;
        let manual_contact_id: string | null = null;
        let manual_contact_direction: ManualContactDirection | null = null;
        let status: TransactionStatus = 'pending';

        if (isManual) {
          manual_contact_id = contactId;
          manual_contact_direction = direction;
          status = 'confirmed';
        } else {
          if (direction === 'GIVE') {
            payer_id = currentUser.id;
            receiver_id = contactId;
          } else {
            payer_id = contactId;
            receiver_id = currentUser.id;
          }
          status = 'pending';
        }

        const now = new Date().toISOString();
        const rows = validItems.map(item => ({
          creator_id: currentUser.id,
          payer_id,
          receiver_id,
          manual_contact_id,
          manual_contact_direction,
          type: 'TRANSACTION' as TransactionType,
          amount: item.amount,
          status,
          date: now,
          due_date: null,
          category_id: item.categoryId || 'loan',
          notes: item.notes?.trim() || null,
        }));

        const { data, error } = await supabase
          .from('transactions')
          .insert(rows)
          .select();

        if (error) {
          releaseLock(batchLockKey);
          return { transactions: [], count: 0, error: error.message };
        }

        // Non-blocking notification to counterparty
        if (!isManual && contactId) {
          const totalAmt = validItems.reduce((s, i) => s + i.amount, 0);
          const actionText = direction === 'GIVE' ? `gave you Rs. ${totalAmt.toLocaleString()}` : `received Rs. ${totalAmt.toLocaleString()} from you`;
          dispatchNotification({
            user_id: contactId,
            sender_id: currentUser.id,
            title: 'New Transactions Recorded',
            body: `${currentUser.full_name} recorded ${validItems.length} entries (${actionText}).`,
            type: 'transaction_new',
          });
        }

        return { transactions: (data || []) as Transaction[], count: (data || []).length, error: null };
      }

      // Demo Mode
      await mockStore.initialize();
      const createdTxs: Transaction[] = [];
      for (const item of validItems) {
        const res = await transactionService.createTransaction({
          contactId,
          isManual,
          direction,
          amount: item.amount,
          categoryId: item.categoryId,
          notes: item.notes,
        });
        if (res.transaction) createdTxs.push(res.transaction);
      }
      return { transactions: createdTxs, count: createdTxs.length, error: null };
    } finally {
      releaseLock(batchLockKey);
    }
  },

  /**
   * Confirm a pending transaction (Must be done by counterparty, not creator)
   */
  confirmTransaction: async (transactionId: string): Promise<{ success: boolean; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return { success: false, error: 'Not authenticated' };

    const lockKey = `confirm_${currentUser.id}_${transactionId}`;
    if (!acquireLock(lockKey)) {
      return { success: false, error: 'Transaction already being confirmed, please wait.' };
    }

    if (isLiveSupabaseConfigured) {
      const { data: tx, error: fetchErr } = await supabase
        .from('transactions')
        .select('*')
        .eq('id', transactionId)
        .single();

      if (fetchErr || !tx) {
        releaseLock(lockKey);
        return { success: false, error: 'Transaction not found' };
      }
      if (tx.creator_id === currentUser.id) {
        releaseLock(lockKey);
        return { success: false, error: 'You cannot confirm a transaction you created yourself.' };
      }
      if (tx.status !== 'pending') {
        releaseLock(lockKey);
        return { success: false, error: `Transaction is already ${tx.status}.` };
      }

      const { error: updateErr } = await supabase
        .from('transactions')
        .update({ status: 'confirmed', updated_at: new Date().toISOString() })
        .eq('id', transactionId);

      if (updateErr) {
        releaseLock(lockKey);
        return { success: false, error: updateErr.message };
      }

      // Notify creator (non-blocking)
      dispatchNotification({
        user_id: tx.creator_id,
        sender_id: currentUser.id,
        title: 'Transaction Confirmed',
        body: `${currentUser.full_name} confirmed the Rs. ${tx.amount} record.`,
        type: 'transaction_confirmed',
        data: { transaction_id: transactionId },
      });

      return { success: true, error: null };
    }

    // Demo Mode
    const state = mockStore.getState();
    const tx = state.transactions.find(t => t.id === transactionId);
    if (!tx) {
      releaseLock(lockKey);
      return { success: false, error: 'Transaction not found' };
    }

    if (tx.creator_id === currentUser.id) {
      releaseLock(lockKey);
      return { success: false, error: 'You cannot confirm a transaction you created yourself.' };
    }
    if (tx.status !== 'pending') {
      releaseLock(lockKey);
      return { success: false, error: `Transaction is already ${tx.status}.` };
    }

    const auditEvent: TransactionEvent = {
      id: generateUUID(),
      transaction_id: tx.id,
      actor_id: currentUser.id,
      actor: currentUser,
      action: 'confirmed',
      previous_status: 'pending',
      new_status: 'confirmed',
      notes: 'Confirmed by recipient',
      created_at: new Date().toISOString(),
    };

    const notif = {
      id: generateUUID(),
      user_id: tx.creator_id,
      sender_id: currentUser.id,
      sender: currentUser,
      title: 'Transaction Confirmed',
      body: `${currentUser.full_name} confirmed your Rs. ${tx.amount.toLocaleString()} record.`,
      type: 'transaction_confirmed' as const,
      data: { transaction_id: tx.id },
      is_read: false,
      created_at: new Date().toISOString(),
    };

    await mockStore.setState(prev => ({
      ...prev,
      transactions: prev.transactions.map(t =>
        t.id === transactionId ? { ...t, status: 'confirmed', updated_at: new Date().toISOString() } : t
      ),
      transactionEvents: [auditEvent, ...prev.transactionEvents],
      notifications: [notif, ...prev.notifications],
    }));

    return { success: true, error: null };
  },

  /**
   * Reject a pending transaction
   */
  rejectTransaction: async (transactionId: string, reason?: string): Promise<{ success: boolean; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return { success: false, error: 'Not authenticated' };

    if (isLiveSupabaseConfigured) {
      const { data: tx, error: fetchErr } = await supabase
        .from('transactions')
        .select('*')
        .eq('id', transactionId)
        .single();

      if (fetchErr || !tx) return { success: false, error: 'Transaction not found' };
      if (tx.status !== 'pending') {
        return { success: false, error: `Transaction is already ${tx.status}.` };
      }

      const { error: updateErr } = await supabase
        .from('transactions')
        .update({ status: 'rejected', updated_at: new Date().toISOString() })
        .eq('id', transactionId);

      if (updateErr) return { success: false, error: updateErr.message };

      await supabase.from('notifications').insert({
        user_id: tx.creator_id,
        sender_id: currentUser.id,
        title: 'Transaction Rejected',
        body: `${currentUser.full_name} rejected the Rs. ${tx.amount} record.${reason ? ' Note: ' + reason : ''}`,
        type: 'transaction_rejected',
        data: { transaction_id: transactionId, reason },
      });

      return { success: true, error: null };
    }

    // Demo Mode
    const state = mockStore.getState();
    const tx = state.transactions.find(t => t.id === transactionId);
    if (!tx) return { success: false, error: 'Transaction not found' };

    await mockStore.setState(prev => ({
      ...prev,
      transactions: prev.transactions.map(t =>
        t.id === transactionId ? { ...t, status: 'rejected', updated_at: new Date().toISOString() } : t
      ),
      notifications: [
        {
          id: generateUUID(),
          user_id: tx.creator_id,
          sender_id: currentUser.id,
          sender: currentUser,
          title: 'Transaction Rejected',
          body: `${currentUser.full_name} rejected the Rs. ${tx.amount.toLocaleString()} record.${reason ? ' Note: ' + reason : ''}`,
          type: 'transaction_rejected',
          data: { transaction_id: tx.id, reason },
          is_read: false,
          created_at: new Date().toISOString(),
        },
        ...prev.notifications,
      ],
    }));

    return { success: true, error: null };
  },

  /**
   * Dispute a transaction
   */
  disputeTransaction: async (transactionId: string, reason: string): Promise<{ success: boolean; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return { success: false, error: 'Not authenticated' };

    if (!reason.trim()) return { success: false, error: 'Dispute reason is required.' };

    if (isLiveSupabaseConfigured) {
      const { data: tx, error: fetchErr } = await supabase
        .from('transactions')
        .select('*')
        .eq('id', transactionId)
        .single();

      if (fetchErr || !tx) return { success: false, error: 'Transaction not found' };

      await supabase
        .from('transactions')
        .update({ status: 'disputed', updated_at: new Date().toISOString() })
        .eq('id', transactionId);

      await supabase.from('disputes').insert({
        transaction_id: transactionId,
        raised_by_id: currentUser.id,
        reason: reason.trim(),
        status: 'open',
      });

      const recipientId = tx.creator_id === currentUser.id 
        ? (tx.payer_id === currentUser.id ? tx.receiver_id : tx.payer_id)
        : tx.creator_id;

      if (recipientId) {
        dispatchNotification({
          user_id: recipientId,
          sender_id: currentUser.id,
          title: 'Transaction Disputed',
          body: `${currentUser.full_name} marked Rs. ${tx.amount} as disputed: "${reason}"`,
          type: 'transaction_disputed',
          data: { transaction_id: transactionId, reason },
        });
      }

      return { success: true, error: null };
    }

    // Demo Mode
    const state = mockStore.getState();
    const tx = state.transactions.find(t => t.id === transactionId);
    if (!tx) return { success: false, error: 'Transaction not found' };

    const newDispute: Dispute = {
      id: generateUUID(),
      transaction_id: transactionId,
      raised_by_id: currentUser.id,
      raised_by: currentUser,
      reason: reason.trim(),
      status: 'open',
      created_at: new Date().toISOString(),
    };

    const recipientId = tx.creator_id === currentUser.id
      ? (tx.payer_id === currentUser.id ? tx.receiver_id : tx.payer_id)
      : tx.creator_id;

    let newNotifs = [...state.notifications];
    if (recipientId) {
      newNotifs.unshift({
        id: generateUUID(),
        user_id: recipientId,
        sender_id: currentUser.id,
        sender: currentUser,
        title: 'Transaction Disputed',
        body: `${currentUser.full_name} disputed transaction of Rs. ${tx.amount.toLocaleString()}: "${reason}"`,
        type: 'transaction_disputed',
        data: { transaction_id: transactionId, reason },
        is_read: false,
        created_at: new Date().toISOString(),
      });
    }

    await mockStore.setState(prev => ({
      ...prev,
      transactions: prev.transactions.map(t =>
        t.id === transactionId ? { ...t, status: 'disputed', updated_at: new Date().toISOString() } : t
      ),
      disputes: [newDispute, ...prev.disputes],
      notifications: newNotifs,
    }));

    return { success: true, error: null };
  },

  /**
   * Settle Full Balance with a Contact
   * Creates an exact canonical settlement transaction that brings net balance to Rs 0!
   */
  settleFullBalance: async (contactId: string, isManual: boolean): Promise<{ success: boolean; error: string | null }> => {
    const summary = await transactionService.getPersonBalanceSummary(contactId, isManual);
    if (!summary) return { success: false, error: 'Contact not found' };

    const net = summary.netBalance;
    if (net === 0) {
      return { success: false, error: 'Balance is already settled (Rs. 0).' };
    }

    // If net > 0: Contact owes CurrentUser Rs. net -> Settlement is "I RECEIVED MONEY" from contact
    // If net < 0: CurrentUser owes Contact Rs. |net| -> Settlement is "I GAVE MONEY" to contact
    const direction = net > 0 ? 'RECEIVE' : 'GIVE';
    const amount = Math.abs(net);

    const txs = await transactionService.getPersonTransactions(contactId, isManual);
    const unsettledIds = txs.filter(t => t.type !== 'SETTLEMENT' && !t.is_settled).map(t => t.id);

    const res = await transactionService.createTransaction({
      contactId,
      isManual,
      direction,
      amount,
      type: 'SETTLEMENT',
      notes: `Full balance settlement of Rs. ${amount.toLocaleString()}`,
      settled_tx_ids: unsettledIds,
    });

    if (res.transaction) {
      // Mark all confirmed transactions as settled
      if (unsettledIds.length > 0) {
        const now = new Date().toISOString();
        if (isLiveSupabaseConfigured) {
          try {
            await supabase
              .from('transactions')
              .update({ is_settled: true, settled_at: now } as any)
              .in('id', unsettledIds);
          } catch {}
        }
        await mockStore.setState(prev => ({
          ...prev,
          transactions: prev.transactions.map(t =>
            unsettledIds.includes(t.id) ? { ...t, is_settled: true, settled_at: now } : t
          ),
        }));
      }
    }

    return { success: Boolean(res.transaction), error: res.error };
  },

  /**
   * Settle transactions for a specific date range / period
   */
  settleTransactionsForPeriod: async (
    contactId: string,
    isManual: boolean,
    startDate?: string,
    endDate?: string,
    notes?: string
  ): Promise<{ success: boolean; settledCount: number; error: string | null }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return { success: false, settledCount: 0, error: 'Not authenticated' };

    const txs = await transactionService.getPersonTransactions(contactId, isManual);
    const targetTxs = txs.filter(t => {
      if (t.type === 'SETTLEMENT') return false;
      if (t.status !== 'confirmed') return false;
      if (t.is_settled) return false;

      const txDate = new Date(t.date || t.created_at);
      if (startDate) {
        const dStart = new Date(startDate + 'T00:00:00');
        if (txDate < dStart) return false;
      }
      if (endDate) {
        const dEnd = new Date(endDate + 'T23:59:59');
        if (txDate > dEnd) return false;
      }
      return true;
    });

    if (targetTxs.length === 0) {
      return { success: false, settledCount: 0, error: 'No unsettled transactions found in this date range.' };
    }

    let net = 0;
    targetTxs.forEach(t => {
      let isGiven = false;
      if (isManual) {
        isGiven = t.manual_contact_direction === 'GIVE';
      } else {
        isGiven = t.payer_id === currentUser.id;
      }
      if (isGiven) {
        net += t.amount;
      } else {
        net -= t.amount;
      }
    });

    const now = new Date().toISOString();
    const periodLabel = startDate && endDate ? `${startDate} to ${endDate}` : endDate ? `up to ${endDate}` : 'selected period';
    const settleNotes = notes ? notes.trim() : `Settlement of ${targetTxs.length} entries for ${periodLabel}`;
    const targetIds = targetTxs.map(t => t.id);

    if (net !== 0) {
      const direction = net > 0 ? 'RECEIVE' : 'GIVE';
      const amount = Math.abs(net);
      await transactionService.createTransaction({
        contactId,
        isManual,
        direction,
        amount,
        type: 'SETTLEMENT',
        notes: settleNotes,
        settled_tx_ids: targetIds,
        settled_period_start: startDate,
        settled_period_end: endDate,
      });
    }

    if (isLiveSupabaseConfigured) {
      try {
        await supabase
          .from('transactions')
          .update({ is_settled: true, settled_at: now } as any)
          .in('id', targetIds);
      } catch (err) {
        console.warn('Could not update is_settled in Supabase:', err);
      }
    }

    await mockStore.setState(prev => ({
      ...prev,
      transactions: prev.transactions.map(t =>
        targetIds.includes(t.id) ? { ...t, is_settled: true, settled_at: now } : t
      ),
    }));

    return { success: true, settledCount: targetTxs.length, error: null };
  },

  /**
   * Fetch all individual transactions that were settled as part of a settlement record
   */
  getSettledTransactionsForSettlement: async (settlementTx: Transaction): Promise<Transaction[]> => {
    const contactId = settlementTx.manual_contact_id || settlementTx.receiver_id || settlementTx.payer_id;
    const isManual = Boolean(settlementTx.manual_contact_id);
    if (!contactId) return [];

    const allTxs = await transactionService.getPersonTransactions(contactId, isManual);

    // 1. If explicit settled_tx_ids are recorded
    if (settlementTx.settled_tx_ids && settlementTx.settled_tx_ids.length > 0) {
      return allTxs.filter(t => settlementTx.settled_tx_ids!.includes(t.id));
    }

    // 2. If settled_period_start or settled_period_end are recorded
    if (settlementTx.settled_period_start || settlementTx.settled_period_end) {
      return allTxs.filter(t => {
        if (t.id === settlementTx.id || t.type === 'SETTLEMENT') return false;
        const txDate = new Date(t.date || t.created_at);
        if (settlementTx.settled_period_start) {
          const dStart = new Date(settlementTx.settled_period_start + 'T00:00:00');
          if (txDate < dStart) return false;
        }
        if (settlementTx.settled_period_end) {
          const dEnd = new Date(settlementTx.settled_period_end + 'T23:59:59');
          if (txDate > dEnd) return false;
        }
        return true;
      });
    }

    // 3. Extract dates from notes if present (e.g. "for period 2026-01-01 to 2026-01-31" or "for 2026-01-01 to 2026-01-31")
    if (settlementTx.notes) {
      const match = settlementTx.notes.match(/(\d{4}-\d{2}-\d{2})\s+to\s+(\d{4}-\d{2}-\d{2})/);
      if (match) {
        const [, sDate, eDate] = match;
        const dStart = new Date(sDate + 'T00:00:00');
        const dEnd = new Date(eDate + 'T23:59:59');
        return allTxs.filter(t => {
          if (t.id === settlementTx.id || t.type === 'SETTLEMENT') return false;
          const txDate = new Date(t.date || t.created_at);
          return txDate >= dStart && txDate <= dEnd;
        });
      }
    }

    // 4. Fallback: all transactions with this contact marked is_settled
    return allTxs.filter(t => t.id !== settlementTx.id && t.type !== 'SETTLEMENT' && t.is_settled);
  },

  /**
   * Update / Edit an existing transaction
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
    if (!currentUser) return { success: false, transaction: null, error: 'Not authenticated' };

    if (updates.amount !== undefined && (isNaN(updates.amount) || updates.amount <= 0)) {
      return { success: false, transaction: null, error: 'Amount must be greater than zero' };
    }

    if (isLiveSupabaseConfigured) {
      try {
        const payload: any = {
          updated_at: new Date().toISOString(),
          is_edited: true,
        };
        if (updates.amount !== undefined) payload.amount = updates.amount;
        if (updates.categoryId !== undefined) payload.category_id = updates.categoryId;
        if (updates.notes !== undefined) payload.notes = updates.notes ? updates.notes.trim() : null;
        if (updates.date !== undefined) payload.date = updates.date;

        const { data, error } = await supabase
          .from('transactions')
          .update(payload)
          .eq('id', transactionId)
          .select()
          .single();

        if (error) return { success: false, transaction: null, error: error.message };
        return { success: true, transaction: data as Transaction, error: null };
      } catch (err: any) {
        return { success: false, transaction: null, error: err.message };
      }
    }

    // Demo Mode
    const state = mockStore.getState();
    const tx = state.transactions.find(t => t.id === transactionId);
    if (!tx) return { success: false, transaction: null, error: 'Transaction not found' };

    const updatedTx: Transaction = {
      ...tx,
      ...(updates.amount !== undefined ? { amount: updates.amount } : {}),
      ...(updates.categoryId !== undefined ? { category_id: updates.categoryId } : {}),
      ...(updates.notes !== undefined ? { notes: updates.notes ? updates.notes.trim() : null } : {}),
      ...(updates.date !== undefined ? { date: updates.date } : {}),
      is_edited: true,
      updated_at: new Date().toISOString(),
    };

    await mockStore.setState(prev => ({
      ...prev,
      transactions: prev.transactions.map(t => (t.id === transactionId ? updatedTx : t)),
    }));

    return { success: true, transaction: updatedTx, error: null };
  },

  /**
   * Record Partial Settlement
   */
  recordPartialSettlement: async (
    contactId: string, 
    isManual: boolean, 
    amount: number, 
    direction: 'GIVE' | 'RECEIVE',
    notes?: string
  ): Promise<{ success: boolean; error: string | null }> => {
    const res = await transactionService.createTransaction({
      contactId,
      isManual,
      direction,
      amount,
      type: 'SETTLEMENT',
      notes: notes || `Partial payment of Rs. ${amount.toLocaleString()}`,
    });
    return { success: Boolean(res.transaction), error: res.error };
  },

  /**
   * Get all transactions involving current user and contact, with running balance computed
   */
  getPersonTransactions: async (contactId: string, isManual: boolean): Promise<Transaction[]> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return [];

    let allTrans: Transaction[] = [];

    if (isLiveSupabaseConfigured) {
      let query = supabase.from('transactions').select('*');
      if (isManual) {
        query = query.eq('manual_contact_id', contactId).eq('creator_id', currentUser.id);
      } else {
        query = query.or(
          `and(payer_id.eq.${currentUser.id},receiver_id.eq.${contactId}),and(payer_id.eq.${contactId},receiver_id.eq.${currentUser.id})`
        );
      }
      query = query.order('date', { ascending: true });
      const { data } = await query;
      allTrans = (data || []) as Transaction[];
    } else {
      // Demo Mode
      const state = mockStore.getState();
      if (isManual) {
        allTrans = state.transactions.filter(
          t => t.manual_contact_id === contactId && t.creator_id === currentUser.id
        );
      } else {
        allTrans = state.transactions.filter(
          t => (t.payer_id === currentUser.id && t.receiver_id === contactId) ||
               (t.payer_id === contactId && t.receiver_id === currentUser.id)
        );
      }
      // Sort ascending to calculate chronological running balance
      allTrans.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    }

    // Calculate chronological running balance from current user's perspective
    // Only confirmed transactions affect the running balance!
    let running = 0;
    const withRunning = allTrans.map(t => {
      if (t.status === 'confirmed') {
        if (isManual) {
          // 'GIVE' = user gave money (Receivable +)
          // 'RECEIVE' = user received money (Payable -)
          if (t.manual_contact_direction === 'GIVE') {
            running += Number(t.amount);
          } else {
            running -= Number(t.amount);
          }
        } else {
          // If current user is payer -> gave money -> +amount
          // If current user is receiver -> received money -> -amount
          if (t.payer_id === currentUser.id) {
            running += Number(t.amount);
          } else {
            running -= Number(t.amount);
          }
        }
      }
      return {
        ...t,
        running_balance: running,
      };
    });

    // Return descending for display (most recent first)
    return withRunning.reverse();
  },

  /**
   * Get balance summary for a single person (netted position)
   */
  getPersonBalanceSummary: async (contactId: string, isManual: boolean): Promise<PersonBalanceSummary | null> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return null;

    let contactName = '';
    let username: string | null = null;
    let phone: string | null = null;
    let avatarUrl: string | null = null;

    if (isLiveSupabaseConfigured) {
      if (isManual) {
        const { data: m, error } = await supabase
          .from('manual_contacts')
          .select('*')
          .eq('id', contactId)
          .maybeSingle();

        if (error || !m) return null;
        contactName = m.name;
        phone = m.phone || null;
      } else {
        const { data: p, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', contactId)
          .maybeSingle();

        if (error || !p) return null;
        contactName = p.full_name;
        username = p.username;
        phone = p.phone || null;
        avatarUrl = p.avatar_url || null;
      }
    } else {
      // Demo Mode
      if (isManual) {
        const state = mockStore.getState();
        const m = state.manualContacts.find(c => c.id === contactId);
        if (!m) return null;
        contactName = m.name;
        phone = m.phone || null;
      } else {
        const state = mockStore.getState();
        const p = state.profiles.find(u => u.id === contactId);
        if (!p) return null;
        contactName = p.full_name;
        username = p.username;
        phone = p.phone || null;
        avatarUrl = p.avatar_url || null;
      }
    }

    const txs = await transactionService.getPersonTransactions(contactId, isManual);
    let receivable = 0;
    let payable = 0;
    let pendingCount = 0;

    txs.forEach(t => {
      if (t.status === 'pending') {
        pendingCount++;
      }
      if (t.status === 'confirmed') {
        if (isManual) {
          if (t.manual_contact_direction === 'GIVE') {
            receivable += Number(t.amount);
          } else {
            payable += Number(t.amount);
          }
        } else {
          if (t.payer_id === currentUser.id) {
            receivable += Number(t.amount);
          } else {
            payable += Number(t.amount);
          }
        }
      }
    });

    // NET POSITION:
    // netBalance > 0: You will receive (Receivable)
    // netBalance < 0: You have to pay (Payable)
    // netBalance === 0: Settled
    const netBalance = receivable - payable;

    return {
      id: contactId,
      name: contactName,
      username,
      isManual,
      phone,
      avatarUrl,
      receivable,
      payable,
      netBalance,
      lastTransactionDate: txs.length > 0 ? txs[0].date : undefined,
      pendingCount,
    };
  },

  /**
   * Get complete dashboard summary with All Connected People and Manual Contacts
   */
  getDashboardSummary: async (): Promise<{
    overall: OverallBalanceSummary;
    people: PersonBalanceSummary[];
  }> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) {
      return {
        overall: { totalReceivable: 0, totalPayable: 0, netBalance: 0, pendingReceivable: 0, pendingPayable: 0, totalSettled: 0 },
        people: [],
      };
    }

    if (isLiveSupabaseConfigured) {
      try {
        const connections = await connectionService.getConnections();
        const manualContacts = await manualContactService.getManualContacts();
        // Fetch all person summaries concurrently in parallel
        const friendPromises = connections.map(conn => {
          const friendId = conn.user_a_id === currentUser.id ? conn.user_b_id : conn.user_a_id;
          return transactionService.getPersonBalanceSummary(friendId, false);
        });

        const manualPromises = manualContacts.map(mc => {
          return transactionService.getPersonBalanceSummary(mc.id, true);
        });

        const summaryResults = await Promise.all([...friendPromises, ...manualPromises]);
        const peopleSummaries: PersonBalanceSummary[] = summaryResults.filter(
          (s): s is PersonBalanceSummary => !!s
        );

        let totalReceivable = 0;
        let totalPayable = 0;
        let totalSettled = 0;

        peopleSummaries.forEach(p => {
          if (p.netBalance > 0) {
            totalReceivable += p.netBalance;
          } else if (p.netBalance < 0) {
            totalPayable += Math.abs(p.netBalance);
          } else {
            totalSettled++;
          }
        });

        const netBalance = totalReceivable - totalPayable;

        // Pending amounts for live user
        let pendingReceivable = 0;
        let pendingPayable = 0;

        const { data: pendingTxs } = await supabase
          .from('transactions')
          .select('amount, payer_id, receiver_id')
          .eq('status', 'pending')
          .or(`creator_id.eq.${currentUser.id},payer_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`);

        (pendingTxs || []).forEach((t: any) => {
          if (t.payer_id === currentUser.id) {
            pendingReceivable += Number(t.amount);
          } else if (t.receiver_id === currentUser.id) {
            pendingPayable += Number(t.amount);
          }
        });

        return {
          overall: {
            totalReceivable,
            totalPayable,
            netBalance,
            pendingReceivable,
            pendingPayable,
            totalSettled,
          },
          people: peopleSummaries,
        };
      } catch (err) {
        console.error('getDashboardSummary error:', err);
      }
    }

    // Demo Mode
    const state = mockStore.getState();
    const connections = state.connections.filter(
      c => c.user_a_id === currentUser.id || c.user_b_id === currentUser.id
    );
    const manualContacts = state.manualContacts.filter(m => m.owner_id === currentUser.id);

    // Registered and Manual people summaries in parallel
    const friendPromises = connections.map(conn => {
      const friendId = conn.user_a_id === currentUser.id ? conn.user_b_id : conn.user_a_id;
      return transactionService.getPersonBalanceSummary(friendId, false);
    });

    const manualPromises = manualContacts.map(mc => {
      return transactionService.getPersonBalanceSummary(mc.id, true);
    });

    const summaryResults = await Promise.all([...friendPromises, ...manualPromises]);
    const peopleSummaries: PersonBalanceSummary[] = summaryResults.filter(
      (s): s is PersonBalanceSummary => !!s
    );

    // Calculate aggregated totals based on NET balances:
    // If netBalance > 0 -> It is an active receivable of amount netBalance
    // If netBalance < 0 -> It is an active payable of amount |netBalance|
    // If netBalance === 0 -> Settled
    let totalReceivable = 0;
    let totalPayable = 0;
    let totalSettled = 0;

    peopleSummaries.forEach(p => {
      if (p.netBalance > 0) {
        totalReceivable += p.netBalance;
      } else if (p.netBalance < 0) {
        totalPayable += Math.abs(p.netBalance);
      } else {
        totalSettled++;
      }
    });

    const netBalance = totalReceivable - totalPayable;

    // Calculate pending totals
    let pendingReceivable = 0;
    let pendingPayable = 0;
    const userTxs = state.transactions.filter(
      t => (t.creator_id === currentUser.id || t.payer_id === currentUser.id || t.receiver_id === currentUser.id) &&
           t.status === 'pending'
    );
    userTxs.forEach(t => {
      if (t.payer_id === currentUser.id) {
        pendingReceivable += Number(t.amount);
      } else if (t.receiver_id === currentUser.id) {
        pendingPayable += Number(t.amount);
      }
    });

    return {
      overall: {
        totalReceivable,
        totalPayable,
        netBalance,
        pendingReceivable,
        pendingPayable,
        totalSettled,
      },
      people: peopleSummaries,
    };
  },

  /**
   * Get all transactions across the user's account for the universal Ledger screen
   */
  getAllUserTransactions: async (filters?: TransactionFilters): Promise<Transaction[]> => {
    const currentUser = await authService.getCurrentUser();
    if (!currentUser) return [];

    if (isLiveSupabaseConfigured) {
      try {
        let query = supabase
          .from('transactions')
          .select(`
            *,
            payer:profiles!transactions_payer_id_fkey(id, full_name, username, avatar_url),
            receiver:profiles!transactions_receiver_id_fkey(id, full_name, username, avatar_url),
            manual_contact:manual_contacts(*)
          `)
          .or(`creator_id.eq.${currentUser.id},payer_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`);

        if (filters) {
          if (filters.contactId) {
            if (filters.isManual) {
              query = query.eq('manual_contact_id', filters.contactId);
            } else {
              query = query.or(`payer_id.eq.${filters.contactId},receiver_id.eq.${filters.contactId}`);
            }
          }
          if (filters.type && filters.type !== 'ALL') {
            query = query.eq('type', filters.type);
          }
          if (filters.status && filters.status !== 'ALL') {
            query = query.eq('status', filters.status);
          }
          if (filters.categoryId && filters.categoryId !== 'ALL') {
            query = query.eq('category_id', filters.categoryId);
          }
          if (filters.startDate) {
            query = query.gte('date', filters.startDate);
          }
          if (filters.endDate) {
            query = query.lte('date', filters.endDate);
          }
        }

        query = query.order('date', { ascending: false });
        const { data, error } = await query;
        if (error) {
          // Fallback simple select without explicit FK names if schema differs
          const { data: rawData } = await supabase
            .from('transactions')
            .select('*')
            .or(`creator_id.eq.${currentUser.id},payer_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`)
            .order('date', { ascending: false });
          return (rawData || []) as Transaction[];
        }
        return (data || []) as Transaction[];
      } catch (err) {
        console.error('getAllUserTransactions error:', err);
        return [];
      }
    }

    // Demo Mode
    const state = mockStore.getState();
    let txs = state.transactions.filter(t => {
      const isParticipant =
        t.creator_id === currentUser.id ||
        t.payer_id === currentUser.id ||
        t.receiver_id === currentUser.id;
      return isParticipant;
    });

    if (filters) {
      if (filters.contactId) {
        if (filters.isManual) {
          txs = txs.filter(t => t.manual_contact_id === filters.contactId);
        } else {
          txs = txs.filter(t => t.payer_id === filters.contactId || t.receiver_id === filters.contactId);
        }
      }
      if (filters.type && filters.type !== 'ALL') {
        txs = txs.filter(t => t.type === filters.type);
      }
      if (filters.status && filters.status !== 'ALL') {
        txs = txs.filter(t => t.status === filters.status);
      }
      if (filters.categoryId && filters.categoryId !== 'ALL') {
        txs = txs.filter(t => t.category_id === filters.categoryId);
      }
      if (filters.startDate) {
        txs = txs.filter(t => new Date(t.date) >= new Date(filters.startDate!));
      }
      if (filters.endDate) {
        txs = txs.filter(t => new Date(t.date) <= new Date(filters.endDate!));
      }
    }

    return txs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  },
};
