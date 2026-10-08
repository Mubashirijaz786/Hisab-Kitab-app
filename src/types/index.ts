export type TransactionType = 'TRANSACTION' | 'SETTLEMENT';
export type TransactionStatus = 'pending' | 'confirmed' | 'rejected' | 'disputed' | 'cancelled';
export type ManualContactDirection = 'GIVE' | 'RECEIVE';

export interface UserProfile {
  id: string;
  full_name: string;
  username: string;
  email: string;
  phone?: string | null;
  avatar_url?: string | null;
  bio?: string | null;
  currency: string;
  status: 'active' | 'inactive' | 'suspended';
  created_at: string;
  updated_at?: string;
}

export interface Connection {
  id: string;
  user_a_id: string;
  user_b_id: string;
  friend: UserProfile;
  created_at: string;
}

export interface ConnectionRequest {
  id: string;
  sender_id: string;
  receiver_id: string;
  sender?: UserProfile;
  receiver?: UserProfile;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled';
  created_at: string;
  updated_at: string;
}

export interface ManualContact {
  id: string;
  owner_id: string;
  name: string;
  phone?: string | null;
  notes?: string | null;
  claimed_by_user_id?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
}

export interface Transaction {
  id: string;
  creator_id: string;
  payer_id?: string | null;
  receiver_id?: string | null;
  payer?: UserProfile;
  receiver?: UserProfile;
  manual_contact_id?: string | null;
  manual_contact?: ManualContact;
  manual_contact_direction?: ManualContactDirection | null;
  type: TransactionType;
  amount: number;
  currency: string;
  status: TransactionStatus;
  date: string;
  due_date?: string | null;
  category_id: string;
  notes?: string | null;
  attachment_url?: string | null;
  idempotency_key?: string | null;
  is_settled?: boolean;
  settled_at?: string | null;
  settled_tx_ids?: string[];
  settled_period_start?: string;
  settled_period_end?: string;
  is_edited?: boolean;
  created_at: string;
  updated_at?: string;
  running_balance?: number; // Computed for ledger history view
}

export interface TransactionEvent {
  id: string;
  transaction_id: string;
  actor_id: string;
  actor?: UserProfile;
  action: 'created' | 'confirmed' | 'rejected' | 'disputed' | 'cancelled' | 'settled' | 'edited';
  previous_status?: string | null;
  new_status: string;
  notes?: string | null;
  created_at: string;
}

export interface Dispute {
  id: string;
  transaction_id: string;
  raised_by_id: string;
  raised_by?: UserProfile;
  reason: string;
  status: 'open' | 'resolved' | 'withdrawn';
  resolution_notes?: string | null;
  created_at: string;
  resolved_at?: string | null;
}

export interface AppNotification {
  id: string;
  user_id: string;
  sender_id?: string | null;
  sender?: UserProfile;
  title: string;
  body: string;
  type: 'connection_request' | 'connection_accepted' | 'transaction_new' | 'transaction_confirmed' | 'transaction_rejected' | 'transaction_disputed' | 'payment_recorded' | 'reminder';
  data?: Record<string, any>;
  is_read: boolean;
  created_at: string;
}

export interface PersonBalanceSummary {
  id: string; // User ID or Manual Contact ID
  name: string;
  username?: string | null;
  isManual: boolean;
  phone?: string | null;
  avatarUrl?: string | null;
  receivable: number;
  payable: number;
  netBalance: number; // positive = You will receive, negative = You have to pay, 0 = Settled
  lastTransactionDate?: string;
  pendingCount: number;
}

export interface OverallBalanceSummary {
  totalReceivable: number;
  totalPayable: number;
  netBalance: number;
  pendingReceivable: number;
  pendingPayable: number;
  totalSettled: number;
}
