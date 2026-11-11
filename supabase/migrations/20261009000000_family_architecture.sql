-- ====================================================================
-- HISAB KITAB - PRIVATE FAMILY FINANCIAL MANAGEMENT SYSTEM MIGRATION
-- Single Super Admin Architecture with Read-Only Family Members
-- ====================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. FAMILY WORKSPACES TABLE
CREATE TABLE IF NOT EXISTS public.family_workspaces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL DEFAULT 'Family Financial Workspace',
    admin_id UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
    currency TEXT NOT NULL DEFAULT 'PKR',
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 3. ALTER PROFILES TABLE FOR FAMILY ROLES & WORKSPACE SCOPE
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'workspace_id') THEN
        ALTER TABLE public.profiles ADD COLUMN workspace_id UUID REFERENCES public.family_workspaces(id) ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'role') THEN
        ALTER TABLE public.profiles ADD COLUMN role TEXT NOT NULL DEFAULT 'family_member';
        ALTER TABLE public.profiles ADD CONSTRAINT check_profile_role CHECK (role IN ('super_admin', 'family_member'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'is_active') THEN
        ALTER TABLE public.profiles ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT true;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_workspace ON public.profiles(workspace_id);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

-- 4. FAMILY RELATIONSHIPS TABLE (Bidirectional links between ANY two family members)
CREATE TABLE IF NOT EXISTS public.family_relationships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.family_workspaces(id) ON DELETE CASCADE,
    member_a_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    member_b_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    CONSTRAINT check_member_order CHECK (member_a_id < member_b_id),
    CONSTRAINT check_distinct_members CHECK (member_a_id != member_b_id),
    CONSTRAINT unique_family_relationship_pair UNIQUE (workspace_id, member_a_id, member_b_id)
);

CREATE INDEX IF NOT EXISTS idx_family_rel_workspace ON public.family_relationships(workspace_id);
CREATE INDEX IF NOT EXISTS idx_family_rel_member_a ON public.family_relationships(member_a_id);
CREATE INDEX IF NOT EXISTS idx_family_rel_member_b ON public.family_relationships(member_b_id);

-- 5. AUDIT LOGS TABLE FOR ADMINISTRATIVE & FINANCIAL TRACEABILITY
CREATE TABLE IF NOT EXISTS public.family_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID REFERENCES public.family_workspaces(id) ON DELETE CASCADE,
    actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    action TEXT NOT NULL, -- 'create_member', 'deactivate_member', 'create_relationship', 'create_loan', 'create_repayment', 'edit_transaction', 'void_transaction'
    entity_type TEXT NOT NULL, -- 'member', 'relationship', 'transaction'
    entity_id TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_workspace ON public.family_audit_logs(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.family_audit_logs(actor_id);

-- 6. ENHANCE TRANSACTIONS TABLE
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'relationship_id') THEN
        ALTER TABLE public.transactions ADD COLUMN relationship_id UUID REFERENCES public.family_relationships(id) ON DELETE RESTRICT;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'lender_id') THEN
        ALTER TABLE public.transactions ADD COLUMN lender_id UUID REFERENCES public.profiles(id);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'borrower_id') THEN
        ALTER TABLE public.transactions ADD COLUMN borrower_id UUID REFERENCES public.profiles(id);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'transaction_type') THEN
        ALTER TABLE public.transactions ADD COLUMN transaction_type TEXT NOT NULL DEFAULT 'LOAN';
        ALTER TABLE public.transactions ADD CONSTRAINT check_trans_family_type CHECK (transaction_type IN ('LOAN', 'REPAYMENT', 'VOID_ADJUSTMENT'));
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'parent_loan_id') THEN
        ALTER TABLE public.transactions ADD COLUMN parent_loan_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'is_voided') THEN
        ALTER TABLE public.transactions ADD COLUMN is_voided BOOLEAN NOT NULL DEFAULT false;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'void_reason') THEN
        ALTER TABLE public.transactions ADD COLUMN void_reason TEXT;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'voided_at') THEN
        ALTER TABLE public.transactions ADD COLUMN voided_at TIMESTAMPTZ;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'voided_by_id') THEN
        ALTER TABLE public.transactions ADD COLUMN voided_by_id UUID REFERENCES public.profiles(id);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_trans_relationship ON public.transactions(relationship_id);
