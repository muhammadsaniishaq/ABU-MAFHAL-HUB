-- ============================================================================
-- OTP FORTRESS & AUTH LOCKDOWN MIGRATION (2026-12-23)
-- 1. CRITICAL: Close public.user_otps RLS leak ("OR auth.uid() IS NULL"!)
-- 2. Revoke direct table access on public.user_otps from PUBLIC, anon, authenticated
-- 3. Revoke public.confirm_user_email from PUBLIC, anon, authenticated
-- 4. Ensure attempts tracking column exists & purge expired OTPs
-- ============================================================================

-- 1. Ensure attempts column exists on public.user_otps
ALTER TABLE public.user_otps ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;

-- 2. CRITICAL: Drop leaky policy that allowed anon/users to SELECT OTP codes directly!
ALTER TABLE public.user_otps ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own otps" ON public.user_otps;
DROP POLICY IF EXISTS "Allow public read" ON public.user_otps;
DROP POLICY IF EXISTS "Allow authenticated read" ON public.user_otps;

-- Lock down table privileges so ONLY service_role (Edge Functions) can read/write OTPs!
REVOKE ALL ON TABLE public.user_otps FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.user_otps TO service_role;

-- 3. CRITICAL: Lock down public.confirm_user_email(text) so anon/users CANNOT bypass email OTP!
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'confirm_user_email'
    ) THEN
        REVOKE ALL ON FUNCTION public.confirm_user_email(text) FROM PUBLIC, anon, authenticated;
        GRANT EXECUTE ON FUNCTION public.confirm_user_email(text) TO service_role;
    END IF;
END $$;

-- 4. Purge stale/expired OTP records
DELETE FROM public.user_otps WHERE expires_at < NOW() - INTERVAL '1 hour';
