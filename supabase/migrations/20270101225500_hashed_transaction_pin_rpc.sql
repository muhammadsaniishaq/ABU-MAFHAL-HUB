-- ============================================================================
-- P2 SECURITY UPGRADE: Server-Side Bcrypt Transaction PIN & 5-Attempt Lockout
-- 1. Enable pgcrypto & add transaction_pin_hash, pin_failed_attempts, pin_locked_until
-- 2. Backfill any existing plaintext transaction_pin into bcrypt hash & wipe plaintext
-- 3. Create SECURITY DEFINER RPCs: has_transaction_pin, set_transaction_pin, verify_transaction_pin
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS transaction_pin_hash TEXT,
  ADD COLUMN IF NOT EXISTS pin_failed_attempts INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pin_locked_until TIMESTAMPTZ;

-- One-time safe backfill: hash any existing 4-digit plaintext PINs with bcrypt and clear plaintext column
DO $$
BEGIN
  PERFORM set_config('app.bypass_profile_lock', 'true', true);
  UPDATE public.profiles
  SET
    transaction_pin_hash = crypt(trim(transaction_pin), gen_salt('bf', 10)),
    transaction_pin = NULL,
    updated_at = NOW()
  WHERE transaction_pin IS NOT NULL
    AND length(trim(transaction_pin)) >= 4
    AND transaction_pin_hash IS NULL;
END $$;

-- 1. Check whether the authenticated user has a PIN configured (never leaks PIN or hash)
CREATE OR REPLACE FUNCTION public.has_transaction_pin()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_has BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT (
    (transaction_pin_hash IS NOT NULL AND length(transaction_pin_hash) > 0)
    OR (transaction_pin IS NOT NULL AND length(trim(transaction_pin)) >= 4)
  )
  INTO v_has
  FROM public.profiles
  WHERE id = v_uid;

  RETURN COALESCE(v_has, FALSE);
END;
$$;

REVOKE ALL ON FUNCTION public.has_transaction_pin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_transaction_pin() TO authenticated, service_role;

-- 2. Set / Update Transaction PIN using bcrypt (cost 10) and clear legacy plaintext column
CREATE OR REPLACE FUNCTION public.set_transaction_pin(p_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := regexp_replace(COALESCE(p_pin, ''), '\D', '', 'g');
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Authentication required');
  END IF;

  IF length(v_clean) != 4 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Transaction PIN must be exactly 4 digits');
  END IF;

  PERFORM set_config('app.bypass_profile_lock', 'true', true);

  UPDATE public.profiles
  SET
    transaction_pin_hash = crypt(v_clean, gen_salt('bf', 10)),
    transaction_pin = NULL,
    pin_failed_attempts = 0,
    pin_locked_until = NULL,
    updated_at = NOW()
  WHERE id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'User profile not found');
  END IF;

  RETURN jsonb_build_object('success', true);
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$$;

REVOKE ALL ON FUNCTION public.set_transaction_pin(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_transaction_pin(TEXT) TO authenticated, service_role;

-- 3. Verify Transaction PIN server-side with automatic 5-attempt / 15-minute brute-force lockout
CREATE OR REPLACE FUNCTION public.verify_transaction_pin(p_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := regexp_replace(COALESCE(p_pin, ''), '\D', '', 'g');
  v_hash TEXT;
  v_legacy TEXT;
  v_attempts INTEGER;
  v_locked_until TIMESTAMPTZ;
  v_is_valid BOOLEAN := FALSE;
  v_new_attempts INTEGER;
  v_lock_seconds INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'error', 'Authentication required');
  END IF;

  IF length(v_clean) != 4 THEN
    RETURN jsonb_build_object('valid', false, 'error', 'PIN must be 4 digits');
  END IF;

  SELECT
    transaction_pin_hash,
    transaction_pin,
    COALESCE(pin_failed_attempts, 0),
    pin_locked_until
  INTO v_hash, v_legacy, v_attempts, v_locked_until
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'error', 'Profile not found');
  END IF;

  -- Check active server-side lockout
  IF v_locked_until IS NOT NULL AND v_locked_until > NOW() THEN
    v_lock_seconds := CEIL(EXTRACT(EPOCH FROM (v_locked_until - NOW())))::INTEGER;
    RETURN jsonb_build_object(
      'valid', false,
      'locked', true,
      'lock_seconds', GREATEST(1, v_lock_seconds),
      'remaining_attempts', 0,
      'error', 'Too many incorrect PIN attempts. Account PIN is temporarily locked.'
    );
  END IF;

  -- Check hashed PIN first, then seamlessly auto-migrate any legacy plaintext PIN
  IF v_hash IS NOT NULL AND length(v_hash) > 0 THEN
    v_is_valid := (crypt(v_clean, v_hash) = v_hash);
  ELSIF v_legacy IS NOT NULL AND trim(v_legacy) = v_clean THEN
    v_is_valid := TRUE;
    PERFORM set_config('app.bypass_profile_lock', 'true', true);
    UPDATE public.profiles
    SET
      transaction_pin_hash = crypt(v_clean, gen_salt('bf', 10)),
      transaction_pin = NULL,
      updated_at = NOW()
    WHERE id = v_uid;
  ELSE
    v_is_valid := FALSE;
  END IF;

  PERFORM set_config('app.bypass_profile_lock', 'true', true);

  IF v_is_valid THEN
    UPDATE public.profiles
    SET
      pin_failed_attempts = 0,
      pin_locked_until = NULL,
      updated_at = NOW()
    WHERE id = v_uid;

    RETURN jsonb_build_object('valid', true, 'locked', false, 'remaining_attempts', 5);
  ELSE
    v_new_attempts := v_attempts + 1;
    IF v_new_attempts >= 5 THEN
      UPDATE public.profiles
      SET
        pin_failed_attempts = v_new_attempts,
        pin_locked_until = NOW() + INTERVAL '15 minutes',
        updated_at = NOW()
      WHERE id = v_uid;

      RETURN jsonb_build_object(
        'valid', false,
        'locked', true,
        'lock_seconds', 900,
        'remaining_attempts', 0,
        'error', 'Too many incorrect PIN attempts. Transactions locked for 15 minutes.'
      );
    ELSE
      UPDATE public.profiles
      SET
        pin_failed_attempts = v_new_attempts,
        updated_at = NOW()
      WHERE id = v_uid;

      RETURN jsonb_build_object(
        'valid', false,
        'locked', false,
        'remaining_attempts', 5 - v_new_attempts,
        'error', 'Incorrect transaction PIN.'
      );
    END IF;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('valid', false, 'error', SQLERRM);
END;
$$;

REVOKE ALL ON FUNCTION public.verify_transaction_pin(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_transaction_pin(TEXT) TO authenticated, service_role;
