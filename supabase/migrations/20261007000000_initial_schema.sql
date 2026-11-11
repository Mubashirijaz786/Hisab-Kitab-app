-- ====================================================================
-- HISAB KITAB - ADVANCED DIGITAL UDHAAR / PERSONAL LEDGER DATABASE SCHEMA
-- PostgreSQL / Supabase Migration
-- ====================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. CATEGORIES LOOKUP TABLE
CREATE TABLE IF NOT EXISTS public.categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    icon TEXT NOT NULL,
    color TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- Seed basic categories
INSERT INTO public.categories (id, name, icon, color) VALUES
    ('loan', 'Personal Loan', 'cash-outline', '#10B981'),
    ('food', 'Food & Dining', 'restaurant-outline', '#F59E0B'),
    ('shopping', 'Shopping', 'cart-outline', '#EC4899'),
    ('travel', 'Travel & Fuel', 'car-outline', '#3B82F6'),
    ('bills', 'Bills & Utilities', 'receipt-outline', '#8B5CF6'),
    ('business', 'Business', 'briefcase-outline', '#6366F1'),
    ('other', 'Other', 'ellipsis-horizontal-circle-outline', '#64748B')
ON CONFLICT (id) DO NOTHING;

-- 3. PROFILES TABLE (Linked to Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    avatar_url TEXT,
    bio TEXT,
    currency TEXT DEFAULT 'PKR' NOT NULL,
    status TEXT DEFAULT 'active' NOT NULL CHECK (status IN ('active', 'inactive', 'suspended')),
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_profiles_username ON public.profiles(username);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

-- 4. CONNECTIONS TABLE (Established bidirectional friend relationships)
CREATE TABLE IF NOT EXISTS public.connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_a_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    user_b_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    CONSTRAINT check_user_order CHECK (user_a_id < user_b_id),
    CONSTRAINT unique_connection_pair UNIQUE (user_a_id, user_b_id)
);

CREATE INDEX IF NOT EXISTS idx_connections_user_a ON public.connections(user_a_id);
CREATE INDEX IF NOT EXISTS idx_connections_user_b ON public.connections(user_b_id);

-- 5. CONNECTION REQUESTS TABLE
CREATE TABLE IF NOT EXISTS public.connection_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    receiver_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    CONSTRAINT check_distinct_users CHECK (sender_id != receiver_id)
);

CREATE INDEX IF NOT EXISTS idx_conn_req_sender ON public.connection_requests(sender_id);
CREATE INDEX IF NOT EXISTS idx_conn_req_receiver ON public.connection_requests(receiver_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_pending_request 
    ON public.connection_requests (LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id)) 
    WHERE status = 'pending';

-- 6. MANUAL CONTACTS TABLE (For people without an account)
CREATE TABLE IF NOT EXISTS public.manual_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone TEXT,
    notes TEXT,
    claimed_by_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_manual_contacts_owner ON public.manual_contacts(owner_id);

