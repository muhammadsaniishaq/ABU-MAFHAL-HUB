import { createClient } from "@supabase/supabase-js";
import { getSystemSecrets } from "../_shared/secrets.ts";
import { verifyAdminCaller } from "../_shared/admin-auth.ts";

// Constant-time HMAC-SHA256 verifier for Meta WhatsApp X-Hub-Signature-256
async function verifyMetaWebhookSignature(rawBody: string, signatureHeader: string | null, appSecret: string): Promise<boolean> {
    if (!signatureHeader || !appSecret) return false;
    const expectedPrefix = 'sha256=';
    if (!signatureHeader.startsWith(expectedPrefix)) return false;
    const providedHex = signatureHeader.slice(expectedPrefix.length).toLowerCase();
    try {
        const enc = new TextEncoder();
        const key = await crypto.subtle.importKey(
            'raw',
            enc.encode(appSecret),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign']
        );
        const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(rawBody));
        const computedHex = Array.from(new Uint8Array(sigBuf))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
        if (providedHex.length !== computedHex.length) return false;
        let diff = 0;
        for (let i = 0; i < computedHex.length; i++) {
            diff |= providedHex.charCodeAt(i) ^ computedHex.charCodeAt(i);
        }
        return diff === 0;
    } catch {
        return false;
    }
}

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const DEFAULT_PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.muhammmadsaniishaq.abumafhalsub";
const DEFAULT_WEB_URL = "https://abumafhal.com.ng";

// In-memory caches for ultra-fast sub-second webhook responses
const SEEN_MESSAGE_IDS = new Set<string>();
const MAX_SEEN_MESSAGE_IDS = 3000;

let cachedSecrets: Record<string, string> | null = null;
let cachedAppSettings: Record<string, string> | null = null;
let cacheExpiryTimestamp = 0;
const CACHE_TTL_MS = 60 * 1000; // 60 seconds TTL

// Helper: Asynchronous background task execution without blocking webhook response
function waitUntil(promise: Promise<any>) {
    try {
        if (typeof (globalThis as any).EdgeRuntime?.waitUntil === 'function') {
            (globalThis as any).EdgeRuntime.waitUntil(promise);
        } else {
            promise.catch((err) => console.error('[WhatsApp Bot Background Task Error]:', err));
        }
    } catch (_) {
        promise.catch((err) => console.error('[WhatsApp Bot Background Task Error]:', err));
    }
}

// Helper: Safe fire-and-forget log insert that never throws
function safeLogInsert(supabaseAdmin: any, payload: any) {
    try {
        Promise.resolve(supabaseAdmin.from('whatsapp_bot_logs').insert(payload)).then(() => {}, () => {});
    } catch (_) {}
}

// Helper: Extract data volume in GB for accurate bundle sorting
function parseVolumeInGB(name: string, volume?: string): number {
    const text = `${volume || ''} ${name || ''}`.toLowerCase();
    const tbMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:tb|terabyte)/i);
    if (tbMatch) return parseFloat(tbMatch[1]) * 1024;

    const gbMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:gb|gig|gigs|gigabyte|gigabytes|g)(?![a-z])/i);
    if (gbMatch) return parseFloat(gbMatch[1]);

    const mbMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:mb|meg|megs|megabyte|megabytes)(?![a-z])/i);
    if (mbMatch) {
        const val = parseFloat(mbMatch[1]);
        return val >= 1000 ? (val / 1024) : (val / 1024);
    }

    const numMatch = text.match(/(\d+(?:\.\d+)?)/);
    if (numMatch) {
        const num = parseFloat(numMatch[1]);
        if (!isNaN(num) && num > 0) {
            if (num >= 100) return num / 1024;
            return num;
        }
    }
    return 0;
}

// Helper: Format Nigerian phone number into canonical display format (080...)
function formatToLocalPhone(rawPhone: string): string {
    let p = (rawPhone || '').replace(/\D/g, '');
    if (p.startsWith('234') && p.length === 13) {
        return '0' + p.slice(3);
    }
    if (p.length === 10 && !p.startsWith('0')) {
        return '0' + p;
    }
    return p;
}

// Helper: Sanitize plan name to remove any vendor tags ([BILAL], [BIGI], [CK], etc.)
function cleanPlanName(rawName: string): string {
    if (!rawName) return '';
    return rawName
        .replace(/\[\s*(bilal|bilalsadasub|bigi|bigisub|ck|clubkonnect|shago|vtpass|baxi|ketawancy|simhost)[^\]]*\]/gi, '')
        .replace(/\[[^\]]*\]/g, '')
        .replace(/\b(bilal\s*sada|bilalsadasub|bigisub|clubkonnect|shago|vtpass|ketawancy)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
}

// Helper: Live NIN pricing directly from service_pricing table configured by Admin
async function getLiveNINPricing(supabaseAdmin: any): Promise<{ verification: number; standard: number; premium: number }> {
    const result = { verification: 200, standard: 180, premium: 200 };
    try {
        const { data } = await supabaseAdmin
            .from('service_pricing')
            .select('id, cost_price, markup_price')
            .eq('service_category', 'nin');
        if (data && Array.isArray(data)) {
            data.forEach((r: any) => {
                const total = Number(r.cost_price || 0) + Number(r.markup_price || 0);
                if (total > 0) {
                    if (r.id === 'nin_standard') result.standard = total;
                    if (r.id === 'nin_premium') result.premium = total;
                    if (r.id === 'nin_phone' || r.id === 'nin_verify' || r.id === 'nin_demographic') result.verification = total;
                }
            });
        }
    } catch (_) {}
    return result;
}

// Helper: Live BVN pricing directly from service_pricing table configured by Admin
async function getLiveBVNPricing(supabaseAdmin: any): Promise<{ verification: number; slip: number }> {
    const result = { verification: 200, slip: 200 };
    try {
        const { data } = await supabaseAdmin
            .from('service_pricing')
            .select('id, cost_price, markup_price')
            .eq('service_category', 'bvn');
        if (data && Array.isArray(data)) {
            data.forEach((r: any) => {
                const total = Number(r.cost_price || 0) + Number(r.markup_price || 0);
                if (total > 0) {
                    if (r.id === 'bvn_num_basic' || r.id === 'bvn_verification') result.verification = total;
                    if (r.id === 'bvn_card' || r.id === 'bvn_premium_slip') result.slip = total;
                }
            });
        }
    } catch (_) {}
    return result;
}

// Helper: Live CAC pricing directly from cac_pricing_configurations (exact official App configuration)
async function getLiveCACPricing(supabaseAdmin: any): Promise<{ business_name: number; ltd: number; incorporated_trustee: number }> {
    const result = { business_name: 38000, ltd: 80000, incorporated_trustee: 160000 };
    try {
        const { data: configs } = await supabaseAdmin
            .from('cac_pricing_configurations')
            .select('service_code, regular_price, promo_price, is_promo_active');
        if (configs && Array.isArray(configs)) {
            configs.forEach((c: any) => {
                const price = (c.is_promo_active && c.promo_price) ? Number(c.promo_price) : Number(c.regular_price || 0);
                if (price > 0) {
                    if (c.service_code === 'business_name') result.business_name = price;
                    else if (c.service_code === 'ltd') result.ltd = price;
                    else if (c.service_code === 'incorporated_trustee') result.incorporated_trustee = price;
                }
            });
        }
    } catch (_) {}
    return result;
}

// Helper: Calculate data plan selling price ensuring 100% alignment with App & guaranteed profit (riba)
function getSafePlanSellingPrice(plan: any, networkMarkup: number = 0, markupType: string = 'fixed'): number {
    const cost = Number(plan.cost_price || plan.price || 0);
    const dbSelling = Number(plan.selling_price || 0);

    // If the database already has selling_price set and it covers the cost, use it directly!
    // This matches the Mobile App (services/api.ts and app/(app)/data.tsx) 100%!
    if (dbSelling > cost) {
        return Math.round(dbSelling);
    }

    let markupPrice = cost;
    if (markupType === 'percentage' && networkMarkup > 0) {
        markupPrice = Math.round(cost * (1 + networkMarkup / 100));
    } else if (networkMarkup > 0) {
        markupPrice = cost + networkMarkup;
    } else {
        markupPrice = cost + Math.max(20, Math.round(cost * 0.05));
    }

    return Math.round(Math.max(dbSelling, markupPrice));
}

interface VerifyPinResult {
    success: boolean;
    reason?: 'not_set' | 'invalid_input' | 'mismatch';
}

// Helper: Accurately extract and verify 4-digit Transaction PIN against database
// STRICT USER REQUIREMENT: Absolutely NO default PINs!
// If the user hasn't configured a transaction PIN in their profile,
// they are required to go set it on the app/website first.
async function verifyUserPin(
    supabaseAdmin: any, 
    userId: string, 
    inputPin: string, 
    fallbackPin?: any
): Promise<VerifyPinResult> {
    const raw = String(inputPin || '').trim();
    if (!raw) return { success: false, reason: 'invalid_input' };

    // 1. Query live PIN from profiles table for this user
    let dbPin = fallbackPin;
    if (userId) {
        try {
            const { data: freshProf, error: profErr } = await supabaseAdmin
                .from('profiles')
                .select('transaction_pin, transaction_pin_hash')
                .eq('id', userId)
                .maybeSingle();

            if (!profErr && freshProf) {
                if (freshProf.transaction_pin !== undefined && freshProf.transaction_pin !== null) {
                    dbPin = freshProf.transaction_pin;
                }
                if (freshProf.transaction_pin_hash && String(freshProf.transaction_pin_hash).length > 0) {
                    dbPin = dbPin || 'HASHED_PIN_PRESENT';
                }
            }
        } catch (fetchErr) {
            console.error("[WhatsApp Bot PIN] Error fetching fresh profile PIN:", fetchErr);
        }
    }

    const hasPinHash = dbPin === 'HASHED_PIN_PRESENT';
    let cleanDbPin = hasPinHash ? '' : String(dbPin ?? '').replace(/\D/g, '').trim();
    if (cleanDbPin.toLowerCase() === 'null' || cleanDbPin.toLowerCase() === 'undefined') {
        cleanDbPin = '';
    }

    // STRICT: User must have set their own Transaction PIN (bcrypt hash or legacy 4-digit)
    if (!hasPinHash && (!cleanDbPin || cleanDbPin.length < 4)) {
        return { success: false, reason: 'not_set' };
    }

    // 2. Extract 4-digit PIN candidate
    // Accepts "1234", " 1234 ", "1234.", "pin 1234", "1 2 3 4", "ga shi 1234"
    let cleanInput = '';
    const wordMatch = raw.match(/\b\d{4}\b/);
    if (wordMatch) {
        cleanInput = wordMatch[0];
    } else {
        const digitsOnly = raw.replace(/\D/g, '');
        if (digitsOnly.length === 4) {
            cleanInput = digitsOnly;
        } else if (digitsOnly.length > 4) {
            cleanInput = digitsOnly.slice(0, 4);
        }
    }

    if (!cleanInput || cleanInput.length !== 4) {
        return { success: false, reason: 'invalid_input' };
    }

    // 1. Primary: Verify against server-side bcrypt transaction_pin_hash via service_role RPC
    try {
        const { data: rpcRes, error: rpcErr } = await supabaseAdmin.rpc('verify_user_pin_service', {
            p_user_id: userId,
            p_pin: cleanInput,
        });
        if (!rpcErr && rpcRes && typeof rpcRes === 'object') {
            return rpcRes.success ? { success: true } : { success: false, reason: rpcRes.reason || 'mismatch' };
        }
    } catch {}

    // 2. Graceful fallback for legacy plaintext column if migration not yet run
    if (!cleanDbPin || cleanDbPin.length < 4) {
        return { success: false, reason: 'not_set' };
    }
    const expectedPin = cleanDbPin.slice(-4);
    const isMatch = (cleanInput === expectedPin);
    return isMatch ? { success: true } : { success: false, reason: 'mismatch' };
}

function getPinErrorResponse(userLang: string, reason?: string, playStoreUrl?: string) {
    const appLink = (playStoreUrl || DEFAULT_PLAY_STORE_URL).trim();
    if (reason === 'not_set') {
        return {
            isNotSet: true,
            msg: userLang === 'ha'
                ? `⚠️ *Baka saita Transaction PIN ba tukuna!*\n\nDon tsaron asusunka da kuɗinka, ba za ka iya yin wannan ciniki a WhatsApp ba har sai ka saita lambobin Transaction PIN guda 4 a manhajarmu ko shafin yanar gizo:\n\n🌐 *Saita a Yanar Gizo:* https://abumafhal.com.ng\n📱 *Sauke a Play Store:*\n${appLink}\n\nBayan ka saita PIN ɗinka a can, zaka iya dawowa nan ka ci gaba da cinikayya a sauƙaƙe.`
                : `⚠️ *You have not set a Transaction PIN yet!*\n\nFor your account security, you cannot perform transactions on WhatsApp until you create a 4-digit Transaction PIN in the mobile app or website:\n\n🌐 *Set on Web:* https://abumafhal.com.ng\n📱 *Get on Play Store:*\n${appLink}\n\nOnce created, return here to complete your purchases.`
        };
    }
    return {
        isNotSet: false,
        msg: userLang === 'ha'
            ? `❌ *Transaction PIN ba daidai ba ne!*\n\nDa fatan a sake gwadawa daidai (ko tura '0' don sokewa):`
            : `❌ *Incorrect Transaction PIN!*\n\nPlease try again with your correct 4-digit PIN (or reply '0' to cancel):`
    };
}

// Helper: Robust multi-variant profile resolver for WhatsApp phone
async function findUserProfileByPhone(supabaseAdmin: any, waPhone: string): Promise<any | null> {
    if (!waPhone) return null;
    const cleanDigits = String(waPhone).replace(/\D/g, '');
    if (cleanDigits.length < 8) return null;

    const last10 = cleanDigits.length >= 10 ? cleanDigits.slice(-10) : cleanDigits;
    const local11 = '0' + last10;
    const int13 = '234' + last10;
    const plus14 = '+234' + last10;

    // 1. Direct equality match on canonical phone representations
    try {
        const { data: directMatch } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name, email, balance, transaction_pin, phone')
            .or(`phone.eq.${local11},phone.eq.${int13},phone.eq.${plus14},phone.eq.${last10},phone.eq.${cleanDigits},phone.eq.${waPhone}`)
            .limit(1);

        if (directMatch && directMatch.length > 0) {
            return directMatch[0];
        }
    } catch (_) {}

    // 2. Database RPC function (with role casting fix)
    try {
        const { data: rpcUsers } = await supabaseAdmin
            .rpc('get_user_by_whatsapp_phone', { wa_phone: waPhone });
        if (rpcUsers && rpcUsers.length > 0 && rpcUsers[0]?.id) {
            return rpcUsers[0];
        }
    } catch (_) {}

    // 3. Fuzzy search for phone numbers with spaces, brackets or dashes (e.g. 0801 234 5678)
    try {
        const last8 = last10.slice(-8);
        const { data: candidates } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name, email, balance, transaction_pin, phone')
            .ilike('phone', `%${last8}%`)
            .limit(15);

        if (candidates && candidates.length > 0) {
            const matched = candidates.find((c: any) => {
                const cDigits = String(c.phone || '').replace(/\D/g, '');
                return cDigits.endsWith(last10);
            });
            if (matched) return matched;
        }
    } catch (_) {}

    return null;
}


// Helper: Send message back to user via WhatsApp Meta Cloud API
async function sendWhatsAppMessageDetailed(
    toPhone: string,
    messageText: string,
    phoneNumberId: string,
    accessToken: string
): Promise<{ ok: boolean; error?: string; messageId?: string }> {
    try {
        if (!phoneNumberId || !accessToken) {
            const msg = "Missing WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_ACCESS_TOKEN";
            console.error("[WhatsApp Bot]", msg);
            return { ok: false, error: msg };
        }

        const url = `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`;
        const res = await fetch(url, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: toPhone,
                type: 'text',
                text: {
                    body: messageText
                }
            })
        });

        const data = await res.json().catch(() => null);
        if (!res.ok) {
            const errMsg = data?.error?.error_user_msg || data?.error?.message || `Meta API HTTP ${res.status}`;
            console.error("[WhatsApp Bot] Send error:", res.status, JSON.stringify(data));
            return { ok: false, error: errMsg };
        }

        console.log(`[WhatsApp Bot] Message sent successfully to ${toPhone}`);
        return { ok: true, messageId: data?.messages?.[0]?.id };
    } catch (err: any) {
        console.error("[WhatsApp Bot] Exception in sendWhatsAppMessage:", err);
        return { ok: false, error: err?.message || 'Network exception' };
    }
}

async function sendWhatsAppMessage(
    toPhone: string,
    messageText: string,
    phoneNumberId: string,
    accessToken: string
): Promise<boolean> {
    const res = await sendWhatsAppMessageDetailed(toPhone, messageText, phoneNumberId, accessToken);
    return res.ok;
}

async function sendWhatsAppTemplate(
    toPhone: string,
    templateName: string,
    languageCode: string,
    bodyParams: string[],
    phoneNumberId: string,
    accessToken: string
): Promise<{ ok: boolean; error?: string; messageId?: string }> {
    try {
        if (!phoneNumberId || !accessToken) {
            return { ok: false, error: "Missing WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_ACCESS_TOKEN" };
        }
        const payload: any = {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: toPhone,
            type: 'template',
            template: {
                name: templateName.trim(),
                language: { code: (languageCode || 'en_US').trim() }
            }
        };
        if (bodyParams && bodyParams.length > 0) {
            payload.template.components = [
                {
                    type: 'body',
                    parameters: bodyParams.map(p => ({ type: 'text', text: String(p).slice(0, 1024) }))
                }
            ];
        }
        const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
            const errMsg = data?.error?.error_user_msg || data?.error?.message || `Meta Template HTTP ${res.status}`;
            console.error(`[WhatsApp Bot] Template "${templateName}" send error to ${toPhone}:`, res.status, JSON.stringify(data));
            return { ok: false, error: errMsg };
        }
        return { ok: true, messageId: data?.messages?.[0]?.id };
    } catch (err: any) {
        return { ok: false, error: err?.message || 'Template network exception' };
    }
}

// Helper: Send document or image back to user via WhatsApp Meta Cloud API
async function sendWhatsAppMedia(
    toPhone: string,
    mediaUrl: string,
    caption: string,
    filename: string,
    mediaType: 'document' | 'image',
    phoneNumberId: string,
    accessToken: string
): Promise<boolean> {
    try {
        if (!phoneNumberId || !accessToken || !mediaUrl) return false;
        const url = `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`;
        const bodyObj: any = {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: toPhone,
            type: mediaType
        };
        if (mediaType === 'image') {
            bodyObj.image = { link: mediaUrl, caption };
        } else {
            bodyObj.document = { link: mediaUrl, filename, caption };
        }

        const res = await fetch(url, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(bodyObj)
        });

        return res.ok;
    } catch (err) {
        console.warn("[WhatsApp Bot] Media send note:", err);
        return false;
    }
}

