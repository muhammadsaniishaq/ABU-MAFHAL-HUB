import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.44.1";
import { getSystemSecrets } from "../_shared/secrets.ts";
import { sendEmail } from "../_shared/email.ts";

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Helper: Normalize Nigerian phone number to international format 23480...
function toInternationalPhone(phone: string): string {
    let cleaned = (phone || '').replace(/\D/g, '');
    if (cleaned.startsWith('0') && cleaned.length === 11) {
        return '234' + cleaned.slice(1);
    }
    if (cleaned.startsWith('234') && cleaned.length === 13) {
        return cleaned;
    }
    if (cleaned.length === 10) {
        return '234' + cleaned;
    }
    return cleaned;
}

// Helper: Format to local 080...
function toLocalPhone(phone: string): string {
    let cleaned = (phone || '').replace(/\D/g, '');
    if (cleaned.startsWith('234') && cleaned.length === 13) {
        return '0' + cleaned.slice(3);
    }
    return cleaned;
}

serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
        const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
        const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

        const body = await req.json();
        const {
            action,
            identifier,
            code,
            channel,
            purpose = 'profile_completion',
            userId,
            name,
            fallbackEmail,
            resetToken,
            newPassword
        } = body;

        if (!action) {
            return new Response(JSON.stringify({ success: false, message: 'Action is required (send or verify)' }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                status: 400
            });
        }

        // ==========================================
        // ACTION: CHECK DUPLICATE PHONE / IDENTIFIER
        // ==========================================
        if (action === 'check_phone' || action === 'check_duplicate') {
            const rawDigits = (identifier || '').replace(/\D/g, '');
            if (!rawDigits || rawDigits.length < 10) {
                return new Response(JSON.stringify({ success: true, is_duplicate: false }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 200
                });
            }
            const last10 = rawDigits.slice(-10);

            const { data: matchedProfiles, error: pErr } = await supabaseAdmin
                .from('profiles')
                .select('id, full_name, phone, whatsapp_number')
                .or(`phone.ilike.%${last10},whatsapp_number.ilike.%${last10}`)
                .limit(10);

            if (pErr) {
                console.error("[send-otp] check_duplicate error:", pErr);
            }

            const duplicate = matchedProfiles?.find((p: any) => p.id !== userId);

            return new Response(JSON.stringify({
                success: true,
                is_duplicate: !!duplicate,
                duplicate_user: duplicate ? { id: duplicate.id, full_name: duplicate.full_name } : null,
                message: duplicate
                    ? 'This phone number is already registered to another account in our system. Duplicate phone numbers are strictly prohibited.'
                    : 'Available'
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                status: 200
            });
        }

        // ==========================================
        // ACTION: SEND OTP
        // ==========================================
        if (action === 'send') {
            if (!identifier) {
                return new Response(JSON.stringify({ success: false, message: 'Identifier (phone/email/whatsapp) is required' }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 400
                });
            }

            const cleanId = identifier.trim().toLowerCase();
            const targetChannel = (channel || (cleanId.includes('@') ? 'email' : 'whatsapp')).toLowerCase();

            // 🛡️ Block public signup OTPs for restricted corporate domains
            if (
                purpose === 'signup' &&
                (cleanId.endsWith('@abumafhal.com') || cleanId.endsWith('@abumafhal.com.ng'))
            ) {
                return new Response(JSON.stringify({
                    success: false,
                    message: 'Registration with official corporate email addresses is not permitted.'
                }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 403
                });
            }

            // 🛡️ Strict anti-duplicate check for profile_completion or phone registration
            const digitsOnly = cleanId.replace(/\D/g, '');
            if (digitsOnly.length >= 10 && (purpose === 'profile_completion' || purpose === 'signup' || targetChannel === 'whatsapp' || targetChannel === 'sms')) {
                const last10 = digitsOnly.slice(-10);
                const { data: duplicateProfiles } = await supabaseAdmin
                    .from('profiles')
                    .select('id, full_name, phone, whatsapp_number')
                    .or(`phone.ilike.%${last10},whatsapp_number.ilike.%${last10}`)
                    .limit(10);

                const conflict = duplicateProfiles?.find((p: any) => p.id !== userId);
                if (conflict) {
                    return new Response(JSON.stringify({
                        success: false,
                        is_duplicate: true,
                        message: `The phone number ${identifier} is already registered to another account. Duplicate phone numbers are strictly prohibited.`
                    }), {
                        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                        status: 400
                    });
                }
            }

            // Rate limiting check: Max 4 OTPs sent in the last 10 minutes to same identifier
            const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
            const { count: recentCount, error: countError } = await supabaseAdmin
                .from('user_otps')
                .select('*', { count: 'exact', head: true })
                .eq('identifier', cleanId)
                .gte('created_at', tenMinutesAgo);

            if (!countError && (recentCount || 0) >= 4) {
                return new Response(JSON.stringify({ 
                    success: false, 
                    message: 'Too many OTP requests. Please wait 10 minutes before requesting again.' 
                }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 429
                });
            }

            // Generate cryptographically secure 6-digit OTP
            const randomArray = new Uint32Array(1);
            crypto.getRandomValues(randomArray);
            const generatedOtp = String((randomArray[0] % 900000) + 100000);

            // Expiry 10 minutes from now
            const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

            // Invalidate older unverified OTPs for this identifier & purpose
            await supabaseAdmin
                .from('user_otps')
                .delete()
                .eq('identifier', cleanId)
                .eq('purpose', purpose)
                .eq('verified', false);

            // Store new OTP
            const { error: insertError } = await supabaseAdmin
                .from('user_otps')
                .insert({
                    user_id: userId || null,
                    identifier: cleanId,
                    code: generatedOtp,
                    channel: targetChannel,
                    purpose: purpose,
                    verified: false,
                    expires_at: expiresAt
                });

            if (insertError) {
                console.error("[send-otp] Insert error:", insertError);
                return new Response(JSON.stringify({ success: false, message: 'Failed to create OTP record: ' + insertError.message }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 500
                });
            }

            let deliveryResult = { success: false, channel: targetChannel, details: '' };
            const deliveredVia: string[] = [];

            // 1. Channel: WHATSAPP (Strict honest server delivery — NEVER return wa.me URL or fake success!)
            if (targetChannel === 'whatsapp') {
                const intlPhone = toInternationalPhone(cleanId);
                const localPhone = toLocalPhone(cleanId);
                const secrets = await getSystemSecrets([
                    'WHATSAPP_PHONE_NUMBER_ID', 
                    'WHATSAPP_ACCESS_TOKEN', 
                    'BIGI_API_TOKEN', 
                    'BIGI_API_PIN', 
                    'BIGIHUB_BASE_URL'
                ]);
                const phoneId = secrets['WHATSAPP_PHONE_NUMBER_ID'] || Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
                const accessToken = secrets['WHATSAPP_ACCESS_TOKEN'] || Deno.env.get('WHATSAPP_ACCESS_TOKEN');

                let waSuccess = false;
                let smsSuccess = false;
                let emailSuccess = false;

                if (phoneId && accessToken) {
                    try {
                        const messageBody = `🔒 *ABU MAFHAL SUB*\n\nYour security verification code is:\n\n*${generatedOtp}*\n\n⏰ Valid for 10 minutes.\nDo not disclose this code to anyone for your security.\n\nThank you for choosing Abu Mafhal Sub!`;
                        
                        const waRes = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
                            method: 'POST',
                            headers: {
                                'Authorization': `Bearer ${accessToken}`,
                                'Content-Type': 'application/json',
                            },
                            body: JSON.stringify({
                                messaging_product: 'whatsapp',
                                recipient_type: 'individual',
                                to: intlPhone,
                                type: 'text',
                                text: { body: messageBody }
                            })
                        });

                        const waData = await waRes.json().catch(() => null);
                        if (waRes.ok && waData?.messages?.[0]?.id) {
                            waSuccess = true;
                            deliveredVia.push('WhatsApp');
                        } else {
                            console.warn("[send-otp] Meta WhatsApp text attempt notice:", waRes.status, waData);
                            
                            // Attempt template dispatch if outside 24-hr session window
                            try {
                                const tplRes = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
                                    method: 'POST',
                                    headers: {
                                        'Authorization': `Bearer ${accessToken}`,
                                        'Content-Type': 'application/json',
                                    },
                                    body: JSON.stringify({
                                        messaging_product: 'whatsapp',
                                        recipient_type: 'individual',
                                        to: intlPhone,
                                        type: 'template',
                                        template: {
                                            name: 'verification_code',
                                            language: { code: 'en_US' },
                                            components: [
                                                {
                                                    type: 'body',
                                                    parameters: [{ type: 'text', text: generatedOtp }]
                                                },
                                                {
                                                    type: 'button',
                                                    sub_type: 'url',
                                                    index: '0',
                                                    parameters: [{ type: 'text', text: generatedOtp }]
                                                }
                                            ]
                                        }
                                    })
                                });
                                const tplData = await tplRes.json().catch(() => null);
                                if (tplRes.ok && tplData?.messages?.[0]?.id) {
                                    waSuccess = true;
                                    deliveredVia.push('WhatsApp');
                                }
                            } catch (_) {}
                        }
                    } catch (waErr) {
                        console.warn("[send-otp] WhatsApp fetch caught:", waErr);
                    }
                }

                // Automatic SMS fallback if WhatsApp Cloud API did not deliver
                if (!waSuccess) {
                    const smsToken = secrets['BIGI_API_TOKEN'];
                    const smsPin = secrets['BIGI_API_PIN'] || '1234';
                    const smsBaseUrl = secrets['BIGIHUB_BASE_URL'] || 'https://bigisub.com/api';

                    if (smsToken && localPhone) {
                        try {
                            const smsRes = await fetch(`${smsBaseUrl}/sms/`, {
                                method: 'POST',
                                headers: {
                                    'Authorization': `Token ${smsToken}`,
                                    'Content-Type': 'application/json'
                                },
                                body: JSON.stringify({
                                    recipient: localPhone,
                                    sender: 'ABUMAFHAL',
                                    message: `Your Abu Mafhal Sub verification code is: ${generatedOtp}. Valid for 10 minutes.`,
                                    pin: smsPin
                                })
                            });
                            const smsData = await smsRes.json().catch(() => null);
                            if (smsRes.ok && smsData?.success !== false && smsData?.status !== 'failed') {
                                smsSuccess = true;
                                deliveredVia.push('SMS');
                            }
                        } catch (_) {}
                    }

                    // Automatic Email fallback if user has a verified/known email address
                    let resolvedEmail = (typeof fallbackEmail === 'string' && fallbackEmail.includes('@')) ? fallbackEmail.trim().toLowerCase() : '';
                    if (!resolvedEmail && userId) {
                        try {
                            const { data: userProf } = await supabaseAdmin.from('profiles').select('email').eq('id', userId).maybeSingle();
                            if (userProf?.email && userProf.email.includes('@')) {
                                resolvedEmail = userProf.email.trim().toLowerCase();
                            }
                        } catch (_) {}
                    }
                    if (!resolvedEmail && !waSuccess && !smsSuccess) {
                        try {
                            const last10 = cleanId.replace(/\D/g, '').slice(-10);
                            if (last10.length === 10) {
                                const { data: byPhone } = await supabaseAdmin
                                    .from('profiles')
                                    .select('email')
                                    .or(`phone.ilike.%${last10},whatsapp_number.ilike.%${last10}`)
                                    .limit(1)
                                    .maybeSingle();
                                if (byPhone?.email && byPhone.email.includes('@')) {
                                    resolvedEmail = byPhone.email.trim().toLowerCase();
                                }
                            }
                        } catch (_) {}
                    }

                    if (resolvedEmail) {
                        try {
                            const emailHtml = `
                                <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
                                    <div style="text-align: center; margin-bottom: 20px;">
                                        <h2 style="color: #0f172a; margin: 0; font-size: 22px; font-weight: 800;">ABU MAFHAL SUB</h2>
                                        <p style="color: #64748b; font-size: 13px; margin-top: 4px;">Mandatory Security Verification</p>
                                    </div>
                                    <div style="background-color: #f8fafc; border-radius: 10px; padding: 20px; text-align: center; margin-bottom: 20px; border: 1px dashed #cbd5e1;">
                                        <span style="font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 1px;">Your 6-Digit Security Code</span>
                                        <div style="font-size: 36px; font-weight: 900; letter-spacing: 6px; color: #0f172a; margin: 12px 0;">${generatedOtp}</div>
                                        <span style="font-size: 12px; color: #e11d48; font-weight: 600;">Valid for 10 minutes • Never share</span>
                                    </div>
                                    <p style="font-size: 13px; color: #334155; line-height: 1.6;">Hello ${name || 'Valued User'}, enter this code in Abu Mafhal Sub to verify your identity.</p>
                                </div>
                            `;
                            const emRes = await sendEmail(
                                resolvedEmail,
                                `🔐 Abu Mafhal Sub Verification Code: ${generatedOtp}`,
                                `Your Abu Mafhal Sub verification code is: ${generatedOtp}. Valid for 10 minutes.`,
                                emailHtml,
                                supabaseAdmin
                            );
                            if (emRes?.success) {
                                emailSuccess = true;
                                deliveredVia.push('Email');
                            }
                        } catch (_) {}
                    }
                }

                // STRICT HONESTY: Succeed ONLY if at least ONE real channel actually delivered the OTP!
                if (waSuccess || smsSuccess || emailSuccess) {
                    deliveryResult = {
                        success: true,
                        channel: deliveredVia.join(' & ').toLowerCase(),
                        details: `Verification code sent via ${deliveredVia.join(' & ')}`
                    };
                } else {
                    deliveryResult = {
                        success: false,
                        channel: 'whatsapp',
                        details: 'Unable to deliver verification code right now. Please try Email OTP or retry shortly.'
                    };
                }
            } 
            // 2. Channel: SMS
            else if (targetChannel === 'sms') {
                const localPhone = toLocalPhone(cleanId);
                const secrets = await getSystemSecrets(['BIGI_API_TOKEN', 'BIGI_API_PIN', 'BIGIHUB_BASE_URL']);
                const token = secrets['BIGI_API_TOKEN'];
                const pin = secrets['BIGI_API_PIN'] || '1234';
                const baseUrl = secrets['BIGIHUB_BASE_URL'] || 'https://bigisub.com/api';

                if (!token) {
                    deliveryResult = { success: false, channel: 'sms', details: 'SMS Gateway credentials missing' };
                } else {
                    const smsPayload = {
                        recipient: localPhone,
                        sender: 'ABUMAFHAL',
                        message: `Your Abu Mafhal Sub verification code is: ${generatedOtp}. Valid for 10 minutes. Do not share.`,
                        pin: pin
                    };

                    const smsRes = await fetch(`${baseUrl}/sms/`, {
                        method: 'POST',
                        headers: {
                            'Authorization': `Token ${token}`,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify(smsPayload)
                    });

                    const smsData = await smsRes.json().catch(() => null);
                    if (smsRes.ok || smsData?.status === 'success') {
                        deliveryResult = { success: true, channel: 'sms', details: 'Sent via SMS' };
                    } else {
                        deliveryResult = { success: false, channel: 'sms', details: smsData?.message || 'SMS delivery failed' };
                    }
                }
            }
            // 3. Channel: EMAIL
            else {
                const emailSubject = `🔐 Abu Mafhal Sub Verification Code: ${generatedOtp}`;
                const emailHtml = `
                    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
                        <div style="text-align: center; margin-bottom: 24px;">
                            <h2 style="color: #0f172a; margin: 0; font-size: 22px; font-weight: 700;">ABU MAFHAL SUB</h2>
                            <p style="color: #64748b; font-size: 14px; margin-top: 4px;">Security & Account Verification</p>
                        </div>
                        <div style="background-color: #f8fafc; border-radius: 8px; padding: 20px; text-align: center; margin-bottom: 24px; border: 1px dashed #cbd5e1;">
                            <span style="font-size: 12px; font-weight: 600; color: #64748b; text-transform: uppercase; letter-spacing: 1px;">Your 6-Digit OTP</span>
                            <div style="font-size: 36px; font-weight: 800; letter-spacing: 6px; color: #0f172a; margin: 12px 0;">${generatedOtp}</div>
                            <span style="font-size: 12px; color: #e11d48; font-weight: 500;">Valid for 10 minutes</span>
                        </div>
                        <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 16px 0;">
                            Hello ${name || 'Valued User'}, please enter this verification code into the Abu Mafhal Sub application to confirm your identity.
                        </p>
                        <p style="font-size: 13px; color: #94a3b8; line-height: 1.5; margin: 0;">
                            If you did not request this verification code, please ignore this email or contact our support team immediately.
                        </p>
                    </div>
                `;

                const emailRes = await sendEmail(
                    cleanId,
                    emailSubject,
                    `Your Abu Mafhal Sub verification code is: ${generatedOtp}. It expires in 10 minutes.`,
                    emailHtml,
                    supabaseAdmin
                );

                if (emailRes && emailRes.success) {
                    deliveredVia.push('Email');
                    deliveryResult = { success: true, channel: 'email', details: `Sent via Email` };
                } else {
                    deliveryResult = { success: false, channel: 'email', details: emailRes?.error || 'Email delivery failed' };
                }
            }

            // If delivery actually failed across all channels, purge the unsent OTP row
            if (!deliveryResult.success) {
                await supabaseAdmin
                    .from('user_otps')
                    .delete()
                    .eq('identifier', cleanId)
                    .eq('purpose', purpose)
                    .eq('code', generatedOtp);
            }

            // 🛡️ SECURITY: NEVER leak the OTP code or a manual WhatsApp URL in the HTTP response!
            return new Response(JSON.stringify({
                success: deliveryResult.success,
                channel: targetChannel,
                deliveredVia: deliveredVia,
                identifier: cleanId,
                message: deliveryResult.success
                    ? `Verification code sent via ${deliveredVia.length > 0 ? deliveredVia.join(' & ') : targetChannel}.`
                    : deliveryResult.details,
                expiresAt: expiresAt
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                status: deliveryResult.success ? 200 : 503
            });
        }

        // ==========================================
        // ACTION: VERIFY OTP
        // ==========================================
        if (action === 'verify') {
            if (!identifier || !code) {
                return new Response(JSON.stringify({ success: false, message: 'Identifier and OTP code are required' }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 400
                });
            }

            const cleanId = identifier.trim().toLowerCase();
            const cleanCode = code.trim();

            // Find the latest active unverified OTP for this identifier and purpose
            const nowIso = new Date().toISOString();
            const { data: activeOtps, error: fetchErr } = await supabaseAdmin
                .from('user_otps')
                .select('*')
                .eq('identifier', cleanId)
                .eq('purpose', purpose)
                .eq('verified', false)
                .gte('expires_at', nowIso)
                .order('created_at', { ascending: false })
                .limit(1);

            if (fetchErr) {
                return new Response(JSON.stringify({ success: false, message: 'Database error: ' + fetchErr.message }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 500
                });
            }

            if (!activeOtps || activeOtps.length === 0) {
                return new Response(JSON.stringify({ 
                    success: false, 
                    message: 'No active verification code found or code has expired. Please request a new code.' 
                }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 400
                });
            }

            const matchedOtp = activeOtps[0];

            // 🛡️ Anti-Brute Force Protection: 5 Attempts Max Limit
            const isMatch = matchedOtp.code.trim() === cleanCode;

            if (!isMatch) {
                const attempts = (Number(matchedOtp.attempts) || 0) + 1;
                if (attempts >= 5) {
                    // Burn the OTP to neutralize brute-force guessing
                    await supabaseAdmin
                        .from('user_otps')
                        .update({ 
                            attempts: attempts,
                            expires_at: new Date(0).toISOString() // Expire immediately
                        })
                        .eq('id', matchedOtp.id);

                    return new Response(JSON.stringify({ 
                        success: false, 
                        message: 'Too many incorrect attempts. This verification code has been invalidated for security. Please request a new code.' 
                    }), {
                        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                        status: 400
                    });
                }

                // Increment failed attempt counter
                try {
                    await supabaseAdmin
                        .from('user_otps')
                        .update({ attempts: attempts })
                        .eq('id', matchedOtp.id);
                } catch (_) {}

                return new Response(JSON.stringify({ 
                    success: false, 
                    message: `Invalid verification code. (Attempt ${attempts} of 5). Please check and try again.` 
                }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 400
                });
            }

            // Immediately mark OTP as verified to prevent replay attacks
            // For password recovery, issue a single-use cryptographic resetToken stored server-side
            let issuedResetToken: string | null = null;
            if (purpose === 'recovery') {
                const tokenBytes = new Uint8Array(24);
                crypto.getRandomValues(tokenBytes);
                issuedResetToken = Array.from(tokenBytes).map((b) => b.toString(16).padStart(2, '0')).join('');
                await supabaseAdmin
                    .from('user_otps')
                    .update({
                        verified: true,
                        code: `RESET:${issuedResetToken}`,
                        expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString()
                    })
                    .eq('id', matchedOtp.id);
            } else {
                await supabaseAdmin
                    .from('user_otps')
                    .update({ verified: true })
                    .eq('id', matchedOtp.id);
            }

            const activeUserId = userId || matchedOtp.user_id;

            // If user exists, update their profile flags and confirm auth email if applicable
            if (activeUserId) {
                const updatePayload: Record<string, any> = {};
                
                if (matchedOtp.channel === 'whatsapp') {
                    updatePayload.whatsapp_verified = true;
                    updatePayload.whatsapp_number = cleanId;
                } else if (matchedOtp.channel === 'sms' || (!cleanId.includes('@') && matchedOtp.channel !== 'whatsapp')) {
                    updatePayload.phone_verified = true;
                    updatePayload.phone = cleanId;
                }

                if (Object.keys(updatePayload).length > 0) {
                    await supabaseAdmin
                        .from('profiles')
                        .update(updatePayload)
                        .eq('id', activeUserId);
                }

                // If verifying an email, auto-confirm user in Supabase auth
                if (cleanId.includes('@')) {
                    try {
                        await supabaseAdmin.auth.admin.updateUserById(activeUserId, {
                            email_confirm: true
                        });
                    } catch (e) {
                        console.warn("[send-otp] updateUserById email_confirm notice:", e);
                    }
                }
            }

            return new Response(JSON.stringify({
                success: true,
                message: 'Verification successful!',
                identifier: cleanId,
                channel: matchedOtp.channel,
                ...(issuedResetToken ? { resetToken: issuedResetToken } : {})
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                status: 200
            });
        }

        // ==========================================
        // ACTION: COMPLETE PASSWORD RESET (STRICT SERVER-VERIFIED OTP TOKEN ONLY!)
        // ==========================================
        if (action === 'complete_password_reset') {
            if (!identifier || !resetToken || !newPassword) {
                return new Response(JSON.stringify({
                    success: false,
                    message: 'Email, OTP reset token, and new password are required.'
                }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 400
                });
            }

            if (String(newPassword).length < 6) {
                return new Response(JSON.stringify({
                    success: false,
                    message: 'New password must be at least 6 characters.'
                }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 400
                });
            }

            const cleanId = String(identifier).trim().toLowerCase();
            const expectedCode = `RESET:${String(resetToken).trim()}`;
            const nowIso = new Date().toISOString();

            const { data: verifiedResetRow } = await supabaseAdmin
                .from('user_otps')
                .select('id, user_id')
                .eq('identifier', cleanId)
                .eq('purpose', 'recovery')
                .eq('verified', true)
                .eq('code', expectedCode)
                .gte('expires_at', nowIso)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();

            if (!verifiedResetRow) {
                return new Response(JSON.stringify({
                    success: false,
                    message: 'Invalid or expired OTP verification session. Please request a fresh 6-digit code.'
                }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 403
                });
            }

            // Immediately consume (delete) the reset token so it can NEVER be replayed!
            await supabaseAdmin.from('user_otps').delete().eq('id', verifiedResetRow.id);

            const { data: targetProfile } = await supabaseAdmin
                .from('profiles')
                .select('id, status, is_banned')
                .ilike('email', cleanId)
                .maybeSingle();

            if (!targetProfile?.id) {
                return new Response(JSON.stringify({
                    success: false,
                    message: 'Account not found.'
                }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 404
                });
            }

            if (targetProfile.is_banned === true || String(targetProfile.status || 'active').toLowerCase() === 'suspended') {
                return new Response(JSON.stringify({
                    success: false,
                    message: 'This account is suspended. Please contact support.'
                }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 403
                });
            }

            const { error: passErr } = await supabaseAdmin.auth.admin.updateUserById(targetProfile.id, {
                password: String(newPassword),
                email_confirm: true
            });

            if (passErr) {
                return new Response(JSON.stringify({
                    success: false,
                    message: passErr.message || 'Failed to update password.'
                }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 500
                });
            }

            return new Response(JSON.stringify({
                success: true,
                message: 'Password updated securely via verified OTP.'
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                status: 200
            });
        }

        return new Response(JSON.stringify({ success: false, message: 'Invalid action' }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            status: 400
        });

    } catch (err: any) {
        console.error("[send-otp] Fatal error:", err);
        return new Response(JSON.stringify({ success: false, message: err.message || 'Internal server error' }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            status: 500
        });
    }
});
