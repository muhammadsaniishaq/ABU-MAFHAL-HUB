import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.44.1";
import { getSystemSecrets } from "../_shared/secrets.ts";
import { sendEmail } from "../_shared/email.ts";
import { verifyAdminCaller } from "../_shared/admin-auth.ts";

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Helper: Normalize Nigerian phone number to international format 23480...
function toInternationalPhone(phone: string): string {
    const cleaned = (phone || '').replace(/\D/g, '');
    if (cleaned.startsWith('0') && cleaned.length === 11) {
        return '234' + cleaned.slice(1);
    }
    if (cleaned.startsWith('234') && cleaned.length === 13) {
        return cleaned;
    }
    if (cleaned.startsWith('2340') && cleaned.length === 14) {
        return '234' + cleaned.slice(4);
    }
    if (cleaned.length === 10 && /^[789]/.test(cleaned)) {
        return '234' + cleaned;
    }
    return cleaned;
}

// Helper: Format to local 080...
function toLocalPhone(phone: string): string {
    const cleaned = (phone || '').replace(/\D/g, '');
    if (cleaned.startsWith('234') && cleaned.length === 13) {
        return '0' + cleaned.slice(3);
    }
    if (cleaned.startsWith('2340') && cleaned.length === 14) {
        return '0' + cleaned.slice(4);
    }
    if (cleaned.length === 10 && /^[789]/.test(cleaned)) {
        return '0' + cleaned;
    }
    return cleaned;
}

// Helper: Resolve secrets across system_secrets, app_settings, and Deno.env with alias support
async function resolveMessagingConfig(supabaseAdmin: any) {
    const secretKeys = [
        'WHATSAPP_PHONE_NUMBER_ID',
        'WA_PHONE_NUMBER_ID',
        'META_PHONE_NUMBER_ID',
        'WHATSAPP_ACCESS_TOKEN',
        'WA_ACCESS_TOKEN',
        'META_ACCESS_TOKEN',
        'WHATSAPP_OTP_TEMPLATE_NAME',
        'WHATSAPP_OTP_TEMPLATE_LANG',
        'TERMII_API_KEY',
        'TERMII_KEY',
        'TERMII_SENDER_ID',
        'BIGI_API_TOKEN',
        'BIGI_TOKEN',
        'BIGI_API_PIN',
        'BIGI_PIN',
        'BIGIHUB_BASE_URL',
    ];

    const [secretsMap, appSettingsRes] = await Promise.all([
        getSystemSecrets(secretKeys).catch(() => ({} as Record<string, string>)),
        supabaseAdmin
            .from('app_settings')
            .select('key, value')
            .in('key', [
                'WHATSAPP_PHONE_NUMBER_ID',
                'WHATSAPP_ACCESS_TOKEN',
                'WHATSAPP_OTP_TEMPLATE_NAME',
                'WHATSAPP_OTP_TEMPLATE_LANG',
                'whatsapp_otp_template_name',
                'whatsapp_otp_template_lang',
                'TERMII_SENDER_ID',
            ])
            .then((r: any) => r?.data || [])
            .catch(() => []),
    ]);

    const settingsMap: Record<string, string> = {};
    for (const row of appSettingsRes || []) {
        if (row?.key && row?.value !== undefined && row?.value !== null) {
            settingsMap[row.key] = String(row.value).trim();
        }
    }

    const pick = (...names: string[]): string => {
        for (const k of names) {
            const fromSecrets = (secretsMap[k] || '').trim();
            if (fromSecrets) return fromSecrets;
            const fromSettings = (settingsMap[k] || '').trim();
            if (fromSettings) return fromSettings;
            const fromEnv = (Deno.env.get(k) || '').trim();
            if (fromEnv) return fromEnv;
        }
        return '';
    };

    return {
        waPhoneId: pick('WHATSAPP_PHONE_NUMBER_ID', 'WA_PHONE_NUMBER_ID', 'META_PHONE_NUMBER_ID'),
        waAccessToken: pick('WHATSAPP_ACCESS_TOKEN', 'WA_ACCESS_TOKEN', 'META_ACCESS_TOKEN'),
        waOtpTemplateName: pick('WHATSAPP_OTP_TEMPLATE_NAME', 'whatsapp_otp_template_name'),
        waOtpTemplateLang: pick('WHATSAPP_OTP_TEMPLATE_LANG', 'whatsapp_otp_template_lang') || 'en_US',
        termiiApiKey: pick('TERMII_API_KEY', 'TERMII_KEY', 'EXPO_PUBLIC_TERMII_API_KEY'),
        termiiSenderId: pick('TERMII_SENDER_ID') || 'AbuMafhal',
        bigiToken: pick('BIGI_API_TOKEN', 'BIGI_TOKEN', 'BIGISUB_TOKEN'),
        bigiPin: pick('BIGI_API_PIN', 'BIGI_PIN', 'BIGISUB_PIN') || '1234',
        bigiBaseUrl: (pick('BIGIHUB_BASE_URL') || 'https://api.bigisub.ng').replace(/\/+$/, ''),
    };
}

