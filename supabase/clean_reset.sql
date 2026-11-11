-- ====================================================================
-- HISAB KITAB - BULLETPROOF DATABASE SCHEMA & CLEAN RESET SCRIPT
-- RUN THIS IN SUPABASE SQL EDITOR
-- ====================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. ENSURE ALL REQUIRED TABLES EXIST (PREVENTS 42P01 ERRORS)

-- Table: Family Workspaces
CREATE TABLE IF NOT EXISTS public.family_workspaces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL DEFAULT 'Family Financial Workspace',
    admin_id UUID,
    currency TEXT NOT NULL DEFAULT 'PKR',
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- Table: Profiles (ensure columns exist)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY,
    full_name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    email TEXT,
    phone TEXT,
    avatar_url TEXT,
    currency TEXT DEFAULT 'PKR',
    status TEXT DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'workspace_id') THEN
        ALTER TABLE public.profiles ADD COLUMN workspace_id UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'role') THEN
        ALTER TABLE public.profiles ADD COLUMN role TEXT NOT NULL DEFAULT 'family_member';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'is_active') THEN
        ALTER TABLE public.profiles ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT true;
    END IF;
END $$;

-- Table: Family Relationships (Mutual links between any two members)
CREATE TABLE IF NOT EXISTS public.family_relationships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID,
    member_a_id UUID NOT NULL,
    member_b_id UUID NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- Table: Family Audit Logs
CREATE TABLE IF NOT EXISTS public.family_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID,
    actor_id UUID,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- Table: Transactions (ensure columns exist)
CREATE TABLE IF NOT EXISTS public.transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_id UUID,
    payer_id UUID,
    receiver_id UUID,
    type TEXT DEFAULT 'TRANSACTION',
    amount NUMERIC NOT NULL,
    currency TEXT DEFAULT 'PKR',
    status TEXT DEFAULT 'confirmed',
    date TIMESTAMPTZ DEFAULT now(),
    due_date TIMESTAMPTZ,
    category_id TEXT DEFAULT 'loan',
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'relationship_id') THEN
        ALTER TABLE public.transactions ADD COLUMN relationship_id UUID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'is_voided') THEN
        ALTER TABLE public.transactions ADD COLUMN is_voided BOOLEAN DEFAULT false;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'transactions' AND column_name = 'is_edited') THEN
        ALTER TABLE public.transactions ADD COLUMN is_edited BOOLEAN DEFAULT false;
    END IF;
END $$;

-- 3. SAFELY WIPE EXISTING FINANCIAL DATA
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'family_audit_logs') THEN
        TRUNCATE TABLE public.family_audit_logs CASCADE;
    END IF;
    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'disputes') THEN
        TRUNCATE TABLE public.disputes CASCADE;
    END IF;
    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'transaction_events') THEN
        TRUNCATE TABLE public.transaction_events CASCADE;
    END IF;
    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'transactions') THEN
        TRUNCATE TABLE public.transactions CASCADE;
    END IF;
    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'family_relationships') THEN
        TRUNCATE TABLE public.family_relationships CASCADE;
    END IF;
    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'connections') THEN
        TRUNCATE TABLE public.connections CASCADE;
    END IF;
    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'connection_requests') THEN
        TRUNCATE TABLE public.connection_requests CASCADE;
    END IF;
    IF EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'manual_contacts') THEN
        TRUNCATE TABLE public.manual_contacts CASCADE;
    END IF;
END $$;

-- 4. REMOVE ALL OLD DUMMY USERS EXCEPT SUPER ADMIN
DELETE FROM public.profiles WHERE email != 'admin@gmail.com' AND username != 'admin';
DELETE FROM auth.users WHERE email != 'admin@gmail.com';

-- 5. RE-INITIALIZE THE SINGLE SUPER ADMIN WITH KNOWN CREDENTIALS
DO $$
DECLARE
    v_workspace_id UUID := '00000000-0000-0000-0000-000000000001';
    v_admin_user_id UUID;
    v_admin_hash TEXT := crypt('admin123', gen_salt('bf'));