Deno.serve(async (req: Request) => {
    const url = new URL(req.url);

    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    // Fetch secrets and app_settings with in-memory TTL caching for instant sub-second response
    const now = Date.now();
    let secrets = cachedSecrets;
    let settingsMap = cachedAppSettings;

    if (!secrets || !settingsMap || now > cacheExpiryTimestamp) {
        try {
            const [fetchedSecrets, { data: appSettingsData }] = await Promise.all([
                getSystemSecrets([
                    'WHATSAPP_PHONE_NUMBER_ID',
                    'WHATSAPP_ACCESS_TOKEN',
                    'WHATSAPP_VERIFY_TOKEN',
                    'WHATSAPP_APP_SECRET',
                    'META_APP_SECRET',
                    'WHATSAPP_ADMIN_CALL_PHONE',
                    'WHATSAPP_BOT_NUMBER'
                ]),
                supabaseAdmin
                    .from('app_settings')
                    .select('key, value')
                    .in('key', [
                        'support_whatsapp', 
                        'whatsapp_admin_call_phone', 
                        'support_phone', 
                        'whatsapp_bot_enabled', 
                        'maintenance_mode',
                        'play_store_url', 
                        'company_name',
                        'site_url',
                        'app_url',
                        'website_url',
                        'referral_url',
                        'whatsapp_group_link',
                        'whatsapp_channel_link',
                        'vtu_vendor'
                    ])
            ]);

            secrets = fetchedSecrets || {};
            const newMap: Record<string, string> = {};
            if (appSettingsData) {
                appSettingsData.forEach((s: any) => { newMap[s.key] = s.value; });
            }
            settingsMap = newMap;

            cachedSecrets = secrets;
            cachedAppSettings = settingsMap;
            cacheExpiryTimestamp = now + CACHE_TTL_MS;
        } catch (fetchErr) {
            console.error('[WhatsApp Bot] Cache refresh note:', fetchErr);
            secrets = cachedSecrets || {};
            settingsMap = cachedAppSettings || {};
        }
    }

    // Dynamic resolution of official URLs
    const playStoreLink = (settingsMap['play_store_url'] || DEFAULT_PLAY_STORE_URL).trim();
    let webBaseUrl = (settingsMap['site_url'] || settingsMap['app_url'] || settingsMap['website_url'] || DEFAULT_WEB_URL).trim();
    if (webBaseUrl.endsWith('/')) {
        webBaseUrl = webBaseUrl.slice(0, -1);
    }
    if (webBaseUrl.includes('abumafhalsub.com')) {
        webBaseUrl = DEFAULT_WEB_URL;
    }
    if (!webBaseUrl.startsWith('http')) {
        webBaseUrl = 'https://' + webBaseUrl;
    }

    const verifyToken = (secrets['WHATSAPP_VERIFY_TOKEN'] || Deno.env.get('WHATSAPP_VERIFY_TOKEN') || '').trim();
    const appSecret = (secrets['WHATSAPP_APP_SECRET'] || secrets['META_APP_SECRET'] || Deno.env.get('WHATSAPP_APP_SECRET') || Deno.env.get('META_APP_SECRET') || '').trim();
    const phoneNumberId = secrets['WHATSAPP_PHONE_NUMBER_ID'] || Deno.env.get('WHATSAPP_PHONE_NUMBER_ID') || '';
    const accessToken = secrets['WHATSAPP_ACCESS_TOKEN'] || Deno.env.get('WHATSAPP_ACCESS_TOKEN') || '';
    let adminCallPhone = (secrets['WHATSAPP_ADMIN_CALL_PHONE'] || settingsMap['whatsapp_admin_call_phone'] || settingsMap['support_whatsapp'] || '2348145853539').replace(/\D/g, '');
    if (adminCallPhone.startsWith('0') && adminCallPhone.length === 11) {
        adminCallPhone = '234' + adminCallPhone.slice(1);
    } else if (adminCallPhone.length === 10) {
        adminCallPhone = '234' + adminCallPhone;
    }

    const isSystemMaintenance = settingsMap['maintenance_mode'] === 'true';
    const isBotEnabled = settingsMap['whatsapp_bot_enabled'] !== 'false';

    // ==========================================
    // 1. GET: Webhook Verification & Diagnostics
    // ==========================================
    if (req.method === 'GET') {
        const mode = url.searchParams.get('hub.mode');
        const token = url.searchParams.get('hub.verify_token');
        const challenge = url.searchParams.get('hub.challenge');

        console.log(`[WhatsApp Bot] Webhook Verification: mode=${mode}, hasToken=${Boolean(token)}`);

        if (mode === 'subscribe' && Boolean(verifyToken) && token === verifyToken) {
            console.log("[WhatsApp Bot] Webhook Verified Successfully!");
            return new Response(challenge || 'ok', {
                status: 200,
                headers: { 'Content-Type': 'text/plain' }
            });
        }

        // ── Direct Media Streaming Proxy for Images & Documents/PDFs ──
        const mediaIdParam = url.searchParams.get('media_id');
        if (mediaIdParam && accessToken) {
            try {
                // 1. Resolve media URL from Meta Graph API
                const metaRes = await fetch(`https://graph.facebook.com/v21.0/${mediaIdParam}`, {
                    headers: { 'Authorization': `Bearer ${accessToken}` }
                });

                if (!metaRes.ok) {
                    return new Response("Media not found or expired on Meta servers.", { status: 404 });
                }

                const metaData = await metaRes.json();
                const downloadUrl = metaData.url;
                const mimeType = metaData.mime_type || 'application/octet-stream';

                // 2. Download binary content using Access Token
                const fileRes = await fetch(downloadUrl, {
                    headers: { 'Authorization': `Bearer ${accessToken}` }
                });

                const fileBytes = await fileRes.arrayBuffer();

                return new Response(fileBytes, {
                    headers: {
                        ...corsHeaders,
                        'Content-Type': mimeType,
                        'Content-Disposition': mimeType.includes('pdf') ? 'inline; filename="document.pdf"' : 'inline',
                        'Cache-Control': 'public, max-age=86400'
                    },
                    status: 200
                });
            } catch (err: any) {
                return new Response("Error streaming media: " + err.message, { status: 500 });
            }
        }

        // Diagnostic mode
        if (!mode && !token) {
            let metaCheck: any = null;
            let testSendResult: any = null;
            let recentLogs: any = null;

            if (url.searchParams.get('diag') === '1') {
                if (phoneNumberId && accessToken) {
                    try {
                        const metaRes = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}`, {
                            headers: { 'Authorization': `Bearer ${accessToken}` }
                        });
                        metaCheck = {
                            status: metaRes.status,
                            ok: metaRes.ok,
                            body: await metaRes.json().catch(() => null)
                        };
                    } catch (e: any) {
                        metaCheck = { error: e.message };
                    }
                }

                const { data: logs } = await supabaseAdmin
                    .from('whatsapp_bot_logs')
                    .select('id, phone_number, direction, message_type, content, created_at')
                    .order('created_at', { ascending: false })
                    .limit(10);
                recentLogs = logs;

                if (url.searchParams.get('sync_bot_number') === '1') {
                    const updates = [
                        { key: 'whatsapp_bot_number', value: '09065645747' },
                        { key: 'WHATSAPP_BOT_NUMBER', value: '09065645747' },
                        { key: 'support_whatsapp', value: '09065645747' },
                        { key: 'whatsapp_number', value: '09065645747' },
                        { key: 'whatsapp_admin_call_phone', value: '08145853539' },
                        { key: 'WHATSAPP_ADMIN_CALL_PHONE', value: '08145853539' }
                    ];
                    await supabaseAdmin.from('app_settings').upsert(updates, { onConflict: 'key' });
                    await supabaseAdmin.from('system_secrets').upsert([
                        { key: 'WHATSAPP_BOT_NUMBER', value: '09065645747' },
                        { key: 'WHATSAPP_ADMIN_CALL_PHONE', value: '08145853539' }
                    ], { onConflict: 'key' });
                }

                const { data: allWaSettings } = await supabaseAdmin
                    .from('app_settings')
                    .select('key, value')
                    .or('key.ilike.%whatsapp%,key.ilike.%support%');
                // 🛡️ Security: NEVER expose raw access tokens or system_secrets on public GET diag!
                const safeSettings = (allWaSettings || []).map((row: any) => ({
                    key: row.key,
                    value: String(row.key || '').toUpperCase().includes('TOKEN') ? '***REDACTED***' : row.value
                }));
                metaCheck = { ...metaCheck, current_db_settings: safeSettings };

                const testTo = url.searchParams.get('test_to');
                if (testTo && phoneNumberId && accessToken) {
                    try {
                        const sendRes = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
                            method: 'POST',
                            headers: {
                                'Authorization': `Bearer ${accessToken}`,
                                'Content-Type': 'application/json'
                            },
                            body: JSON.stringify({
                                messaging_product: 'whatsapp',
                                recipient_type: 'individual',
                                to: testTo,
                                type: 'text',
                                text: { body: "Test message from Abu Mafhal Sub diagnostic check." }
                            })
                        });
                        testSendResult = {
                            status: sendRes.status,
                            ok: sendRes.ok,
                            body: await sendRes.json().catch(() => null)
                        };
                    } catch (err: any) {
                        testSendResult = { error: err.message };
                    }
                }
            }

            return new Response(JSON.stringify({
                status: "active",
                service: "Abu Mafhal Sub WhatsApp Bot",
                default_language: "en",
                domain: webBaseUrl,
                play_store_url: playStoreLink,
                maintenance_mode: isSystemMaintenance,
                bot_enabled: isBotEnabled,
                has_phone_id: Boolean(phoneNumberId),
                has_access_token: Boolean(accessToken),
                phone_id_preview: phoneNumberId ? `${phoneNumberId.slice(0, 4)}...${phoneNumberId.slice(-4)}` : null,
                token_preview: accessToken ? `${accessToken.slice(0, 7)}...${accessToken.slice(-6)}` : null,
                admin_call_phone: adminCallPhone,
                meta_check: metaCheck,
                recent_logs: recentLogs,
                test_send_result: testSendResult,
                timestamp: new Date().toISOString()
            }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: 200
            });
        }

        return new Response('Verification token mismatch', { status: 403 });
    }

    // ==========================================
    // 2. POST: Handle Incoming WhatsApp Messages
    // ==========================================
    if (req.method === 'POST') {
        try {
            const rawBody = await req.text();
            const body = rawBody ? JSON.parse(rawBody) : {};

            // ── Admin Direct Send / Broadcast Action (STRICTLY ADMIN-AUTHENTICATED) ────────────
            if (body?.action === 'admin_send' || body?.action === 'admin_broadcast') {
                const adminCheck = await verifyAdminCaller(req, supabaseAdmin);
                if (!adminCheck.isAdmin) {
                    console.warn('[WhatsApp Bot Security] Blocked unauthorized admin_send/admin_broadcast attempt');
                    return new Response(JSON.stringify({ success: false, error: 'Forbidden: Admin authorization required' }), {
                        status: 403,
                        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                    });
                }
                const recipients: string[] = Array.isArray(body.recipients) 
                    ? body.recipients 
                    : (body.to ? [String(body.to)] : []);
                const msg = String(body.message || '').trim();

                if (recipients.length === 0 || (!msg && !body.media_url)) {
                    return new Response(JSON.stringify({ error: "Missing recipients, message body, or media URL" }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" },
                        status: 400
                    });
                }

                let successCount = 0;
                let failCount = 0;
                const results: any[] = [];

                // Clean, normalize and deduplicate recipients
                const validRecipients: string[] = [];
                for (const rawTo of recipients) {
                    let clean = String(rawTo).replace(/\D/g, '');
                    if (clean.startsWith('0') && clean.length === 11) clean = '234' + clean.slice(1);
                    else if (clean.length === 10 && /^[789]/.test(clean)) clean = '234' + clean;

                    if (clean.length >= 10 && clean.length <= 15) {
                        validRecipients.push(clean);
                    }
                }

                const uniqueRecipients = Array.from(new Set(validRecipients));
                const templateName = String(body.template_name || '').trim();
                const templateLang = String(body.template_language || 'en_US').trim();
                const forceTemplate = body.force_template === true;

                // Identify which recipients are inside Meta's active 24-hour customer service window
                // Check BOTH whatsapp_bot_sessions AND whatsapp_bot_logs (direction = 'incoming')!
                const active24hSet = new Set<string>();
                try {
                    const sinceIso = new Date(Date.now() - 23.5 * 60 * 60 * 1000).toISOString();
                    const [{ data: recentSessions }, { data: recentIncomingLogs }] = await Promise.all([
                        supabaseAdmin
                            .from('whatsapp_bot_sessions')
                            .select('phone_number')
                            .gte('last_interaction', sinceIso),
                        supabaseAdmin
                            .from('whatsapp_bot_logs')
                            .select('phone_number')
                            .eq('direction', 'incoming')
                            .gte('created_at', sinceIso)
                            .limit(500),
                    ]);
                    const addPhoneToSet = (rawPhone: any) => {
                        let c = String(rawPhone || '').replace(/\D/g, '');
                        if (c.startsWith('2340') && c.length === 14) c = '234' + c.slice(4);
                        else if (c.startsWith('0') && c.length === 11) c = '234' + c.slice(1);
                        else if (c.length === 10 && /^[789]/.test(c)) c = '234' + c;
                        if (c) active24hSet.add(c);
                    };
                    recentSessions?.forEach((s: any) => addPhoneToSet(s.phone_number));
                    recentIncomingLogs?.forEach((l: any) => addPhoneToSet(l.phone_number));
                } catch (_) {}

                const mediaUrl = body.media_url ? String(body.media_url).trim() : '';
                const mediaType = body.media_type || (
                    mediaUrl.match(/\.(mp4|3gp|mov|avi|mkv|webm)/i) ? 'video' :
                    mediaUrl.match(/\.(pdf|doc|docx)/i) ? 'document' :
                    mediaUrl.match(/\.(jpg|jpeg|png|webp|gif)/i) ? 'image' : 'text'
                );

                // Safe WhatsApp caption truncation: Meta limits media captions to 1024 characters
                const mediaCaption = msg ? (msg.length > 1024 ? msg.slice(0, 1020) + '...' : msg) : undefined;
                const overflowText = (msg && msg.length > 1024) ? msg : null;

                // Pre-upload optimization: If broadcasting media to multiple recipients,
                // upload once to Meta Media API to obtain an instant, reusable media ID
                let metaMediaId: string | null = null;
                if (mediaUrl && (mediaType === 'video' || mediaType === 'image') && phoneNumberId && accessToken) {
                    try {
                        const mediaFetch = await fetch(mediaUrl);
                        if (mediaFetch.ok) {
                            const mediaBlob = await mediaFetch.blob();
                            const formData = new FormData();
                            formData.append('messaging_product', 'whatsapp');
                            formData.append('type', mediaType === 'video' ? 'video/mp4' : (mediaUrl.match(/\.png/i) ? 'image/png' : 'image/jpeg'));
                            formData.append('file', mediaBlob, mediaType === 'video' ? 'broadcast_video.mp4' : 'broadcast_image.jpg');

                            const metaUploadRes = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/media`, {
                                method: 'POST',
                                headers: {
                                    'Authorization': `Bearer ${accessToken}`
                                },
                                body: formData
                            });

                            if (metaUploadRes.ok) {
                                const uploadData = await metaUploadRes.json().catch(() => ({}));
                                if (uploadData?.id) {
                                    metaMediaId = String(uploadData.id);
                                    console.log(`[WhatsApp Broadcast] Successfully pre-cached ${mediaType} on Meta Media API! Media ID: ${metaMediaId}`);
                                }
                            } else {
                                const errTxt = await metaUploadRes.text().catch(() => '');
                                console.warn(`[WhatsApp Broadcast] Meta /media upload notice (will fallback to direct link):`, errTxt);
                            }
                        }
                    } catch (cacheErr: any) {
                        console.warn(`[WhatsApp Broadcast] Could not pre-cache media on Meta (falling back to direct link):`, cacheErr?.message);
                    }
                }

                // Concurrency control: batch in chunks of 5 concurrent requests
                const BATCH_SIZE = 5;
                for (let i = 0; i < uniqueRecipients.length; i += BATCH_SIZE) {
                    const chunk = uniqueRecipients.slice(i, i + BATCH_SIZE);
                    await Promise.all(chunk.map(async (clean) => {
                        let sent = false;
                        let mediaSent = false;
                        let textSent = false;
                        let errorReason = '';

                        const in24hWindow = active24hSet.has(clean);
                        let deliveredViaTemplate = false;

                        if (templateName && (forceTemplate || !in24hWindow)) {
                            // Outside 24h window (or forced template): use approved Meta WhatsApp Template
                            const bodyParams = Array.isArray(body.template_params) ? body.template_params : [];
                            const tplRes = await sendWhatsAppTemplate(clean, templateName, templateLang, bodyParams, phoneNumberId, accessToken);
                            sent = tplRes.ok;
                            deliveredViaTemplate = tplRes.ok;
                            if (!tplRes.ok) {
                                errorReason = tplRes.error || `Failed to send template "${templateName}"`;
                            }
                        } else if (mediaUrl && (mediaType === 'image' || mediaType === 'video' || mediaType === 'document')) {
                            try {
                                const payload: any = {
                                    messaging_product: 'whatsapp',
                                    recipient_type: 'individual',
                                    to: clean,
                                    type: mediaType
                                };

                                if (mediaType === 'image') {
                                    payload.image = metaMediaId ? { id: metaMediaId, caption: mediaCaption } : { link: mediaUrl, caption: mediaCaption };
                                } else if (mediaType === 'video') {
                                    payload.video = metaMediaId ? { id: metaMediaId, caption: mediaCaption } : { link: mediaUrl, caption: mediaCaption };
                                } else {
                                    payload.document = { link: mediaUrl, filename: body.filename || 'Document.pdf', caption: mediaCaption };
                                }

                                const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
                                    method: 'POST',
                                    headers: {
                                        'Authorization': `Bearer ${accessToken}`,
                                        'Content-Type': 'application/json'
                                    },
                                    body: JSON.stringify(payload)
                                });

                                mediaSent = res.ok;
                                sent = res.ok;

                                if (!res.ok) {
                                    const errJson = await res.json().catch(() => ({}));
                                    errorReason = errJson?.error?.message || `Meta Cloud API status ${res.status}`;
                                    console.error(`[WhatsApp Broadcast] Media send error to ${clean}:`, res.status, JSON.stringify(errJson));

                                    // Fallback to sending text if media attachment was rejected by Meta
                                    if (msg) {
                                        const txtRes = await sendWhatsAppMessageDetailed(clean, msg, phoneNumberId, accessToken);
                                        textSent = txtRes.ok;
                                        sent = txtRes.ok;
                                        if (!txtRes.ok && txtRes.error) errorReason = txtRes.error;
                                    }
                                } else {
                                    // If message exceeded 1024 characters, send full text as follow-up
                                    if (overflowText) {
                                        await sendWhatsAppMessage(clean, overflowText, phoneNumberId, accessToken).catch(() => {});
                                    }
                                }
                            } catch (metaEx: any) {
                                errorReason = metaEx?.message || 'Network exception';
                                console.error(`[WhatsApp Broadcast] Exception sending media to ${clean}:`, metaEx);
                                if (msg) {
                                    const txtRes = await sendWhatsAppMessageDetailed(clean, msg, phoneNumberId, accessToken);
                                    textSent = txtRes.ok;
                                    sent = txtRes.ok;
                                    if (!txtRes.ok && txtRes.error) errorReason = txtRes.error;
                                }
                            }
                        } else {
                            const txtRes = await sendWhatsAppMessageDetailed(clean, msg, phoneNumberId, accessToken);
                            sent = txtRes.ok;
                            textSent = txtRes.ok;
                            if (!txtRes.ok) {
                                errorReason = txtRes.error || 'Failed to deliver text message via Meta API';
                            }
                        }

                        if (sent) {
                            successCount++;
                            const deliveryStatus = deliveredViaTemplate ? 'template_sent' : (mediaSent ? 'sent' : 'text_sent');
                            results.push({
                                to: clean,
                                status: deliveryStatus,
                                in_24h_window: in24hWindow,
                                media_delivered: mediaSent,
                                ...(mediaSent ? { media: mediaType } : {}),
                                ...(mediaUrl && textSent && !mediaSent ? { warning: `Media failed (${errorReason}), text message delivered instead` } : {}),
                                ...(!in24hWindow && !deliveredViaTemplate ? { note: 'Outside 24h window — Meta may hold free-form text unless a Template Name is used' } : {})
                            });

                            try {
                                await supabaseAdmin.from('whatsapp_bot_logs').insert({
                                    phone_number: clean,
                                    direction: 'outgoing',
                                    message_type: deliveredViaTemplate ? 'template' : (mediaSent ? mediaType : 'text'),
                                    content: deliveredViaTemplate
                                        ? `📋 [Template: ${templateName}] ${msg || ''}`.trim()
                                        : (msg || (mediaType === 'video' ? '🎥 [Video Sent]' : mediaType === 'image' ? '📷 [Image Sent]' : '📄 [Document Sent]')),
                                    raw_payload: {
                                        media_url: mediaUrl || undefined,
                                        media_type: mediaUrl ? mediaType : undefined,
                                        media_id: metaMediaId || undefined,
                                        template_name: deliveredViaTemplate ? templateName : undefined,
                                        filename: body.filename,
                                        caption: mediaCaption,
                                        delivered_as: deliveryStatus,
                                        in_24h_window: in24hWindow
                                    }
                                });
                            } catch (_) {}
                        } else {
                            failCount++;
                            results.push({ to: clean, status: 'failed', in_24h_window: in24hWindow, error: errorReason || 'Failed to deliver via Meta API' });
                        }
                    }));
                }

                return new Response(JSON.stringify({
                    status: "completed",
                    total: recipients.length,
                    success_count: successCount,
                    fail_count: failCount,
                    results
                }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200
                });
            }

            // 🛡️ Verify Meta X-Hub-Signature-256 HMAC-SHA256 signature on all incoming webhook events
            const metaSigHeader = req.headers.get('x-hub-signature-256');
            if (appSecret) {
                const sigValid = await verifyMetaWebhookSignature(rawBody, metaSigHeader, appSecret);
                if (!sigValid) {
                    console.warn('[WhatsApp Bot Security] Rejected forged/unsigned POST (invalid X-Hub-Signature-256)');
                    return new Response(JSON.stringify({ error: 'Invalid webhook signature' }), {
                        status: 401,
                        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                    });
                }
            } else {
                console.warn('[WhatsApp Bot Security] WHATSAPP_APP_SECRET is not set — add it in Admin API Vault to enforce strict HMAC-SHA256 signature verification.');
            }

            // Log failed delivery status callbacks from Meta (e.g. 131047 24-hour window expired)
            const entry = body?.entry?.[0];
            const change = entry?.changes?.[0]?.value;
            const message = change?.messages?.[0];

            if (!message) {
                const statuses = change?.statuses;
                if (Array.isArray(statuses) && statuses.length > 0) {
                    for (const st of statuses) {
                        if (st?.status === 'failed') {
                            const errObj = st?.errors?.[0] || {};
                            const errSummary = `⚠️ Meta Delivery Failed (${errObj.code || 'ERR'}): ${errObj.title || errObj.message || 'Rejected by WhatsApp'}`;
                            console.warn(`[WhatsApp Delivery Failed] to=${st.recipient_id} -> ${errSummary}`);
                            try {
                                await supabaseAdmin.from('whatsapp_bot_logs').insert({
                                    phone_number: String(st.recipient_id || ''),
                                    direction: 'outgoing',
                                    message_type: 'delivery_error',
                                    content: errSummary,
                                    raw_payload: st
                                });
                            } catch (_) {}
                        }
                    }
                }
                return new Response(JSON.stringify({ status: "ignored_non_message" }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200
                });
            }

            const senderPhone = (message.from || '').toString().trim(); // E.164, e.g. 2348012345678
            const contactName = change?.contacts?.[0]?.profile?.name || 'Customer';

            // Extract media details if message is image, document, audio, video
            let mediaId = '';
            let mediaMime = '';
            let mediaFilename = '';
            let mediaCaption = '';
            let mediaUrl = '';

            if (message.type === 'image' && message.image) {
                mediaId = message.image.id || '';
                mediaMime = message.image.mime_type || 'image/jpeg';
                mediaCaption = message.image.caption || '';
                if (mediaId) mediaUrl = `${supabaseUrl}/functions/v1/whatsapp-bot?media_id=${mediaId}`;
            } else if (message.type === 'document' && message.document) {
                mediaId = message.document.id || '';
                mediaFilename = message.document.filename || 'document.pdf';
                mediaMime = message.document.mime_type || 'application/pdf';
                mediaCaption = message.document.caption || '';
                if (mediaId) mediaUrl = `${supabaseUrl}/functions/v1/whatsapp-bot?media_id=${mediaId}`;
            } else if ((message.type === 'audio' || message.type === 'voice') && (message.audio || message.voice)) {
                mediaId = message.audio?.id || message.voice?.id || '';
                mediaMime = message.audio?.mime_type || message.voice?.mime_type || 'audio/ogg';
                if (mediaId) mediaUrl = `${supabaseUrl}/functions/v1/whatsapp-bot?media_id=${mediaId}`;
            } else if (message.type === 'video' && message.video) {
                mediaId = message.video.id || '';
                mediaMime = message.video.mime_type || 'video/mp4';
                mediaCaption = message.video.caption || '';
                if (mediaId) mediaUrl = `${supabaseUrl}/functions/v1/whatsapp-bot?media_id=${mediaId}`;
            }

            let rawText = (message.text?.body || message.interactive?.button_reply?.id || message.interactive?.list_reply?.id || '').toString().trim();
            if (!rawText && mediaCaption) rawText = mediaCaption;
            if (!rawText && message.type === 'image') rawText = '📷 [Photo / Image]';
            if (!rawText && message.type === 'document') rawText = `📄 [Document: ${mediaFilename}]`;
            if (!rawText && (message.type === 'audio' || message.type === 'voice')) rawText = '🎤 [Voice Note]';

            const text = rawText.trim();
            const lowerText = text.toLowerCase();
            const messageId = String(message?.id || '').trim();

            console.log(`[WhatsApp Bot] Incoming from ${senderPhone} (${contactName}): "${text}" (Type: ${message.type}, ID: ${messageId})`);

            // 🛡️ Webhook Deduplication: Ignore identical retried deliveries from Meta in <0.01ms
            if (messageId) {
                if (SEEN_MESSAGE_IDS.has(messageId)) {
                    console.log(`[WhatsApp Bot] In-memory duplicate webhook ignored: ${messageId}`);
                    return new Response(JSON.stringify({ status: "ignored_duplicate" }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" },
                        status: 200
                    });
                }
                SEEN_MESSAGE_IDS.add(messageId);
                if (SEEN_MESSAGE_IDS.size > MAX_SEEN_MESSAGE_IDS) {
                    const first = SEEN_MESSAGE_IDS.values().next().value;
                    if (first) SEEN_MESSAGE_IDS.delete(first);
                }
            }

            // Fire-and-forget background log with rich media payload
            safeLogInsert(supabaseAdmin, {
                phone_number: senderPhone,
                direction: 'incoming',
                message_type: message.type || 'text',
                content: text,
                raw_payload: {
                    message_id: messageId,
                    media_id: mediaId,
                    media_url: mediaUrl,
                    mime_type: mediaMime,
                    filename: mediaFilename,
                    caption: mediaCaption,
                    body
                }
            });

            // Fetch or create session
            let { data: session } = await supabaseAdmin
                .from('whatsapp_bot_sessions')
                .select('*')
                .eq('phone_number', senderPhone)
                .maybeSingle();

            if (!session) {
                const { data: newSession } = await supabaseAdmin
                    .from('whatsapp_bot_sessions')
                    .insert({
                        phone_number: senderPhone,
                        step: 'IDLE',
                        session_data: { lang: 'en' }
                    })
                    .select()
                    .single();
                session = newSession;
            }

            let userId = session?.user_id;
            let currentStep = session?.step || 'IDLE';
            let sessionData = session?.session_data || {};

            // 1. Language Resolution (Default is strictly English)
            let userLang: 'en' | 'ha' = (sessionData.lang === 'ha' ? 'ha' : 'en');

            // Direct language commands anytime
            if (lowerText === 'english' || lowerText === 'turanci') {
                userLang = 'en';
                sessionData = { ...sessionData, lang: 'en' };
                await supabaseAdmin
                    .from('whatsapp_bot_sessions')
                    .update({ session_data: sessionData })
                    .eq('phone_number', senderPhone);
            } else if (lowerText === 'hausa') {
                userLang = 'ha';
                sessionData = { ...sessionData, lang: 'ha' };
                await supabaseAdmin
                    .from('whatsapp_bot_sessions')
                    .update({ session_data: sessionData })
                    .eq('phone_number', senderPhone);
            }

            // Ultra-fast sub-second reply: send message and update session concurrently
            const reply = async (msg: string, nextStep: string = 'IDLE', nextData: any = sessionData): Promise<Response> => {
                await Promise.all([
                    sendWhatsAppMessage(senderPhone, msg, phoneNumberId, accessToken),
                    supabaseAdmin
                        .from('whatsapp_bot_sessions')
                        .update({
                            step: nextStep,
                            session_data: nextData,
                            last_interaction: new Date().toISOString()
                        })
                        .eq('phone_number', senderPhone)
                ]).catch((err) => {
                    console.error("[WhatsApp Bot] Parallel reply error:", err);
                });

                // Fire-and-forget non-blocking log
                safeLogInsert(supabaseAdmin, {
                    phone_number: senderPhone,
                    direction: 'outgoing',
                    message_type: 'text',
                    content: msg
                });

                return new Response(JSON.stringify({ status: "success", step: nextStep }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200
                });
            };

            // -------------------------------------------------------------
            // 2. GLOBAL MAINTENANCE / BOT DISABLED CHECK
            // -------------------------------------------------------------
            if (isSystemMaintenance) {
                const maintMsg = userLang === 'ha'
                    ? `🚧 *Sanarwar Kulawa da Tsari (Maintenance)* 🚧\n\nBarka! A halin yanzu ana kan aikin inganta tsarin *Abu Mafhal Sub* don yi muku hidima mafi inganci.\n\nDukkan sabis an dakatar da su na ɗan lokaci kaɗan. Za mu dawo nan ba da jimawa ba. Mun gode da haƙuri da fahimta!\n\n📞 *Tuntuɓi Admin Don Gaggawa:*\n📱 Kira: +${adminCallPhone}\n💬 WhatsApp: https://wa.me/${adminCallPhone}\n🌐 Shafin Gizo: ${webBaseUrl}`
                    : `🚧 *Scheduled System Maintenance* 🚧\n\nDear customer, *Abu Mafhal Sub* is currently undergoing scheduled maintenance & system upgrade to serve you better.\n\nTransactions are temporarily paused and will resume shortly. We apologize for any inconvenience!\n\n📞 *Urgent Inquiries:*\n📱 Direct Call: +${adminCallPhone}\n💬 WhatsApp: https://wa.me/${adminCallPhone}\n🌐 Web Portal: ${webBaseUrl}`;
                return reply(maintMsg, 'IDLE', sessionData);
            }

            if (!isBotEnabled) {
                const offMsg = userLang === 'ha'
                    ? `⚠️ A halin yanzu an dakatar da WhatsApp Bot na ɗan lokaci don yin gyare-gyare.\n\nDa fatan a sauke manhajar mu a Play Store ko kiran Admin:\n📱 Play Store: ${playStoreLink}\n📞 Kira: +${adminCallPhone}`
                    : `⚠️ The WhatsApp bot is currently offline for scheduled updates.\n\nPlease use our official mobile app or contact Admin directly:\n📱 Play Store: ${playStoreLink}\n📞 Call: +${adminCallPhone}`;
                return reply(offMsg, 'IDLE', sessionData);
            }

            // 3. Try resolving user profile if not already linked
            if (!userId) {
                const foundProf = await findUserProfileByPhone(supabaseAdmin, senderPhone);
                if (foundProf?.id) {
                    userId = foundProf.id;
                    await supabaseAdmin
                        .from('whatsapp_bot_sessions')
                        .update({ user_id: userId })
                        .eq('phone_number', senderPhone);
                    console.log(`[WhatsApp Bot] Resolved profile via phone lookup: ${userId} (${foundProf.full_name}) for ${senderPhone}`);
                }
            }

            // 4. Load Hidden Features & Feature Flags from DB
            const { data: hiddenRow } = await supabaseAdmin
                .from('app_settings')
                .select('value')
                .eq('key', 'hidden_features')
                .maybeSingle();

            let hiddenList: string[] = [];
            if (hiddenRow?.value) {
                try {
                    const parsed = typeof hiddenRow.value === 'string' ? JSON.parse(hiddenRow.value) : hiddenRow.value;
                    if (Array.isArray(parsed)) hiddenList = parsed.map(x => String(x).toLowerCase().trim());
                } catch (_) {}
            }

            const { data: flags } = await supabaseAdmin
                .from('feature_flags')
                .select('feature_key, is_enabled');

            if (flags) {
                flags.forEach(f => {
                    const rawKey = String(f.feature_key || '').toLowerCase().trim();
                    const cleanKey = rawKey.replace(/^feature_/, '');
                    if (f.is_enabled === false) {
                        if (!hiddenList.includes(rawKey)) hiddenList.push(rawKey);
                        if (!hiddenList.includes(cleanKey)) hiddenList.push(cleanKey);
                    }
                });
            }

            // Strict Function to check if a feature is enabled
            const isEnabled = (key: string): boolean => {
                const k = key.toLowerCase().trim();
                const fk = 'feature_' + k;
                if (hiddenList.includes(k) || hiddenList.includes(fk)) return false;
                // If parent bills category is hidden, hide electricity and cable
                if ((k === 'cable' || k === 'electricity') && (hiddenList.includes('bills') || hiddenList.includes('feature_bills'))) return false;
                // If sim or telecom_hub is hidden
                if (k === 'sim' && (hiddenList.includes('sim') || hiddenList.includes('telecom_hub') || hiddenList.includes('feature_sim') || hiddenList.includes('feature_telecom_sim'))) return false;
                return true;
            };

            // Quick reset / Main Menu command
            if (lowerText === '0' || lowerText === 'menu' || lowerText === 'start' || lowerText === 'reset' || lowerText === 'hi' || lowerText === 'hello' || lowerText === 'sannu' || lowerText === 'barka') {
                currentStep = 'IDLE';
                sessionData = { lang: userLang };
            }

            // Language switcher selection
            if (lowerText === 'lang' || lowerText === 'language' || lowerText === 'yare') {
                const langPrompt = `🌐 *Select Language / Zaɓi Yare:*\n\n1️⃣ English (Default)\n2️⃣ Hausa\n\n_(Reply with 1 or 2, or type '0' for menu)_`;
                return reply(langPrompt, 'SELECT_LANGUAGE', { ...sessionData });
            }

            if (currentStep === 'SELECT_LANGUAGE') {
                if (text === '1' || lowerText === 'english') {
                    userLang = 'en';
                    sessionData = { lang: 'en' };
                    return reply(`✅ Language set to *English*.\n\nType *0* or *menu* to explore services.`, 'IDLE', sessionData);
                } else if (text === '2' || lowerText === 'hausa') {
                    userLang = 'ha';
                    sessionData = { lang: 'ha' };
                    return reply(`✅ An sauya yare zuwa *Hausa*.\n\nTura *0* ko *menu* don ganin dukkan hidimomi.`, 'IDLE', sessionData);
                } else {
                    return reply(`❌ Invalid choice. Reply with 1 for English or 2 for Hausa (or '0' for menu):`, 'SELECT_LANGUAGE', sessionData);
                }
            }

            // Direct Call / Support Escalation keyword trigger
            if (lowerText === 'call' || lowerText === 'kira' || lowerText === 'admin' || lowerText === 'agent' || lowerText === 'help' || lowerText === 'magana') {
                if (userId) {
                    try {
                        const { data: ticket } = await supabaseAdmin
                            .from('tickets')
                            .insert({
                                user_id: userId,
                                subject: `WhatsApp Bot Escalation: ${senderPhone}`,
                                status: 'open',
                                priority: 'high'
                            })
                            .select()
                            .single();

                        if (ticket) {
                            await supabaseAdmin.from('ticket_messages').insert({
                                ticket_id: ticket.id,
                                sender_id: userId,
                                message: `Customer requested Admin support via WhatsApp Bot from phone ${senderPhone}.`
                            });
                        }
                    } catch (_) {}
                }

                const escalationMsg = userLang === 'ha'
                    ? `📞 *Abu Mafhal Sub Taimako & Kira:*\n\nMun sanar da Admin a take! Zaka iya kiran Admin kai tsaye ko yin magana da shi:\n\n📱 *Kira Kai Tsaye (Direct Phone Call):*\n+${adminCallPhone}\n\n💬 *WhatsApp Chat:* https://wa.me/${adminCallPhone}?text=Assalamu%20Alaikum%20Admin,%20ina%20neman%20taimako%20(Lambar%20Waya:%20${senderPhone})\n\n📱 *Manhajar Android:* ${playStoreLink}\n🌐 *Shafin Gizo:* ${webBaseUrl}\n\n(Tura '0' don babban menu)`
                    : `📞 *Abu Mafhal Sub Support & Direct Call:*\n\nAdmin has been notified! You can reach Admin directly:\n\n📱 *Direct Phone Call:*\n+${adminCallPhone}\n\n💬 *WhatsApp Chat:* https://wa.me/${adminCallPhone}?text=Hello%20Admin,%20I%20need%20support%20(Phone:%20${senderPhone})\n\n📱 *Mobile App (Play Store):* ${playStoreLink}\n🌐 *Web Portal:* ${webBaseUrl}\n\n(Type '0' for main menu)`;
                return reply(escalationMsg, 'IDLE');
            }

            // Master Feature Catalog
            interface CatalogItem {
                key: string;
                icon: string;
                titleEn: string;
                titleHa: string;
            }

            const masterCatalog: CatalogItem[] = [
                { key: 'data',          icon: '📶', titleEn: 'Buy Data (MTN, Airtel, Glo, 9mobile, Smile)', titleHa: 'Siyan Data (MTN, Airtel, Glo, 9mobile, Smile)' },
                { key: 'airtime',       icon: '📲', titleEn: 'Buy Airtime (VTU Recharge)',                  titleHa: 'Siyan Airtime (Katin Kira)' },
                { key: 'wallet',        icon: '🏦', titleEn: 'Fund Wallet / Virtual Account (DVA)',         titleHa: 'Zuba Kuɗi a Asusu (DVA)' },
                { key: 'cable',         icon: '📺', titleEn: 'Cable TV (DSTV, GOtv, Startimes)',            titleHa: 'Katin Cable TV (DSTV, GOTV, Startimes)' },
                { key: 'electricity',   icon: '⚡', titleEn: 'Electricity Bill (PHCN Token)',               titleHa: 'Wutar Lantarki (PHCN Electricity)' },
                { key: 'education',     icon: '🎓', titleEn: 'Exam Result PINs (WAEC, NECO, NABTEB)',       titleHa: 'Exam Scratch Cards (WAEC, NECO, NABTEB)' },
                { key: 'airtime_cash',  icon: '💵', titleEn: 'Airtime to Cash (Convert Airtime)',           titleHa: 'Canza Airtime zuwa Kuɗi' },
                { key: 'recharge_pin',  icon: '🖨️', titleEn: 'Recharge Card PIN / Printing',                titleHa: 'Buga Katin Recharge (Recharge PIN)' },
                { key: 'bulk_sms',      icon: '💬', titleEn: 'Bulk SMS (Custom Sender ID)',                 titleHa: 'Bulk SMS (Tura Saƙonni)' },
                { key: 'nin',           icon: '🪪', titleEn: 'NIN Verification & Slip Printing',            titleHa: 'Binciken NIN & Buga Slip' },
                { key: 'bvn',           icon: '🔍', titleEn: 'BVN Verification Services',                   titleHa: 'Binciken BVN' },
                { key: 'cac',           icon: '🏢', titleEn: 'CAC Business Registration',                   titleHa: 'Rijistar Kamfani (CAC)' },
                { key: 'tin',           icon: '📜', titleEn: 'TIN & Tax ID Certificate (JTB / JRB)',        titleHa: 'Lambar TIN & Certificate (JTB)' },
                { key: 'sim',           icon: '💳', titleEn: 'Buy SIM Cards (Kirani 4G SIM)',               titleHa: 'Siyan SIM Card' },
                { key: 'cards',         icon: '💳', titleEn: 'Virtual Dollar & Naira Cards',                titleHa: 'Katin Virtual Card (Dollar & Naira)' },
                { key: 'crypto',        icon: '🪙', titleEn: 'Crypto Exchange (USDT, BTC, Web3)',           titleHa: 'Harkokin Crypto (USDT, BTC)' },
                { key: 'history',       icon: '📜', titleEn: 'Recent Transactions (History)',               titleHa: 'Tarihin Kwanan Nan (History)' },
                { key: 'community',     icon: '👥', titleEn: 'Join WhatsApp Group & Channel',              titleHa: 'Shiga Group & Channel na WhatsApp' },
                { key: 'support',       icon: '📞', titleEn: 'Customer Support / Call Admin',               titleHa: 'Tuntubi Admin / Kira da Magana' },
                { key: 'language',      icon: '🌐', titleEn: 'Change Language (English / Hausa)',           titleHa: 'Sauya Yare (English / Hausa)' },
            ];

            // Strict Dynamic Feature Visibility: Filter out any feature hidden in Admin!
            const availableItems = masterCatalog.filter(item => {
                if (item.key === 'wallet' || item.key === 'history' || item.key === 'support' || item.key === 'language') return true;
                return isEnabled(item.key);
            });

            // -------------------------------------------------------------
            // A. UNLINKED USER: Prompt for Account Linking + Play Store Link
            // -------------------------------------------------------------
            if (!userId) {
                if (currentStep === 'AWAITING_LINK_EMAIL') {
                    const cleanEmail = lowerText.trim();
                    const { data: userProfile } = await supabaseAdmin
                        .from('profiles')
                        .select('id, full_name, email, phone, transaction_pin')
                        .ilike('email', cleanEmail)
                        .maybeSingle();

                    if (!userProfile) {
                        const notFoundMsg = userLang === 'ha'
                            ? `❌ *Ba a sami asusun Abu Mafhal Sub mai Email din "${text}" ba.*\n\nDa fatan ka duba ka sake turawa, ko ka sauke manhajar mu a Play Store don yin sabuwar rajista:\n\n📱 *Google Play Store:*\n${playStoreLink}\n\n🌐 *Shafin Yanar Gizo:* ${webBaseUrl}\n\n(Tura '0' don sokewa)`
                            : `❌ *No Abu Mafhal Sub account found with Email "${text}".*\n\nPlease check the email and try again, or download our mobile app from Google Play Store to create a free account:\n\n📱 *Download on Google Play Store:*\n${playStoreLink}\n\n🌐 *Web Portal:* ${webBaseUrl}\n\n(Reply '0' to cancel)`;
                        return reply(notFoundMsg, 'AWAITING_LINK_EMAIL', sessionData);
                    }

                    const pinPrompt = userLang === 'ha'
                        ? `🔐 An gano asusunka (*${userProfile.full_name || 'User'}*)!\n\nDon tabbatar da cewa asusun naka ne, sanya lambobin *Transaction PIN* ɗinka guda 4:\n\n(Ko tura '0' don sokewa)`
                        : `🔐 Account found (*${userProfile.full_name || 'User'}*)!\n\nPlease enter your 4-digit *Transaction PIN* to verify account ownership:\n\n(Or reply '0' to cancel)`;
                    return reply(pinPrompt, 'AWAITING_LINK_PIN', { ...sessionData, pending_user_id: userProfile.id, pending_email: cleanEmail });
                }

                if (currentStep === 'AWAITING_LINK_PIN') {
                    const { pending_user_id } = sessionData;
                    const pinRes = await verifyUserPin(supabaseAdmin, pending_user_id, text);

                    if (!pinRes.success) {
                        const err = getPinErrorResponse(userLang, pinRes.reason, playStoreLink);
                        if (err.isNotSet) {
                            return reply(err.msg, 'IDLE', { lang: userLang });
                        }
                        return reply(err.msg, 'AWAITING_LINK_PIN', sessionData);
                    }

                    const { data: userProfile } = await supabaseAdmin
                        .from('profiles')
                        .select('id, full_name, transaction_pin, balance, phone')
                        .eq('id', pending_user_id)
                        .maybeSingle();

                    if (!userProfile) {
                        return reply("❌ User profile not found.", 'IDLE', { lang: userLang });
                    }

                    // Successfully Linked!
                    await supabaseAdmin
                        .from('whatsapp_bot_sessions')
                        .update({ user_id: userProfile.id })
                        .eq('phone_number', senderPhone);

                    // Update profile phone if not set
                    if (!userProfile.phone || userProfile.phone.trim() === '') {
                        const localPhone = formatToLocalPhone(senderPhone);
                        await supabaseAdmin.from('profiles').update({ phone: localPhone }).eq('id', userProfile.id);
                    }

                    const welcomeMsg = userLang === 'ha'
                        ? `✅ Asusu ya haɗu cikin nasara! 🎉\n\n👤 *${userProfile.full_name || 'Customer'}*\n💰 Balance: ₦${Number(userProfile.balance || 0).toLocaleString()}\n\nBarka da zuwa *Abu Mafhal Sub*!\n\nTura *0* ko *menu* don ganin dukkan hidimomi.`
                        : `✅ Account linked successfully! 🎉\n\n👤 *${userProfile.full_name || 'Customer'}*\n💰 Balance: ₦${Number(userProfile.balance || 0).toLocaleString()}\n\nWelcome to *Abu Mafhal Sub*!\n\nType *0* or *menu* to explore all services.`;
                    return reply(welcomeMsg, 'IDLE', { lang: userLang });
                }

                // Default Guest / Unlinked Prompt with Google Play Store Link + Official Domain
                const guestMsg = userLang === 'ha'
                    ? `🌟 *Barka da zuwa Abu Mafhal Sub WhatsApp Bot!* 🌟\n\nLambar wayarka (*${senderPhone}*) ba ta haɗu da asusun Abu Mafhal Sub ba tukuna.\n\n👉 *Kana da asusu?*\nTura mana *Email* ɗinka da kayi rajista da shi don haɗa asusunka cikin daƙiƙa kaɗan.\n\n📲 *Baka da asusu tukuna?*\nSauke manhajar *Abu Mafhal Sub* a Google Play Store don yin rajista a take:\n🔗 ${playStoreLink}\n\n🌐 *Shafin Yanar Gizo:* ${webBaseUrl}\n\n━━━━━━━━━━━━━━━━━━━━\n💡 _Tura 'lang' ko 'english' don komawa Turanci._`
                    : `🌟 *Welcome to Abu Mafhal Sub WhatsApp Bot!* 🌟\n\nYour phone number (*${senderPhone}*) is not yet linked to an Abu Mafhal Sub account.\n\n👉 *Already registered?*\nReply with your registered *Email address* to link your account in seconds!\n\n📲 *Don't have an account yet?*\nDownload our official mobile app on Google Play Store to create a free account:\n🔗 ${playStoreLink}\n\n🌐 *Web Portal:* ${webBaseUrl}\n\n━━━━━━━━━━━━━━━━━━━━\n💡 _Type 'hausa' or 'yare' to switch to Hausa language._`;
                return reply(guestMsg, 'AWAITING_LINK_EMAIL', { lang: userLang });
            }

            // Fetch Linked User Profile
            let { data: profile } = await supabaseAdmin
                .from('profiles')
                .select('id, full_name, email, balance, transaction_pin, phone')
                .eq('id', userId)
                .maybeSingle();

            // Self-healing: if session userId is stale or deleted, attempt resolving via senderPhone
            if (!profile) {
                const recovered = await findUserProfileByPhone(supabaseAdmin, senderPhone);
                if (recovered?.id) {
                    profile = recovered;
                    userId = profile.id;
                    await supabaseAdmin
                        .from('whatsapp_bot_sessions')
                        .update({ user_id: userId })
                        .eq('phone_number', senderPhone);
                    console.log(`[WhatsApp Bot] Recovered profile via phone lookup: ${userId} (${profile.full_name}) for ${senderPhone}`);
                }
            }

            if (!profile) {
                await supabaseAdmin.from('whatsapp_bot_sessions').update({ user_id: null }).eq('phone_number', senderPhone);
                const relinkPrompt = userLang === 'ha'
                    ? `⚠️ Ba a sami bayanan asusunka ba. Da fatan ka sake tura Email ɗinka don haɗawa, ko ka sauke manhajarmu:\n📱 *Google Play Store:* ${playStoreLink}\n🌐 *Shafin Gizo:* ${webBaseUrl}`
                    : `⚠️ Unable to locate your account profile. Please reply with your registered Email address, or download our app:\n📱 *Google Play Store:* ${playStoreLink}\n🌐 *Web Portal:* ${webBaseUrl}`;
                return reply(relinkPrompt, 'AWAITING_LINK_EMAIL', { lang: userLang });
            }

            const currentBalance = Number(profile.balance || 0);
            const userFirstName = (profile.full_name || 'Customer').split(' ')[0];

            // -------------------------------------------------------------
            // B. MAIN MENU (Step IDLE)
            // -------------------------------------------------------------
            if (currentStep === 'IDLE') {
                const choiceNum = parseInt(text, 10);
                if (!isNaN(choiceNum) && choiceNum >= 1 && choiceNum <= availableItems.length) {
                    const chosen = availableItems[choiceNum - 1];

                    // Check if feature is closed/disabled
                    if (!isEnabled(chosen.key)) {
                        const closedMsg = userLang === 'ha'
                            ? `⚠️ Wannan sabis ɗin yana fuskantar kulawa ta musamman (Maintenance) a halin yanzu. Da fatan a gwada wani sabis ɗin ko tura '0' don komawa babban menu.`
                            : `⚠️ This service is currently under maintenance. Please try another option or type '0' for main menu.`;
                        return reply(closedMsg, 'IDLE', { lang: userLang });
                    }

                    if (chosen.key === 'data') {
                        const netMenu = userLang === 'ha'
                            ? `📶 *Siyan Data (Buy Data Bundle)*\n\nZaɓi Network:\n1️⃣ MTN\n2️⃣ AIRTEL\n3️⃣ GLO\n4️⃣ 9MOBILE\n5️⃣ SMILE 4G\n6️⃣ KIRANI 4G\n7️⃣ ALPHA 4G\n\n(Tura lamba 1-7 ko sunan network, ko '0' don sokewa)`
                            : `📶 *Buy Data Bundle*\n\nSelect Network:\n1️⃣ MTN\n2️⃣ AIRTEL\n3️⃣ GLO\n4️⃣ 9MOBILE\n5️⃣ SMILE 4G\n6️⃣ KIRANI 4G\n7️⃣ ALPHA 4G\n\n(Reply with 1-7 or network name, or '0' to cancel)`;
                        return reply(netMenu, 'DATA_SELECT_NETWORK', { lang: userLang });
                    }

                    if (chosen.key === 'airtime') {
                        const netMenu = userLang === 'ha'
                            ? `📲 *Siyan Airtime (Buy Airtime)*\n\nZaɓi Network:\n1️⃣ MTN\n2️⃣ AIRTEL\n3️⃣ GLO\n4️⃣ 9MOBILE\n5️⃣ VITEL (VITAL)\n\n(Tura lamba 1-5 ko sunan network, ko '0' don sokewa)`
                            : `📲 *Buy Airtime (VTU Recharge)*\n\nSelect Network:\n1️⃣ MTN\n2️⃣ AIRTEL\n3️⃣ GLO\n4️⃣ 9MOBILE\n5️⃣ VITEL (VITAL)\n\n(Reply with number 1-5 or network name, or '0' to cancel)`;
                        return reply(netMenu, 'AIRTIME_SELECT_NETWORK', { lang: userLang });
                    }

                    if (chosen.key === 'wallet') {
                        const { data: dvaAccounts } = await supabaseAdmin
                            .from('virtual_accounts')
                            .select('bank_name, account_number, account_name')
                            .eq('user_id', userId);

                        let bankText = '';
                        if (dvaAccounts && dvaAccounts.length > 0) {
                            bankText = userLang === 'ha' ? `\n\n🏦 *Lambobin Asusu don Zuba Kuɗi (DVA):*` : `\n\n🏦 *Your Dedicated Bank Accounts (DVA):*`;
                            dvaAccounts.forEach((acc) => {
                                bankText += `\n• *${acc.bank_name}*: \`${acc.account_number}\`\n  ${acc.account_name}`;
                            });
                            bankText += userLang === 'ha' ? `\n\n💡 _Duk kuɗin da ka tura zuwa wannan asusun za su shiga wallet ɗinka a take._` : `\n\n💡 _Any bank transfer to these accounts automatically funds your wallet within seconds!_`;
                        } else {
                            bankText = userLang === 'ha'
                                ? `\n\n💡 Shiga manhajar Abu Mafhal Sub ko shafinmu ka duba shafin Wallet don samun lambobin DVA:`
                                : `\n\n💡 Open the Abu Mafhal Sub app or web portal to generate and view your personalized virtual bank accounts:`;
                            bankText += `\n📱 *Play Store:* ${playStoreLink}\n🌐 *Web:* ${webBaseUrl}`;
                        }

                        const balMsg = userLang === 'ha'
                            ? `💰 *Bayanin Asusu (Wallet Info)*\n\n👤 Suna: *${profile.full_name}*\n💳 Balance: *₦${currentBalance.toLocaleString()}*${bankText}\n\n(Tura '0' don babban menu)`
                            : `💰 *Wallet & Bank Accounts Info*\n\n👤 Account: *${profile.full_name}*\n💳 Wallet Balance: *₦${currentBalance.toLocaleString()}*${bankText}\n\n(Type '0' for main menu)`;
                        return reply(balMsg, 'IDLE', { lang: userLang });
                    }

                    if (chosen.key === 'cable') {
                        const cablePrompt = userLang === 'ha'
                            ? `📺 *Katin Cable TV: Zaɓi Mai Ba Da Sabis:*\n\n1️⃣ DSTV\n2️⃣ GOTV\n3️⃣ STARTIMES\n\n(Tura lamba, ko '0' don sokewa)`
                            : `📺 *Cable TV Subscription: Select Provider:*\n\n1️⃣ DSTV\n2️⃣ GOtv\n3️⃣ STARTIMES\n\n(Reply with number 1-3, or '0' to cancel)`;
                        return reply(cablePrompt, 'CABLE_SELECT_PROVIDER', { lang: userLang });
                    }

                    if (chosen.key === 'electricity') {
                        const elecPrompt = userLang === 'ha'
                            ? `⚡ *Katin Wutar Lantarki (PHCN Electricity):*\n\n1️⃣ AEDC (Abuja)\n2️⃣ IBEDC (Ibadan)\n3️⃣ EKEDC (Eko)\n4️⃣ IKEDC (Ikeja)\n5️⃣ KEDCO (Kano/Yobe/Katsina)\n6️⃣ EEDC (Enugu)\n7️⃣ PHED (Port Harcourt)\n\n(Tura lamba, ko '0' don sokewa)`
                            : `⚡ *Electricity Bill (PHCN Token): Select Disco:*\n\n1️⃣ AEDC (Abuja)\n2️⃣ IBEDC (Ibadan)\n3️⃣ EKEDC (Eko)\n4️⃣ IKEDC (Ikeja)\n5️⃣ KEDCO (Kano/Yobe/Katsina)\n6️⃣ EEDC (Enugu)\n7️⃣ PHED (Port Harcourt)\n\n(Reply with number 1-7, or '0' to cancel)`;
                        return reply(elecPrompt, 'ELECTRICITY_SELECT_DISCO', { lang: userLang });
                    }

                    if (chosen.key === 'education') {
                        const examPrompt = userLang === 'ha'
                            ? `🎓 *Exam Scratch Cards: Zaɓi Jarabawa:*\n\n1️⃣ WAEC Scratch Card\n2️⃣ NECO Result Token\n3️⃣ NABTEB Result PIN\n\n(Tura lamba, ko '0' don sokewa)`
                            : `🎓 *Exam Result PINs: Select Exam:*\n\n1️⃣ WAEC Scratch Card\n2️⃣ NECO Result Token\n3️⃣ NABTEB Result PIN\n\n(Reply with number 1-3, or '0' to cancel)`;
                        return reply(examPrompt, 'EXAM_SELECT_TYPE', { lang: userLang });
                    }

                    if (chosen.key === 'airtime_cash') {
                        const a2cMsg = userLang === 'ha'
                            ? `💵 *Canza Airtime zuwa Kuɗi (Airtime to Cash)*\n\nMuna canza katin kiran MTN, Airtel, Glo, da 9mobile zuwa kuɗi a wallet ɗinka ko banki a mafi sauƙin charges:\n\n• MTN: 80% - 85%\n• Airtel: 75% - 80%\n• Glo: 70% - 75%\n• 9mobile: 70% - 75%\n\n💬 *Don canza airtime a take:* Tuntuɓi Admin a WhatsApp:\nhttps://wa.me/${adminCallPhone}?text=Ina%20son%20canza%20airtime%20zuwa%20kudi\n\n📱 *Manhajar Android:* ${playStoreLink}\n🌐 *Shafin Gizo:* ${webBaseUrl}/airtime-to-cash\n\n(Tura '0' don komawa babban menu)`
                            : `💵 *Airtime to Cash (Instant Conversion)*\n\nConvert excess MTN, Airtel, Glo, and 9mobile airtime directly to cash in your bank account or wallet:\n\n• MTN: 80% - 85%\n• Airtel: 75% - 80%\n• Glo: 70% - 75%\n• 9mobile: 70% - 75%\n\n💬 *To convert airtime now:* Chat directly with Admin on WhatsApp:\nhttps://wa.me/${adminCallPhone}?text=Hello%20Admin,%20I%20want%20to%20convert%20airtime%20to%20cash\n\n📱 *Mobile App (Play Store):* ${playStoreLink}\n🌐 *Web Portal:* ${webBaseUrl}/airtime-to-cash\n\n(Type '0' for main menu)`;
                        return reply(a2cMsg, 'IDLE', { lang: userLang });
                    }

                    if (chosen.key === 'recharge_pin') {
                        const rPinMsg = userLang === 'ha'
                            ? `🖨️ *Buga Katin Recharge (Recharge PIN)*\n\nZaka iya buga katin recharge na MTN, Airtel, Glo, da 9mobile kai tsaye tare da sunan kamfaninka a sauƙaƙe:\n\n📱 *Manhajar Android:* ${playStoreLink}\n🌐 *Shafin Gizo:* ${webBaseUrl}/recharge-pin\n\n(Tura '0' don komawa babban menu)`
                            : `🖨️ *Recharge Card Printing & E-PINs*\n\nGenerate and print customized recharge card PINs for MTN, Airtel, Glo, and 9mobile with your brand name on *Abu Mafhal Sub*:\n\n📱 *Mobile App (Play Store):* ${playStoreLink}\n🌐 *Web Portal:* ${webBaseUrl}/recharge-pin\n\n(Type '0' for main menu)`;
                        return reply(rPinMsg, 'IDLE', { lang: userLang });
                    }

                    if (chosen.key === 'bulk_sms') {
                        const bulkMsg = userLang === 'ha'
                            ? `💬 *Bulk SMS (Saƙonni Masu Yawa)*\n\nTura saƙonni da sunan kamfaninka (Custom Sender ID) zuwa lambobi dubbai a take ba tare da matsalar DND ba a farashin ₦3.50 kacal:\n\n📱 *Manhajar Android:* ${playStoreLink}\n🌐 *Shafin Gizo:* ${webBaseUrl}/bulk-sms\n\n(Tura '0' don babban menu)`
                            : `💬 *Bulk SMS Services*\n\nSend branded SMS with custom Sender ID to all Nigerian networks (delivered to DND & Non-DND numbers) at just ₦3.50/unit:\n\n📱 *Mobile App (Play Store):* ${playStoreLink}\n🌐 *Web Portal:* ${webBaseUrl}/bulk-sms\n\n(Type '0' for main menu)`;
                        return reply(bulkMsg, 'IDLE', { lang: userLang });
                    }

                    if (chosen.key === 'nin') {
                        const ninPrices = await getLiveNINPricing(supabaseAdmin);
                        const ninPrompt = userLang === 'ha'
                            ? `🪪 *Binciken NIN & Buga Takardar Slip*\n\nZaɓi aikin da kake buƙata:\n1️⃣ Binciken Lambar NIN (NIN Verification) - *₦${ninPrices.verification.toLocaleString()}*\n2️⃣ Buga Standard NIN Slip - *₦${ninPrices.standard.toLocaleString()}*\n3️⃣ Buga Premium Plastic Slip - *₦${ninPrices.premium.toLocaleString()}*\n\n(Tura lamba 1-3, ko '0' don sokewa):`
                            : `🪪 *NIN Verification & Slip Services*\n\nSelect service:\n1️⃣ NIN Verification & Details Lookup - *₦${ninPrices.verification.toLocaleString()}*\n2️⃣ Standard NIN Slip Generation - *₦${ninPrices.standard.toLocaleString()}*\n3️⃣ Premium Plastic Slip - *₦${ninPrices.premium.toLocaleString()}*\n\n(Reply 1-3, or '0' to cancel):`;
                        return reply(ninPrompt, 'NIN_SELECT_TYPE', { lang: userLang, nin_prices: ninPrices });
                    }

                    if (chosen.key === 'bvn') {
                        const bvnPrices = await getLiveBVNPricing(supabaseAdmin);
                        const bvnPrompt = userLang === 'ha'
                            ? `🔍 *Binciken Lambar BVN (BVN Verification)*\n\nZaɓi aikin da kake buƙata:\n1️⃣ Binciken BVN & Bayanai (BVN Verification) - *₦${bvnPrices.verification.toLocaleString()}*\n2️⃣ BVN Plastic Card Slip - *₦${bvnPrices.slip.toLocaleString()}*\n\n(Tura 1 ko 2, ko '0' don sokewa):`
                            : `🔍 *BVN Verification & Card Services*\n\nSelect service:\n1️⃣ BVN Verification & Details - *₦${bvnPrices.verification.toLocaleString()}*\n2️⃣ BVN Premium Card Slip - *₦${bvnPrices.slip.toLocaleString()}*\n\n(Reply 1 or 2, or '0' to cancel):`;
                        return reply(bvnPrompt, 'BVN_SELECT_TYPE', { lang: userLang, bvn_prices: bvnPrices });
                    }

                    if (chosen.key === 'cac') {
                        const cacPrices = await getLiveCACPricing(supabaseAdmin);
                        const cacPrompt = userLang === 'ha'
                            ? `🏢 *Rijistar Kamfani da Kasuwanci (CAC Registration)*\n\nZaɓi nau'in rijistar da kake son yi a hukumar CAC:\n1️⃣ Business Name (Sunan Kasuwanci/Ventures) - *₦${cacPrices.business_name.toLocaleString()}*\n2️⃣ Limited Liability Company (LLC) - *₦${cacPrices.ltd.toLocaleString()}*\n3️⃣ NGO / Club / Mosque / Association - *₦${cacPrices.incorporated_trustee.toLocaleString()}*\n\n(Tura lamba 1, 2, ko 3, ko '0' don sokewa):`
                            : `🏢 *CAC Business & Company Registration*\n\nSelect the category to register with CAC:\n1️⃣ Business Name (Enterprise/Ventures) - *₦${cacPrices.business_name.toLocaleString()}*\n2️⃣ Limited Liability Company (LLC) - *₦${cacPrices.ltd.toLocaleString()}*\n3️⃣ Incorporated Trustee (NGO/Church/Association) - *₦${cacPrices.incorporated_trustee.toLocaleString()}*\n\n(Reply 1, 2, or 3, or '0' to cancel):`;
                        return reply(cacPrompt, 'CAC_SELECT_TYPE', { lang: userLang, cac_prices: cacPrices });
                    }

                    if (chosen.key === 'tin') {
                        const tinMsg = userLang === 'ha'
                            ? `📜 *Lambar Haraji ta TIN & Certificate (JTB / Joint Tax Board)* 🇳🇬\n\nZa ku iya samun ko gyara lambar haraji ta TIN, ko saukar da official Tax ID Certificate kai tsaye a cikin manhajarmu:\n\n• *Bincike & Saukar da Tax ID Certificate (Individual / Corporate / MDA / Cooperative)*\n• *Rijistar Sabuwar Lambar Haraji ta TIN*\n\n📱 *Buɗe Manhaja don Samun TIN:* ${playStoreLink}\n🌐 *Shiga Shafin Gizo:* ${webBaseUrl}/tin-services\n\n💬 Ko kuma ku tuntuɓi wakilinmu kai tsaye a WhatsApp:\nhttps://wa.me/${adminCallPhone}?text=Ina%20son%20neman%20TIN%20ko%20Tax%20Certificate\n\n(Tura '0' don babban menu)`
                            : `📜 *TIN & Tax ID Certificate Portal (JTB / Joint Revenue Board)* 🇳🇬\n\nRetrieve your official Joint Tax Board Tax ID Certificate or register a brand-new TIN directly on our platform:\n\n• *Certificate Retrieval (Individual / Corporate / MDA / Cooperative)*\n• *New TIN Registration for Personal or Business*\n\n📱 *Open Mobile App:* ${playStoreLink}\n🌐 *Web Portal:* ${webBaseUrl}/tin-services\n\n💬 Direct Support / Enquiries on WhatsApp:\nhttps://wa.me/${adminCallPhone}?text=Hello%20Admin,%20I%20need%20TIN%20or%20Tax%20Certificate%20assistance\n\n(Type '0' for main menu)`;
                        return reply(tinMsg, 'IDLE', { lang: userLang });
                    }

                    if (chosen.key === 'sim') {
                        const simMsg = userLang === 'ha'
                            ? `💳 *Siyan SIM Card*\n\nSayi Kirani 4G SIM cards da data bundles a sauƙaƙe tare da isarwa har gida:\n\n📱 *Manhajar Android:* ${playStoreLink}\n🌐 *Shafin Gizo:* ${webBaseUrl}/sim\n\n(Tura '0' don babban menu)`
                            : `💳 *Buy SIM Cards & Telecom Hub*\n\nOrder Kirani 4G SIM cards and data plans with instant doorstep delivery:\n\n📱 *Mobile App (Play Store):* ${playStoreLink}\n🌐 *Web Portal:* ${webBaseUrl}/sim\n\n(Type '0' for main menu)`;
                        return reply(simMsg, 'IDLE', { lang: userLang });
                    }

                    if (chosen.key === 'cards') {
                        const cardMsg = userLang === 'ha'
                            ? `💳 *Katin Virtual Dollar & Naira*\n\nƘirƙiri katin biyan kuɗi na ƙasashen waje (USD Mastercard/Visa) don biyan kuɗin Facebook Ads, Netflix, Apple, da Amazon:\n\n📱 *Manhajar Android:* ${playStoreLink}\n🌐 *Shafin Gizo:* ${webBaseUrl}/virtual-cards\n\n(Tura '0' don babban menu)`
                            : `💳 *Virtual Dollar & Naira Cards*\n\nInstant virtual USD Mastercard/Visa cards for international payments (Netflix, Apple, Google, Amazon, Facebook Ads):\n\n📱 *Mobile App (Play Store):* ${playStoreLink}\n🌐 *Web Portal:* ${webBaseUrl}/virtual-cards\n\n(Type '0' for main menu)`;
                        return reply(cardMsg, 'IDLE', { lang: userLang });
                    }

                    if (chosen.key === 'crypto') {
                        const cryptoMsg = userLang === 'ha'
                            ? `🪙 *Harkokin Crypto (USDT, BTC)*\n\nSayi, sayar, ko canza USDT, BTC, ETH a mafi kyawun farashi tare da zuba kuɗi a wallet take:\n\n📱 *Manhajar Android:* ${playStoreLink}\n🌐 *Shafin Gizo:* ${webBaseUrl}/crypto\n\n(Tura '0' don babban menu)`
                            : `🪙 *Crypto Exchange & Web3*\n\nBuy, Sell, and Swap USDT, BTC, ETH, and TON at the best live exchange rates with instant wallet funding:\n\n📱 *Mobile App (Play Store):* ${playStoreLink}\n🌐 *Web Portal:* ${webBaseUrl}/crypto\n\n(Type '0' for main menu)`;
                        return reply(cryptoMsg, 'IDLE', { lang: userLang });
                    }

                    if (chosen.key === 'history') {
                        const { data: txs } = await supabaseAdmin
                            .from('transactions')
                            .select('type, amount, status, description, created_at')
                            .eq('user_id', userId)
                            .order('created_at', { ascending: false })
                            .limit(5);

                        if (!txs || txs.length === 0) {
                            const emptyTx = userLang === 'ha'
                                ? `📜 Ba ka da wani transaction kwanan nan a asusunka.\n\n(Tura '0' don babban menu)`
                                : `📜 No recent transactions found in your account.\n\n(Type '0' for main menu)`;
                            return reply(emptyTx, 'IDLE', { lang: userLang });
                        }

                        let txMsg = userLang === 'ha' ? `📜 *Transactions 5 na Kwanan Nan:*\n` : `📜 *Recent 5 Transactions:*\n`;
                        txs.forEach((t, idx) => {
                            const icon = t.status === 'success' ? '✅' : t.status === 'failed' ? '❌' : '⏳';
                            const dateStr = new Date(t.created_at).toLocaleDateString('en-GB');
                            txMsg += `\n${idx + 1}. ${icon} *₦${Number(t.amount).toLocaleString()}* - ${t.description || t.type}\n   _${dateStr}_ [${t.status.toUpperCase()}]`;
                        });
                        txMsg += userLang === 'ha' ? `\n\n(Tura '0' don babban menu)` : `\n\n(Type '0' for main menu)`;
                        return reply(txMsg, 'IDLE', { lang: userLang });
                    }

                    if (chosen.key === 'community') {
                        const groupLink = (settingsMap['whatsapp_group_link'] || 'https://chat.whatsapp.com/G5yAbuMafhalSub').trim();
                        const channelLink = (settingsMap['whatsapp_channel_link'] || 'https://whatsapp.com/channel/0029VAbuMafhal').trim();
                        const commMsg = userLang === 'ha'
                            ? `👥 *Ƙungiyar WhatsApp ta Abu Mafhal Sub* 🎉\n\nKasance tare da dubban membobinmu a shafinmu na WhatsApp don samun sabbin labarai, garabasar data, da tallafi na musamman:\n\n💬 *Official WhatsApp Group:*\n${groupLink}\n\n📢 *Official WhatsApp Channel:*\n${channelLink}\n\n📱 *Manhajar Android:* ${playStoreLink}\n🌐 *Shafin Gizo:* ${webBaseUrl}\n\n(Tura '0' don komawa babban menu)`
                            : `👥 *Abu Mafhal Sub Official WhatsApp Community* 🎉\n\nJoin our community group and channel for flash promos, instant data discounts, and 24/7 dedicated support:\n\n💬 *Official WhatsApp Group:*\n${groupLink}\n\n📢 *Official WhatsApp Channel:*\n${channelLink}\n\n📱 *Mobile App (Play Store):* ${playStoreLink}\n🌐 *Web Portal:* ${webBaseUrl}\n\n(Type '0' for main menu)`;
                        return reply(commMsg, 'IDLE', { lang: userLang });
                    }

                    if (chosen.key === 'support') {
                        try {
                            const { data: ticket } = await supabaseAdmin
                                .from('tickets')
                                .insert({
                                    user_id: userId,
                                    subject: `WhatsApp Support Request from ${senderPhone}`,
                                    status: 'open',
                                    priority: 'high'
                                })
                                .select()
                                .single();

                            if (ticket) {
                                await supabaseAdmin.from('ticket_messages').insert({
                                    ticket_id: ticket.id,
                                    sender_id: userId,
                                    message: `Customer (${profile.full_name}, ${senderPhone}) requested Admin support via WhatsApp Bot.`
                                });
                            }
                        } catch (_) {}

                        const supportMsg = userLang === 'ha'
                            ? `📞 *Abu Mafhal Sub Taimako & Kira:*\n\n✅ An buɗe maka Support Ticket kuma an sanar da Admin a take.\n\n📱 *Kira Kai Tsaye (Direct Phone Call):*\n+${adminCallPhone}\n\n💬 *WhatsApp Chat:* https://wa.me/${adminCallPhone}?text=Assalamu%20Alaikum%20Admin,%20ina%20neman%20taimako%20(Lambar%20Waya:%20${senderPhone})\n\n📧 *Email:* support@abumafhal.com.ng\n📱 *Manhajar Android:* ${playStoreLink}\n🌐 *Shafin Gizo:* ${webBaseUrl}\n\n(Tura '0' don komawa babban menu)`
                            : `📞 *Abu Mafhal Sub Customer Support & Direct Call:*\n\n✅ Support ticket created and Admin notified instantly.\n\n📱 *Direct Phone Call:*\n+${adminCallPhone}\n\n💬 *WhatsApp Chat:* https://wa.me/${adminCallPhone}?text=Hello%20Admin,%20I%20need%20support%20(Phone:%20${senderPhone})\n\n📧 *Email:* support@abumafhal.com.ng\n📱 *Mobile App (Play Store):* ${playStoreLink}\n🌐 *Web Portal:* ${webBaseUrl}\n\n(Type '0' for main menu)`;
                        return reply(supportMsg, 'IDLE', { lang: userLang });
                    }

                    if (chosen.key === 'language') {
                        const langPrompt = `🌐 *Select Language / Zaɓi Yare:*\n\n1️⃣ English\n2️⃣ Hausa\n\n_(Reply with 1 or 2)_`;
                        return reply(langPrompt, 'SELECT_LANGUAGE', { ...sessionData });
                    }
                }

                // Render Main Menu strictly in userLang (English by default) + Links Footer
                let menuText = '';
                if (userLang === 'ha') {
                    menuText = `🌟 *Barka da zuwa Abu Mafhal Sub!* 🌟\n👤 Sannu *${userFirstName}*,\n💰 Balance: *₦${currentBalance.toLocaleString()}*\n\nZaɓi lambar hidimar da kake so:`;
                    availableItems.forEach((item, idx) => {
                        menuText += `\n${idx + 1}️⃣ ${item.icon} ${item.titleHa}`;
                    });
                    menuText += `\n\n_(Tura lambar zaɓinka, ko '0' don sake ganin menu)\n\n━━━━━━━━━━━━━━━━━━━━\n📱 *Manhajar Android:* ${playStoreLink}\n🌐 *Shafin Gizo:* ${webBaseUrl}_`;
                } else {
                    menuText = `🌟 *Welcome to Abu Mafhal Sub!* 🌟\n👤 Hello *${userFirstName}*,\n💰 Wallet Balance: *₦${currentBalance.toLocaleString()}*\n\nSelect a service:`;
                    availableItems.forEach((item, idx) => {
                        menuText += `\n${idx + 1}️⃣ ${item.icon} ${item.titleEn}`;
                    });
                    menuText += `\n\n_(Reply with a number, e.g. 1, or type 0 for menu)\n\n━━━━━━━━━━━━━━━━━━━━\n📱 *Download Android App:* ${playStoreLink}\n🌐 *Web Portal:* ${webBaseUrl}_`;
                }
                return reply(menuText, 'IDLE', { lang: userLang });
            }

            // -------------------------------------------------------------
            // C. BUY DATA FLOW (All Networks + Smart Curation + Vendor Stripping)
            // -------------------------------------------------------------
            if (currentStep === 'DATA_SELECT_NETWORK') {
                const netInput = lowerText.replace(/\s+/g, '');
                let chosenNetwork = '';

                if (netInput === '1' || netInput.includes('mtn')) chosenNetwork = 'mtn';
                else if (netInput === '2' || netInput.includes('airtel')) chosenNetwork = 'airtel';
                else if (netInput === '3' || netInput.includes('glo')) chosenNetwork = 'glo';
                else if (netInput === '4' || netInput.includes('9mobile') || netInput.includes('etisalat') || netInput.includes('9mob')) chosenNetwork = '9mobile';
                else if (netInput === '5' || netInput.includes('smile')) chosenNetwork = 'smile';
                else if (netInput === '6' || netInput.includes('kirani')) chosenNetwork = 'kirani';
                else if (netInput === '7' || netInput.includes('alpha')) chosenNetwork = 'alpha';

                if (!chosenNetwork) {
                    const invNet = userLang === 'ha'
                        ? `❌ Zaɓin da ka yi ba ya ciki.\n\nZaɓi Network:\n1️⃣ MTN\n2️⃣ AIRTEL\n3️⃣ GLO\n4️⃣ 9MOBILE\n5️⃣ SMILE 4G\n6️⃣ KIRANI 4G\n7️⃣ ALPHA 4G\n\n(Tura lamba 1-7 ko sunan network, ko '0' don sokewa):`
                        : `❌ Invalid choice.\n\nSelect Network:\n1️⃣ MTN\n2️⃣ AIRTEL\n3️⃣ GLO\n4️⃣ 9MOBILE\n5️⃣ SMILE 4G\n6️⃣ KIRANI 4G\n7️⃣ ALPHA 4G\n\n(Reply with 1-7 or network name, or '0' to cancel):`;
                    return reply(invNet, 'DATA_SELECT_NETWORK', sessionData);
                }

                // Only use operational, verified active VTU vendors (bilalsadasub & bigi)
                const activeVendors: string[] = ['bilalsadasub', 'bigi'];

                // Built-in catalog for Smile / Kirani / Alpha (100% identical to App data.tsx)
                const smileFallback = [
                    { id: 'smile_1.5gb', plan_id: 'smile_1gb', name: 'Smile 1.5GB Monthly', selling_price: 1200, validity: '30 Days' },
                    { id: 'smile_2gb', plan_id: 'smile_2gb', name: 'Smile 2GB Monthly', selling_price: 1500, validity: '30 Days' },
                    { id: 'smile_3gb', plan_id: 'smile_3gb', name: 'Smile 3GB Monthly', selling_price: 2000, validity: '30 Days' },
                    { id: 'smile_5gb', plan_id: 'smile_5gb', name: 'Smile 5GB Monthly', selling_price: 3000, validity: '30 Days' },
                    { id: 'smile_10gb', plan_id: 'smile_10gb', name: 'Smile 10GB Monthly', selling_price: 4500, validity: '30 Days' },
                    { id: 'smile_20gb', plan_id: 'smile_20gb', name: 'Smile 20GB Monthly', selling_price: 7500, validity: '30 Days' },
                    { id: 'smile_40gb', plan_id: 'smile_40gb', name: 'Smile 40GB Monthly', selling_price: 13000, validity: '30 Days' }
                ];
                const kiraniFallback = [
                    { id: 'kirani_1gb', plan_id: 'kirani_1gb', name: 'Kirani 1GB Data', cost_price: 280, selling_price: 320, validity: '30 Days' },
                    { id: 'kirani_2gb', plan_id: 'kirani_2gb', name: 'Kirani 2GB Data', cost_price: 560, selling_price: 640, validity: '30 Days' },
                    { id: 'kirani_3gb', plan_id: 'kirani_3gb', name: 'Kirani 3GB Data', cost_price: 840, validity: '30 Days' },
                    { id: 'kirani_5gb', plan_id: 'kirani_5gb', name: 'Kirani 5GB Data', cost_price: 1400, selling_price: 1600, validity: '30 Days' },
                    { id: 'kirani_10gb', plan_id: 'kirani_10gb', name: 'Kirani 10GB Data', cost_price: 2800, selling_price: 3200, validity: '30 Days' }
                ];
                const alphaFallback = [
                    { id: 'alpha_500mb', plan_id: 'alpha_500mb', name: 'Alpha 500MB Data', cost_price: 150, selling_price: 180, validity: '30 Days' },
                    { id: 'alpha_1gb', plan_id: 'alpha_1gb', name: 'Alpha 1GB Data', cost_price: 260, selling_price: 300, validity: '30 Days' },
                    { id: 'alpha_2gb', plan_id: 'alpha_2gb', name: 'Alpha 2GB Data', cost_price: 520, selling_price: 600, validity: '30 Days' },
                    { id: 'alpha_3gb', plan_id: 'alpha_3gb', name: 'Alpha 3GB Data', cost_price: 780, selling_price: 900, validity: '30 Days' },
                    { id: 'alpha_5gb', plan_id: 'alpha_5gb', name: 'Alpha 5GB Data', cost_price: 1300, selling_price: 1500, validity: '30 Days' },
                    { id: 'alpha_10gb', plan_id: 'alpha_10gb', name: 'Alpha 10GB Data', cost_price: 2600, selling_price: 3000, validity: '30 Days' }
                ];

                let activePlans: any[] = [];

                // 1. Fetch admin network markup configuration from data_configs (matching official App)
                let netMarkupVal = 0;
                let netMarkupType = 'fixed';
                try {
                    const { data: netCfg } = await supabaseAdmin
                        .from('data_configs')
                        .select('markup_value, markup_type')
                        .ilike('network', chosenNetwork)
                        .maybeSingle();
                    if (netCfg && netCfg.markup_value !== null) {
                        netMarkupVal = Number(netCfg.markup_value) || 0;
                        netMarkupType = netCfg.markup_type || 'fixed';
                    }
                } catch (_) {}

                if (chosenNetwork === 'smile') {
                    const { data: dbSmile } = await supabaseAdmin
                        .from('data_plans')
                        .select('*')
                        .ilike('network', 'smile')
                        .eq('is_active', true)
                        .order('selling_price', { ascending: true });

                    activePlans = (dbSmile && dbSmile.length > 0) ? dbSmile : smileFallback;
                } else if (chosenNetwork === 'kirani') {
                    const { data: dbKirani } = await supabaseAdmin
                        .from('data_plans')
                        .select('*')
                        .ilike('network', 'kirani')
                        .eq('is_active', true)
                        .order('selling_price', { ascending: true });

                    activePlans = (dbKirani && dbKirani.length > 0) ? dbKirani : kiraniFallback;
                } else if (chosenNetwork === 'alpha') {
                    const { data: dbAlpha } = await supabaseAdmin
                        .from('data_plans')
                        .select('*')
                        .ilike('network', 'alpha')
                        .eq('is_active', true)
                        .order('selling_price', { ascending: true });

                    activePlans = (dbAlpha && dbAlpha.length > 0) ? dbAlpha : alphaFallback;
                } else {
                    // Fetch plans matching active VTU vendors exactly as done by App services/api.ts
                    let plansQuery = supabaseAdmin
                        .from('data_plans')
                        .select('*')
                        .ilike('network', chosenNetwork)
                        .eq('is_active', true)
                        .order('cost_price', { ascending: true });

                    if (activeVendors.length > 0 && !activeVendors.includes('all')) {
                        plansQuery = plansQuery.in('api_vendor', activeVendors);
                    }

                    let { data: dbPlans } = await plansQuery;

                    // Fallback to any active vendor plans if configured vendors return none
                    if (!dbPlans || dbPlans.length === 0) {
                        const { data: fbPlans } = await supabaseAdmin
                            .from('data_plans')
                            .select('*')
                            .ilike('network', chosenNetwork)
                            .eq('is_active', true)
                            .order('cost_price', { ascending: true });
                        dbPlans = fbPlans || [];
                    }

                    // Exclude legacy hardcoded test/catalog plans exactly like services/api.ts
                    const filtered = (dbPlans || []).filter((p: any) => {
                        const pid = String(p.plan_id || '');
                        return !pid.includes('_SME') && !pid.includes('_DATA') && !pid.includes('_CG') && !pid.includes('_VITAL');
                    });

                    // Parse, categorize, and calculate safe selling price matching App exactly
                    const parsed = filtered.map((p: any) => {
                        const cName = cleanPlanName(p.name);
                        const gb = parseVolumeInGB(p.name, p.volume);
                        const low = cName.toLowerCase();

                        let planType = 'Direct';
                        if (low.includes('sme')) planType = 'SME';
                        else if (low.includes('cg') || low.includes('corporate') || low.includes('cooperate')) planType = 'CG';
                        else if (low.includes('gifting') || low.includes('gift')) planType = 'Gifting';

                        const is30Days = low.includes('30 day') || low.includes('30days') || low.includes('monthly') || (!low.includes('day') && !low.includes('daily') && !low.includes('night') && !low.includes('weekly') && !low.includes('weekend'));

                        const safeSelling = getSafePlanSellingPrice(p, netMarkupVal, netMarkupType);

                        return {
                            ...p,
                            clean_name: cName,
                            gb: gb,
                            planType,
                            is30Days,
                            cost: Number(p.cost_price || p.price || 0),
                            selling_price: safeSelling
                        };
                    });

                    // Curate single unique plan per distinct volume tier (eliminate double/duplicate plans!)
                    const targetTiers = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 10, 15, 20];
                    const curated: any[] = [];
                    const usedPlanIds = new Set<string>();

                    for (const targetGb of targetTiers) {
                        const matches = parsed.filter((p: any) => Math.abs(p.gb - targetGb) < 0.08 && !usedPlanIds.has(String(p.plan_id)));
                        if (matches.length === 0) continue;

                        // Sort candidates:
                        // 1. Prioritize bilalsadasub (live verified 2s delivery)
                        // 2. 30 Days first
                        // 3. SME / CG first
                        // 4. Lowest selling price
                        matches.sort((a: any, b: any) => {
                            if (a.api_vendor === 'bilalsadasub' && b.api_vendor !== 'bilalsadasub') return -1;
                            if (b.api_vendor === 'bilalsadasub' && a.api_vendor !== 'bilalsadasub') return 1;
                            if (a.is30Days && !b.is30Days) return -1;
                            if (!a.is30Days && b.is30Days) return 1;
                            const aSme = a.planType === 'SME' || a.planType === 'CG';
                            const bSme = b.planType === 'SME' || b.planType === 'CG';
                            if (aSme && !bSme) return -1;
                            if (!aSme && bSme) return 1;
                            return a.selling_price - b.selling_price;
                        });

                        const best = matches[0];
                        curated.push(best);
                        usedPlanIds.add(String(best.plan_id));
                    }

                    if (curated.length >= 3) {
                        activePlans = curated.slice(0, 12);
                    } else {
                        // Fallback deduplication: group by volume to guarantee single entry per bundle
                        const uniqueMap = new Map<number, any>();
                        for (const p of parsed) {
                            if (p.gb < 0.2) continue;
                            const rGb = Math.round(p.gb * 10) / 10;
                            if (!uniqueMap.has(rGb) || p.selling_price < uniqueMap.get(rGb).selling_price) {
                                uniqueMap.set(rGb, p);
                            }
                        }
                        activePlans = Array.from(uniqueMap.values())
                            .sort((a, b) => a.gb - b.gb)
                            .slice(0, 12);
                    }
                }

                if (activePlans.length === 0) {
                    const noPlans = userLang === 'ha'
                        ? `⚠️ A halin yanzu ba a sami data plans na ${chosenNetwork.toUpperCase()} ba. Da fatan a gwada wani network ɗin ko tura '0'.`
                        : `⚠️ No active data bundles found for ${chosenNetwork.toUpperCase()} at the moment. Please try another network or reply '0'.`;
                    return reply(noPlans, 'IDLE', sessionData);
                }

                // Strictly ensure all activePlans include markup and safe profit (riba)
                activePlans = activePlans.map(p => ({
                    ...p,
                    selling_price: getSafePlanSellingPrice(p, netMarkupVal, netMarkupType)
                }));

                // Clean up plan display names (stripping vendor tags!)
                let plansText = userLang === 'ha'
                    ? `📦 *Zaɓi Plan na ${chosenNetwork.toUpperCase()}:*\n`
                    : `📦 *Select ${chosenNetwork.toUpperCase()} Data Plan:*\n`;

                activePlans.forEach((p, idx) => {
                    const cleanName = cleanPlanName(p.name);
                    plansText += `\n${idx + 1}️⃣ ${cleanName} - *₦${Number(p.selling_price).toLocaleString()}*`;
                });
                plansText += userLang === 'ha'
                    ? `\n\n(Tura lambar plan ɗin da kake so 1-${activePlans.length}, ko '0' don sokewa)`
                    : `\n\n(Reply with plan number 1-${activePlans.length}, or '0' to cancel)`;

                // Compact activePlans to keep session payload under 1KB for speed
                const compactPlans = activePlans.map((p: any) => ({
                    id: p.id,
                    plan_id: p.plan_id,
                    name: p.name,
                    clean_name: cleanPlanName(p.name),
                    selling_price: p.selling_price,
                    api_vendor: p.api_vendor || 'bilalsadasub',
                    network: chosenNetwork
                }));

                return reply(plansText, 'DATA_SELECT_PLAN', {
                    ...sessionData,
                    network: chosenNetwork,
                    available_plans: compactPlans
                });
            }

            if (currentStep === 'DATA_SELECT_PLAN') {
                const plans = sessionData.available_plans || [];
                const planIndex = parseInt(text, 10) - 1;

                if (isNaN(planIndex) || planIndex < 0 || planIndex >= plans.length) {
                    const invalidPlan = userLang === 'ha'
                        ? `❌ Zaɓin da ka yi ba ya cikin jerin plans.\n\nDa fatan ka sanya lamba daga 1 zuwa ${plans.length} (ko tura '0' don sokewa):`
                        : `❌ Invalid selection.\n\nPlease reply with a number from 1 to ${plans.length} (or type '0' to cancel):`;
                    return reply(invalidPlan, 'DATA_SELECT_PLAN', sessionData);
                }

                const selectedPlan = plans[planIndex];
                const cleanName = cleanPlanName(selectedPlan.name);

                const promptPhone = userLang === 'ha'
                    ? `📱 Ka zaɓi: *${cleanName}* (₦${Number(selectedPlan.selling_price).toLocaleString()})\n\nSanya lambar wayar da za a tura wa data:\n_(Misali: 08012345678)_`
                    : `📱 You selected: *${cleanName}* (₦${Number(selectedPlan.selling_price).toLocaleString()})\n\nPlease enter the recipient 11-digit phone number:\n_(e.g. 08012345678)_`;

                return reply(promptPhone, 'DATA_ENTER_PHONE', {
                    ...sessionData,
                    selected_plan: selectedPlan,
                    clean_plan_name: cleanName
                });
            }

            if (currentStep === 'DATA_ENTER_PHONE') {
                let cleanPhone = text.replace(/\D/g, '');
                if (cleanPhone.startsWith('234') && cleanPhone.length === 13) {
                    cleanPhone = '0' + cleanPhone.slice(3);
                } else if (cleanPhone.length === 10 && !cleanPhone.startsWith('0')) {
                    cleanPhone = '0' + cleanPhone;
                }

                if (cleanPhone.length !== 11 || !cleanPhone.startsWith('0')) {
                    const badPhone = userLang === 'ha'
                        ? `❌ Lambar wayar da ka sanya ba daidai ba ce.\n\nDa fatan sanya ingantacciyar lambar waya mai lamba 11 (Misali: 08012345678), ko tura '0' don sokewa:`
                        : `❌ Invalid phone number format.\n\nPlease enter a valid 11-digit Nigerian phone number (e.g. 08012345678), or reply '0' to cancel:`;
                    return reply(badPhone, 'DATA_ENTER_PHONE', sessionData);
                }

                const selectedPlan = sessionData.selected_plan;
                const cleanName = sessionData.clean_plan_name || cleanPlanName(selectedPlan.name);
                const planPrice = Number(selectedPlan.selling_price);

                if (currentBalance < planPrice) {
                    const insBal = userLang === 'ha'
                        ? `⚠️ *Kuɗin da ke cikin Wallet ɗinka bai isa ba!*\n\n• Farashin Plan: *₦${planPrice.toLocaleString()}*\n• Balance ɗinka: *₦${currentBalance.toLocaleString()}*\n\nDon zuba kuɗi a take, tura kuɗi zuwa lambar asusunka ta DVA ko ka tura '3' don duba asusunka.\n\n(Tura '0' don komawa babban menu)`
                        : `⚠️ *Insufficient Wallet Balance!*\n\n• Plan Cost: *₦${planPrice.toLocaleString()}*\n• Your Balance: *₦${currentBalance.toLocaleString()}*\n\nPlease fund your wallet via bank transfer to your DVA account (option 3 in menu).\n\n(Type '0' for main menu)`;
                    return reply(insBal, 'IDLE', { lang: userLang });
                }

                const confirmMsg = userLang === 'ha'
                    ? `📋 *Tabbatar da Siyan Data:*\n\n• Network: *${sessionData.network.toUpperCase()}*\n• Package: *${cleanName}*\n• Lambar Waya: *${cleanPhone}*\n• Kuɗin da za a cire: *₦${planPrice.toLocaleString()}*\n\n🔐 Don tabbatarwa da tura data a take, sanya *Transaction PIN* ɗinka mai lamba 4:\n_(Ko tura '0' don sokewa)_`
                    : `📋 *Confirm Data Purchase:*\n\n• Network: *${sessionData.network.toUpperCase()}*\n• Bundle: *${cleanName}*\n• Recipient Phone: *${cleanPhone}*\n• Amount to Debit: *₦${planPrice.toLocaleString()}*\n\n🔐 To confirm and deliver instantly, enter your 4-digit *Transaction PIN*:\n_(Or type '0' to cancel)_`;

                return reply(confirmMsg, 'DATA_CONFIRM_PIN', {
                    ...sessionData,
                    recipient_phone: cleanPhone
                });
            }

            if (currentStep === 'DATA_CONFIRM_PIN') {
                const pinRes = await verifyUserPin(supabaseAdmin, userId, text, profile.transaction_pin);

                if (!pinRes.success) {
                    const err = getPinErrorResponse(userLang, pinRes.reason, playStoreLink);
                    if (err.isNotSet) {
                        return reply(err.msg, 'IDLE', { lang: userLang });
                    }
                    return reply(err.msg, 'DATA_CONFIRM_PIN', sessionData);
                }

                const selectedPlan = sessionData.selected_plan;
                const cleanName = sessionData.clean_plan_name || cleanPlanName(selectedPlan.name);
                const recipientPhone = sessionData.recipient_phone;
                const network = sessionData.network;
                const planPrice = Number(selectedPlan.selling_price || 0);

                const waitMsg = userLang === 'ha'
                    ? `⏳ Ana tura *${cleanName}* zuwa *${recipientPhone}*, da fatan a ɗan jira kaɗan...`
                    : `⏳ Delivering *${cleanName}* to *${recipientPhone}*, please hold on a moment...`;

                // Immediately acknowledge user and reset session to IDLE in sub-second (<200ms)
                const immediateRes = await reply(waitMsg, 'IDLE', { lang: userLang });

                // Asynchronously execute bills-payment and push result to WhatsApp
                waitUntil((async () => {
                    try {
                        const billsRes = await fetch(`${supabaseUrl}/functions/v1/bills-payment`, {
                            method: 'POST',
                            headers: {
                                'Authorization': `Bearer ${supabaseServiceKey}`,
                                'Content-Type': 'application/json',
                                'x-internal-service': supabaseServiceKey
                            },
                            body: JSON.stringify({
                                type: 'data',
                                user_id: userId,
                                network: network,
                                planId: selectedPlan.plan_id || selectedPlan.id,
                                phone: recipientPhone,
                                vendor: selectedPlan.api_vendor || '',
                                requestId: `WA_DATA_${Date.now()}`
                            })
                        });

                        const billsData = await billsRes.json().catch(() => ({ success: false, error: "Network error" }));

                        if (billsData.success) {
                            const { data: updatedProfile } = await supabaseAdmin
                                .from('profiles')
                                .select('balance')
                                .eq('id', userId)
                                .single();

                            const newBal = Number(updatedProfile?.balance ?? (currentBalance - planPrice));

                            const successMsg = userLang === 'ha'
                                ? `✅ *Transaction Ya Yi Nasara!* 🎉\n\n📦 Sabis: *${cleanName}*\n📶 Network: *${network.toUpperCase()}*\n📱 Lamba: *${recipientPhone}*\n💰 Kuɗi: *₦${planPrice.toLocaleString()}*\n💳 Sabon Balance: *₦${newBal.toLocaleString()}*\n\n_Mun gode da kasuwanci da Abu Mafhal Sub!_\n\n(Tura '0' ko 'menu' don sabon transaction)`
                                : `✅ *Data Purchase Successful!* 🎉\n\n📦 Package: *${cleanName}*\n📶 Network: *${network.toUpperCase()}*\n📱 Recipient: *${recipientPhone}*\n💰 Amount: *₦${planPrice.toLocaleString()}*\n💳 New Balance: *₦${newBal.toLocaleString()}*\n\n_Thank you for choosing Abu Mafhal Sub!_\n\n(Type '0' or 'menu' for main menu)`;
                            
                            await sendWhatsAppMessage(senderPhone, successMsg, phoneNumberId, accessToken);
                            safeLogInsert(supabaseAdmin, {
                                phone_number: senderPhone,
                                direction: 'outgoing',
                                message_type: 'text',
                                content: successMsg
                            });
                        } else {
                            const errMsg = billsData.error || billsData.message || "Could not process request.";
                            const failMsg = userLang === 'ha'
                                ? `❌ *Transaction bai tafi ba:*\n${errMsg}\n\n_(Ba a cire kuɗi a wallet ɗinka ba)._\n\nTura '0' don komawa babban menu.`
                                : `❌ *Transaction Failed:*\n${errMsg}\n\n_(Your wallet was not debited)._\n\nType '0' for main menu.`;
                            
                            await sendWhatsAppMessage(senderPhone, failMsg, phoneNumberId, accessToken);
                            safeLogInsert(supabaseAdmin, {
                                phone_number: senderPhone,
                                direction: 'outgoing',
                                message_type: 'text',
                                content: failMsg
                            });
                        }
                    } catch (e: any) {
                        console.error("[WhatsApp Bot] Background data execution error:", e);
                        const netErr = userLang === 'ha'
                            ? `❌ An samu matsalar sadarwa wajen tura data. Da fatan a duba asusunka ko sake gwadawa.\n\n(Tura '0' don babban menu)`
                            : `❌ Connection error while delivering data. Please check your balance or try again.\n\n(Type '0' for main menu)`;
                        await sendWhatsAppMessage(senderPhone, netErr, phoneNumberId, accessToken).catch(() => {});
                    }
                })());

                return immediateRes;
            }

            // -------------------------------------------------------------
            // D. BUY AIRTIME FLOW (Bilingual based on userLang)
            // -------------------------------------------------------------
            if (currentStep === 'AIRTIME_SELECT_NETWORK') {
                const netInput = lowerText.replace(/\s+/g, '');
                let chosenNetwork = '';

                if (netInput === '1' || netInput.includes('mtn')) chosenNetwork = 'mtn';
                else if (netInput === '2' || netInput.includes('airtel')) chosenNetwork = 'airtel';
                else if (netInput === '3' || netInput.includes('glo')) chosenNetwork = 'glo';
                else if (netInput === '4' || netInput.includes('9mobile') || netInput.includes('etisalat') || netInput.includes('9mob')) chosenNetwork = '9mobile';
                else if (netInput === '5' || netInput.includes('vitel') || netInput.includes('vital') || netInput.includes('vit')) chosenNetwork = 'vitel';

                if (!chosenNetwork) {
                    const invNet = userLang === 'ha'
                        ? `❌ Zaɓin da ka yi ba ya ciki.\n\nZaɓi Network:\n1️⃣ MTN\n2️⃣ AIRTEL\n3️⃣ GLO\n4️⃣ 9MOBILE\n5️⃣ VITEL (VITAL)\n\n(Tura lamba 1-5 ko sunan network, ko '0' don sokewa):`
                        : `❌ Invalid choice.\n\nSelect Network:\n1️⃣ MTN\n2️⃣ AIRTEL\n3️⃣ GLO\n4️⃣ 9MOBILE\n5️⃣ VITEL (VITAL)\n\n(Reply with 1-5 or network name, or '0' to cancel):`;
                    return reply(invNet, 'AIRTIME_SELECT_NETWORK', sessionData);
                }

                const amtPrompt = userLang === 'ha'
                    ? `💰 Sanya adadin katin kiran ${chosenNetwork.toUpperCase()} da kake so (₦50 zuwa ₦50,000):\n_(Misali: 500)_`
                    : `💰 Enter the amount of ${chosenNetwork.toUpperCase()} airtime you wish to purchase (₦50 to ₦50,000):\n_(e.g. 500)_`;

                return reply(amtPrompt, 'AIRTIME_ENTER_AMOUNT', {
                    ...sessionData,
                    network: chosenNetwork
                });
            }

            if (currentStep === 'AIRTIME_ENTER_AMOUNT') {
                const amount = parseInt(text.replace(/\D/g, ''), 10);
                if (isNaN(amount) || amount < 50 || amount > 50000) {
                    const badAmt = userLang === 'ha'
                        ? `❌ Adadin da ka sanya ba ya tsakanin ₦50 zuwa ₦50,000.\n\nDa fatan sanya adadi daidai (ko tura '0' don sokewa):`
                        : `❌ Amount must be between ₦50 and ₦50,000.\n\nPlease enter a valid amount (or reply '0' to cancel):`;
                    return reply(badAmt, 'AIRTIME_ENTER_AMOUNT', sessionData);
                }

                if (currentBalance < amount) {
                    const insBal = userLang === 'ha'
                        ? `⚠️ *Kuɗin da ke cikin Wallet ɗinka bai isa ba!*\n\n• Kuɗin da kake so: *₦${amount.toLocaleString()}*\n• Balance ɗinka: *₦${currentBalance.toLocaleString()}*\n\n(Tura '0' don komawa babban menu)`
                        : `⚠️ *Insufficient Wallet Balance!*\n\n• Airtime Amount: *₦${amount.toLocaleString()}*\n• Your Balance: *₦${currentBalance.toLocaleString()}*\n\n(Type '0' for main menu)`;
                    return reply(insBal, 'IDLE', { lang: userLang });
                }

                const promptPhone = userLang === 'ha'
                    ? `📱 Sanya lambar wayar da za a tura wa katin kiran:\n_(Misali: 08012345678)_`
                    : `📱 Enter the recipient 11-digit phone number:\n_(e.g. 08012345678)_`;

                return reply(promptPhone, 'AIRTIME_ENTER_PHONE', {
                    ...sessionData,
                    airtime_amount: amount
                });
            }

            if (currentStep === 'AIRTIME_ENTER_PHONE') {
                let cleanPhone = text.replace(/\D/g, '');
                if (cleanPhone.startsWith('234') && cleanPhone.length === 13) {
                    cleanPhone = '0' + cleanPhone.slice(3);
                } else if (cleanPhone.length === 10 && !cleanPhone.startsWith('0')) {
                    cleanPhone = '0' + cleanPhone;
                }

                if (cleanPhone.length !== 11 || !cleanPhone.startsWith('0')) {
                    const badPhone = userLang === 'ha'
                        ? `❌ Lambar wayar da ka sanya ba daidai ba ce.\n\nDa fatan sanya ingantacciyar lambar waya mai lamba 11 (Misali: 08012345678), ko tura '0' don sokewa:`
                        : `❌ Invalid phone number format.\n\nPlease enter an 11-digit phone number (e.g. 08012345678), or type '0' to cancel:`;
                    return reply(badPhone, 'AIRTIME_ENTER_PHONE', sessionData);
                }

                const amount = sessionData.airtime_amount;
                const confirmMsg = userLang === 'ha'
                    ? `📋 *Tabbatar da Siyan Airtime:*\n\n• Network: *${sessionData.network.toUpperCase()}*\n• Adadi: *₦${amount.toLocaleString()}*\n• Lambar Waya: *${cleanPhone}*\n\n🔐 Don tabbatarwa, sanya *Transaction PIN* ɗinka mai lamba 4:\n_(Ko tura '0' don sokewa)_`
                    : `📋 *Confirm Airtime Purchase:*\n\n• Network: *${sessionData.network.toUpperCase()}*\n• Amount: *₦${amount.toLocaleString()}*\n• Recipient Phone: *${cleanPhone}*\n\n🔐 Enter your 4-digit *Transaction PIN* to complete transaction:\n_(Or reply '0' to cancel)_`;

                return reply(confirmMsg, 'AIRTIME_CONFIRM_PIN', {
                    ...sessionData,
                    recipient_phone: cleanPhone
                });
            }

            if (currentStep === 'AIRTIME_CONFIRM_PIN') {
                const pinRes = await verifyUserPin(supabaseAdmin, userId, text, profile.transaction_pin);

                if (!pinRes.success) {
                    const err = getPinErrorResponse(userLang, pinRes.reason, playStoreLink);
                    if (err.isNotSet) {
                        return reply(err.msg, 'IDLE', { lang: userLang });
                    }
                    return reply(err.msg, 'AIRTIME_CONFIRM_PIN', sessionData);
                }

                const amount = Number(sessionData.airtime_amount || 0);
                const recipientPhone = sessionData.recipient_phone;
                const network = sessionData.network;

                const waitMsg = userLang === 'ha'
                    ? `⏳ Ana tura katin kira zuwa *${recipientPhone}*, da fatan a ɗan jira kaɗan...`
                    : `⏳ Sending airtime to *${recipientPhone}*, please hold on a moment...`;

                const immediateRes = await reply(waitMsg, 'IDLE', { lang: userLang });

                waitUntil((async () => {
                    try {
                        const billsRes = await fetch(`${supabaseUrl}/functions/v1/bills-payment`, {
                            method: 'POST',
                            headers: {
                                'Authorization': `Bearer ${supabaseServiceKey}`,
                                'Content-Type': 'application/json',
                                'x-internal-service': supabaseServiceKey
                            },
                            body: JSON.stringify({
                                type: 'airtime',
                                user_id: userId,
                                network: network,
                                amount: amount,
                                phone: recipientPhone,
                                requestId: `WA_AIRTIME_${Date.now()}`
                            })
                        });

                        const billsData = await billsRes.json().catch(() => ({ success: false, error: "Network error" }));

                        if (billsData.success) {
                            const { data: updatedProfile } = await supabaseAdmin
                                .from('profiles')
                                .select('balance')
                                .eq('id', userId)
                                .single();

                            const newBal = Number(updatedProfile?.balance ?? (currentBalance - amount));

                            const successMsg = userLang === 'ha'
                                ? `✅ *Airtime Ya Yi Nasara!* 🎉\n\n📶 Network: *${network.toUpperCase()}*\n📱 Lamba: *${recipientPhone}*\n💰 Adadi: *₦${amount.toLocaleString()}*\n💳 Sabon Balance: *₦${newBal.toLocaleString()}*\n\n_Mun gode da amfani da Abu Mafhal Sub!_\n\n(Tura '0' ko 'menu' don sabon transaction)`
                                : `✅ *Airtime Purchase Successful!* 🎉\n\n📶 Network: *${network.toUpperCase()}*\n📱 Recipient: *${recipientPhone}*\n💰 Amount: *₦${amount.toLocaleString()}*\n💳 New Balance: *₦${newBal.toLocaleString()}*\n\n_Thank you for choosing Abu Mafhal Sub!_\n\n(Type '0' or 'menu' for main menu)`;
                            
                            await sendWhatsAppMessage(senderPhone, successMsg, phoneNumberId, accessToken);
                            safeLogInsert(supabaseAdmin, {
                                phone_number: senderPhone,
                                direction: 'outgoing',
                                message_type: 'text',
                                content: successMsg
                            });
                        } else {
                            const errMsg = billsData.error || billsData.message || "Failed to process airtime.";
                            const failMsg = userLang === 'ha'
                                ? `❌ *Transaction bai tafi ba:*\n${errMsg}\n\n(Tura '0' don komawa babban menu)`
                                : `❌ *Transaction Failed:*\n${errMsg}\n\n(Type '0' for main menu)`;
                            
                            await sendWhatsAppMessage(senderPhone, failMsg, phoneNumberId, accessToken);
                            safeLogInsert(supabaseAdmin, {
                                phone_number: senderPhone,
                                direction: 'outgoing',
                                message_type: 'text',
                                content: failMsg
                            });
                        }
                    } catch (e: any) {
                        console.error("[WhatsApp Bot] Background airtime error:", e);
                        const netErr = userLang === 'ha'
                            ? `❌ An samu matsalar sadarwa wajen tura katin kira. Da fatan a sake gwadawa anjima.\n\n(Tura '0' don komawa babban menu)`
                            : `❌ Connection error while delivering airtime. Please try again shortly.\n\n(Type '0' for main menu)`;
                        await sendWhatsAppMessage(senderPhone, netErr, phoneNumberId, accessToken).catch(() => {});
                    }
                })());

                return immediateRes;
            }

            // -------------------------------------------------------------
            // E. OTHER SERVICES (Exam PIN, PHCN Electricity, Cable TV)
            // -------------------------------------------------------------

            // 1. Exam PIN Flow
            if (currentStep === 'EXAM_SELECT_TYPE') {
                const examMap: Record<string, { type: string, name: string, price: number }> = {
                    '1': { type: 'waec', name: 'WAEC Scratch Card', price: 3800 },
                    '2': { type: 'neco', name: 'NECO Result Token', price: 1300 },
                    '3': { type: 'nabteb', name: 'NABTEB Result PIN', price: 1400 },
                };

                const chosenExam = examMap[text];
                if (!chosenExam) {
                    const invExam = userLang === 'ha'
                        ? `❌ Zaɓin da ka yi ba ya ciki. Zaɓi 1 na WAEC, 2 na NECO, ko 3 na NABTEB (ko '0' don sokewa):`
                        : `❌ Invalid choice. Reply 1 for WAEC, 2 for NECO, or 3 for NABTEB (or '0' to cancel):`;
                    return reply(invExam, 'EXAM_SELECT_TYPE', sessionData);
                }

                if (currentBalance < chosenExam.price) {
                    const insBal = userLang === 'ha'
                        ? `⚠️ *Kuɗin da ke cikin Wallet ɗinka bai isa ba!*\n\n• Farashi: *₦${chosenExam.price.toLocaleString()}*\n• Balance ɗinka: *₦${currentBalance.toLocaleString()}*\n\n(Tura '0' don komawa babban menu)`
                        : `⚠️ *Insufficient Wallet Balance!*\n\n• PIN Price: *₦${chosenExam.price.toLocaleString()}*\n• Your Balance: *₦${currentBalance.toLocaleString()}*\n\n(Type '0' for main menu)`;
                    return reply(insBal, 'IDLE', { lang: userLang });
                }

                const promptPhone = userLang === 'ha'
                    ? `📱 Sanya lambar wayar da za a tura wa Exam PIN ɗin:\n_(Misali: 08012345678)_`
                    : `📱 Enter the recipient phone number to receive the Exam PIN via SMS:\n_(e.g. 08012345678)_`;

                return reply(promptPhone, 'EXAM_ENTER_PHONE', {
                    ...sessionData,
                    exam: chosenExam
                });
            }

            if (currentStep === 'EXAM_ENTER_PHONE') {
                let cleanPhone = text.replace(/\D/g, '');
                if (cleanPhone.startsWith('234') && cleanPhone.length === 13) {
                    cleanPhone = '0' + cleanPhone.slice(3);
                } else if (cleanPhone.length === 10 && !cleanPhone.startsWith('0')) {
                    cleanPhone = '0' + cleanPhone;
                }

                if (cleanPhone.length !== 11 || !cleanPhone.startsWith('0')) {
                    const badPhone = userLang === 'ha'
                        ? `❌ Lambar wayar ba daidai ba ce. Sanya lambar waya mai lamba 11 (ko tura '0' don sokewa):`
                        : `❌ Invalid phone number. Please enter a valid 11-digit number (or reply '0' to cancel):`;
                    return reply(badPhone, 'EXAM_ENTER_PHONE', sessionData);
                }

                const exam = sessionData.exam;
                const confirmMsg = userLang === 'ha'
                    ? `📋 *Tabbatar da Siyan Exam PIN:*\n\n• Jarabawa: *${exam.name}*\n• Lambar Waya: *${cleanPhone}*\n• Kuɗi: *₦${exam.price.toLocaleString()}*\n\n🔐 Sanya *Transaction PIN* ɗinka mai lamba 4 don tabbatarwa:\n_(Ko tura '0' don sokewa)_`
                    : `📋 *Confirm Exam PIN Purchase:*\n\n• Exam: *${exam.name}*\n• Phone Number: *${cleanPhone}*\n• Amount: *₦${exam.price.toLocaleString()}*\n\n🔐 Enter your 4-digit *Transaction PIN* to complete:\n_(Or reply '0' to cancel)_`;

                return reply(confirmMsg, 'EXAM_CONFIRM_PIN', {
                    ...sessionData,
                    recipient_phone: cleanPhone
                });
            }

            if (currentStep === 'EXAM_CONFIRM_PIN') {
                const pinRes = await verifyUserPin(supabaseAdmin, userId, text, profile.transaction_pin);
                if (!pinRes.success) {
                    const err = getPinErrorResponse(userLang, pinRes.reason, playStoreLink);
                    if (err.isNotSet) {
                        return reply(err.msg, 'IDLE', { lang: userLang });
                    }
                    return reply(err.msg, 'EXAM_CONFIRM_PIN', sessionData);
                }

                const exam = sessionData.exam;
                const phone = sessionData.recipient_phone;

                const waitMsg = userLang === 'ha'
                    ? `⏳ Ana sarrafa Exam PIN ɗinka na ${exam.name}, da fatan a ɗan jira...`
                    : `⏳ Processing your ${exam.name} PIN, please hold on...`;

                const immediateRes = await reply(waitMsg, 'IDLE', { lang: userLang });

                waitUntil((async () => {
                    try {
                        const res = await fetch(`${supabaseUrl}/functions/v1/bills-payment`, {
                            method: 'POST',
                            headers: {
                                'Authorization': `Bearer ${supabaseServiceKey}`,
                                'Content-Type': 'application/json',
                                'x-internal-service': supabaseServiceKey
                            },
                            body: JSON.stringify({
                                type: 'education',
                                user_id: userId,
                                examType: exam.type,
                                phone: phone,
                                amount: exam.price,
                                requestId: `WA_EXAM_${Date.now()}`
                            })
                        });

                        const data = await res.json().catch(() => ({ success: false, error: "Network error" }));
                        if (data.success) {
                            const pinDetails = data.pin || data.token || data.serial || data.details || "PIN will be delivered via SMS";
                            const succ = userLang === 'ha'
                                ? `✅ *Exam PIN Ya Yi Nasara!* 🎉\n\n🎓 Jarabawa: *${exam.name}*\n🔑 PIN/Token: *${pinDetails}*\n📱 Lamba: *${phone}*\n\n_Mun gode da amfani da Abu Mafhal Sub!_\n\n(Tura '0' don komawa babban menu)`
                                : `✅ *Exam PIN Purchase Successful!* 🎉\n\n🎓 Exam: *${exam.name}*\n🔑 PIN/Token: *${pinDetails}*\n📱 Recipient: *${phone}*\n\n_Thank you for choosing Abu Mafhal Sub!_\n\n(Type '0' for main menu)`;
                            await sendWhatsAppMessage(senderPhone, succ, phoneNumberId, accessToken);
                            safeLogInsert(supabaseAdmin, {
                                phone_number: senderPhone,
                                direction: 'outgoing',
                                message_type: 'text',
                                content: succ
                            });
                        } else {
                            const err = userLang === 'ha'
                                ? `❌ *Transaction bai tafi ba:*\n${data.error || "An samu matsala"}\n\n(Tura '0' don komawa babban menu)`
                                : `❌ *Transaction Failed:*\n${data.error || "An error occurred"}\n\n(Type '0' for main menu)`;
                            await sendWhatsAppMessage(senderPhone, err, phoneNumberId, accessToken);
                            safeLogInsert(supabaseAdmin, {
                                phone_number: senderPhone,
                                direction: 'outgoing',
                                message_type: 'text',
                                content: err
                            });
                        }
                    } catch (_) {
                        const netErr = userLang === 'ha'
                            ? `❌ An samu matsalar sadarwa. Da fatan a sake gwadawa anjima.`
                            : `❌ Connection error. Please try again later.`;
                        await sendWhatsAppMessage(senderPhone, netErr, phoneNumberId, accessToken).catch(() => {});
                    }
                })());

                return immediateRes;
            }

            // 2. Electricity Flow
            if (currentStep === 'ELECTRICITY_SELECT_DISCO') {
                const discoMap: Record<string, string> = {
                    '1': '01', // Abuja
                    '2': '03', // Ibadan
                    '3': '02', // Eko
                    '4': '04', // Ikeja
                    '5': '06', // Kano
                    '6': '08', // Enugu
                    '7': '05'  // Port Harcourt
                };
                const discoCode = discoMap[text];
                if (!discoCode) {
                    const invDisco = userLang === 'ha'
                        ? `❌ Zaɓin da ka yi ba ya ciki. Zaɓi lamba 1 zuwa 7 (ko tura '0' don sokewa):`
                        : `❌ Invalid choice. Select a number from 1 to 7 (or reply '0' to cancel):`;
                    return reply(invDisco, 'ELECTRICITY_SELECT_DISCO', sessionData);
                }

                const promptMeter = userLang === 'ha'
                    ? `🔢 Sanya lambar Meter ɗinka:\n_(Misali: 45012345678)_`
                    : `🔢 Enter your Meter Number:\n_(e.g. 45012345678)_`;

                return reply(promptMeter, 'ELECTRICITY_ENTER_METER', {
                    ...sessionData,
                    disco: discoCode
                });
            }

            if (currentStep === 'ELECTRICITY_ENTER_METER') {
                const meterNo = text.replace(/\D/g, '');
                if (meterNo.length < 8) {
                    const badMeter = userLang === 'ha'
                        ? `❌ Lambar Meter ba ta da inganci. Sake dubawa ka sanya (ko tura '0' don sokewa):`
                        : `❌ Invalid Meter number. Please verify and re-enter (or reply '0' to cancel):`;
                    return reply(badMeter, 'ELECTRICITY_ENTER_METER', sessionData);
                }

                const promptAmt = userLang === 'ha'
                    ? `💰 Sanya adadin kuɗin da kake son siya (₦500 zuwa ₦50,000):\n_(Misali: 2000)_`
                    : `💰 Enter token amount (₦500 to ₦50,000):\n_(e.g. 2000)_`;

                return reply(promptAmt, 'ELECTRICITY_ENTER_AMOUNT', {
                    ...sessionData,
                    meter_no: meterNo
                });
            }

            if (currentStep === 'ELECTRICITY_ENTER_AMOUNT') {
                const amount = parseInt(text.replace(/\D/g, ''), 10);
                if (isNaN(amount) || amount < 500 || amount > 50000) {
                    const badAmt = userLang === 'ha'
                        ? `❌ Mafi ƙanƙanta shine ₦500. Sanya adadi mai kyau (ko tura '0' don sokewa):`
                        : `❌ Minimum amount is ₦500 (max ₦50,000). Please enter a valid amount (or '0' to cancel):`;
                    return reply(badAmt, 'ELECTRICITY_ENTER_AMOUNT', sessionData);
                }

                if (currentBalance < amount) {
                    const insBal = userLang === 'ha'
                        ? `⚠️ Kuɗin Wallet ɗinka bai isa ba! Balance: ₦${currentBalance.toLocaleString()}.\n\n(Tura '0' don babban menu)`
                        : `⚠️ Insufficient wallet balance! Balance: ₦${currentBalance.toLocaleString()}.\n\n(Type '0' for main menu)`;
                    return reply(insBal, 'IDLE', { lang: userLang });
                }

                const confirmMsg = userLang === 'ha'
                    ? `📋 *Tabbatar da Siyan Katin Wuta:*\n\n• Meter: *${sessionData.meter_no}*\n• Kuɗi: *₦${amount.toLocaleString()}*\n\n🔐 Sanya *Transaction PIN* ɗinka mai lamba 4 don biya:\n_(Ko tura '0' don sokewa)_`
                    : `📋 *Confirm Electricity Bill:*\n\n• Meter No: *${sessionData.meter_no}*\n• Amount: *₦${amount.toLocaleString()}*\n\n🔐 Enter your 4-digit *Transaction PIN* to complete payment:\n_(Or reply '0' to cancel)_`;

                return reply(confirmMsg, 'ELECTRICITY_CONFIRM_PIN', {
                    ...sessionData,
                    amount: amount
                });
            }

            if (currentStep === 'ELECTRICITY_CONFIRM_PIN') {
                const pinRes = await verifyUserPin(supabaseAdmin, userId, text, profile.transaction_pin);
                if (!pinRes.success) {
                    const err = getPinErrorResponse(userLang, pinRes.reason, playStoreLink);
                    if (err.isNotSet) {
                        return reply(err.msg, 'IDLE', { lang: userLang });
                    }
                    return reply(err.msg, 'ELECTRICITY_CONFIRM_PIN', sessionData);
                }

                const waitMsg = userLang === 'ha'
                    ? `⏳ Ana sarrafa Token ɗin wutar lantarki, da fatan a ɗan jira...`
                    : `⏳ Generating electricity token, please hold on...`;

                const immediateRes = await reply(waitMsg, 'IDLE', { lang: userLang });

                waitUntil((async () => {
                    try {
                        const res = await fetch(`${supabaseUrl}/functions/v1/bills-payment`, {
                            method: 'POST',
                            headers: {
                                'Authorization': `Bearer ${supabaseServiceKey}`,
                                'Content-Type': 'application/json',
                                'x-internal-service': supabaseServiceKey
                            },
                            body: JSON.stringify({
                                type: 'electricity',
                                user_id: userId,
                                provider: sessionData.disco,
                                meterNumber: sessionData.meter_no,
                                amount: sessionData.amount,
                                phone: profile.phone || senderPhone,
                                requestId: `WA_ELEC_${Date.now()}`
                            })
                        });

                        const data = await res.json().catch(() => ({ success: false, error: "Network error" }));
                        if (data.success) {
                            const token = data.token || data.meter_token || data.mainToken || "Token generated successfully";
                            const succ = userLang === 'ha'
                                ? `✅ *Katin Wuta Ya Yi Nasara!* 🎉\n\n⚡ Token: *${token}*\n🔢 Meter: *${sessionData.meter_no}*\n💰 Kuɗi: *₦${Number(sessionData.amount).toLocaleString()}*\n\n_Mun gode da amfani da Abu Mafhal Sub!_\n\n(Tura '0' don komawa babban menu)`
                                : `✅ *Electricity Bill Successful!* 🎉\n\n⚡ Token: *${token}*\n🔢 Meter No: *${sessionData.meter_no}*\n💰 Amount: *₦${Number(sessionData.amount).toLocaleString()}*\n\n_Thank you for choosing Abu Mafhal Sub!_\n\n(Type '0' for main menu)`;
                            await sendWhatsAppMessage(senderPhone, succ, phoneNumberId, accessToken);
                            safeLogInsert(supabaseAdmin, {
                                phone_number: senderPhone,
                                direction: 'outgoing',
                                message_type: 'text',
                                content: succ
                            });
                        } else {
                            const fail = userLang === 'ha'
                                ? `❌ *Ba a samu nasara ba:*\n${data.error || "An samu matsala"}\n\n(Tura '0' don komawa babban menu)`
                                : `❌ *Payment Failed:*\n${data.error || "An error occurred"}\n\n(Type '0' for main menu)`;
                            await sendWhatsAppMessage(senderPhone, fail, phoneNumberId, accessToken);
                            safeLogInsert(supabaseAdmin, {
                                phone_number: senderPhone,
                                direction: 'outgoing',
                                message_type: 'text',
                                content: fail
                            });
                        }
                    } catch (_) {
                        const netErr = userLang === 'ha'
                            ? `❌ An samu matsalar sadarwa. Da fatan a sake gwadawa anjima.`
                            : `❌ Connection error. Please try again later.`;
                        await sendWhatsAppMessage(senderPhone, netErr, phoneNumberId, accessToken).catch(() => {});
                    }
                })());

                return immediateRes;
            }

            // 3. Cable TV Flow
            if (currentStep === 'CABLE_SELECT_PROVIDER') {
                const provMap: Record<string, { code: string, name: string }> = {
                    '1': { code: '01', name: 'DSTV' },
                    '2': { code: '02', name: 'GOTV' },
                    '3': { code: '03', name: 'STARTIMES' }
                };
                const prov = provMap[text];
                if (!prov) {
                    const invProv = userLang === 'ha'
                        ? `❌ Zaɓi 1 na DSTV, 2 na GOTV, ko 3 na STARTIMES (ko '0' don sokewa):`
                        : `❌ Invalid choice. Reply 1 for DSTV, 2 for GOtv, or 3 for STARTIMES (or '0' to cancel):`;
                    return reply(invProv, 'CABLE_SELECT_PROVIDER', sessionData);
                }

                const promptIuc = userLang === 'ha'
                    ? `📺 Sanya lambar IUC / SmartCard na *${prov.name}*:\n_(Misali: 2012345678)_`
                    : `📺 Enter your *${prov.name}* IUC / SmartCard Number:\n_(e.g. 2012345678)_`;

                return reply(promptIuc, 'CABLE_ENTER_SMARTCARD', {
                    ...sessionData,
                    provider: prov
                });
            }

            if (currentStep === 'CABLE_ENTER_SMARTCARD') {
                const smartCard = text.replace(/\D/g, '');
                if (smartCard.length < 8) {
                    const badCard = userLang === 'ha'
                        ? `❌ Lambar SmartCard ba ta da inganci. Sake gwadawa (ko tura '0' don sokewa):`
                        : `❌ Invalid SmartCard number. Please re-enter (or reply '0' to cancel):`;
                    return reply(badCard, 'CABLE_ENTER_SMARTCARD', sessionData);
                }

                const provCode = sessionData.provider.code;
                let packages: Array<{ id: string, name: string, price: number }> = [];

                if (provCode === '02') { // GOTV
                    packages = [
                        { id: 'gotv-smallie', name: 'GOtv Smallie', price: 1575 },
                        { id: 'gotv-jinja', name: 'GOtv Jinja', price: 3300 },
                        { id: 'gotv-jolli', name: 'GOtv Jolli', price: 4850 },
                        { id: 'gotv-max', name: 'GOtv Max', price: 7200 },
                        { id: 'gotv-supa', name: 'GOtv Supa', price: 9600 }
                    ];
                } else if (provCode === '01') { // DSTV
                    packages = [
                        { id: 'dstv-padi', name: 'DStv Padi', price: 3600 },
                        { id: 'dstv-yanga', name: 'DStv Yanga', price: 5100 },
                        { id: 'dstv-confam', name: 'DStv Confam', price: 9300 },
                        { id: 'dstv-compact', name: 'DStv Compact', price: 15700 }
                    ];
                } else { // STARTIMES
                    packages = [
                        { id: 'nova', name: 'Nova Bouquet', price: 1700 },
                        { id: 'basic', name: 'Basic Bouquet', price: 3300 },
                        { id: 'classic', name: 'Classic Bouquet', price: 5000 }
                    ];
                }

                let pkgList = userLang === 'ha'
                    ? `📦 *Zaɓi Package na ${sessionData.provider.name}:*\n`
                    : `📦 *Select ${sessionData.provider.name} Package:*\n`;

                packages.forEach((pkg, idx) => {
                    pkgList += `\n${idx + 1}️⃣ ${pkg.name} - *₦${pkg.price.toLocaleString()}*`;
                });
                pkgList += userLang === 'ha'
                    ? `\n\n(Tura lambar package ɗin da kake so, ko '0' don sokewa)`
                    : `\n\n(Reply with package number 1-${packages.length}, or '0' to cancel)`;

                return reply(pkgList, 'CABLE_SELECT_PACKAGE', {
                    ...sessionData,
                    smart_card: smartCard,
                    packages: packages
                });
            }

            if (currentStep === 'CABLE_SELECT_PACKAGE') {
                const packages = sessionData.packages || [];
                const pkgIndex = parseInt(text, 10) - 1;

                if (isNaN(pkgIndex) || pkgIndex < 0 || pkgIndex >= packages.length) {
                    const invPkg = userLang === 'ha'
                        ? `❌ Zaɓi lamba daga 1 zuwa ${packages.length} (ko tura '0' don sokewa):`
                        : `❌ Invalid choice. Select a number from 1 to ${packages.length} (or '0' to cancel):`;
                    return reply(invPkg, 'CABLE_SELECT_PACKAGE', sessionData);
                }

                const selectedPkg = packages[pkgIndex];
                if (currentBalance < selectedPkg.price) {
                    const insBal = userLang === 'ha'
                        ? `⚠️ Kuɗin Wallet ɗinka bai isa ba! Farashi: ₦${selectedPkg.price.toLocaleString()}, Balance ɗinka: ₦${currentBalance.toLocaleString()}.\n\n(Tura '0' don babban menu)`
                        : `⚠️ Insufficient wallet balance! Cost: ₦${selectedPkg.price.toLocaleString()}, Balance: ₦${currentBalance.toLocaleString()}.\n\n(Type '0' for main menu)`;
                    return reply(insBal, 'IDLE', { lang: userLang });
                }

                const confirmMsg = userLang === 'ha'
                    ? `📋 *Tabbatar da Biyan Cable TV:*\n\n• Mai Ba Da Sabis: *${sessionData.provider.name}*\n• SmartCard/IUC: *${sessionData.smart_card}*\n• Package: *${selectedPkg.name}*\n• Kuɗi: *₦${selectedPkg.price.toLocaleString()}*\n\n🔐 Sanya *Transaction PIN* ɗinka mai lamba 4 don tabbatarwa:\n_(Ko tura '0' don sokewa)_`
                    : `📋 *Confirm Cable TV Subscription:*\n\n• Provider: *${sessionData.provider.name}*\n• SmartCard/IUC: *${sessionData.smart_card}*\n• Package: *${selectedPkg.name}*\n• Amount: *₦${selectedPkg.price.toLocaleString()}*\n\n🔐 Enter your 4-digit *Transaction PIN* to complete:\n_(Or reply '0' to cancel)_`;

                return reply(confirmMsg, 'CABLE_CONFIRM_PIN', {
                    ...sessionData,
                    selected_pkg: selectedPkg
                });
            }

            if (currentStep === 'CABLE_CONFIRM_PIN') {
                const pinRes = await verifyUserPin(supabaseAdmin, userId, text, profile.transaction_pin);
                if (!pinRes.success) {
                    const err = getPinErrorResponse(userLang, pinRes.reason, playStoreLink);
                    if (err.isNotSet) {
                        return reply(err.msg, 'IDLE', { lang: userLang });
                    }
                    return reply(err.msg, 'CABLE_CONFIRM_PIN', sessionData);
                }

                const pkg = sessionData.selected_pkg;
                const waitMsg = userLang === 'ha'
                    ? `⏳ Ana kunna sub ɗinka na ${sessionData.provider.name}, da fatan a ɗan jira...`
                    : `⏳ Activating your ${sessionData.provider.name} subscription, please hold on...`;

                const immediateRes = await reply(waitMsg, 'IDLE', { lang: userLang });

                waitUntil((async () => {
                    try {
                        const res = await fetch(`${supabaseUrl}/functions/v1/bills-payment`, {
                            method: 'POST',
                            headers: {
                                'Authorization': `Bearer ${supabaseServiceKey}`,
                                'Content-Type': 'application/json',
                                'x-internal-service': supabaseServiceKey
                            },
                            body: JSON.stringify({
                                type: 'tv',
                                user_id: userId,
                                provider: sessionData.provider.code,
                                smartCard: sessionData.smart_card,
                                packageId: pkg.id,
                                amount: pkg.price,
                                phone: profile.phone || senderPhone,
                                requestId: `WA_TV_${Date.now()}`
                            })
                        });

                        const data = await res.json().catch(() => ({ success: false, error: "Network error" }));
                        if (data.success) {
                            const succ = userLang === 'ha'
                                ? `✅ *Biyan Cable TV Ya Yi Nasara!* 🎉\n\n📺 TV: *${sessionData.provider.name}*\n📦 Package: *${pkg.name}*\n🔢 SmartCard: *${sessionData.smart_card}*\n💰 Kuɗi: *₦${Number(pkg.price).toLocaleString()}*\n\n_Mun gode da amfani da Abu Mafhal Sub!_\n\n(Tura '0' don komawa babban menu)`
                                : `✅ *Cable TV Subscription Successful!* 🎉\n\n📺 TV: *${sessionData.provider.name}*\n📦 Package: *${pkg.name}*\n🔢 SmartCard: *${sessionData.smart_card}*\n💰 Amount: *₦${Number(pkg.price).toLocaleString()}*\n\n_Thank you for choosing Abu Mafhal Sub!_\n\n(Type '0' for main menu)`;
                            await sendWhatsAppMessage(senderPhone, succ, phoneNumberId, accessToken);
                            safeLogInsert(supabaseAdmin, {
                                phone_number: senderPhone,
                                direction: 'outgoing',
                                message_type: 'text',
                                content: succ
                            });
                        } else {
                            const fail = userLang === 'ha'
                                ? `❌ *Ba a samu nasara ba:*\n${data.error || "An samu matsala"}\n\n(Tura '0' don komawa babban menu)`
                                : `❌ *Subscription Failed:*\n${data.error || "An error occurred"}\n\n(Type '0' for main menu)`;
                            await sendWhatsAppMessage(senderPhone, fail, phoneNumberId, accessToken);
                            safeLogInsert(supabaseAdmin, {
                                phone_number: senderPhone,
                                direction: 'outgoing',
                                message_type: 'text',
                                content: fail
                            });
                        }
                    } catch (_) {
                        const netErr = userLang === 'ha'
                            ? `❌ An samu matsalar sadarwa. Da fatan a sake gwadawa anjima.`
                            : `❌ Connection error. Please try again later.`;
                        await sendWhatsAppMessage(senderPhone, netErr, phoneNumberId, accessToken).catch(() => {});
                    }
                })());

                return immediateRes;
            }

            // -------------------------------------------------------------
            // H. NIN SERVICES WORKFLOW (Verification & Official Slips)
            // -------------------------------------------------------------
            if (currentStep === 'NIN_SELECT_TYPE') {
                const choice = text.trim();
                const livePrices = sessionData.nin_prices || await getLiveNINPricing(supabaseAdmin);
                let fee = livePrices.verification;
                let serviceType = 'nin_verification';
                let serviceLabelEn = 'NIN Verification & Lookup';
                let serviceLabelHa = 'Binciken Lambar NIN';

                if (choice === '1') {
                    fee = livePrices.verification;
                    serviceType = 'nin_verification';
                    serviceLabelEn = 'NIN Verification & Lookup';
                    serviceLabelHa = 'Binciken Lambar NIN';
                } else if (choice === '2') {
                    fee = livePrices.standard;
                    serviceType = 'nin_standard_slip';
                    serviceLabelEn = 'Standard NIN Slip';
                    serviceLabelHa = 'Standard NIN Slip';
                } else if (choice === '3') {
                    fee = livePrices.premium;
                    serviceType = 'nin_premium_slip';
                    serviceLabelEn = 'Premium Plastic NIN Slip';
                    serviceLabelHa = 'Premium Plastic NIN Slip';
                } else {
                    const inv = userLang === 'ha'
                        ? `❌ Zaɓi bai dace ba.\n\nZaɓi:\n1️⃣ Binciken NIN (₦${livePrices.verification.toLocaleString()})\n2️⃣ Standard Slip (₦${livePrices.standard.toLocaleString()})\n3️⃣ Premium Plastic Slip (₦${livePrices.premium.toLocaleString()})\n\n(Tura 1-3 ko '0' don sokewa):`
                        : `❌ Invalid choice.\n\nSelect:\n1️⃣ NIN Verification (₦${livePrices.verification.toLocaleString()})\n2️⃣ Standard Slip (₦${livePrices.standard.toLocaleString()})\n3️⃣ Premium Plastic Slip (₦${livePrices.premium.toLocaleString()})\n\n(Reply 1-3 or '0' to cancel):`;
                    return reply(inv, 'NIN_SELECT_TYPE', sessionData);
                }

                const enterMsg = userLang === 'ha'
                    ? `🪪 *${serviceLabelHa}*\nKuɗi: *₦${fee}*\n\nDa fatan a tura lambar NIN mai lamba 11 (ko lambar wayar da aka yi NIN da ita mai lamba 11):\n\n(Tura '0' don sokewa)`
                    : `🪪 *${serviceLabelEn}*\nFee: *₦${fee}*\n\nPlease send the 11-digit NIN (or the 11-digit phone number linked to NIN):\n\n(Reply '0' to cancel)`;

                return reply(enterMsg, 'NIN_ENTER_NUMBER', {
                    ...sessionData,
                    nin_type: serviceType,
                    nin_label: userLang === 'ha' ? serviceLabelHa : serviceLabelEn,
                    nin_price: fee
                });
            }

            if (currentStep === 'NIN_ENTER_NUMBER') {
                const cleaned = text.replace(/\D/g, '');
                if (cleaned.length !== 11) {
                    const invNin = userLang === 'ha'
                        ? `❌ Lambar NIN ko lambar waya dole ne ta kasance lamba 11 cif.\n\nDa fatan ka sake turawa a daidai (ko tura '0' don sokewa):`
                        : `❌ NIN or phone number must be exactly 11 digits.\n\nPlease provide a valid 11-digit number (or type '0' to cancel):`;
                    return reply(invNin, 'NIN_ENTER_NUMBER', sessionData);
                }

                const confirmMsg = userLang === 'ha'
                    ? `🔐 *Tabbatar da Binciken NIN*\n\n• Sabis: *${sessionData.nin_label}*\n• Lambar: *${cleaned}*\n• Kuɗi: *₦${sessionData.nin_price}*\n\nShigar da lambar PIN ɗinka ta sirri (4-digit PIN) don biya da kammalawa:\n\n(Tura '0' don sokewa)`
                    : `🔐 *Confirm NIN Service*\n\n• Service: *${sessionData.nin_label}*\n• Number: *${cleaned}*\n• Fee: *₦${sessionData.nin_price}*\n\nEnter your 4-digit Transaction PIN to complete:\n\n(Type '0' to cancel)`;

                return reply(confirmMsg, 'NIN_CONFIRM_PIN', {
                    ...sessionData,
                    nin_number: cleaned
                });
            }

            if (currentStep === 'NIN_PROCESSING' || currentStep === 'BVN_PROCESSING') {
                console.log(`[WhatsApp Bot] Request already in progress for ${senderPhone}. Ignoring concurrent retry.`);
                return new Response(JSON.stringify({ status: "processing_in_progress" }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200
                });
            }

            if (currentStep === 'NIN_CONFIRM_PIN') {
                const pinRes = await verifyUserPin(supabaseAdmin, userId, text, profile.transaction_pin);
                if (!pinRes.success) {
                    const err = getPinErrorResponse(userLang, pinRes.reason, playStoreLink);
                    if (err.isNotSet) {
                        return reply(err.msg, 'IDLE', { lang: userLang });
                    }
                    return reply(err.msg, 'NIN_CONFIRM_PIN', sessionData);
                }

                // 🛡️ ATOMIC LOCK: Immediately update step to NIN_PROCESSING so Meta retry cannot execute double
                await supabaseAdmin
                    .from('whatsapp_bot_sessions')
                    .update({
                        step: 'NIN_PROCESSING',
                        last_interaction: new Date().toISOString()
                    })
                    .eq('phone_number', senderPhone);

                // Map requested service to SKB searchType and slipType
                let searchType = 'nin-standard';
                let slipType = 'STANDARD';
                if (sessionData.nin_type === 'nin_premium_slip') {
                    searchType = 'nin-premium';
                    slipType = 'PREMIUM';
                } else if (sessionData.nin_type === 'nin_verification') {
                    searchType = 'nin';
                    slipType = 'BASIC';
                }

                // Invoke verify-nin edge function with service role & userId
                const { data: verResult, error: verFuncError } = await supabaseAdmin.functions.invoke('verify-nin', {
                    body: {
                        searchType,
                        searchValue: sessionData.nin_number,
                        slip_type: slipType,
                        user_id: userId
                    }
                });

                if (verFuncError || verResult?.error || !verResult?.data) {
                    const errReason = verFuncError?.message || verResult?.error || 'Ba a sami bayanin wannan lambar NIN ɗin ba.';
                    const failMsg = userLang === 'ha'
                        ? `❌ *Binciken NIN Bai Yi Nasara Ba*\n\nDalili: *${errReason}*\n\nKada ka damu, ba a caje kuɗin asusunka ba.\n\n(Tura '0' don komawa babban menu)`
                        : `❌ *NIN Verification Failed*\n\nReason: *${errReason}*\n\nYour wallet balance was not charged.\n\n(Type '0' for main menu)`;
                    return reply(failMsg, 'IDLE', { lang: userLang });
                }

                const person = verResult.data?.data || verResult.data || {};
                const fn = person.firstname || person.first_name || person.firstName || '';
                const mn = person.middlename || person.middle_name || person.middleName || '';
                const ln = person.surname || person.lastname || person.lastName || '';
                const fullName = [fn, mn, ln].filter(Boolean).join(' ').trim().toUpperCase() || person.name || person.holder_name || 'NIN HOLDER';
                const ninNum = person.nin || person.number || sessionData.nin_number;
                const dob = person.dob || person.birthdate || person.dateOfBirth || person.birth_date || 'N/A';
                const gender = String(person.gender || person.sex || '').toUpperCase() === 'M' ? 'Namiji (Male)' : (String(person.gender || person.sex || '').toUpperCase() === 'F' ? 'Mace (Female)' : (person.gender || 'N/A'));
                const phone = person.phone || person.telephoneno || person.phone_number || 'N/A';
                const state = person.state || person.residence_state || person.birthstate || person.origin_state || 'N/A';
                const lga = person.lga || person.residence_lga || person.birthlga || person.origin_lga || 'N/A';
                const trackingId = person.tracking_id || person.trackingId || person.trackingID || 'N/A';
                const slipUrl = verResult.data?.slip_url || verResult.data?.download_url || person.slip_url || (String(person.slip || '').startsWith('http') ? person.slip : '');

                // Fetch updated wallet balance
                const { data: upProfile } = await supabaseAdmin.from('profiles').select('balance').eq('id', userId).maybeSingle();
                const newBalance = upProfile?.balance ?? currentBalance;

                const successMsg = userLang === 'ha'
                    ? `✅ *Aikin NIN Ya Kammala Cikin Nasara!* 🎉\n\n🪪 *BAYANAN SLIP (NIN SLIP DETAILS):*\n• Cikakken Suna: *${fullName}*\n• Lambar NIN: *${ninNum}*\n• Ranar Haihuwa: *${dob}*\n• Jinsi: *${gender}*\n• Lambar Waya: *${phone}*\n• Jiha & LGA: *${state} / ${lga}*\n• Tracking ID: *${trackingId}*\n\n💳 *Bayanin Kuɗi:*\n• Sabon Balance: *₦${Number(newBalance).toLocaleString()}*\n\n${slipUrl ? `📄 *Saukar da Cikakken Slip (PDF):*\n${slipUrl}\n\n` : ''}📱 *Duba dukkan bayanai a History:*\n${webBaseUrl}/history\n\n(Tura '0' don babban menu)`
                    : `✅ *NIN Service Completed Successfully!* 🎉\n\n🪪 *NIN SLIP DETAILS:*\n• Full Name: *${fullName}*\n• NIN Number: *${ninNum}*\n• Date of Birth: *${dob}*\n• Gender: *${gender}*\n• Phone: *${phone}*\n• State & LGA: *${state} / ${lga}*\n• Tracking ID: *${trackingId}*\n\n💳 *Account Status:*\n• New Balance: *₦${Number(newBalance).toLocaleString()}*\n\n${slipUrl ? `📄 *Download Official Slip (PDF):*\n${slipUrl}\n\n` : ''}📱 *View All in History:*\n${webBaseUrl}/history\n\n(Type '0' for main menu)`;

                // 🚀 Send official PDF Document directly to WhatsApp (Fixed senderPhone)
                if (slipUrl && phoneNumberId && accessToken) {
                    await sendWhatsAppMedia(senderPhone, slipUrl, `Official NIN Slip - ${fullName}`, `NIN_Slip_${ninNum}.pdf`, 'document', phoneNumberId, accessToken).catch((e) => console.warn('WA document send error:', e));
                }

                return reply(successMsg, 'IDLE', { lang: userLang });
            }

            // -------------------------------------------------------------
            // I. BVN SERVICES WORKFLOW (Validation & Plastic Slips)
            // -------------------------------------------------------------
            if (currentStep === 'BVN_SELECT_TYPE') {
                const choice = text.trim();
                const liveBvnPrices = sessionData.bvn_prices || await getLiveBVNPricing(supabaseAdmin);
                let fee = liveBvnPrices.verification;
                let serviceLabelEn = 'BVN Validation & Details';
                let serviceLabelHa = 'Binciken Lambar BVN';

                if (choice === '1') {
                    fee = liveBvnPrices.verification;
                    serviceLabelEn = 'BVN Validation & Details';
                    serviceLabelHa = 'Binciken Lambar BVN';
                } else if (choice === '2') {
                    fee = liveBvnPrices.slip;
                    serviceLabelEn = 'BVN Premium Plastic Slip';
                    serviceLabelHa = 'BVN Plastic Card Slip';
                } else {
                    const inv = userLang === 'ha'
                        ? `❌ Zaɓi bai dace ba.\n\nZaɓi:\n1️⃣ Binciken BVN (₦${liveBvnPrices.verification.toLocaleString()})\n2️⃣ BVN Plastic Card Slip (₦${liveBvnPrices.slip.toLocaleString()})\n\n(Tura 1 ko 2, ko '0' don sokewa):`
                        : `❌ Invalid choice.\n\nSelect:\n1️⃣ BVN Verification (₦${liveBvnPrices.verification.toLocaleString()})\n2️⃣ BVN Premium Card Slip (₦${liveBvnPrices.slip.toLocaleString()})\n\n(Reply 1 or 2, or '0' to cancel):`;
                    return reply(inv, 'BVN_SELECT_TYPE', sessionData);
                }

                const enterMsg = userLang === 'ha'
                    ? `🔍 *${serviceLabelHa}*\nKuɗi: *₦${fee}*\n\nDa fatan a tura lambar BVN mai lamba 11 cif:\n\n(Tura '0' don sokewa)`
                    : `🔍 *${serviceLabelEn}*\nFee: *₦${fee}*\n\nPlease send the 11-digit BVN number:\n\n(Reply '0' to cancel)`;

                return reply(enterMsg, 'BVN_ENTER_NUMBER', {
                    ...sessionData,
                    bvn_price: fee,
                    bvn_label: userLang === 'ha' ? serviceLabelHa : serviceLabelEn
                });
            }

            if (currentStep === 'BVN_ENTER_NUMBER') {
                const cleaned = text.replace(/\D/g, '');
                if (cleaned.length !== 11) {
                    const invBvn = userLang === 'ha'
                        ? `❌ Lambar BVN dole ne ta kasance lamba 11 cif.\n\nDa fatan a sake shigar da ingantacciyar lambar BVN (ko tura '0' don sokewa):`
                        : `❌ BVN number must be exactly 11 digits.\n\nPlease provide a valid 11-digit BVN (or type '0' to cancel):`;
                    return reply(invBvn, 'BVN_ENTER_NUMBER', sessionData);
                }

                const confirmMsg = userLang === 'ha'
                    ? `🔐 *Tabbatar da Binciken BVN*\n\n• Sabis: *${sessionData.bvn_label}*\n• Lambar BVN: *${cleaned}*\n• Kuɗi: *₦${sessionData.bvn_price}*\n\nShigar da lambar PIN ɗinka ta sirri (4-digit PIN) don kammalawa:\n\n(Tura '0' don sokewa)`
                    : `🔐 *Confirm BVN Verification*\n\n• Service: *${sessionData.bvn_label}*\n• BVN: *${cleaned}*\n• Fee: *₦${sessionData.bvn_price}*\n\nEnter your 4-digit Transaction PIN to complete:\n\n(Type '0' to cancel)`;

                return reply(confirmMsg, 'BVN_CONFIRM_PIN', {
                    ...sessionData,
                    bvn_number: cleaned
                });
            }

            if (currentStep === 'BVN_CONFIRM_PIN') {
                const pinRes = await verifyUserPin(supabaseAdmin, userId, text, profile.transaction_pin);
                if (!pinRes.success) {
                    const err = getPinErrorResponse(userLang, pinRes.reason, playStoreLink);
                    if (err.isNotSet) {
                        return reply(err.msg, 'IDLE', { lang: userLang });
                    }
                    return reply(err.msg, 'BVN_CONFIRM_PIN', sessionData);
                }

                // 🛡️ ATOMIC LOCK: Immediately update step to BVN_PROCESSING so Meta retry cannot execute double
                await supabaseAdmin
                    .from('whatsapp_bot_sessions')
                    .update({
                        step: 'BVN_PROCESSING',
                        last_interaction: new Date().toISOString()
                    })
                    .eq('phone_number', senderPhone);

                const isPremiumSlip = String(sessionData.bvn_label || '').toLowerCase().includes('card') || String(sessionData.bvn_label || '').toLowerCase().includes('slip');
                const searchType = isPremiumSlip ? 'bvn-slip' : 'bvn';
                const slipType = isPremiumSlip ? 'PREMIUM' : 'STANDARD';

                // Invoke verify-nin edge function with service role & userId
                const { data: bvnResult, error: bvnFuncError } = await supabaseAdmin.functions.invoke('verify-nin', {
                    body: {
                        searchType,
                        searchValue: sessionData.bvn_number,
                        slip_type: slipType,
                        user_id: userId
                    }
                });

                if (bvnFuncError || bvnResult?.error || !bvnResult?.data) {
                    const errReason = bvnFuncError?.message || bvnResult?.error || 'Ba a sami bayanin wannan lambar BVN ɗin ba.';
                    const failMsg = userLang === 'ha'
                        ? `❌ *Binciken BVN Bai Yi Nasara Ba*\n\nDalili: *${errReason}*\n\nKada ka damu, ba a caje kuɗin asusunka ba.\n\n(Tura '0' don komawa babban menu)`
                        : `❌ *BVN Verification Failed*\n\nReason: *${errReason}*\n\nYour wallet balance was not charged.\n\n(Type '0' for main menu)`;
                    return reply(failMsg, 'IDLE', { lang: userLang });
                }

                const bvnPerson = bvnResult.data?.data || bvnResult.data || {};
                const fn = bvnPerson.firstname || bvnPerson.first_name || bvnPerson.firstName || '';
                const mn = bvnPerson.middlename || bvnPerson.middle_name || bvnPerson.middleName || '';
                const ln = bvnPerson.surname || bvnPerson.lastname || bvnPerson.lastName || '';
                const fullName = [fn, mn, ln].filter(Boolean).join(' ').trim().toUpperCase() || bvnPerson.name || bvnPerson.holder_name || 'BVN HOLDER';
                const bvnNum = bvnPerson.bvn || sessionData.bvn_number;
                const dob = bvnPerson.dob || bvnPerson.birthdate || bvnPerson.dateOfBirth || 'N/A';
                const phone = bvnPerson.phone || bvnPerson.phoneNumber || bvnPerson.mobile || 'N/A';
                const gender = String(bvnPerson.gender || '').toUpperCase() === 'M' ? 'Namiji (Male)' : (String(bvnPerson.gender || '').toUpperCase() === 'F' ? 'Mace (Female)' : (bvnPerson.gender || 'N/A'));
                const bank = bvnPerson.registration_date || bvnPerson.enrollment_bank || bvnPerson.bank || 'N/A';
                const slipUrl = bvnResult.data?.slip_url || bvnResult.data?.download_url || bvnPerson.slip_url || (String(bvnPerson.slip || '').startsWith('http') ? bvnPerson.slip : '');

                // Fetch latest wallet balance
                const { data: upProfile } = await supabaseAdmin.from('profiles').select('balance').eq('id', userId).maybeSingle();
                const newBalance = upProfile?.balance ?? currentBalance;

                const successMsg = userLang === 'ha'
                    ? `✅ *Binciken BVN Ya Kammala Cikin Nasara!* 🎉\n\n🔍 *BAYANAN BVN (BVN SLIP DETAILS):*\n• Cikakken Suna: *${fullName}*\n• Lambar BVN: *${bvnNum}*\n• Ranar Haihuwa: *${dob}*\n• Lambar Waya: *${phone}*\n• Jinsi: *${gender}*\n• Banki / Ranar Rijista: *${bank}*\n\n💳 *Bayanin Kuɗi:*\n• Sabon Balance: *₦${Number(newBalance).toLocaleString()}*\n\n${slipUrl ? `📄 *Saukar da Cikakken BVN Slip (PDF):*\n${slipUrl}\n\n` : ''}📱 *Duba dukkan bayanai a History:*\n${webBaseUrl}/history\n\n(Tura '0' don babban menu)`
                    : `✅ *BVN Verification Successful!* 🎉\n\n🔍 *BVN SLIP DETAILS:*\n• Full Name: *${fullName}*\n• BVN Number: *${bvnNum}*\n• Date of Birth: *${dob}*\n• Phone Number: *${phone}*\n• Gender: *${gender}*\n• Bank / Enrollment: *${bank}*\n\n💳 *Account Status:*\n• New Balance: *₦${Number(newBalance).toLocaleString()}*\n\n${slipUrl ? `📄 *Download Official BVN Slip (PDF):*\n${slipUrl}\n\n` : ''}📱 *View All in History:*\n${webBaseUrl}/history\n\n(Type '0' for main menu)`;

                // 🚀 Send official PDF Document directly to WhatsApp (Fixed senderPhone)
                if (slipUrl && phoneNumberId && accessToken) {
                    await sendWhatsAppMedia(senderPhone, slipUrl, `Official BVN Slip - ${fullName}`, `BVN_Slip_${bvnNum}.pdf`, 'document', phoneNumberId, accessToken).catch((e) => console.warn('WA document send error:', e));
                }

                return reply(successMsg, 'IDLE', { lang: userLang });
            }

            // -------------------------------------------------------------
            // J. CAC REGISTRATION WORKFLOW (Interactive Business Filing)
            // -------------------------------------------------------------
            if (currentStep === 'CAC_SELECT_TYPE') {
                const choice = text.trim();
                const liveCacPrices = sessionData.cac_prices || await getLiveCACPricing(supabaseAdmin);
                let fee = liveCacPrices.business_name;
                let typeKey = 'business_name';
                let typeTitleEn = 'Business Name (Enterprise / Ventures)';
                let typeTitleHa = 'Sunan Kasuwanci (Business Name / Ventures)';

                if (choice === '1') {
                    fee = liveCacPrices.business_name;
                    typeKey = 'business_name';
                    typeTitleEn = 'Business Name (Enterprise / Ventures)';
                    typeTitleHa = 'Sunan Kasuwanci (Business Name / Ventures)';
                } else if (choice === '2') {
                    fee = liveCacPrices.ltd;
                    typeKey = 'company_llc';
                    typeTitleEn = 'Limited Liability Company (LLC / LTD)';
                    typeTitleHa = 'Kamfani Mai Iyaka (Company LLC / LTD)';
                } else if (choice === '3') {
                    fee = liveCacPrices.incorporated_trustee;
                    typeKey = 'ngo_trustee';
                    typeTitleEn = 'NGO / Incorporated Trustees / Association';
                    typeTitleHa = 'Ƙungiya / Masallaci / NGO (Incorporated Trustees)';
                } else {
                    const inv = userLang === 'ha'
                        ? `❌ Zaɓi bai dace ba.\n\nZaɓi:\n1️⃣ Business Name (₦${liveCacPrices.business_name.toLocaleString()})\n2️⃣ Company LLC (₦${liveCacPrices.ltd.toLocaleString()})\n3️⃣ NGO / Association (₦${liveCacPrices.incorporated_trustee.toLocaleString()})\n\n(Tura 1, 2, ko 3, ko '0' don sokewa):`
                        : `❌ Invalid choice.\n\nSelect:\n1️⃣ Business Name (₦${liveCacPrices.business_name.toLocaleString()})\n2️⃣ Company LLC (₦${liveCacPrices.ltd.toLocaleString()})\n3️⃣ NGO / Association (₦${liveCacPrices.incorporated_trustee.toLocaleString()})\n\n(Reply 1, 2, or 3, or '0' to cancel):`;
                    return reply(inv, 'CAC_SELECT_TYPE', sessionData);
                }

                const namesPrompt = userLang === 'ha'
                    ? `📝 *${typeTitleHa}*\nFarashi: *₦${fee.toLocaleString()}*\n\nDa fatan a tura sunaye guda biyu (2) da kake son rijista da su don tantance samunsu a CAC (misali:\n1. Abu Mafhal Agro Ventures\n2. Abu Mafhal Farms):\n\n(Tura '0' don sokewa)`
                    : `📝 *${typeTitleEn}*\nPrice: *₦${fee.toLocaleString()}*\n\nPlease reply with 2 proposed business names for CAC availability search (e.g.:\n1. Abu Mafhal Agro Ventures\n2. Abu Mafhal Farms):\n\n(Type '0' to cancel)`;

                return reply(namesPrompt, 'CAC_ENTER_NAMES', {
                    ...sessionData,
                    cac_type: typeKey,
                    cac_title: userLang === 'ha' ? typeTitleHa : typeTitleEn,
                    cac_price: fee
                });
            }

            if (currentStep === 'CAC_ENTER_NAMES') {
                const namesInput = text.trim();
                if (namesInput.length < 3) {
                    const inv = userLang === 'ha'
                        ? `❌ Da fatan a rubuta sunayen kasuwancin da kake so a sarari:\n(Misali: 1. Dan Sani Global, 2. Dan Sani Integrated)`
                        : `❌ Please enter valid proposed business names:\n(e.g.: 1. Dan Sani Global, 2. Dan Sani Integrated)`;
                    return reply(inv, 'CAC_ENTER_NAMES', sessionData);
                }

                const naturePrompt = userLang === 'ha'
                    ? `💼 *Nau'in Kasuwanci (Nature of Business)*\n\nMenene ainihin abin da kasuwancin zai riƙa yi? (Misali: General Merchandise, Farming & Livestock, ICT & Software, POS & Agency Banking, Sayar da Hatsi):\n\n(Tura '0' don sokewa)`
                    : `💼 *Nature of Business / Objectives*\n\nWhat is the primary business activity? (e.g.: General Merchandise, Farming & Agriculture, ICT & Software, POS Agency, Grain Trading):\n\n(Type '0' to cancel)`;

                return reply(naturePrompt, 'CAC_ENTER_NATURE', {
                    ...sessionData,
                    cac_names: namesInput
                });
            }

            if (currentStep === 'CAC_ENTER_NATURE') {
                const natureInput = text.trim();
                if (natureInput.length < 3) {
                    const inv = userLang === 'ha'
                        ? `❌ Da fatan ka bayyana aikin kasuwancin a sarari (ko tura '0' don sokewa):`
                        : `❌ Please provide the business description (or type '0' to cancel):`;
                    return reply(inv, 'CAC_ENTER_NATURE', sessionData);
                }

                const directorPrompt = userLang === 'ha'
                    ? `👤 *Bayanin Mai Kasuwanci (Proprietor / Director)*\n\nDa fatan a tura: Cikakken Suna, Lambar Waya, da Lambar NIN (Misali: Muhammad Sani, 08012345678, 12345678901):\n\n(Tura '0' don sokewa)`
                    : `👤 *Proprietor / Director Details*\n\nPlease reply with: Full Name, Phone Number, and NIN (e.g.: Muhammad Sani, 08012345678, 12345678901):\n\n(Type '0' to cancel)`;

                return reply(directorPrompt, 'CAC_ENTER_DIRECTOR', {
                    ...sessionData,
                    cac_nature: natureInput
                });
            }

            if (currentStep === 'CAC_ENTER_DIRECTOR') {
                const directorInput = text.trim();
                if (directorInput.length < 4) {
                    const inv = userLang === 'ha'
                        ? `❌ Da fatan a rubuta cikakken bayanin mai kasuwanci (Suna, Waya, NIN):`
                        : `❌ Please enter proprietor details (Name, Phone, NIN):`;
                    return reply(inv, 'CAC_ENTER_DIRECTOR', sessionData);
                }

                const confirmMsg = userLang === 'ha'
                    ? `🏢 *Tabbatar da Fara Rijistar CAC*\n\n• Nau'i: *${sessionData.cac_title}*\n• Farashi: *₦${Number(sessionData.cac_price).toLocaleString()}*\n• Sunaye: *${sessionData.cac_names}*\n• Aiki: *${sessionData.cac_nature}*\n• Mai Rijista: *${directorInput}*\n\nShigar da lambar PIN ɗinka ta sirri (4-digit PIN) don biya da miƙa buƙatar ga masananmu na CAC:\n\n(Tura '0' don sokewa)`
                    : `🏢 *Confirm CAC Registration Filing*\n\n• Type: *${sessionData.cac_title}*\n• Amount: *₦${Number(sessionData.cac_price).toLocaleString()}*\n• Proposed Names: *${sessionData.cac_names}*\n• Objectives: *${sessionData.cac_nature}*\n• Proprietor: *${directorInput}*\n\nEnter your 4-digit Transaction PIN to confirm deposit and initiate registration:\n\n(Type '0' to cancel)`;

                return reply(confirmMsg, 'CAC_CONFIRM_PIN', {
                    ...sessionData,
                    cac_director: directorInput
                });
            }

            if (currentStep === 'CAC_CONFIRM_PIN') {
                const pinRes = await verifyUserPin(supabaseAdmin, userId, text, profile.transaction_pin);
                if (!pinRes.success) {
                    const err = getPinErrorResponse(userLang, pinRes.reason, playStoreLink);
                    if (err.isNotSet) {
                        return reply(err.msg, 'IDLE', { lang: userLang });
                    }
                    return reply(err.msg, 'CAC_CONFIRM_PIN', sessionData);
                }

                const fee = Number(sessionData.cac_price || 18500);
                if (currentBalance < fee) {
                    const lowBal = userLang === 'ha'
                        ? `⚠️ Kuɗin asusunka bai isa ba don yin wannan rijistar CAC.\n\n💳 Balance: *₦${currentBalance.toLocaleString()}*\n💵 Kuɗin Rijista: *₦${fee.toLocaleString()}*\n\nDa fatan a zuba kuɗi a asusunka:\n📱 *Manhajar Android:* ${playStoreLink}\n🌐 *Shafin Gizo:* ${webBaseUrl}/wallet`
                        : `⚠️ Insufficient wallet balance for CAC Registration.\n\n💳 Balance: *₦${currentBalance.toLocaleString()}*\n💵 CAC Fee: *₦${fee.toLocaleString()}*\n\nPlease fund your wallet to proceed:\n📱 *Mobile App:* ${playStoreLink}\n🌐 *Web Portal:* ${webBaseUrl}/wallet`;
                    return reply(lowBal, 'IDLE', { lang: userLang });
                }

                // Deduct balance
                const newBalance = currentBalance - fee;
                await supabaseAdmin.from('profiles').update({ balance: newBalance }).eq('id', userId);

                const trackId = `CAC-2026-${Math.floor(1000 + Math.random() * 9000)}`;

                // Log transaction
                await supabaseAdmin.from('transactions').insert({
                    user_id: userId,
                    type: 'cac_registration',
                    amount: fee,
                    status: 'success',
                    description: `CAC Registration (${sessionData.cac_title}) - ${trackId}`,
                    reference: trackId
                });

                // Insert into cac_requests
                try {
                    await supabaseAdmin.from('cac_requests').insert({
                        user_id: userId,
                        business_type: sessionData.cac_title,
                        proposed_name_1: sessionData.cac_names,
                        proposed_name_2: sessionData.cac_names,
                        nature_of_business: sessionData.cac_nature,
                        proprietor_name: sessionData.cac_director,
                        status: 'in_progress',
                        amount: fee,
                        reference: trackId
                    });
                } catch (_) {}

                // Create alert ticket for Admin
                try {
                    const { data: ticket } = await supabaseAdmin.from('tickets').insert({
                        user_id: userId,
                        subject: `New CAC Registration Order: ${trackId} (${sessionData.cac_title})`,
                        status: 'open',
                        priority: 'high'
                    }).select().single();

                    if (ticket) {
                        await supabaseAdmin.from('ticket_messages').insert({
                            ticket_id: ticket.id,
                            sender_id: userId,
                            message: `Customer ${profile.full_name} (${senderPhone}) submitted CAC Registration Order:
- Type: ${sessionData.cac_title}
- Tracking: ${trackId}
- Proposed Names: ${sessionData.cac_names}
- Nature of Business: ${sessionData.cac_nature}
- Proprietor: ${sessionData.cac_director}
- Amount: ₦${fee.toLocaleString()}`
                        });
                    }
                } catch (_) {}

                const successMsg = userLang === 'ha'
                    ? `🎉 *An Karɓi Rijistar CAC Cikin Nasara!* 🏢\n\n📄 *Takardar Sheda & Biyan Kuɗi:*\n• Lambar Bibiya (Tracking ID): *${trackId}*\n• Nau'in Rijista: *${sessionData.cac_title}*\n• Sunaye: *${sessionData.cac_names}*\n• Kuɗin da aka biya: *₦${fee.toLocaleString()}*\n• Sabon Balance: *₦${newBalance.toLocaleString()}*\n\n⏳ *Mataki na Gaba:*\nLauyoyinmu da kwararrunmu na CAC sun fara aiki a kan takardunku. Za ku sami takardar shaidar Certificate da Status Report cikin kwanaki 3-7 na aiki.\n\n💬 *Karin bayani ko tura documents:*\nhttps://wa.me/${adminCallPhone}?text=Ina%20bibiyar%20rijistar%20CAC%20mai%20lambar%20${trackId}\n\n(Tura '0' don babban menu)`
                    : `🎉 *CAC Registration Request Received!* 🏢\n\n📄 *Filing Receipt & Details:*\n• Tracking ID: *${trackId}*\n• Type: *${sessionData.cac_title}*\n• Proposed Names: *${sessionData.cac_names}*\n• Amount Paid: *₦${fee.toLocaleString()}*\n• New Balance: *₦${newBalance.toLocaleString()}*\n\n⏳ *Next Steps:*\nOur accredited CAC corporate agents have initiated the filing. Your official Certificate and Status Report will be delivered within 3-7 business days.\n\n💬 *Need assistance or want to send additional documents:*\nhttps://wa.me/${adminCallPhone}?text=Hello%20Admin,%20tracking%20CAC%20application%20${trackId}\n\n(Type '0' for main menu)`;

                return reply(successMsg, 'IDLE', { lang: userLang });
            }

            // Fallback for unhandled input: return to main menu
            const fallbackMsg = userLang === 'ha'
                ? `🌟 *Abu Mafhal Sub WhatsApp Bot*\n\nBa a gane wannan zaɓin ba. Da fatan ka tura '0' ko 'menu' don ganin dukkan hidimominmu.\n\n📱 *Manhajar Android:* ${playStoreLink}\n🌐 *Shafin Gizo:* ${webBaseUrl}`
                : `🌟 *Abu Mafhal Sub WhatsApp Bot*\n\nUnrecognized command. Type *0* or *menu* to view our available services.\n\n📱 *Download Android App:* ${playStoreLink}\n🌐 *Web Portal:* ${webBaseUrl}`;
            return reply(fallbackMsg, 'IDLE', { lang: userLang });

        } catch (err: any) {
            console.error("[WhatsApp Bot] Unexpected error:", err);
            return new Response(JSON.stringify({ error: err.message || "Internal server error" }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: 200
            });
        }
    }

    return new Response("Method not allowed", { status: 405 });
});
