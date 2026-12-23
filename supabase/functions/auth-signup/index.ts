import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL');
        const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

        if (!supabaseUrl || !supabaseServiceRoleKey) {
            throw new Error("Missing internal configuration: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
        }

        const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey);

        const body = await req.json().catch(() => ({}));
        const {
            email,
            password,
            full_name,
            username,
            phone,
            referral_code,
            country = 'Nigeria',
            skipOtp = false
        } = body;

        // 1. Validation
        if (!email || !password || !full_name) {
            return new Response(JSON.stringify({
                success: false,
                error: "Missing required registration fields (email, password, full_name)."
            }), {
                status: 400,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        const cleanEmail = email.trim().toLowerCase();
        const cleanFullName = full_name.trim();
        const cleanUsername = (username || cleanEmail.split('@')[0]).trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
        const cleanPhone = (phone || '').replace(/[^0-9+]/g, '').trim();
        const cleanReferral = (referral_code || '').trim();

        const authHeader = req.headers.get('Authorization') || '';
        const isInternalServiceCall =
            authHeader === `Bearer ${supabaseServiceRoleKey}` ||
            req.headers.get('x-internal-service') === supabaseServiceRoleKey;

        // 🛡️ SECURITY LOCK 1: Strictly block public registration using official corporate domains!
        if (
            !isInternalServiceCall &&
            (cleanEmail.endsWith('@abumafhal.com') || cleanEmail.endsWith('@abumafhal.com.ng'))
        ) {
            return new Response(JSON.stringify({
                success: false,
                error: "Public registration with official corporate email domains is strictly prohibited."
            }), {
                status: 403,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        // 🛡️ SECURITY LOCK 2: Require valid phone number on public signups (blocks empty-phone bot accounts)
        const phoneDigits = cleanPhone.replace(/\D/g, '');
        if (!isInternalServiceCall && phoneDigits.length < 10) {
            return new Response(JSON.stringify({
                success: false,
                error: "A valid phone number (at least 10 digits) is required to register."
            }), {
                status: 400,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        // 🛡️ SECURITY LOCK 3: Require server-verified signup OTP (email or WhatsApp phone) before creating an account!
        if (!isInternalServiceCall) {
            const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
            const last10Phone = phoneDigits.slice(-10);
            const identifierFilter = last10Phone
                ? `identifier.eq.${cleanEmail},identifier.ilike.%${last10Phone}`
                : `identifier.eq.${cleanEmail}`;

            const { data: verifiedOtpRow } = await supabaseAdmin
                .from('user_otps')
                .select('id')
                .or(identifierFilter)
                .eq('purpose', 'signup')
                .eq('verified', true)
                .gte('created_at', thirtyMinsAgo)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();

            if (!verifiedOtpRow) {
                return new Response(JSON.stringify({
                    success: false,
                    error: "OTP verification is required before completing registration."
                }), {
                    status: 403,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }
        }

        if (password.length < 6) {
            return new Response(JSON.stringify({
                success: false,
                error: "Password must be at least 6 characters in length."
            }), {
                status: 400,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        // 2. Uniqueness Checks against existing profiles
        if (cleanUsername) {
            const { data: existingByUsername } = await supabaseAdmin
                .from('profiles')
                .select('id, username, email')
                .ilike('username', cleanUsername)
                .maybeSingle();

            if (existingByUsername && existingByUsername.email?.toLowerCase() !== cleanEmail) {
                return new Response(JSON.stringify({
                    success: false,
                    error: "This Username is already taken. Please choose another username."
                }), {
                    status: 400,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }
        }

        if (cleanPhone && cleanPhone.length >= 10) {
            const last10 = cleanPhone.slice(-10);
            const { data: existingByPhone } = await supabaseAdmin
                .from('profiles')
                .select('id, phone, email')
                .ilike('phone', `%${last10}`)
                .maybeSingle();

            if (existingByPhone && existingByPhone.email?.toLowerCase() !== cleanEmail) {
                return new Response(JSON.stringify({
                    success: false,
                    error: "An account with this Phone number is already registered. Please log in."
                }), {
                    status: 400,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }
        }

        // 3. Create User in auth.users via Supabase Admin (Bypasses failing GoTrue SMTP!)
        let newUser: any = null;

        const { data: createdAuth, error: createAuthError } = await supabaseAdmin.auth.admin.createUser({
            email: cleanEmail,
            password: password,
            email_confirm: true, // Auto-confirm email in Supabase Auth to eliminate "Error sending confirmation email"
            user_metadata: {
                full_name: cleanFullName,
                username: cleanUsername,
                phone: cleanPhone,
                referral_code: cleanReferral || null,
                country: country,
                account_password: password,
                temp_password: password
            }
        });

        if (createAuthError) {
            console.warn("[auth-signup] Admin createUser blocked:", createAuthError.message);
            const errMsg = createAuthError.message || '';
            // 🛡️ SECURITY LOCK 4: NEVER overwrite an existing user's password on signup collision!
            if (errMsg.toLowerCase().includes('already registered') || errMsg.toLowerCase().includes('already exists')) {
                return new Response(JSON.stringify({
                    success: false,
                    error: "An account with this Email is already registered. Please log in."
                }), {
                    status: 400,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }
            return new Response(JSON.stringify({
                success: false,
                error: errMsg || "Failed to create user account."
            }), {
                status: 500,
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        } else {
            newUser = createdAuth.user;
        }

        if (!newUser) {
            throw new Error("User record was not created or returned by auth service.");
        }

        // 4. Ensure public.profiles record is accurately populated
        try {
            const { error: profileUpdateError } = await supabaseAdmin
                .from('profiles')
                .upsert({
                    id: newUser.id,
                    email: cleanEmail,
                    full_name: cleanFullName,
                    username: cleanUsername,
                    phone: cleanPhone || null,
                    referral_code: cleanReferral ? cleanReferral.toUpperCase() : null,
                    role: 'user',
                    status: 'active',
                    updated_at: new Date().toISOString()
                }, { onConflict: 'id' });

            if (profileUpdateError) {
                console.warn("[auth-signup] Profile upsert notice:", profileUpdateError);
            }
        } catch (profErr) {
            console.warn("[auth-signup] Profile update caught:", profErr);
        }

        // 5. Handle Referral Attribution if referral code provided
        if (cleanReferral) {
            try {
                await supabaseAdmin.rpc('record_referral', {
                    referee_user_id: newUser.id,
                    referral_input: cleanReferral
                });
            } catch (refErr) {
                console.warn("[auth-signup] Referral record notice:", refErr);
            }
        }

        // 6. Automatically dispatch 6-Digit Verification OTP via send-otp if not skipped
        if (!skipOtp) {
            try {
                await supabaseAdmin.functions.invoke('send-otp', {
                    body: {
                        action: 'send',
                        identifier: cleanEmail,
                        channel: 'email',
                        purpose: 'signup',
                        userId: newUser.id,
                        name: cleanFullName
                    }
                });
            } catch (otpErr) {
                console.warn("[auth-signup] OTP dispatch notice:", otpErr);
            }
        }

        // 7. Background Auto Virtual Account Dispatch
        try {
            supabaseAdmin.functions.invoke('create-virtual-account', {
                body: { userId: newUser.id }
            }).catch(e => console.warn("[auth-signup] Auto VA background notice:", e));
        } catch (vaErr) {
            console.warn("[auth-signup] VA invoke error:", vaErr);
        }

        return new Response(JSON.stringify({
            success: true,
            user: {
                id: newUser.id,
                email: newUser.email,
                full_name: cleanFullName,
                username: cleanUsername,
                phone: cleanPhone
            },
            message: "Account created successfully. Verification OTP dispatched."
        }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });

    } catch (err: any) {
        console.error("[auth-signup] Unhandled exception:", err);
        return new Response(JSON.stringify({
            success: false,
            error: err.message || "An unexpected error occurred during account registration."
        }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
});
