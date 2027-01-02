-- ============================================================================
-- WhatsApp Bot Server-Side Bcrypt PIN Verification RPC (service_role ONLY)
-- Allows whatsapp-bot & whatsapp-webhook Edge Functions to verify bcrypt-hashed
-- transaction_pin_hash securely with 5-attempt / 15-minute lockout.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.verify_user_pin_service(p_user_id UUID, p_pin TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean TEXT := regexp_replace(COALESCE(p_pin, ''), '\D', '', 'g');
  v_hash TEXT;
  v_legacy TEXT;
  v_attempts INTEGER;
  v_locked_until TIMESTAMPTZ;
  v_is_valid BOOLEAN := FALSE;
  v_new_attempts INTEGER;
BEGIN
  IF COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'role', '') != 'service_role' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'unauthorized');
  END IF;

  IF p_user_id IS NULL OR length(v_clean) != 4 THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_input');
  END IF;

  SELECT
    transaction_pin_hash,
    transaction_pin,
    COALESCE(pin_failed_attempts, 0),
    pin_locked_until
  INTO v_hash, v_legacy, v_attempts, v_locked_until
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_found');
  END IF;

  IF v_locked_until IS NOT NULL AND v_locked_until > NOW() THEN
    RETURN jsonb_build_object('success', false, 'reason', 'locked');
  END IF;

  IF (v_hash IS NULL OR length(v_hash) = 0) AND (v_legacy IS NULL OR length(trim(v_legacy)) < 4) THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_set');
  END IF;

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
    WHERE id = p_user_id;
  END IF;

  PERFORM set_config('app.bypass_profile_lock', 'true', true);

  IF v_is_valid THEN
    UPDATE public.profiles
    SET pin_failed_attempts = 0, pin_locked_until = NULL, updated_at = NOW()
    WHERE id = p_user_id;
    RETURN jsonb_build_object('success', true);
  ELSE
    v_new_attempts := v_attempts + 1;
    IF v_new_attempts >= 5 THEN
      UPDATE public.profiles
      SET pin_failed_attempts = v_new_attempts, pin_locked_until = NOW() + INTERVAL '15 minutes', updated_at = NOW()
      WHERE id = p_user_id;
      RETURN jsonb_build_object('success', false, 'reason', 'locked');
    ELSE
      UPDATE public.profiles
      SET pin_failed_attempts = v_new_attempts, updated_at = NOW()
      WHERE id = p_user_id;
      RETURN jsonb_build_object('success', false, 'reason', 'mismatch');
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_user_pin_service(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_user_pin_service(UUID, TEXT) TO service_role;