// Helper: Check whether recipient messaged our WhatsApp Bot inside Meta's 24-hour customer service window
// Checks BOTH whatsapp_bot_sessions AND whatsapp_bot_logs (direction='incoming') so ANY "Hi" is detected 100%!
async function checkWhatsApp24hWindow(
    supabaseAdmin: any,
    intlPhone: string,
    localPhone: string
): Promise<{ inWindow: boolean; source?: string; lastSeen?: string }> {
    try {
        const last10 = intlPhone.replace(/\D/g, '').slice(-10);
        if (last10.length < 10) return { inWindow: false };
        // Use 23.5 hours safety margin so Meta never rejects borderline sessions with 131047
        const windowCutoff = new Date(Date.now() - 23.5 * 60 * 60 * 1000).toISOString();

        const [sessRes, logRes] = await Promise.all([
            supabaseAdmin
                .from('whatsapp_bot_sessions')
                .select('phone_number, last_interaction')
                .or(`phone_number.eq.${intlPhone},phone_number.eq.${localPhone},phone_number.ilike.%${last10}`)
                .gte('last_interaction', windowCutoff)
                .order('last_interaction', { ascending: false })
                .limit(1),
            supabaseAdmin
                .from('whatsapp_bot_logs')
                .select('phone_number, created_at')
                .eq('direction', 'incoming')
                .or(`phone_number.eq.${intlPhone},phone_number.eq.${localPhone},phone_number.ilike.%${last10}`)
                .gte('created_at', windowCutoff)
                .order('created_at', { ascending: false })
                .limit(1),
        ]);

        if (Array.isArray(sessRes?.data) && sessRes.data.length > 0) {
            return {
                inWindow: true,
                source: 'whatsapp_bot_sessions',
                lastSeen: sessRes.data[0].last_interaction,
            };
        }
        if (Array.isArray(logRes?.data) && logRes.data.length > 0) {
            return {
                inWindow: true,
                source: 'whatsapp_bot_logs',
                lastSeen: logRes.data[0].created_at,
            };
        }
        return { inWindow: false };
    } catch {
        return { inWindow: false };
    }
}

async function isInsideWhatsApp24hWindow(supabaseAdmin: any, intlPhone: string, localPhone: string): Promise<boolean> {
    const res = await checkWhatsApp24hWindow(supabaseAdmin, intlPhone, localPhone);
    return res.inWindow;
}

// Helper: Log non-sensitive WhatsApp OTP attempt to whatsapp_bot_logs (NEVER logs actual OTP digits!)
function logWhatsAppOtpEvent(supabaseAdmin: any, toPhone: string, summary: string, meta?: Record<string, any>) {
    try {
        Promise.resolve(
            supabaseAdmin.from('whatsapp_bot_logs').insert({
                phone_number: toPhone,
                direction: 'outbound',
                message_type: 'otp',
                content: summary,
                raw_payload: meta || {},
            })
        ).then(() => {}, () => {});
    } catch {}
}

// Helper: Attempt Meta WhatsApp Cloud API Template dispatch (Authentication / Utility)
async function tryMetaWhatsAppTemplate(
    phoneId: string,
    accessToken: string,
    intlPhone: string,
    templateName: string,
    templateLang: string,
    otpCode: string
): Promise<{ ok: boolean; error?: string; errorCode?: number }> {
    const langsToTry = Array.from(new Set([templateLang, 'en_US', 'en'].filter(Boolean)));
    let lastError = 'Template rejected';
    let lastCode: number | undefined;

    for (const lang of langsToTry) {
        // Attempt A: Standard Meta Authentication Template (body param + copy-code/url button param)
        const payloadWithButton = {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: intlPhone,
            type: 'template',
            template: {
                name: templateName,
                language: { code: lang },
                components: [
                    {
                        type: 'body',
                        parameters: [{ type: 'text', text: otpCode }],
                    },
                    {
                        type: 'button',
                        sub_type: 'url',
                        index: '0',
                        parameters: [{ type: 'text', text: otpCode }],
                    },
                ],
            },
        };

        try {
            const resA = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payloadWithButton),
            });
            const dataA = await resA.json().catch(() => null);
            if (resA.ok && dataA?.messages?.[0]?.id) {
                return { ok: true };
            }
            const errCodeA = Number(dataA?.error?.code || 0);
            lastCode = errCodeA || undefined;
            lastError = dataA?.error?.error_user_msg || dataA?.error?.message || `HTTP ${resA.status}`;

            // Expired/invalid OAuth token — no point retrying other payloads
            if (errCodeA === 190) {
                return { ok: false, error: 'Meta Access Token expired or invalid (#190)', errorCode: 190 };
            }

            // Attempt B: Body-only template (for templates without URL/copy-code button)
            if (errCodeA !== 132001) {
                const payloadBodyOnly = {
                    messaging_product: 'whatsapp',
                    recipient_type: 'individual',
                    to: intlPhone,
                    type: 'template',
                    template: {
                        name: templateName,
                        language: { code: lang },
                        components: [
                            {
                                type: 'body',
                                parameters: [{ type: 'text', text: otpCode }],
                            },
                        ],
                    },
                };
                const resB = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${accessToken}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify(payloadBodyOnly),
                });
                const dataB = await resB.json().catch(() => null);
                if (resB.ok && dataB?.messages?.[0]?.id) {
                    return { ok: true };
                }
                lastCode = Number(dataB?.error?.code || errCodeA) || undefined;
                lastError = dataB?.error?.error_user_msg || dataB?.error?.message || lastError;
            }
        } catch (err: any) {
            lastError = err?.message || 'WhatsApp template network error';
        }
    }

    return { ok: false, error: lastError, errorCode: lastCode };
}