BEGIN
    SELECT id INTO v_admin_user_id FROM auth.users WHERE email = 'admin@gmail.com' LIMIT 1;

    IF v_admin_user_id IS NULL THEN
        v_admin_user_id := gen_random_uuid();
        INSERT INTO auth.users (
            instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
            raw_app_meta_data, raw_user_meta_data, created_at, updated_at
        ) VALUES (
            '00000000-0000-0000-0000-000000000000', v_admin_user_id, 'authenticated', 'authenticated',
            'admin@gmail.com', v_admin_hash, now(),
            '{"provider":"email","providers":["email"]}',
            '{"full_name":"Admin","username":"admin","role":"super_admin"}', now(), now()
        );
    ELSE
        UPDATE auth.users
        SET encrypted_password = v_admin_hash,
            raw_user_meta_data = '{"full_name":"Admin","username":"admin","role":"super_admin"}',
            email_confirmed_at = COALESCE(email_confirmed_at, now()),
            updated_at = now()
        WHERE id = v_admin_user_id;
    END IF;

    -- Ensure Auth Identity exists safely
    BEGIN
        INSERT INTO auth.identities (
            id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
        ) VALUES (
            v_admin_user_id, v_admin_user_id,
            format('{"sub":"%s","email":"%s"}', v_admin_user_id::text, 'admin@gmail.com')::jsonb,
            'email', v_admin_user_id::text, now(), now(), now()
        ) ON CONFLICT (provider, provider_id) DO UPDATE SET updated_at = now();
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;

    -- Ensure Family Workspace exists
    DELETE FROM public.family_workspaces WHERE id != v_workspace_id;
    INSERT INTO public.family_workspaces (id, name, admin_id, currency, created_at, updated_at)
    VALUES (v_workspace_id, 'Family Financial Workspace', v_admin_user_id, 'PKR', now(), now())
    ON CONFLICT (id) DO UPDATE SET admin_id = EXCLUDED.admin_id, updated_at = now();

    -- Ensure Super Admin Profile exists
    INSERT INTO public.profiles (
        id, full_name, username, email, currency, role, workspace_id, is_active, status, created_at, updated_at
    ) VALUES (
        v_admin_user_id, 'Admin', 'admin', 'admin@gmail.com', 'PKR', 'super_admin', v_workspace_id, true, 'active', now(), now()
    )
    ON CONFLICT (id) DO UPDATE SET
        full_name = 'Admin',
        username = 'admin',
        email = 'admin@gmail.com',
        role = 'super_admin',
        workspace_id = EXCLUDED.workspace_id,
        is_active = true,
        status = 'active',
        updated_at = now();

END $$;

-- 6. CONFIGURE PERMISSIVE ROW LEVEL SECURITY (RLS) POLICIES
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow view family transactions" ON public.transactions;
DROP POLICY IF EXISTS "Allow insert family transactions" ON public.transactions;
DROP POLICY IF EXISTS "Allow update family transactions" ON public.transactions;
DROP POLICY IF EXISTS "Allow all for authenticated on transactions" ON public.transactions;
CREATE POLICY "Allow all for authenticated on transactions" ON public.transactions FOR ALL TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for authenticated on profiles" ON public.profiles;
CREATE POLICY "Allow all for authenticated on profiles" ON public.profiles FOR ALL TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.family_relationships ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for authenticated on relationships" ON public.family_relationships;
CREATE POLICY "Allow all for authenticated on relationships" ON public.family_relationships FOR ALL TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.family_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for authenticated on audit logs" ON public.family_audit_logs;
CREATE POLICY "Allow all for authenticated on audit logs" ON public.family_audit_logs FOR ALL TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.family_workspaces ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for authenticated on workspaces" ON public.family_workspaces;
CREATE POLICY "Allow all for authenticated on workspaces" ON public.family_workspaces FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- RESULT CONFIRMATION
SELECT 'DATABASE SETUP & RESET COMPLETED SUCCESSFULLY! Super Admin: admin@gmail.com / admin123' as status;