CREATE INDEX IF NOT EXISTS idx_trans_lender ON public.transactions(lender_id);
CREATE INDEX IF NOT EXISTS idx_trans_borrower ON public.transactions(borrower_id);
CREATE INDEX IF NOT EXISTS idx_trans_parent_loan ON public.transactions(parent_loan_id);
CREATE INDEX IF NOT EXISTS idx_trans_is_voided ON public.transactions(is_voided);

-- 7. HELPER FUNCTIONS FOR SECURITY DEFINER ACCESS
CREATE OR REPLACE FUNCTION public.is_super_admin(check_uid UUID)
RETURNS BOOLEAN
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = check_uid AND role = 'super_admin' AND is_active = true
    );
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.get_user_workspace_id(check_uid UUID)
RETURNS UUID
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
    ws_id UUID;
BEGIN
    SELECT workspace_id INTO ws_id FROM public.profiles WHERE id = check_uid;
    RETURN ws_id;
END;
$$ LANGUAGE plpgsql;

-- 8. DEFAULT WORKSPACE SEEDING & DATA BACKFILL
DO $$
DECLARE
    default_ws_id UUID := '00000000-0000-0000-0000-000000000001';
    first_admin_id UUID;
    conn RECORD;
    tx RECORD;
    rel_id UUID;
BEGIN
    -- Determine primary administrator (first profile or default)
    SELECT id INTO first_admin_id FROM public.profiles ORDER BY created_at ASC LIMIT 1;

    -- Create family workspace if none exists
    IF NOT EXISTS (SELECT 1 FROM public.family_workspaces WHERE id = default_ws_id) THEN
        INSERT INTO public.family_workspaces (id, name, admin_id, currency)
        VALUES (default_ws_id, 'Private Family Workspace', first_admin_id, 'PKR');
    END IF;

    -- Assign all existing profiles to default family workspace
    UPDATE public.profiles
    SET workspace_id = default_ws_id
    WHERE workspace_id IS NULL;

    -- Ensure exactly one super admin exists
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'super_admin') THEN
        IF first_admin_id IS NOT NULL THEN
            UPDATE public.profiles SET role = 'super_admin' WHERE id = first_admin_id;
        END IF;
    END IF;

    -- Backfill family_relationships from existing connections
    FOR conn IN (SELECT id, user_a_id, user_b_id, created_at FROM public.connections) LOOP
        IF NOT EXISTS (
            SELECT 1 FROM public.family_relationships 
            WHERE workspace_id = default_ws_id AND member_a_id = conn.user_a_id AND member_b_id = conn.user_b_id
        ) THEN
            INSERT INTO public.family_relationships (id, workspace_id, member_a_id, member_b_id, created_at)
            VALUES (conn.id, default_ws_id, conn.user_a_id, conn.user_b_id, conn.created_at);
        END IF;
    END LOOP;

    -- Backfill transactions with lender_id, borrower_id, transaction_type, and relationship_id
    FOR tx IN (SELECT * FROM public.transactions WHERE payer_id IS NOT NULL AND receiver_id IS NOT NULL) LOOP
        -- Find or assign relationship
        SELECT id INTO rel_id FROM public.family_relationships
        WHERE workspace_id = default_ws_id 
          AND ((member_a_id = tx.payer_id AND member_b_id = tx.receiver_id) OR (member_a_id = tx.receiver_id AND member_b_id = tx.payer_id))
        LIMIT 1;

        UPDATE public.transactions
        SET 
            lender_id = COALESCE(lender_id, tx.payer_id),
            borrower_id = COALESCE(borrower_id, tx.receiver_id),
            transaction_type = CASE 
                WHEN type = 'SETTLEMENT' THEN 'REPAYMENT'
                ELSE 'LOAN'
            END,
            relationship_id = COALESCE(relationship_id, rel_id),
            status = 'confirmed' -- In private family system, admin-entered transactions are authoritative
        WHERE id = tx.id;
    END LOOP;

END $$;