// Helper: Discover active/approved Sender IDs registered on this Termii workspace
async function fetchTermiiApprovedSenders(apiKey: string): Promise<string[]> {
    const found: string[] = [];
    try {
        const res = await fetch(`https://api.ng.termii.com/api/sender-id?api_key=${encodeURIComponent(apiKey)}`);
        const data = await res.json().catch(() => null);
        const rows = Array.isArray(data?.content) ? data.content : Array.isArray(data?.data) ? data.data : [];
        for (const row of rows) {
            const st = String(row?.status || '').toLowerCase();
            const sid = String(row?.sender_id || '').trim();
            if (sid && (st === 'active' || st === 'approved' || st === 'unblocked')) {
                found.push(sid);
            }
        }
    } catch {}
    return Array.from(new Set(found));
}

// Helper: Send SMS via Termii DND / Generic Gateway (auto-discovers approved Sender IDs!)
async function tryTermiiSms(
    apiKey: string,
    senderId: string,
    intlPhone: string,
    otpCode: string
): Promise<{ ok: boolean; error?: string; usedSender?: string; approvedSenders?: string[] }> {
    if (!apiKey || !intlPhone) return { ok: false, error: 'Termii not configured' };

    const smsText = `Your Abu Mafhal Sub verification code is ${otpCode}. Valid for 10 minutes. Do not share with anyone.`;
    const approvedSenders = await fetchTermiiApprovedSenders(apiKey);

    const attempts: Array<{ from: string; channel: string }> = [];
    // 1. Prioritize Termii workspace's own verified/active Sender IDs first!
    for (const sid of approvedSenders) {
        attempts.push({ from: sid, channel: 'dnd' });
        attempts.push({ from: sid, channel: 'generic' });
    }
    // 2. Try Termii Nigeria universal fallback routes
    attempts.push({ from: 'N-Alert', channel: 'dnd' });
    attempts.push({ from: 'talert', channel: 'generic' });
    if (senderId && !approvedSenders.includes(senderId)) {
        attempts.push({ from: senderId, channel: 'dnd' });
    }

    const errors: string[] = [];
    for (const cfg of attempts) {
        try {
            const res = await fetch('https://api.ng.termii.com/api/sms/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    api_key: apiKey,
                    to: intlPhone,
                    from: cfg.from,
                    sms: smsText,
                    type: 'plain',
                    channel: cfg.channel,
                }),
            });
            const data = await res.json().catch(() => null);
            if (res.ok && (data?.code === 'ok' || data?.message_id || String(data?.message || '').toLowerCase().includes('successfully'))) {
                return { ok: true, usedSender: `${cfg.from} (${cfg.channel})`, approvedSenders };
            }
            const errTxt = data?.message || data?.error || `HTTP ${res.status}`;
            if (errors.length < 2) errors.push(`${cfg.from}/${cfg.channel}: ${errTxt}`);
        } catch (err: any) {
            if (errors.length < 2) errors.push(`${cfg.from}: ${err?.message || 'network error'}`);
        }
    }

    return {
        ok: false,
        error: errors.join(' | ') || 'Termii SMS rejected',
        approvedSenders,
    };
}

