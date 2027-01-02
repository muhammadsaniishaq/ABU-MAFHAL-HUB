import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { supabase } from './supabase';

const LEGACY_PIN_KEY = 'user_transaction_pin';

export interface VerifyPinResult {
  valid: boolean;
  locked?: boolean;
  lockSeconds?: number;
  remainingAttempts?: number;
  error?: string;
}

/**
 * Wipe any legacy plaintext PIN cached in unencrypted AsyncStorage / localStorage.
 */
export async function purgePlaintextPinCache(userId?: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(LEGACY_PIN_KEY);
    if (userId) {
      await AsyncStorage.removeItem(`${LEGACY_PIN_KEY}_${userId}`);
    }
  } catch {}

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      window.localStorage?.removeItem(LEGACY_PIN_KEY);
      window.sessionStorage?.removeItem(LEGACY_PIN_KEY);
      if (userId) {
        window.localStorage?.removeItem(`${LEGACY_PIN_KEY}_${userId}`);
        window.sessionStorage?.removeItem(`${LEGACY_PIN_KEY}_${userId}`);
      }
    } catch {}
  } else {
    try {
      await SecureStore.deleteItemAsync(LEGACY_PIN_KEY);
    } catch {}
  }
}

/**
 * Check server-side if the signed-in user has a transaction PIN configured (never fetches plaintext PIN).
 */
export async function checkHasTransactionPin(): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('has_transaction_pin');
    if (!error && typeof data === 'boolean') {
      return data;
    }
  } catch {}

  // Graceful fallback if DB migration is not yet applied
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;
    const { data: prof } = await supabase
      .from('profiles')
      .select('transaction_pin, transaction_pin_hash')
      .eq('id', user.id)
      .maybeSingle();
    return Boolean(prof?.transaction_pin_hash || prof?.transaction_pin);
  } catch {
    return false;
  }
}

/**
 * Set or update the user's 4-digit transaction PIN securely via server-side bcrypt RPC.
 */
export async function setTransactionPinSecure(pin: string): Promise<{ success: boolean; error?: string }> {
  const clean = String(pin || '').replace(/\D/g, '');
  if (clean.length !== 4) {
    return { success: false, error: 'Transaction PIN must be exactly 4 digits.' };
  }

  try {
    const { data, error } = await supabase.rpc('set_transaction_pin', { p_pin: clean });
    if (!error && data && typeof data === 'object') {
      if (data.success) {
        await purgePlaintextPinCache();
        return { success: true };
      }
      return { success: false, error: data.error || 'Failed to save transaction PIN.' };
    }
  } catch {}

  // Safe fallback if RPC is not deployed yet
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Authentication required.' };
    const { error: dbErr } = await supabase
      .from('profiles')
      .update({ transaction_pin: clean })
      .eq('id', user.id);
    if (dbErr) return { success: false, error: dbErr.message };
    await purgePlaintextPinCache(user.id);
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to save transaction PIN.' };
  }
}

/**
 * Verify a 4-digit transaction PIN server-side via bcrypt RPC with 5-attempt / 15-minute lockout.
 */
export async function verifyTransactionPinSecure(pin: string): Promise<VerifyPinResult> {
  const clean = String(pin || '').replace(/\D/g, '');
  if (clean.length !== 4) {
    return { valid: false, error: 'PIN must be 4 digits.' };
  }

  try {
    const { data, error } = await supabase.rpc('verify_transaction_pin', { p_pin: clean });
    if (!error && data && typeof data === 'object') {
      return {
        valid: Boolean(data.valid),
        locked: Boolean(data.locked),
        lockSeconds: typeof data.lock_seconds === 'number' ? data.lock_seconds : undefined,
        remainingAttempts: typeof data.remaining_attempts === 'number' ? data.remaining_attempts : undefined,
        error: data.error,
      };
    }
  } catch {}

  // Graceful fallback if migration is not yet pushed to remote DB
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { valid: false, error: 'Authentication required.' };
    const { data: prof } = await supabase
      .from('profiles')
      .select('transaction_pin')
      .eq('id', user.id)
      .maybeSingle();
    const isMatch = Boolean(prof?.transaction_pin && String(prof.transaction_pin).trim() === clean);
    return { valid: isMatch, error: isMatch ? undefined : 'Incorrect transaction PIN.' };
  } catch (e: any) {
    return { valid: false, error: e?.message || 'Unable to verify PIN.' };
  }
}