-- 7. TRANSACTIONS TABLE (Canonical Financial Record)
CREATE TABLE IF NOT EXISTS public.transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    
    -- For transactions between two registered users:
    payer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    receiver_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    
    -- For transactions with manual offline contacts:
    manual_contact_id UUID REFERENCES public.manual_contacts(id) ON DELETE CASCADE,
    manual_contact_direction TEXT CHECK (manual_contact_direction IN ('GIVE', 'RECEIVE')),
    
    type TEXT NOT NULL DEFAULT 'TRANSACTION' CHECK (type IN ('TRANSACTION', 'SETTLEMENT')),
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    currency TEXT DEFAULT 'PKR' NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'rejected', 'disputed', 'cancelled')),
    date TIMESTAMPTZ NOT NULL DEFAULT now(),
    due_date TIMESTAMPTZ,
    category_id TEXT NOT NULL DEFAULT 'loan' REFERENCES public.categories(id),
    notes TEXT,
    attachment_url TEXT,
    idempotency_key TEXT UNIQUE,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    
    -- Integrity rules
    CONSTRAINT check_transaction_participants CHECK (
        (manual_contact_id IS NULL AND payer_id IS NOT NULL AND receiver_id IS NOT NULL AND payer_id != receiver_id)
        OR
        (manual_contact_id IS NOT NULL AND payer_id IS NULL AND receiver_id IS NULL AND manual_contact_direction IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_trans_creator ON public.transactions(creator_id);
CREATE INDEX IF NOT EXISTS idx_trans_payer ON public.transactions(payer_id);
CREATE INDEX IF NOT EXISTS idx_trans_receiver ON public.transactions(receiver_id);
CREATE INDEX IF NOT EXISTS idx_trans_manual ON public.transactions(manual_contact_id);
CREATE INDEX IF NOT EXISTS idx_trans_date ON public.transactions(date DESC);
CREATE INDEX IF NOT EXISTS idx_trans_status ON public.transactions(status);

-- 8. TRANSACTION AUDIT LOG / EVENTS TABLE
CREATE TABLE IF NOT EXISTS public.transaction_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
    actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    action TEXT NOT NULL CHECK (action IN ('created', 'confirmed', 'rejected', 'disputed', 'cancelled', 'settled', 'edited')),
    previous_status TEXT,
    new_status TEXT NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_transaction ON public.transaction_events(transaction_id);

-- 9. DISPUTES TABLE
CREATE TABLE IF NOT EXISTS public.disputes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
    raised_by_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'withdrawn')),
    resolution_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_disputes_transaction ON public.disputes(transaction_id);

-- 10. NOTIFICATIONS TABLE
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    sender_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN (
        'connection_request', 
        'connection_accepted', 
        'transaction_new', 
        'transaction_confirmed', 
        'transaction_rejected', 
        'transaction_disputed', 
        'payment_recorded', 
        'reminder'
    )),
    data JSONB DEFAULT '{}'::jsonb,
    is_read BOOLEAN DEFAULT false NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON public.notifications(user_id) WHERE is_read = false;

-- ====================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ====================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connection_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manual_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Profiles: Anyone authenticated can search basic profile (username, full_name, avatar), but only owner updates
CREATE POLICY "Public profiles are viewable by authenticated users"
    ON public.profiles FOR SELECT
    TO authenticated
    USING (true);

CREATE POLICY "Users can update own profile"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING (auth.uid() = id);

-- Categories: Read-only for all authenticated
CREATE POLICY "Categories are readable by authenticated users"
    ON public.categories FOR SELECT
    TO authenticated
    USING (true);

-- Connections: Visible if user is user_a or user_b
CREATE POLICY "Users can view their own connections"
    ON public.connections FOR SELECT
    TO authenticated
    USING (auth.uid() = user_a_id OR auth.uid() = user_b_id);

CREATE POLICY "Users can delete their own connections"
    ON public.connections FOR DELETE
    TO authenticated
    USING (auth.uid() = user_a_id OR auth.uid() = user_b_id);

-- Connection requests: Visible to sender or receiver
CREATE POLICY "Users can view relevant connection requests"
    ON public.connection_requests FOR SELECT
    TO authenticated
    USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

CREATE POLICY "Users can send connection requests"
    ON public.connection_requests FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = sender_id);

CREATE POLICY "Users can update relevant connection requests"
    ON public.connection_requests FOR UPDATE
    TO authenticated
    USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

-- Manual contacts: Exclusively owned by owner_id
CREATE POLICY "Owners can view their manual contacts"
    ON public.manual_contacts FOR SELECT
    TO authenticated
    USING (auth.uid() = owner_id);

CREATE POLICY "Owners can insert manual contacts"
    ON public.manual_contacts FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Owners can update their manual contacts"
    ON public.manual_contacts FOR UPDATE
    TO authenticated
    USING (auth.uid() = owner_id);

CREATE POLICY "Owners can delete their manual contacts"
    ON public.manual_contacts FOR DELETE
    TO authenticated
    USING (auth.uid() = owner_id);

-- Transactions: Visible if user is creator, payer, receiver, or manual contact owner
CREATE POLICY "Users can view transactions they participate in"
    ON public.transactions FOR SELECT
    TO authenticated
    USING (
        auth.uid() = creator_id
        OR auth.uid() = payer_id
        OR auth.uid() = receiver_id
        OR EXISTS (
            SELECT 1 FROM public.manual_contacts mc 
            WHERE mc.id = public.transactions.manual_contact_id 
            AND mc.owner_id = auth.uid()
        )
    );