// Helper: Send SMS via BigiSub Live v2 Gateway (https://api.bigisub.ng/api/v2/communications/sms/send/)
async function tryBigiSms(
    token: string,
    pin: string,
    baseUrl: string,
    localPhone: string,
    otpCode: string
): Promise<{ ok: boolean; error?: string }> {
    if (!token || !localPhone) return { ok: false, error: 'BigiSub SMS not configured' };
    const safeBase = baseUrl.includes('bigisub.com') ? 'https://api.bigisub.ng' : baseUrl;
    const endpoint = safeBase.includes('/api/v2/')
        ? safeBase
        : `${safeBase.replace(/\/api\/?$/, '')}/api/v2/communications/sms/send/`;
    const authHeader = (token.startsWith('Token ') || token.startsWith('Bearer ')) ? token : `Token ${token}`;
    const payload = {
        sender: 'ABUMAFHAL',
        sender_id: 'ABUMAFHAL',
        recipient: localPhone,
        recipients: [localPhone],
        message: `Your Abu Mafhal Sub verification code is: ${otpCode}. Valid for 10 minutes. Do not share.`,
        pin,
        pin_code: pin,
    };

    try {
        let res = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Authorization': authHeader,
                'Content-Type': 'application/json',
                'Accept': 'application/json',
            },
            body: JSON.stringify(payload),
        });
        if (res.status === 401) {
            const raw = token.replace(/^(Token|Bearer)\s+/i, '').trim();
            res = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${raw}`,
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                },
                body: JSON.stringify(payload),
            });
        }
        const data = await res.json().catch(() => null);
        const statusLower = String(data?.status || '').toLowerCase();
        if (
            res.ok &&
            data?.success !== false &&
            statusLower !== 'failed' &&
            statusLower !== 'fail' &&
            statusLower !== 'error'
        ) {
            return { ok: true };
        }
        return { ok: false, error: data?.message || data?.detail || data?.error || `BigiSub HTTP ${res.status}` };
    } catch (err: any) {
        return { ok: false, error: err?.message || 'BigiSub SMS network error' };
    }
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
        // ACTION: ADMIN LIVE OTP DELIVERY DIAGNOSTIC TEST
        // ==========================================
        if (action === 'test_whatsapp_otp') {
            const adminCheck = await verifyAdminCaller(req, supabaseAdmin);
            if (!adminCheck.isAdmin) {
                return new Response(JSON.stringify({ success: false, message: adminCheck.error || 'Admin access required' }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 403
                });
            }

            const targetPhone = String(identifier || '').trim();
            if (!targetPhone) {
                return new Response(JSON.stringify({ success: false, message: 'Provide a test phone number (e.g. 08012345678).' }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 400
                });
            }

            const intlPhone = toInternationalPhone(targetPhone);
            const localPhone = toLocalPhone(targetPhone);
            const cfg = await resolveMessagingConfig(supabaseAdmin);
            const overrideTemplateName = typeof body.templateName === 'string' && body.templateName.trim()
                ? body.templateName.trim()
                : cfg.waOtpTemplateName;
            const overrideTemplateLang = typeof body.templateLang === 'string' && body.templateLang.trim()
                ? body.templateLang.trim()
                : cfg.waOtpTemplateLang;
            const windowInfo = await checkWhatsApp24hWindow(supabaseAdmin, intlPhone, localPhone);
            const in24h = windowInfo.inWindow;
            const testCode = '482910';

            // 0. Inspect which Meta Phone Number / Verified Name our WHATSAPP_PHONE_NUMBER_ID belongs to
            let metaPhoneInfo = '';
            if (cfg.waPhoneId && cfg.waAccessToken) {
                try {
                    const infoRes = await fetch(`https://graph.facebook.com/v21.0/${cfg.waPhoneId}?fields=display_phone_number,verified_name`, {
                        headers: { 'Authorization': `Bearer ${cfg.waAccessToken}` }
                    });
                    const infoData = await infoRes.json().catch(() => null);
                    if (infoRes.ok && infoData) {
                        metaPhoneInfo = `${infoData.display_phone_number || ''} (${infoData.verified_name || 'Unverified'})`.trim();
                    }
                } catch {}
            }

            const diagnostics: Record<string, any> = {
                phone: intlPhone,
                metaConnectedBot: metaPhoneInfo || '(unable to query Meta phone info)',
                hasMetaCredentials: Boolean(cfg.waPhoneId && cfg.waAccessToken),
                configuredTemplate: overrideTemplateName || '(default: verification_code)',
                templateLang: overrideTemplateLang,
                inside24hWindow: in24h,
                windowSource: windowInfo.source || 'none',
                lastIncomingAt: windowInfo.lastSeen || null,
                hasTermiiKey: Boolean(cfg.termiiApiKey),
                hasBigiToken: Boolean(cfg.bigiToken),
                whatsapp: { ok: false, detail: 'Not attempted' },
                termiiSms: { ok: false, detail: 'Not attempted' },
                bigiSms: { ok: false, detail: 'Not attempted' },
            };

            // 1. Test WhatsApp (Text if inside active 24h window; Meta Template if outside 24h window)
            if (cfg.waPhoneId && cfg.waAccessToken) {
                if (in24h) {
                    try {
                        const waRes = await fetch(`https://graph.facebook.com/v21.0/${cfg.waPhoneId}/messages`, {
                            method: 'POST',
                            headers: {
                                'Authorization': `Bearer ${cfg.waAccessToken}`,
                                'Content-Type': 'application/json',
                            },
                            body: JSON.stringify({
                                messaging_product: 'whatsapp',
                                recipient_type: 'individual',
                                to: intlPhone,
                                type: 'text',
                                text: { body: `🔒 *ABU MAFHAL SUB TEST*\n\nTest OTP Code: *${testCode}*\nWhatsApp 24h session delivery is ACTIVE ✅` },
                            }),
                        });
                        const waData = await waRes.json().catch(() => null);
                        if (waRes.ok && waData?.messages?.[0]?.id) {
                            diagnostics.whatsapp = {
                                ok: true,
                                mode: 'session_text',
                                messageId: waData.messages[0].id,
                                detail: `Delivered via active 24h WhatsApp window (ID: ${waData.messages[0].id.slice(0, 18)}...) ✅`
                            };
                        } else {
                            diagnostics.whatsapp = {
                                ok: false,
                                mode: 'session_text',
                                detail: waData?.error?.error_user_msg || waData?.error?.message || `HTTP ${waRes.status}`
                            };
                        }
                    } catch (e: any) {
                        diagnostics.whatsapp = { ok: false, mode: 'session_text', detail: e?.message || 'Network error' };
                    }
                } else {
                    const tplName = overrideTemplateName || 'verification_code';
                    const tplRes = await tryMetaWhatsAppTemplate(cfg.waPhoneId, cfg.waAccessToken, intlPhone, tplName, overrideTemplateLang, testCode);
                    diagnostics.whatsapp = tplRes.ok
                        ? { ok: true, mode: 'template', detail: `Delivered via Meta Template "${tplName}" ✅` }
                        : { ok: false, mode: 'template', detail: `No incoming chat from ${intlPhone} in last 24h, and Template "${tplName}" failed: ${tplRes.error}` };
                }
            } else {
                diagnostics.whatsapp = { ok: false, detail: 'Missing WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_ACCESS_TOKEN' };
            }

            // 2. Test SMS fallback if WhatsApp did not deliver
            if (!diagnostics.whatsapp.ok) {
                if (cfg.termiiApiKey) {
                    const tRes = await tryTermiiSms(cfg.termiiApiKey, cfg.termiiSenderId, intlPhone, testCode);
                    diagnostics.termiiApprovedSenders = tRes.approvedSenders || [];
                    diagnostics.termiiSms = tRes.ok
                        ? { ok: true, detail: `Delivered via Termii SMS (${tRes.usedSender}) ✅` }
                        : { ok: false, detail: `${tRes.error}${tRes.approvedSenders?.length ? ` [Approved: ${tRes.approvedSenders.join(', ')}]` : ''}` };
                }
                if (!diagnostics.termiiSms.ok && cfg.bigiToken) {
                    const bRes = await tryBigiSms(cfg.bigiToken, cfg.bigiPin, cfg.bigiBaseUrl, localPhone, testCode);
                    diagnostics.bigiSms = bRes.ok
                        ? { ok: true, detail: 'Delivered via BigiSub v2 SMS ✅' }
                        : { ok: false, detail: bRes.error };
                }
            }

            const overallOk = diagnostics.whatsapp.ok || diagnostics.termiiSms.ok || diagnostics.bigiSms.ok;
            return new Response(JSON.stringify({
                success: overallOk,
                message: overallOk
                    ? 'OTP delivery pipeline succeeded!'
                    : 'All phone OTP gateways failed — inspect diagnostics below.',
                diagnostics,
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                status: 200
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
                .select('id, full_name, phone, whatsapp_number, email')
                .or(`phone.ilike.%${last10},whatsapp_number.ilike.%${last10}`)
                .limit(10);

            if (pErr) {
                console.error("[send-otp] check_duplicate error:", pErr);
            }

            const normalizedFallback = typeof fallbackEmail === 'string' ? fallbackEmail.trim().toLowerCase() : '';
            const duplicate = matchedProfiles?.find((p: any) => {
                if (userId && p.id === userId) return false;
                if (normalizedFallback && String(p.email || '').trim().toLowerCase() === normalizedFallback) return false;
                return true;
            });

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
            const normalizedFallbackEmail = typeof fallbackEmail === 'string' && fallbackEmail.includes('@')
                ? fallbackEmail.trim().toLowerCase()
                : '';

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

            // 🛡️ Anti-duplicate check ONLY on profile_completion / signup (NEVER block recovery/login owners!)
            const digitsOnly = cleanId.replace(/\D/g, '');
            if (digitsOnly.length >= 10 && (purpose === 'profile_completion' || purpose === 'signup')) {
                const last10 = digitsOnly.slice(-10);
                const { data: duplicateProfiles } = await supabaseAdmin
                    .from('profiles')
                    .select('id, full_name, phone, whatsapp_number, email')
                    .or(`phone.ilike.%${last10},whatsapp_number.ilike.%${last10}`)
                    .limit(10);

                const conflict = duplicateProfiles?.find((p: any) => {
                    // Never block the user's own profile (by userId OR matching email on unconfirmed signup!)
                    if (userId && p.id === userId) return false;
                    if (normalizedFallbackEmail && String(p.email || '').trim().toLowerCase() === normalizedFallbackEmail) return false;
                    return true;
                });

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

            // Rate limiting check: Max 5 OTPs sent in the last 10 minutes to same identifier
            const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
            const { count: recentCount, error: countError } = await supabaseAdmin
                .from('user_otps')
                .select('*', { count: 'exact', head: true })
                .eq('identifier', cleanId)
                .gte('created_at', tenMinutesAgo);

            if (!countError && (recentCount || 0) >= 5) {
                return new Response(JSON.stringify({
                    success: false,
                    message: 'Too many OTP requests. Please wait a few minutes before requesting again.'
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
            let whatsappNote = '';

            const cfg = await resolveMessagingConfig(supabaseAdmin);

            // Helper: Resolve email for resilient fallback delivery
            const resolveUserEmail = async (): Promise<string> => {
                if (normalizedFallbackEmail) return normalizedFallbackEmail;
                if (userId) {
                    try {
                        const { data: userProf } = await supabaseAdmin.from('profiles').select('email').eq('id', userId).maybeSingle();
                        if (userProf?.email && userProf.email.includes('@')) {
                            return userProf.email.trim().toLowerCase();
                        }
                    } catch {}
                }
                const last10 = cleanId.replace(/\D/g, '').slice(-10);
                if (last10.length === 10) {
                    try {
                        const { data: byPhone } = await supabaseAdmin
                            .from('profiles')
                            .select('email')
                            .or(`phone.ilike.%${last10},whatsapp_number.ilike.%${last10}`)
                            .limit(1)
                            .maybeSingle();
                        if (byPhone?.email && byPhone.email.includes('@')) {
                            return byPhone.email.trim().toLowerCase();
                        }
                    } catch {}
                }
                return '';
            };

            const dispatchEmailOtp = async (recipientEmail: string): Promise<boolean> => {
                if (!recipientEmail || !recipientEmail.includes('@')) return false;
                try {
                    const emailHtml = `
                        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0A1628; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px; background-color: #ffffff;">
                            <div style="text-align: center; margin-bottom: 20px;">
                                <h2 style="color: #0A1628; margin: 0; font-size: 22px; font-weight: 900; letter-spacing: 0.5px;">ABU MAFHAL SUB</h2>
                                <p style="color: #64748b; font-size: 13px; margin-top: 4px;">Mandatory Security Verification</p>
                            </div>
                            <div style="background-color: #FFFBEB; border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 20px; border: 1.5px dashed #F59E0B;">
                                <span style="font-size: 11px; font-weight: 800; color: #92400E; text-transform: uppercase; letter-spacing: 1px;">Your 6-Digit Security Code</span>
                                <div style="font-size: 36px; font-weight: 900; letter-spacing: 7px; color: #0A1628; margin: 12px 0;">${generatedOtp}</div>
                                <span style="font-size: 12px; color: #e11d48; font-weight: 700;">Valid for 10 minutes • Never share this code</span>
                            </div>
                            <p style="font-size: 13.5px; color: #334155; line-height: 1.6; margin: 0;">Hello ${name || 'Valued User'}, enter this 6-digit code in Abu Mafhal Sub to verify your identity securely.</p>
                        </div>
                    `;
                    const emRes = await sendEmail(
                        recipientEmail,
                        `🔐 Abu Mafhal Sub Verification Code: ${generatedOtp}`,
                        `Your Abu Mafhal Sub verification code is: ${generatedOtp}. Valid for 10 minutes. Never share this code.`,
                        emailHtml,
                        supabaseAdmin
                    );
                    return Boolean(emRes?.success);
                } catch {
                    return false;
                }
            };

            // 1. Channel: WHATSAPP (Smart 24h Window Check + Approved Template + Guaranteed Termii/BigiSub SMS & Email Fallback!)
            if (targetChannel === 'whatsapp') {
                const intlPhone = toInternationalPhone(cleanId);
                const localPhone = toLocalPhone(cleanId);

                let waSuccess = false;
                let smsSuccess = false;
                let emailSuccess = false;

                if (cfg.waPhoneId && cfg.waAccessToken) {
                    const in24hWindow = await isInsideWhatsApp24hWindow(supabaseAdmin, intlPhone, localPhone);

                    if (in24hWindow) {
                        // User messaged our WhatsApp bot within 23.5 hours — free-form text delivers 100%!
                        try {
                            const messageBody = `🔒 *ABU MAFHAL SUB*\n\nYour security verification code is:\n\n*${generatedOtp}*\n\n⏰ Valid for 10 minutes.\nDo not share this code with anyone.\n\nThank you for choosing Abu Mafhal Sub!`;
                            const waRes = await fetch(`https://graph.facebook.com/v21.0/${cfg.waPhoneId}/messages`, {
                                method: 'POST',
                                headers: {
                                    'Authorization': `Bearer ${cfg.waAccessToken}`,
                                    'Content-Type': 'application/json',
                                },
                                body: JSON.stringify({
                                    messaging_product: 'whatsapp',
                                    recipient_type: 'individual',
                                    to: intlPhone,
                                    type: 'text',
                                    text: { body: messageBody },
                                }),
                            });
                            const waData = await waRes.json().catch(() => null);
                            if (waRes.ok && waData?.messages?.[0]?.id) {
                                waSuccess = true;
                                deliveredVia.push('WhatsApp');
                                logWhatsAppOtpEvent(supabaseAdmin, intlPhone, '🔐 OTP delivered via active 24h WhatsApp window (code masked)', { purpose, mode: 'session_text' });
                            } else {
                                whatsappNote = waData?.error?.message || `Meta HTTP ${waRes.status}`;
                                logWhatsAppOtpEvent(supabaseAdmin, intlPhone, `⚠️ WhatsApp session OTP failed: ${whatsappNote}`, { purpose, status: waRes.status });
                            }
                        } catch (waErr: any) {
                            whatsappNote = waErr?.message || 'WhatsApp network error';
                        }
                    } else {
                        // Outside 24h window: NEVER send free-form text (Meta silently drops it with 131047!).
                        // Use approved Meta Authentication/Utility Template directly!
                        const templatesToTry = Array.from(
                            new Set([cfg.waOtpTemplateName, 'verification_code'].filter(Boolean))
                        );

                        for (const tplName of templatesToTry) {
                            const tplRes = await tryMetaWhatsAppTemplate(
                                cfg.waPhoneId,
                                cfg.waAccessToken,
                                intlPhone,
                                tplName,
                                cfg.waOtpTemplateLang,
                                generatedOtp
                            );
                            if (tplRes.ok) {
                                waSuccess = true;
                                deliveredVia.push('WhatsApp');
                                logWhatsAppOtpEvent(supabaseAdmin, intlPhone, `🔐 OTP delivered via Meta Template "${tplName}" (code masked)`, { purpose, mode: 'template', template: tplName });
                                break;
                            } else {
                                whatsappNote = tplRes.error || `Template "${tplName}" unavailable`;
                                if (tplRes.errorCode === 190) break;
                            }
                        }

                        if (!waSuccess) {
                            logWhatsAppOtpEvent(
                                supabaseAdmin,
                                intlPhone,
                                `⚠️ WhatsApp OTP outside 24h window (no approved template): ${whatsappNote} — routing via SMS/Email`,
                                { purpose, in24hWindow: false }
                            );
                        }
                    }
                } else {
                    whatsappNote = 'Meta WhatsApp Cloud API credentials not configured';
                }

                // Automatic Resilient SMS Fallback (Termii DND first, then BigiSub SMS) if WhatsApp could not deliver
                if (!waSuccess) {
                    if (cfg.termiiApiKey && intlPhone) {
                        const termiiRes = await tryTermiiSms(cfg.termiiApiKey, cfg.termiiSenderId, intlPhone, generatedOtp);
                        if (termiiRes.ok) {
                            smsSuccess = true;
                            deliveredVia.push('SMS');
                        } else {
                            console.warn("[send-otp] Termii SMS fallback notice:", termiiRes.error);
                        }
                    }

                    if (!smsSuccess && cfg.bigiToken && localPhone) {
                        const bigiRes = await tryBigiSms(cfg.bigiToken, cfg.bigiPin, cfg.bigiBaseUrl, localPhone, generatedOtp);
                        if (bigiRes.ok) {
                            smsSuccess = true;
                            deliveredVia.push('SMS');
                        } else {
                            console.warn("[send-otp] BigiSub SMS fallback notice:", bigiRes.error);
                        }
                    }

                    // Also deliver via Email fallback so the user ALWAYS gets their 6-digit code reliably
                    const resolvedEmail = await resolveUserEmail();
                    if (resolvedEmail) {
                        const emOk = await dispatchEmailOtp(resolvedEmail);
                        if (emOk) {
                            emailSuccess = true;
                            deliveredVia.push('Email');
                        }
                    }
                }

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
                        details: 'Unable to deliver verification code to your phone right now. Please try Email OTP or retry shortly.'
                    };
                }
            }
            // 2. Channel: SMS (Termii DND primary + BigiSub fallback + Email backup if both SMS fail)
            else if (targetChannel === 'sms') {
                const intlPhone = toInternationalPhone(cleanId);
                const localPhone = toLocalPhone(cleanId);
                let smsDelivered = false;

                if (cfg.termiiApiKey && intlPhone) {
                    const tRes = await tryTermiiSms(cfg.termiiApiKey, cfg.termiiSenderId, intlPhone, generatedOtp);
                    if (tRes.ok) {
                        smsDelivered = true;
                        deliveredVia.push('SMS');
                    }
                }

                if (!smsDelivered && cfg.bigiToken && localPhone) {
                    const bRes = await tryBigiSms(cfg.bigiToken, cfg.bigiPin, cfg.bigiBaseUrl, localPhone, generatedOtp);
                    if (bRes.ok) {
                        smsDelivered = true;
                        deliveredVia.push('SMS');
                    }
                }

                if (!smsDelivered) {
                    const resolvedEmail = await resolveUserEmail();
                    if (resolvedEmail && await dispatchEmailOtp(resolvedEmail)) {
                        deliveredVia.push('Email');
                    }
                }

                if (deliveredVia.length > 0) {
                    deliveryResult = {
                        success: true,
                        channel: deliveredVia.join(' & ').toLowerCase(),
                        details: `Verification code sent via ${deliveredVia.join(' & ')}`,
                    };
                } else {
                    deliveryResult = {
                        success: false,
                        channel: 'sms',
                        details: 'SMS gateway is temporarily unavailable. Please use Email OTP.',
                    };
                }
            }
            // 3. Channel: EMAIL
            else {
                const emailOk = await dispatchEmailOtp(cleanId);
                if (emailOk) {
                    deliveredVia.push('Email');
                    deliveryResult = { success: true, channel: 'email', details: 'Sent via Email' };
                } else {
                    deliveryResult = { success: false, channel: 'email', details: 'Email delivery failed. Please check your address or try Phone/WhatsApp OTP.' };
                }
            }

            // If delivery failed across ALL channels, purge the unsent OTP row
            if (!deliveryResult.success) {
                await supabaseAdmin
                    .from('user_otps')
                    .delete()
                    .eq('identifier', cleanId)
                    .eq('purpose', purpose)
                    .eq('code', generatedOtp);
            }

            // 🛡️ SECURITY: NEVER leak the OTP code or a manual wa.me URL in the HTTP response!
            return new Response(JSON.stringify({
                success: deliveryResult.success,
                channel: targetChannel,
                deliveredVia,
                whatsappFallbackNotice: !deliveredVia.includes('WhatsApp') && targetChannel === 'whatsapp' && deliveryResult.success
                    ? `Delivered instantly via ${deliveredVia.join(' & ')}`
                    : undefined,
                identifier: cleanId,
                message: deliveryResult.success
                    ? `Verification code sent via ${deliveredVia.length > 0 ? deliveredVia.join(' & ') : targetChannel}.`
                    : deliveryResult.details,
                expiresAt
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

            // Find the latest active unverified OTP for this identifier (match exact or normalized phone variants)
            const nowIso = new Date().toISOString();
            const identifierCandidates = [cleanId];
            if (!cleanId.includes('@')) {
                const loc = toLocalPhone(cleanId);
                const intl = toInternationalPhone(cleanId);
                if (loc && !identifierCandidates.includes(loc)) identifierCandidates.push(loc);
                if (intl && !identifierCandidates.includes(intl)) identifierCandidates.push(intl);
            }

            const { data: activeOtps, error: fetchErr } = await supabaseAdmin
                .from('user_otps')
                .select('*')
                .in('identifier', identifierCandidates)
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
                    await supabaseAdmin
                        .from('user_otps')
                        .update({
                            attempts,
                            expires_at: new Date(0).toISOString()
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

                try {
                    await supabaseAdmin
                        .from('user_otps')
                        .update({ attempts })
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

            if (activeUserId) {
                const updatePayload: Record<string, any> = {};

                if (matchedOtp.channel === 'whatsapp') {
                    updatePayload.whatsapp_verified = true;
                    updatePayload.whatsapp_number = toLocalPhone(cleanId) || cleanId;
                } else if (matchedOtp.channel === 'sms' || (!cleanId.includes('@') && matchedOtp.channel !== 'whatsapp')) {
                    updatePayload.phone_verified = true;
                    updatePayload.phone = toLocalPhone(cleanId) || cleanId;
                }

                if (Object.keys(updatePayload).length > 0) {
                    await supabaseAdmin
                        .from('profiles')
                        .update(updatePayload)
                        .eq('id', activeUserId);
                }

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

            // Match either email identifier OR phone identifier tied to this resetToken
            const { data: verifiedResetRow } = await supabaseAdmin
                .from('user_otps')
                .select('id, user_id, identifier')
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

            const { data: targetProfile } = await supabaseAdmin
                .from('profiles')
                .select('id, email, phone, whatsapp_number, status, is_banned')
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

            // 🛡️ Strict ownership check: resetToken MUST belong to this exact user's email or phone!
            const rowIdent = String(verifiedResetRow.identifier || '').trim().toLowerCase();
            const rowLast10 = rowIdent.replace(/\D/g, '').slice(-10);
            const profPhone10 = String(targetProfile.phone || '').replace(/\D/g, '').slice(-10);
            const profWa10 = String(targetProfile.whatsapp_number || '').replace(/\D/g, '').slice(-10);
            const isOwnerMatch =
                rowIdent === cleanId ||
                (verifiedResetRow.user_id && verifiedResetRow.user_id === targetProfile.id) ||
                (rowLast10.length === 10 && (rowLast10 === profPhone10 || rowLast10 === profWa10));

            if (!isOwnerMatch) {
                return new Response(JSON.stringify({
                    success: false,
                    message: 'OTP reset session does not match this account.'
                }), {
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
                    status: 403
                });
            }

            // Immediately consume the verified reset token after ownership confirmation
            await supabaseAdmin.from('user_otps').delete().eq('id', verifiedResetRow.id);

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
