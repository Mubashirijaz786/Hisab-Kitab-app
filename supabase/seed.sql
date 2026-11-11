-- ====================================================================
-- HISAB KITAB - CLEAN SINGLE SUPER ADMIN SEED
-- Only 1 Super Admin: Admin (admin@gmail.com / admin123)
-- All dummy members and dummy transactions removed
-- ====================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

DO $$
DECLARE
    workspace_id UUID := '00000000-0000-0000-0000-000000000001';
    admin_user_id UUID;
    admin_hash TEXT := crypt('admin123', gen_salt('bf'));
BEGIN
    SELECT id INTO admin_user_id FROM auth.users WHERE email = 'admin@gmail.com' LIMIT 1;

    IF admin_user_id IS NULL THEN
        admin_user_id := gen_random_uuid();
        INSERT INTO auth.users (
            instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
            raw_app_meta_data, raw_user_meta_data, created_at, updated_at
        ) VALUES (
            '00000000-0000-0000-0000-000000000000', admin_user_id, 'authenticated', 'authenticated',
            'admin@gmail.com', admin_hash, now(),
            '{"provider":"email","providers":["email"]}',
            '{"full_name":"Admin","username":"admin","role":"super_admin"}', now(), now()
        );
    ELSE
        UPDATE auth.users
        SET encrypted_password = admin_hash,
            raw_user_meta_data = '{"full_name":"Admin","username":"admin","role":"super_admin"}',
            email_confirmed_at = COALESCE(email_confirmed_at, now()),
            updated_at = now()
        WHERE id = admin_user_id;
    END IF;

    -- Ensure Auth Identity exists safely
    BEGIN
        INSERT INTO auth.identities (
            id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
        ) VALUES (
            admin_user_id, admin_user_id,
            format('{"sub":"%s","email":"%s"}', admin_user_id::text, 'admin@gmail.com')::jsonb,
            'email', admin_user_id::text, now(), now(), now()
        ) ON CONFLICT (provider, provider_id) DO UPDATE SET updated_at = now();
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;

    -- Workspace
    INSERT INTO public.family_workspaces (id, name, admin_id, currency, created_at, updated_at)
    VALUES (workspace_id, 'Family Financial Workspace', admin_user_id, 'PKR', now(), now())
    ON CONFLICT (id) DO UPDATE SET admin_id = admin_user_id, updated_at = now();

    -- Super Admin Profile
    INSERT INTO public.profiles (
        id, full_name, username, email, currency, role, workspace_id, is_active, status, created_at, updated_at
    ) VALUES (
        admin_user_id, 'Admin', 'admin', 'admin@gmail.com', 'PKR', 'super_admin', workspace_id, true, 'active', now(), now()
    )
    ON CONFLICT (id) DO UPDATE SET
        full_name = 'Admin',
        username = 'admin',
        email = 'admin@gmail.com',
        role = 'super_admin',
        workspace_id = workspace_id,
        is_active = true,
        status = 'active',
        updated_at = now();

END $$;
