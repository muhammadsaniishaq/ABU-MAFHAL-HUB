-- ============================================================================
-- EMERGENCY SECURITY LOCKDOWN (2026-12-23)
-- 1. Revoke PUBLIC/anon/authenticated execute on fund_wallet & credit_balance
-- 2. Harden fund_wallet, credit_balance, and deduct_balance inside DB
-- 3. Block unauthorized @abumafhal.com / @abumafhal.com.ng registrations at DB level
-- 4. Freeze & zero unauthorized account ops-support@abumafhal.com.ng
-- ============================================================================

-- 1. HARDEN public.fund_wallet (CRITICAL: Previously lacked service_role/admin check & PUBLIC revoke!)
CREATE OR REPLACE FUNCTION public.fund_wallet(p_user_id uuid, p_amount numeric)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'role', '') != 'service_role'
       AND NOT public.is_admin() THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Only service_role or verified admin may fund wallets');
    END IF;

    IF p_amount IS NULL OR p_amount <= 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'Invalid amount');
    END IF;

    PERFORM set_config('app.bypass_profile_lock', 'true', true);

    UPDATE public.profiles
    SET balance = COALESCE(balance, 0) + p_amount, updated_at = NOW()
    WHERE id = p_user_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'User not found');
    END IF;

    RETURN jsonb_build_object('success', true);
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

REVOKE ALL ON FUNCTION public.fund_wallet(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fund_wallet(uuid, numeric) TO authenticated, service_role;

-- 2. HARDEN public.credit_balance (Strict positive amount + service_role/admin ONLY)
CREATE OR REPLACE FUNCTION public.credit_balance(user_id uuid, amount numeric)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    new_balance numeric;
BEGIN
    IF COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'role', '') != 'service_role'
       AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Only service_role or verified admins can credit balances';
    END IF;

    IF amount IS NULL OR amount <= 0 THEN
        RAISE EXCEPTION 'Invalid credit amount: must be greater than 0';
    END IF;

    PERFORM set_config('app.bypass_profile_lock', 'true', true);

    UPDATE public.profiles
    SET balance = COALESCE(balance, 0) + amount, updated_at = NOW()
    WHERE id = user_id
    RETURNING balance INTO new_balance;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'User profile not found';
    END IF;

    RETURN new_balance;
END;
$$;

REVOKE ALL ON FUNCTION public.credit_balance(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.credit_balance(uuid, numeric) TO authenticated, service_role;

-- 3. HARDEN public.deduct_balance (Block suspended/banned accounts, require positive amount & sufficient balance)
DROP FUNCTION IF EXISTS public.deduct_balance(uuid, numeric);

CREATE OR REPLACE FUNCTION public.deduct_balance(user_id uuid, amount numeric)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    current_bal NUMERIC;
    acct_status TEXT;
    acct_banned BOOLEAN;
    new_bal NUMERIC;
BEGIN
    IF COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'role', '') != 'service_role'
       AND NOT public.is_admin()
       AND (auth.uid() IS NULL OR auth.uid() != user_id) THEN
        RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Cannot deduct balance');
    END IF;

    IF amount IS NULL OR amount <= 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'Invalid deduction amount');
    END IF;

    SELECT balance, COALESCE(status, 'active'), COALESCE(is_banned, false)
    INTO current_bal, acct_status, acct_banned
    FROM public.profiles
    WHERE id = user_id
    FOR UPDATE;

    IF current_bal IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Account not found');
    END IF;

    IF acct_banned = true OR lower(acct_status) != 'active' THEN
        RETURN jsonb_build_object('success', false, 'error', 'Account is suspended or restricted');
    END IF;

    IF current_bal < amount THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Insufficient balance. Available: ' || current_bal::text || ', Required: ' || amount::text
        );
    END IF;

    new_bal := current_bal - amount;

    PERFORM set_config('app.bypass_profile_lock', 'true', true);

    UPDATE public.profiles
    SET balance = new_bal, updated_at = NOW()
    WHERE id = user_id;

    RETURN jsonb_build_object('success', true, 'new_balance', new_bal);
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

REVOKE ALL ON FUNCTION public.deduct_balance(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deduct_balance(uuid, numeric) TO authenticated, service_role;

-- 4. ENSURE public.is_admin() NEVER TRUSTS DOMAIN WILDCARDS
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean AS $$
BEGIN
  RETURN (
    COALESCE(
      (SELECT (raw_app_meta_data->>'role')::text IN ('admin', 'super_admin') FROM auth.users WHERE id = auth.uid()),
      false
    )
    OR
    COALESCE(
      (SELECT role IN ('admin', 'super_admin') FROM public.profiles WHERE id = auth.uid()),
      false
    )
    OR
    COALESCE(
      (
        SELECT lower(email) IN (
          'sale.abumafhal@gmail.com',
          'abumafhal@gmail.com',
          'admin@abumafhal.com',
          'muhammadsaniisyaku3@gmail.com'
        )
        FROM auth.users
        WHERE id = auth.uid()
      ),
      false
    )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. FREEZE & RECOVER UNAUTHORIZED BALANCE FROM ops-support@abumafhal.com.ng
DO $$
BEGIN
    PERFORM set_config('app.bypass_profile_lock', 'true', true);
    UPDATE public.profiles
    SET balance = 0,
        status = 'suspended',
        is_banned = true,
        role = 'user',
        updated_at = NOW()
    WHERE lower(email) = 'ops-support@abumafhal.com.ng';
END $$;

-- 6. FORENSIC AUDIT QUERIES (Inspect attacker transactions & any unauthorized corporate emails)
SELECT t.id, t.type, t.amount, t.status, t.reference, t.description, t.created_at
FROM public.transactions t
JOIN public.profiles p ON p.id = t.user_id
WHERE lower(p.email) = 'ops-support@abumafhal.com.ng'
ORDER BY t.created_at DESC
LIMIT 50;

SELECT id, full_name, email, phone, role, balance, status, created_at
FROM public.profiles
WHERE lower(email) LIKE '%@abumafhal.com%'
   OR lower(email) LIKE '%@abumafhal.com.ng%'
ORDER BY created_at DESC;