CREATE POLICY "Users can insert transactions they participate in"
    ON public.transactions FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() = creator_id
        AND (
            auth.uid() = payer_id 
            OR auth.uid() = receiver_id 
            OR EXISTS (
                SELECT 1 FROM public.manual_contacts mc 
                WHERE mc.id = manual_contact_id 
                AND mc.owner_id = auth.uid()
            )
        )
    );

CREATE POLICY "Participants can update transactions"
    ON public.transactions FOR UPDATE
    TO authenticated
    USING (
        auth.uid() = creator_id
        OR auth.uid() = payer_id
        OR auth.uid() = receiver_id
        OR EXISTS (
            SELECT 1 FROM public.manual_contacts mc 
            WHERE mc.id = public.transactions.manual_contact_id 
            AND mc.owner_id = auth.uid()
        )
    );

-- Transaction events / Audit: Visible to transaction participants
CREATE POLICY "Participants can view transaction audit events"
    ON public.transaction_events FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.transactions t
            WHERE t.id = public.transaction_events.transaction_id
            AND (t.creator_id = auth.uid() OR t.payer_id = auth.uid() OR t.receiver_id = auth.uid()
                 OR EXISTS (SELECT 1 FROM public.manual_contacts mc WHERE mc.id = t.manual_contact_id AND mc.owner_id = auth.uid()))
        )
    );

CREATE POLICY "Participants can insert transaction audit events"
    ON public.transaction_events FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = actor_id);

-- Disputes: Visible to transaction participants
CREATE POLICY "Participants can view disputes"
    ON public.disputes FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.transactions t
            WHERE t.id = public.disputes.transaction_id
            AND (t.creator_id = auth.uid() OR t.payer_id = auth.uid() OR t.receiver_id = auth.uid())
        )
    );

CREATE POLICY "Participants can raise disputes"
    ON public.disputes FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = raised_by_id);

-- Notifications: Visible and updatable only by the notification recipient
CREATE POLICY "Users can view own notifications"
    ON public.notifications FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

CREATE POLICY "Users can update own notifications"
    ON public.notifications FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id);

-- ====================================================================
-- DATABASE TRIGGERS & FUNCTIONS
-- ====================================================================

-- 1. Automatically create public.profiles upon auth.users sign-up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    user_name_val TEXT;
    full_name_val TEXT;
BEGIN
    user_name_val := COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1));
    full_name_val := COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', user_name_val);
    
    INSERT INTO public.profiles (id, full_name, username, email, phone, avatar_url)
    VALUES (
        NEW.id,
        full_name_val,
        LOWER(user_name_val),
        NEW.email,
        NEW.raw_user_meta_data->>'phone',
        NEW.raw_user_meta_data->>'avatar_url'
    )
    ON CONFLICT (id) DO UPDATE SET
        full_name = EXCLUDED.full_name,
        updated_at = now();
        
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. Audit Trail Trigger on Transactions
CREATE OR REPLACE FUNCTION public.log_transaction_event()
RETURNS TRIGGER AS $$
BEGIN
    IF (TG_OP = 'INSERT') THEN
        INSERT INTO public.transaction_events (transaction_id, actor_id, action, previous_status, new_status, notes)
        VALUES (NEW.id, NEW.creator_id, 'created', NULL, NEW.status, NEW.notes);
    ELSIF (TG_OP = 'UPDATE' AND OLD.status != NEW.status) THEN
        INSERT INTO public.transaction_events (transaction_id, actor_id, action, previous_status, new_status, notes)
        VALUES (
            NEW.id, 
            COALESCE(auth.uid(), NEW.creator_id), 
            NEW.status::text, 
            OLD.status, 
            NEW.status, 
            'Status transitioned to ' || NEW.status
        );
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_log_transaction_event ON public.transactions;
CREATE TRIGGER trg_log_transaction_event
    AFTER INSERT OR UPDATE ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.log_transaction_event();