-- 9. ROW LEVEL SECURITY (RLS) POLICIES
ALTER TABLE public.family_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_audit_logs ENABLE ROW LEVEL SECURITY;

-- Workspaces
DROP POLICY IF EXISTS "Members can view their workspace" ON public.family_workspaces;
CREATE POLICY "Members can view their workspace"
    ON public.family_workspaces FOR SELECT
    TO authenticated
    USING (
        admin_id = auth.uid() OR
        EXISTS (SELECT 1 FROM public.profiles WHERE profiles.id = auth.uid() AND profiles.workspace_id = family_workspaces.id)
    );

DROP POLICY IF EXISTS "Only super admin can manage workspace" ON public.family_workspaces;
CREATE POLICY "Only super admin can manage workspace"
    ON public.family_workspaces FOR ALL
    TO authenticated
    USING (public.is_super_admin(auth.uid()))
    WITH CHECK (public.is_super_admin(auth.uid()));

-- Profiles: Members view profiles in their own family workspace; Super admin manages them
DROP POLICY IF EXISTS "Family members can view workspace profiles" ON public.profiles;
CREATE POLICY "Family members can view workspace profiles"
    ON public.profiles FOR SELECT
    TO authenticated
    USING (
        workspace_id IS NOT NULL AND 
        workspace_id = public.get_user_workspace_id(auth.uid())
    );

DROP POLICY IF EXISTS "Super admin can insert workspace profiles" ON public.profiles;
CREATE POLICY "Super admin can insert workspace profiles"
    ON public.profiles FOR INSERT
    TO authenticated
    WITH CHECK (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Super admin can update workspace profiles" ON public.profiles;
CREATE POLICY "Super admin can update workspace profiles"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING (public.is_super_admin(auth.uid()) OR auth.uid() = id);

-- Family Relationships:
-- Super admin can view & manage ALL relationships
-- Family members can ONLY view relationships where they are participant A or B
DROP POLICY IF EXISTS "Super admin manages all relationships" ON public.family_relationships;
CREATE POLICY "Super admin manages all relationships"
    ON public.family_relationships FOR ALL
    TO authenticated
    USING (public.is_super_admin(auth.uid()))
    WITH CHECK (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Family members can view their own relationships" ON public.family_relationships;
CREATE POLICY "Family members can view their own relationships"
    ON public.family_relationships FOR SELECT
    TO authenticated
    USING (
        auth.uid() = member_a_id OR auth.uid() = member_b_id
    );

-- Transactions:
-- Super Admin has full CRUD.
-- Family Members can ONLY SELECT transactions they participate in (lender or borrower).
-- Non-admins CANNOT INSERT, UPDATE, or DELETE transactions.
DROP POLICY IF EXISTS "Super admin has full control over transactions" ON public.transactions;
CREATE POLICY "Super admin has full control over transactions"
    ON public.transactions FOR ALL
    TO authenticated
    USING (public.is_super_admin(auth.uid()))
    WITH CHECK (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Family members can only view their own transactions" ON public.transactions;
CREATE POLICY "Family members can only view their own transactions"
    ON public.transactions FOR SELECT
    TO authenticated
    USING (
        auth.uid() = lender_id OR 
        auth.uid() = borrower_id OR 
        auth.uid() = payer_id OR 
        auth.uid() = receiver_id
    );

-- Audit Logs:
-- Super Admin can view all audit logs.
DROP POLICY IF EXISTS "Super admin can view audit logs" ON public.family_audit_logs;
CREATE POLICY "Super admin can view audit logs"
    ON public.family_audit_logs FOR SELECT
    TO authenticated
    USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Super admin can insert audit logs" ON public.family_audit_logs;
CREATE POLICY "Super admin can insert audit logs"
    ON public.family_audit_logs FOR INSERT
    TO authenticated
    WITH CHECK (public.is_super_admin(auth.uid()));

-- 10. REALTIME PUBLICATION SETUP FOR NEW TABLES
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND tablename = 'family_relationships'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.family_relationships;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND tablename = 'family_workspaces'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.family_workspaces;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND tablename = 'family_audit_logs'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.family_audit_logs;
    END IF;
EXCEPTION
    WHEN OTHERS THEN NULL;
END $$;
