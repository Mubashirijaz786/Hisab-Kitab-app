-- ====================================================================
-- HISAB KITAB - BACKEND FIXES & RLS COMPLETION MIGRATION
-- Run this in Supabase SQL Editor to resolve all backend RLS and trigger issues.
-- ====================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. FIX NOTIFICATIONS RLS (CRITICAL: Allow authenticated users to insert notifications)
DROP POLICY IF EXISTS "Users can insert notifications" ON public.notifications;
CREATE POLICY "Users can insert notifications"
    ON public.notifications FOR INSERT
    TO authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Users can delete own notifications" ON public.notifications;
CREATE POLICY "Users can delete own notifications"
    ON public.notifications FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

-- 3. FIX CONNECTIONS RLS (CRITICAL: Allow users to insert accepted connections)
DROP POLICY IF EXISTS "Users can insert connections" ON public.connections;
CREATE POLICY "Users can insert connections"
    ON public.connections FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_a_id OR auth.uid() = user_b_id);

-- 4. FIX CONNECTION REQUESTS RLS (Allow deleting cancelled/rejected requests)
DROP POLICY IF EXISTS "Users can delete relevant connection requests" ON public.connection_requests;
CREATE POLICY "Users can delete relevant connection requests"
    ON public.connection_requests FOR DELETE
    TO authenticated
    USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

-- 5. FIX PROFILES RLS (Allow self-insert fallback if trigger was delayed)
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile"
    ON public.profiles FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = id);

-- 6. FIX TRANSACTIONS RLS (Allow creator to delete their own pending transaction)
DROP POLICY IF EXISTS "Creators can delete their pending transactions" ON public.transactions;
CREATE POLICY "Creators can delete their pending transactions"
    ON public.transactions FOR DELETE
    TO authenticated
    USING (auth.uid() = creator_id AND status = 'pending');

-- 7. FIX DISPUTES RLS (Allow updating dispute status e.g. resolved/withdrawn)
DROP POLICY IF EXISTS "Participants can update disputes" ON public.disputes;
CREATE POLICY "Participants can update disputes"
    ON public.disputes FOR UPDATE
    TO authenticated
    USING (
        auth.uid() = raised_by_id OR
        EXISTS (
            SELECT 1 FROM public.transactions t
            WHERE t.id = public.disputes.transaction_id
            AND (t.creator_id = auth.uid() OR t.payer_id = auth.uid() OR t.receiver_id = auth.uid())
        )
    );

-- 8. FIX HANDLE_NEW_USER TRIGGER (Prevent duplicate username collisions crashing signup)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER 
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
    base_username TEXT;
    candidate_username TEXT;
    full_name_val TEXT;
    counter INT := 0;
BEGIN
    -- Extract or derive full name
    full_name_val := COALESCE(
        NEW.raw_user_meta_data->>'full_name', 
        NEW.raw_user_meta_data->>'name', 
        split_part(NEW.email, '@', 1)
    );
    
    -- Extract base username, sanitized
    base_username := LOWER(REGEXP_REPLACE(
        COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1)),
        '[^a-zA-Z0-9_]', '', 'g'
    ));
    
    IF base_username = '' THEN
        base_username := 'user_' || SUBSTR(REPLACE(NEW.id::TEXT, '-', ''), 1, 6);
    END IF;

    candidate_username := base_username;

    -- Ensure unique username without crashing signup
    WHILE EXISTS (SELECT 1 FROM public.profiles WHERE username = candidate_username AND id != NEW.id) LOOP
        counter := counter + 1;
        candidate_username := base_username || counter::TEXT;
        IF counter > 20 THEN
            candidate_username := base_username || '_' || SUBSTR(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 5);
            EXIT;
        END IF;
    END LOOP;
    
    INSERT INTO public.profiles (id, full_name, username, email, phone, avatar_url, currency)
    VALUES (
        NEW.id,
        full_name_val,
        candidate_username,
        COALESCE(NEW.email, candidate_username || '@example.com'),
        NEW.raw_user_meta_data->>'phone',
        NEW.raw_user_meta_data->>'avatar_url',
        'PKR'
    )
    ON CONFLICT (id) DO UPDATE SET
        full_name = EXCLUDED.full_name,
        updated_at = now();
        
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Reattach trigger
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 9. REALTIME PUBLICATION SETUP
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND tablename = 'notifications'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND tablename = 'transactions'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.transactions;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' AND tablename = 'connections'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.connections;
    END IF;
EXCEPTION
    WHEN OTHERS THEN NULL;
END $$;
