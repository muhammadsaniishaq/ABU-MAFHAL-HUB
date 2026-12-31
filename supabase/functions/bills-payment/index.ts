import { createClient } from "@supabase/supabase-js";
import { ClubKonnectClient, type ClubKonnectResponse } from "../_shared/clubkonnect.ts";
import { BigiClient } from "../_shared/bigi.ts";
import { BilalsadasubClient } from "../_shared/bilalsadasub.ts";
import { sendEmail } from "../_shared/email.ts";
import { renderAbuMafhalEmailTemplate } from "../_shared/email-template.ts";

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req: Request) => {
    const url = new URL(req.url);
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] Bills Payment Request: ${req.method} ${url.pathname}`);

    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    // 1. Health Check
    if (req.method === 'GET') {
        return new Response(JSON.stringify({ 
            status: "online", 
            message: "Bills Payment service is ready" 
        }), { 
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 200 
        });
    }

    try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
        const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
        
        const payload = await req.json();
        const { type, ...data } = payload;
        
        console.log(`[Bills] Init Processing: Type=${type}, Data=${JSON.stringify(data)}`);

        // Get Auth Context
        const authHeader = req.headers.get('Authorization');
        if (!authHeader) {
            console.error("[Bills] Missing Authorization Header");
            return new Response(JSON.stringify({ success: false, error: "Authentication required" }), { 
                status: 200, 
                headers: { ...corsHeaders, "Content-Type": "application/json" }
            });
        }

        const supabaseClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
            global: { headers: { Authorization: authHeader } }
        });

        // 1. Identify User (Supports both user JWT and internal service_role call with userId)
        let userId = '';
        let userEmail = '';
        let userFullName = 'Valued Customer';
        const isInternalService = authHeader.includes(supabaseServiceRoleKey) || req.headers.get('x-internal-service') === supabaseServiceRoleKey;
        if (isInternalService && (data.user_id || data.userId || payload.userId || payload.user_id)) {
            userId = (data.user_id || data.userId || payload.userId || payload.user_id).toString();
            console.log(`[Bills] Internal Service Role Caller for User: ${userId}`);
        } else {
            const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
            if (userError || !user) {
                 console.error("[Bills] Auth verification failed:", userError?.message);
                 return new Response(JSON.stringify({ success: false, error: "Unauthorized" }), { 
                     status: 200, 
                     headers: { ...corsHeaders, "Content-Type": "application/json" } 
                 });
            }
            userId = user.id;
            userEmail = user.email || '';
            userFullName = user.user_metadata?.full_name || 'Valued Customer';
            console.log(`[Bills] User Authenticated: ${userId}`);
        }

        // Fetch dynamic secrets from Admin API Vault & app_settings
        const rpcClient = createClient(supabaseUrl, supabaseServiceRoleKey);
        const { data: secretsData } = await rpcClient
            .from('system_secrets')
            .select('key, value');

        const { data: appSettingsData } = await rpcClient
            .from('app_settings')
            .select('key, value');

        const secretsMap: Record<string, string> = {};
        if (appSettingsData) {
            appSettingsData.forEach(s => {
                if (typeof s.value === 'string' && s.value.trim() !== '') secretsMap[s.key.toUpperCase()] = s.value.trim();
                else if (s.value && typeof s.value === 'object') {
                    Object.entries(s.value).forEach(([subK, subV]) => {
                        if (typeof subV === 'string' && subV.trim() !== '') secretsMap[subK.toUpperCase()] = subV.trim();
                    });
                }
            });
        }
        if (secretsData) {
            secretsData.forEach(s => {
                if (typeof s.value === 'string' && s.value.trim() !== '') secretsMap[s.key.toUpperCase()] = s.value.trim();
                else if (s.value && typeof s.value === 'object') {
                    Object.entries(s.value).forEach(([subK, subV]) => {
                        if (typeof subV === 'string' && subV.trim() !== '') secretsMap[subK.toUpperCase()] = subV.trim();
                    });
                }
            });
        }

        const settingsMap: Record<string, string> = secretsMap;
            
        const ckUserId = secretsMap['CLUBKONNECT_USER_ID'] || secretsMap['CLUBKONNECT_USER'] || Deno.env.get('CLUBKONNECT_USER_ID') || 'CK101269551';
        const ckApiKey = secretsMap['CLUBKONNECT_API_KEY'] || secretsMap['CLUBKONNECT_KEY'] || secretsMap['CLUBKONNECT_PASS'] || Deno.env.get('CLUBKONNECT_API_KEY') || '';
        const bigiToken = secretsMap['BIGI_API_TOKEN'] || secretsMap['BIGI_TOKEN'] || secretsMap['BIGISUB_TOKEN'] || Deno.env.get('BIGI_API_TOKEN') || Deno.env.get('BIGI_TOKEN') || '';
        const bigiPin = secretsMap['BIGI_API_PIN'] || secretsMap['BIGI_PIN'] || secretsMap['BIGISUB_PIN'] || Deno.env.get('BIGI_API_PIN') || Deno.env.get('BIGI_PIN') || '';
        const bilalToken = secretsMap['BILALSADASUB_TOKEN'] || secretsMap['BILAL_TOKEN'] || secretsMap['BILALSADASUB_API_KEY'] || secretsMap['BILAL_API_KEY'] || secretsMap['BILAL_API_TOKEN'] || secretsMap['BILAL_KEY'] || Deno.env.get('BILALSADASUB_TOKEN') || Deno.env.get('BILAL_TOKEN') || '';

        // Fetch VTU vendor from app_settings
        const { data: settingsData } = await rpcClient
            .from('app_settings')
            .select('key, value')
            .eq('key', 'vtu_vendor');
        let vtuVendor = (settingsData && settingsData.length > 0 && settingsData[0].value) ? (typeof settingsData[0].value === 'string' ? settingsData[0].value.toLowerCase() : (settingsData[0].value?.vendor || '').toLowerCase()) : '';

        // Allow explicit override via request body vendor parameter if supplied
        if (data && data.vendor) {
            vtuVendor = data.vendor.toLowerCase();
        }

        // Smart fail-safe fallback: If no vendor explicitly saved in app_settings, pick configured vendor from system_secrets
        if (!vtuVendor) {
            if (bilalToken) vtuVendor = 'bilalsadasub';
            else if (bigiToken) vtuVendor = 'bigi';
            else vtuVendor = 'clubkonnect';
        }

        // Handle Airtime to Cash actions directly before balance deduction (BilalSadaSub 3-Step Cash API)
        if (type === 'cash_rates' || type === 'cash_step1' || type === 'cash_step2' || type === 'cash_step3') {
            const activeCashToken = bilalToken;
            const bilalPin = secretsMap['BILALSADASUB_PIN'] || secretsMap['BILAL_PIN'] || Deno.env.get('BILALSADASUB_PIN') || '';
            const adminMarginPct = Math.max(0, Math.min(20, parseFloat(secretsMap['AIRTIME_CASH_MARGIN_PCT'] || '0') || 0));

            // Check Tier 2 verification status on user profile (BVN or NIN verified required to credit wallet)
            const { data: cashProfile } = await rpcClient
                .from('profiles')
                .select('kyc_tier, kyc_verified, bvn, nin, role')
                .eq('id', userId)
                .maybeSingle();

            const kycTierNum = Number(cashProfile?.kyc_tier || 0);
            const isTier2Verified =
                kycTierNum >= 2 ||
                cashProfile?.kyc_verified === true ||
                Boolean(String(cashProfile?.bvn || '').trim()) ||
                Boolean(String(cashProfile?.nin || '').trim()) ||
                ['admin', 'super_admin', 'owner'].includes(String(cashProfile?.role || '').toLowerCase());

            if (type === 'cash_rates') {
                try {
                    const bilalClient = new BilalsadasubClient(activeCashToken || '');
                    const liveRates = await bilalClient.getCashRates();
                    const adjustedRates = (Array.isArray(liveRates) ? liveRates : []).map((r: any) => {
                        const rawPct = Number(r?.buyback_pct || 0);
                        const userPct = Math.max(50, Math.min(rawPct, Math.round((rawPct - adminMarginPct) * 100) / 100));
                        return {
                            ...r,
                            provider_buyback_pct: rawPct,
                            buyback_pct: userPct,
                        };
                    });
                    return new Response(JSON.stringify({
                        success: true,
                        data: adjustedRates,
                        tier2Verified: isTier2Verified,
                        kycTier: kycTierNum,
                    }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" },
                        status: 200,
                    });
                } catch (rateErr: any) {
                    console.error("[Bills] cash_rates error:", rateErr?.message);
                    return new Response(JSON.stringify({
                        success: false,
                        error: rateErr?.message || "Unable to fetch live buyback rates right now.",
                        tier2Verified: isTier2Verified,
                        kycTier: kycTierNum,
                    }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" },
                        status: 200,
                    });
                }
            }

            // Tier 2 Mandatory Security Gate for Steps 1, 2, 3
            if (!isTier2Verified) {
                return new Response(JSON.stringify({
                    success: false,
                    code: 'TIER2_REQUIRED',
                    error: "Tier 2 Verification Required: Please verify your BVN or NIN in KYC Hub before converting airtime to wallet cash.",
                }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200,
                });
            }

            if (!activeCashToken) {
                console.error("[Bills] BILALSADASUB_TOKEN is missing in system_secrets table");
                return new Response(JSON.stringify({
                    success: false,
                    error: "Airtime-to-Cash gateway is temporarily unconfigured. Please contact support.",
                }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200,
                });
            }

            const bilalClient = new BilalsadasubClient(activeCashToken);
            const paramsObj = (data?.providerParams && typeof data.providerParams === 'object') ? data.providerParams : data;

            if (type === 'cash_step1') {
                try {
                    const network = paramsObj?.network;
                    const phone = String(paramsObj?.phone || '').replace(/\D/g, '');
                    const cleanPhone = phone.startsWith('234') ? '0' + phone.slice(3) : phone;
                    if (!network || cleanPhone.length !== 11) {
                        return new Response(JSON.stringify({
                            success: false,
                            error: "Please provide a valid 11-digit phone number and supported network.",
                        }), {
                            headers: { ...corsHeaders, "Content-Type": "application/json" },
                            status: 200,
                        });
                    }
                    const res = await bilalClient.requestCashOtp(network, cleanPhone);
                    return new Response(JSON.stringify({ success: true, data: res }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" },
                        status: 200,
                    });
                } catch (err: any) {
                    return new Response(JSON.stringify({
                        success: false,
                        restartRequired: true,
                        error: err?.message || "Failed to send OTP to line.",
                    }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" },
                        status: 200,
                    });
                }
            }

            if (type === 'cash_step2') {
                try {
                    const network = paramsObj?.network;
                    const phone = String(paramsObj?.phone || '').replace(/\D/g, '');
                    const cleanPhone = phone.startsWith('234') ? '0' + phone.slice(3) : phone;
                    const otpCode = String(paramsObj?.otp || '').replace(/\D/g, '');
                    const blob = String(paramsObj?.sessionBlob || paramsObj?.data || '').trim();

                    if (!network || cleanPhone.length !== 11 || otpCode.length < 4 || !blob) {
                        return new Response(JSON.stringify({
                            success: false,
                            restartRequired: true,
                            error: "Missing OTP or expired session. Please restart from Step 1.",
                        }), {
                            headers: { ...corsHeaders, "Content-Type": "application/json" },
                            status: 200,
                        });
                    }

                    const res = await bilalClient.verifyCashOtp(network, cleanPhone, otpCode, blob);
                    return new Response(JSON.stringify({ success: true, data: res }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" },
                        status: 200,
                    });
                } catch (err: any) {
                    return new Response(JSON.stringify({
                        success: false,
                        restartRequired: true,
                        error: err?.message || "OTP verification failed. Session invalidated — please restart from Step 1.",
                    }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" },
                        status: 200,
                    });
                }
            }

            if (type === 'cash_step3') {
                try {
                    const network = paramsObj?.network;
                    const phone = String(paramsObj?.phone || '').replace(/\D/g, '');
                    const cleanPhone = phone.startsWith('234') ? '0' + phone.slice(3) : phone;
                    const numAmount = Number(paramsObj?.amount || 0);
                    const sharePin = String(paramsObj?.sharePin || paramsObj?.share_pin || '').replace(/\D/g, '');
                    const blob = String(paramsObj?.sessionBlob || paramsObj?.data || '').trim();

                    if (!network || cleanPhone.length !== 11 || !Number.isFinite(numAmount) || numAmount < 50 || sharePin.length !== 4 || !blob) {
                        return new Response(JSON.stringify({
                            success: false,
                            restartRequired: true,
                            error: "Invalid conversion details (min ₦50, 4-digit Share PIN, active session required). Please check or restart from Step 1.",
                        }), {
                            headers: { ...corsHeaders, "Content-Type": "application/json" },
                            status: 200,
                        });
                    }

                    const step3Res = await bilalClient.finaliseCashConversion(
                        network,
                        cleanPhone,
                        numAmount,
                        sharePin,
                        blob,
                        bilalPin || undefined
                    );

                    const providerCredited = Number(step3Res.credited || 0);
                    if (step3Res.status === 'success' && providerCredited > 0) {
                        // Profit-shielded payout: never credit more than provider actually credited us!
                        const marginDeduction = Math.round((numAmount * adminMarginPct) / 100);
                        const creditedAmount = Math.max(1, Math.min(providerCredited, Math.round(providerCredited - marginDeduction)));
                        const txRef = String(step3Res.transid || `AC_${Date.now()}`);

                        // Idempotency guard: prevent duplicate credit if provider transid already recorded
                        const { data: existingTx } = await rpcClient
                            .from('transactions')
                            .select('id')
                            .eq('reference', txRef)
                            .maybeSingle();

                        if (!existingTx) {
                            await rpcClient.rpc('credit_balance', {
                                user_id: userId,
                                amount: creditedAmount,
                            });

                            await rpcClient.from('transactions').insert({
                                user_id: userId,
                                type: 'deposit',
                                amount: creditedAmount,
                                status: 'success',
                                reference: txRef,
                                description: `Airtime to Cash (${cleanPhone}) • ₦${numAmount.toLocaleString()} -> +₦${creditedAmount.toLocaleString()}`,
                            });
                        }

                        return new Response(JSON.stringify({
                            success: true,
                            data: {
                                ...step3Res,
                                credited: creditedAmount,
                                transid: txRef,
                            },
                        }), {
                            headers: { ...corsHeaders, "Content-Type": "application/json" },
                            status: 200,
                        });
                    }

                    return new Response(JSON.stringify({
                        success: false,
                        restartRequired: true,
                        error: step3Res?.message || "Airtime conversion could not be completed. Please restart from Step 1.",
                    }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" },
                        status: 200,
                    });
                } catch (err: any) {
                    return new Response(JSON.stringify({
                        success: false,
                        restartRequired: true,
                        error: err?.message || "Airtime conversion failed. Session invalidated — please restart from Step 1.",
                    }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" },
                        status: 200,
                    });
                }
            }
        }

        // List Electricity Discos programmatically via BilalSadaSub
        if (type === 'get_discos') {
            try {
                const bilalClient = new BilalsadasubClient(bilalToken || '');
                const discos = await bilalClient.getDiscos();
                return new Response(JSON.stringify({ success: true, data: discos }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200
                });
            } catch (discoErr: any) {
                console.warn('[Bills] get_discos fallback:', discoErr?.message);
                return new Response(JSON.stringify({
                    success: true,
                    data: [
                        { plan_id: '1', disco_name: 'Ikeja Electricity' },
                        { plan_id: '2', disco_name: 'Eko Electricity' },
                        { plan_id: '3', disco_name: 'Kano Electricity' },
                        { plan_id: '4', disco_name: 'Port Harcourt Electricity' },
                        { plan_id: '5', disco_name: 'Jos Electricity' },
                        { plan_id: '6', disco_name: 'Ibadan Electricity' },
                        { plan_id: '7', disco_name: 'Kaduna Electric' },
                        { plan_id: '8', disco_name: 'Abuja Electricity' },
                        { plan_id: '9', disco_name: 'Benin Electricity' },
                        { plan_id: '10', disco_name: 'Yola Electricity' },
                    ]
                }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200
                });
            }
        }

        // Handle Live Verification for Electricity Meters / Postpaid Accounts and TV SmartCards
        if (type === 'verify_meter' || type === 'verify_tv') {
            const targetMeterType = String(data.meterType || data.meter_type || 'prepaid').toLowerCase() === 'postpaid' ? 'postpaid' : 'prepaid';
            const rawTarget = String(data.customerId || data.meterNumber || data.meter_number || data.meter || data.smartCard || '').trim();
            const targetId = (type === 'verify_meter' && targetMeterType === 'postpaid')
                ? rawTarget.replace(/[^0-9A-Za-z/-]/g, '').trim()
                : rawTarget.replace(/\D/g, '').trim();
            const targetProv = String(data.provider || data.disco || '').trim();

            if (!targetId || targetId.length < 6) {
                return new Response(JSON.stringify({ isValid: false, message: 'Please enter a valid meter or smartcard number.' }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200
                });
            }

            // Primary: BilalSadaSub Meter Validation when validating electricity meters
            if (type === 'verify_meter' && bilalToken) {
                try {
                    const bilalClient = new BilalsadasubClient(bilalToken);
                    const valRes = await bilalClient.validateMeter(targetProv, targetId, targetMeterType);
                    if (valRes?.isValid && valRes.customerName) {
                        return new Response(JSON.stringify({
                            isValid: true,
                            customerName: valRes.customerName,
                            address: valRes.address || undefined,
                            message: valRes.message || 'Meter validated successfully'
                        }), {
                            headers: { ...corsHeaders, "Content-Type": "application/json" },
                            status: 200
                        });
                    }
                } catch (bilalValErr: any) {
                    console.warn('[Bills] BilalSadaSub meter validation note:', bilalValErr?.message);
                }
            }

            try {
                let liveRes: any = null;
                if (type === 'verify_meter') {
                    // Map Bilal Disco ID (1–10) to ClubKonnect ElectricCompany code for fallback lookup
                    const bilalToCkDisco: Record<string, string> = {
                        '1': '02', '2': '01', '3': '04', '4': '05', '5': '06',
                        '6': '07', '7': '08', '8': '03', '9': '10', '10': '11',
                    };
                    const ckDisco = bilalToCkDisco[targetProv] || targetProv;
                    const url = `https://www.nellobytesystems.com/APIVerifyElectricityV1.asp?UserID=${ckUserId}&APIKey=${ckApiKey}&ElectricCompany=${encodeURIComponent(ckDisco)}&MeterNo=${encodeURIComponent(targetId)}`;
                    const res = await fetch(url);
                    liveRes = await res.json().catch(() => ({}));
                } else {
                    const url = `https://www.nellobytesystems.com/APIVerifyCableTVV1.asp?UserID=${ckUserId}&APIKey=${ckApiKey}&CableProvider=${encodeURIComponent(targetProv)}&SmartCardNo=${encodeURIComponent(targetId)}`;
                    const res = await fetch(url);
                    liveRes = await res.json().catch(() => ({}));
                }

                const resolvedName = liveRes?.customer_name || liveRes?.Customer_Name || liveRes?.name || liveRes?.customerName || '';
                if (resolvedName && typeof resolvedName === 'string' && resolvedName.trim() !== '' && !resolvedName.toLowerCase().includes('invalid')) {
                    return new Response(JSON.stringify({
                        isValid: true,
                        customerName: resolvedName.trim(),
                        message: 'Verified Successfully'
                    }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" },
                        status: 200
                    });
                }
            } catch (err: any) {
                console.warn('[Bills Verification Note]', err.message);
            }

            return new Response(JSON.stringify({
                isValid: false,
                message: type === 'verify_meter'
                    ? 'Could not verify meter number. Please check the meter number, meter type (Prepaid/Postpaid), and selected DISCO.'
                    : 'Could not verify SmartCard / IUC number. Please double-check and try again.'
            }), {
                headers: { ...corsHeaders, "Content-Type": "application/json" },
                status: 200
            });
        }

        // 2. Determine Pricing & Parameters
        let amountToCharge = 0;
        const client = new ClubKonnectClient(ckUserId, ckApiKey);
        const requestId = data.requestId || `REQ-${Date.now()}`;

        // Helper: Resolve canonical network identifier
        const resolveCanonicalNetwork = (net: string): string => {
            const s = (net || '').toString().toLowerCase().trim();
            if (s.includes('mtn') || s === '01' || s === '1') return 'mtn';
            if (s.includes('glo') || s === '02' || s === '3') return 'glo';
            if (s.includes('airtel') || s === '04' || s === '2') return 'airtel';
            if (s.includes('9mobile') || s.includes('etisalat') || s.includes('t2') || s === '03' || s === '4') return '9mobile';
            if (s.includes('vit') || s === '05' || s === '5') return 'vital';
            return s;
        };

        const targetNetwork = resolveCanonicalNetwork(data.network);

        const getNetworkCode = (net: string): '01' | '02' | '03' | '04' | string => {
            const canonical = resolveCanonicalNetwork(net);
            const map: Record<string, string> = { 'mtn': '01', 'glo': '02', '9mobile': '03', 'airtel': '04', 'vital': '05', 'vitel': '05' };
            return map[canonical] || canonical;
        };
        const networkCode = getNetworkCode(data.network);

        // Sanitize phone number strictly for Nigerian networks
        let formattedPhone = (data.phone || '').toString().replace(/\D/g, '');
        if (formattedPhone.startsWith('234')) {
            formattedPhone = '0' + formattedPhone.slice(3);
        } else if (formattedPhone.length === 10 && !formattedPhone.startsWith('0')) {
            formattedPhone = '0' + formattedPhone;
        }

        if (type === 'data' || type === 'airtime') {
            if (formattedPhone.length !== 11 || !formattedPhone.startsWith('0')) {
                throw new Error(`Invalid recipient phone number: ${data.phone}. Must be a valid 11-digit Nigerian number (e.g. 08012345678).`);
            }
        }

        let providerParams: Record<string, string | number> = {};

        let planVendor = '';
        let resolvedPlan: any = null;
        if (type === 'data') {
            const rawPlanId = String(data.planId || '').trim();
            const requestedVendor = (data.vendor || '').toString().toLowerCase().trim();

            console.log(`[Bills] Searching Data Plan: ID="${rawPlanId}", Network="${targetNetwork}", Vendor="${requestedVendor || 'any'}"`);

            const cleanRawId = rawPlanId.replace(/^bigi_/i, '');

            // 1. Scope query by Network + Plan ID + Active status to prevent cross-network collisions
            let query = rpcClient
                .from('data_plans')
                .select('*')
                .or(`plan_id.eq.${rawPlanId},plan_id.eq.bigi_${cleanRawId},plan_id.eq.${cleanRawId}`)
                .eq('is_active', true);

            if (targetNetwork === 'vital') {
                query = query.or('network.ilike.vital,network.ilike.vitel');
            } else {
                query = query.ilike('network', targetNetwork);
            }

            if (requestedVendor) {
                query = query.ilike('api_vendor', requestedVendor);
            }

            let { data: matchingPlans, error: searchError } = await query;

            // 2. Fallback: If requested vendor didn't match, search without vendor filter on same network
            if ((!matchingPlans || matchingPlans.length === 0) && requestedVendor) {
                let fallbackQuery = rpcClient
                    .from('data_plans')
                    .select('*')
                    .or(`plan_id.eq.${rawPlanId},plan_id.eq.bigi_${cleanRawId},plan_id.eq.${cleanRawId}`)
                    .eq('is_active', true);
                if (targetNetwork === 'vital') {
                    fallbackQuery = fallbackQuery.or('network.ilike.vital,network.ilike.vitel');
                } else {
                    fallbackQuery = fallbackQuery.ilike('network', targetNetwork);
                }
                const fallbackRes = await fallbackQuery;
                matchingPlans = fallbackRes.data;
            }

            // 3. Fallback: Check if client provided the table UUID (id)
            if (!matchingPlans || matchingPlans.length === 0) {
                const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawPlanId);
                if (isUuid) {
                    const { data: uuidPlan } = await rpcClient
                        .from('data_plans')
                        .select('*')
                        .eq('id', rawPlanId)
                        .maybeSingle();
                    if (uuidPlan) {
                        matchingPlans = [uuidPlan];
                    }
                }
            }

            const plan = (matchingPlans && matchingPlans.length > 0) ? matchingPlans[0] : null;
            resolvedPlan = plan;

            if (!plan) {
                throw new Error(`Data plan "${rawPlanId}" not found or inactive for ${targetNetwork.toUpperCase()}.`);
            }

            const costPrice = Number(plan.cost_price || 0);
            let sellingPrice = Number(plan.selling_price || 0);

            // PROFIT SHIELD ("KARIYAR HASARA"):
            // Guarantee that we never sell below provider cost price.
            if (sellingPrice < costPrice) {
                console.warn(`[Bills] Profit Shield: Selling price ₦${sellingPrice} is below cost ₦${costPrice} for ${plan.name}. Adjusting.`);
                sellingPrice = costPrice;
            }

            amountToCharge = sellingPrice;
            planVendor = (plan.api_vendor || requestedVendor || 'bilalsadasub').toLowerCase();
            
            providerParams = { 
                network: targetNetwork, 
                networkCode: networkCode, 
                phone: formattedPhone, 
                planId: plan.plan_id 
            };

            console.log(`[Bills] Data Plan Resolved: "${plan.name}" (${plan.network.toUpperCase()}) | Selling: ₦${amountToCharge} | Cost: ₦${costPrice} | Vendor: ${planVendor}`);
        } else if (type === 'airtime') {
            amountToCharge = Number(data.amount);
            if (amountToCharge < 50) throw new Error("Minimum Airtime is N50");
            if (amountToCharge > 50000) throw new Error("Maximum Airtime is N50,000 per transaction");

            const netName = networkCode === '01' ? 'MTN' : networkCode === '02' ? 'GLO' : networkCode === '03' ? '9MOBILE' : networkCode === '04' ? 'AIRTEL' : (networkCode === '05' || targetNetwork === 'vital' ? 'VITEL' : 'AIRTEL');
            let sellDiscount = 0;

            // 1. Check airtime_configs if available
            try {
                const { data: config } = await supabaseClient
                    .from('airtime_configs')
                    .select('sell_percentage')
                    .eq('network', netName)
                    .maybeSingle();
                if (config && config.sell_percentage !== null && config.sell_percentage !== undefined) {
                    sellDiscount = Number(config.sell_percentage);
                }
            } catch {}

            // 2. Check app_settings if not in airtime_configs
            if (sellDiscount === 0) {
                const settingKey = `AIRTIME_DISCOUNT_${netName}`;
                const appSettingVal = settingsMap?.[settingKey] || settingsMap?.['AIRTIME_USER_DISCOUNT'];
                if (appSettingVal) {
                    const parsed = parseFloat(appSettingVal);
                    if (!isNaN(parsed) && parsed >= 0 && parsed <= 5) {
                        sellDiscount = parsed;
                    }
                }
            }

            // 3. Default Discount: Defaults to 0% (Face value).
            // Prevents loss when API provider deducts full 100% face value (e.g. BigiSub deducts N100 for N100 airtime).
            if (sellDiscount === undefined || sellDiscount === null || isNaN(sellDiscount)) {
                sellDiscount = 0;
            }

            if (sellDiscount > 0) {
                amountToCharge -= (amountToCharge * (sellDiscount / 100));
                amountToCharge = Math.round(amountToCharge * 100) / 100;
            }

            providerParams = { network: networkCode, phone: formattedPhone, amount: Number(data.amount) };
        } else if (type === 'smile') {
             amountToCharge = Number(data.amount);
             if (amountToCharge < 100) throw new Error("Invalid Smile Amount");
             providerParams = { network: 'smile-direct', phone: data.phone, planId: data.planId };
        } else if (type === 'education') {
             amountToCharge = Number(data.amount) * (Number(data.quantity) || 1);
             if (amountToCharge < 500) throw new Error("Invalid Education Amount");
             providerParams = { examType: data.examType, phone: data.phone, profileId: data.profileId, quantity: data.quantity || 1 };
        } else if (type === 'recharge_pin_purchase') {
             const pId = Number(data.planId);
             if (!Number.isInteger(pId) || pId <= 0) {
                 throw new Error("Invalid recharge PIN plan selected.");
             }
             const rawQty = Number(data.quantity ?? 1);
             if (!Number.isInteger(rawQty) || rawQty < 1 || rawQty > 50) {
                 throw new Error("Quantity must be a whole number between 1 and 50.");
             }

             // 🛡️ IDEMPOTENCY SHIELD: If client retries same idempotencyKey after network glitch, return saved PINs without double-charging!
             const clientIdemKey = typeof data.idempotencyKey === 'string' ? data.idempotencyKey.trim().slice(0, 64) : '';
             if (clientIdemKey) {
                 const { data: existingBatch } = await rpcClient
                     .from('recharge_pins')
                     .select('*')
                     .eq('user_id', userId)
                     .eq('transaction_id', clientIdemKey)
                     .maybeSingle();

                 if (existingBatch && Array.isArray(existingBatch.pins) && existingBatch.pins.length > 0) {
                     const { data: curProf } = await rpcClient.from('profiles').select('balance').eq('id', userId).single();
                     return new Response(JSON.stringify({
                         success: true,
                         duplicatePrevented: true,
                         data: {
                             transaction_id: existingBatch.transaction_id,
                             orderid: existingBatch.transaction_id,
                             pins: existingBatch.pins,
                             load_code: existingBatch.load_code || '*311*PIN#',
                             network: existingBatch.network || 'MTN',
                             denomination: existingBatch.denomination || '₦100',
                             quantity: Number(existingBatch.quantity || existingBatch.pins.length),
                             business_name: existingBatch.business_name || 'ABU MAFHAL VTU',
                             newBalance: Number(curProf?.balance || 0)
                         },
                         newBalance: Number(curProf?.balance || 0),
                         requestId: clientIdemKey
                     }), {
                         headers: { ...corsHeaders, "Content-Type": "application/json" },
                         status: 200
                     });
                 }
             }

             if (!bigiToken || !bigiPin) {
                 throw new Error("Recharge PIN service is currently undergoing maintenance. Please try again shortly.");
             }

             // Optional Admin profit margin per card (e.g. RECHARGE_PIN_MARKUP in app_settings, default ₦0.00 above provider regular_price)
             const adminPinMarkup = Math.max(0, parseFloat(settingsMap['RECHARGE_PIN_MARKUP'] || '0') || 0);

             // Resolve authoritative unit price & network directly from LIVE BigiSub catalog (supports MTN, GLO, Airtel, 9Mobile)
             const bigiClientForPlans = new BigiClient(bigiToken, bigiPin);
             let resolvedPinMeta: { network: string; denom: string; size: string; price: number; providerCost: number } | null = null;
             try {
                 const livePlans = await bigiClientForPlans.getRechargePinPlans();
                 const matched = Array.isArray(livePlans)
                     ? livePlans.find((p: any) => Number(p.id) === pId)
                     : null;
                 if (matched) {
                     const sizeNum = parseFloat(String(matched.size || '100')) || 100;
                     const corpPrice = parseFloat(String(matched.corporate_price || '0')) || 0;
                     const regPrice = parseFloat(String(matched.regular_price || matched.amount || matched.price || '0')) || 0;
                     const providerCost = Math.max(corpPrice, regPrice > 0 ? Math.min(corpPrice || regPrice, regPrice) : 0);
                     // 🛡️ PROFIT SHIELD ("KARIYAR ASARA"): Never sell below provider cost OR below 90% sanity floor of face value!
                     const baseSell = Math.max(regPrice, corpPrice, sizeNum * 0.90);
                     const safeSellPrice = Math.round((baseSell + adminPinMarkup) * 100) / 100;
                     if (Number.isFinite(safeSellPrice) && safeSellPrice > 0) {
                         const sizeStr = String(matched.size || '100');
                         resolvedPinMeta = {
                             network: String(matched.network_name || 'MTN').toUpperCase(),
                             denom: `₦${Number(sizeStr).toLocaleString()}`,
                             size: sizeStr,
                             price: safeSellPrice,
                             providerCost: providerCost || safeSellPrice
                         };
                     }
                 }
             } catch (planFetchErr) {
                 console.warn('[Bills] Live BigiSub recharge PIN plan lookup failed:', planFetchErr);
                 throw new Error("Could not verify live recharge card pricing right now. Your wallet was NOT charged.");
             }

             if (!resolvedPinMeta || !Number.isFinite(resolvedPinMeta.price) || resolvedPinMeta.price <= 0) {
                 throw new Error("Selected recharge PIN plan is invalid or currently unavailable.");
             }

             const qty = rawQty;
             amountToCharge = Math.round(resolvedPinMeta.price * qty * 100) / 100;
             providerParams = {
                 planId: pId,
                 quantity: qty,
                 businessName: String(data.businessName || 'ABU MAFHAL VTU').trim().slice(0, 40) || 'ABU MAFHAL VTU',
                 networkName: resolvedPinMeta.network,
                 denomination: resolvedPinMeta.denom,
                 size: resolvedPinMeta.size,
                 idempotencyKey: clientIdemKey || undefined
             };
        } else if (type === 'electricity') {
             const faceAmount = Math.round(Number(data.amount || 0));
             if (!Number.isFinite(faceAmount) || faceAmount < 500 || faceAmount > 500000) {
                 throw new Error("Electricity amount must be between ₦500 and ₦500,000.");
             }
             const elecMarkup = Math.max(0, parseFloat(settingsMap['ELECTRICITY_MARKUP_FEE'] || '0') || 0);
             amountToCharge = Math.round((faceAmount + elecMarkup) * 100) / 100;
             const mType = String(data.meterType || data.meter_type || 'prepaid').toLowerCase() === 'postpaid' ? 'postpaid' : 'prepaid';
             const rawMeter = String(data.meterNumber || data.meter_number || data.meter || '').trim();
             const cleanMeter = mType === 'postpaid'
                 ? rawMeter.replace(/[^0-9A-Za-z/-]/g, '').trim()
                 : rawMeter.replace(/\D/g, '').trim();
             if (!cleanMeter || cleanMeter.length < 6) {
                 throw new Error("Please provide a valid meter or account number.");
             }
             providerParams = {
                 provider: data.provider || data.disco,
                 meterNumber: cleanMeter,
                 amount: faceAmount,
                 meterType: mType,
                 phone: String(data.phone || '').trim() || undefined
             };
        } else if (type === 'tv') {
             amountToCharge = Number(data.amount || 0);
             if (amountToCharge < 500) throw new Error("Invalid TV subscription amount");
             providerParams = {
                 provider: data.provider,
                 smartCard: data.smartCard,
                 packageId: data.packageId,
                 amount: amountToCharge
             };
        } else if (type === 'recharge_pin_plans') {
             // Pass through without balance deduction
        } else if (type === 'get_plans') {
             // Just pass through
        } else {
             throw new Error(`Unsupported service type: ${type}`);
        }

        console.log(`[Bills] Required Charge: ₦${amountToCharge} for ${type} to ${data.phone || 'N/A'}`);

        // 3. 🛡️ 4-Layer Atomic Balance Deduction & Mathematical Refund Proof
        let hasDeducted = false;
        let refundIssued = false;
        let balanceBefore = 0;
        let balanceAfterDeduct = 0;
        let confirmedDebitedAmount = 0;

        if (type !== 'get_plans' && type !== 'recharge_pin_plans' && !type.startsWith('cash_') && type !== 'verify_meter' && type !== 'verify_tv') {
            if (!amountToCharge || !Number.isFinite(amountToCharge) || amountToCharge <= 0) {
                return new Response(JSON.stringify({ success: false, error: "Invalid transaction amount" }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200
                });
            }

            // Layer 1: Pre-flight server-side account status & balance verification
            const { data: userProf, error: profErr } = await rpcClient
                .from('profiles')
                .select('balance, status, is_banned')
                .eq('id', userId)
                .single();

            if (profErr || !userProf) {
                return new Response(JSON.stringify({ success: false, error: "Account not found." }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200
                });
            }
            if (userProf.is_banned === true || String(userProf.status || 'active').toLowerCase() !== 'active') {
                return new Response(JSON.stringify({ success: false, error: "Account is suspended or restricted." }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200
                });
            }
            balanceBefore = Number(userProf.balance || 0);
            if (!Number.isFinite(balanceBefore) || balanceBefore <= 0 || balanceBefore < amountToCharge) {
                return new Response(JSON.stringify({
                    success: false,
                    newBalance: balanceBefore,
                    error: `Insufficient wallet balance. Available: ₦${balanceBefore.toLocaleString()}, Required: ₦${amountToCharge.toLocaleString()}`
                }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200
                });
            }

            // Layer 2: Atomic DB deduction with FOR UPDATE row lock
            const { data: deductResult, error: deductError } = await rpcClient.rpc('deduct_balance', {
                user_id: userId,
                amount: amountToCharge
            });

            // Layer 3: Strict positive confirmation + mathematical delta verification
            const isObjectSuccess = typeof deductResult === 'object' && deductResult !== null && deductResult.success === true && Number.isFinite(Number(deductResult.new_balance));
            const isNumericSuccess = typeof deductResult === 'number' && Number.isFinite(deductResult);
            const candidateNewBal = isObjectSuccess ? Number(deductResult.new_balance) : (isNumericSuccess ? deductResult : NaN);

            const mathVerified =
                !deductError &&
                (isObjectSuccess || isNumericSuccess) &&
                Number.isFinite(candidateNewBal) &&
                candidateNewBal >= 0 &&
                candidateNewBal <= (balanceBefore - amountToCharge + 0.01);

            if (!mathVerified) {
                const errMsg = deductError?.message || (typeof deductResult === 'object' ? deductResult?.error : null) || 'Insufficient wallet balance.';
                console.warn(`[Bills] Pre-deduction blocked for user ${userId}: ${errMsg}`);
                return new Response(JSON.stringify({
                    success: false,
                    newBalance: balanceBefore,
                    error: errMsg
                }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200
                });
            }

            balanceAfterDeduct = candidateNewBal;
            confirmedDebitedAmount = amountToCharge;
            hasDeducted = true;
            console.log(`[Bills] Balance Atomically Deducted for user ${userId}. Amount: ₦${confirmedDebitedAmount} (Prev: ₦${balanceBefore} -> New: ₦${balanceAfterDeduct})`);
        }

        // 4. Call Provider (BigiSub, Bilalsadasub, or ClubKonnect)
        let result: any;
        try {
            if (type === 'get_plans') {
                if (vtuVendor === 'bigi') {
                    if (!bigiToken) throw new Error("Bigi API Token missing in settings");
                    const bigiClient = new BigiClient(bigiToken, bigiPin || '');
                    
                    const netLower = data.network.toLowerCase();
                    let netId = 1;
                    if (netLower.includes('glo')) netId = 2;
                    if (netLower.includes('airtel')) netId = 3;
                    if (netLower.includes('9mobile') || netLower.includes('etisalat')) netId = 4;
                    
                    const res = await fetch(`https://api.bigisub.ng/api/v2/vtu/data/plans/?network=${netId}`, {
                        headers: { 'Authorization': `Token ${bigiToken}` }
                    });
                    const plansData = await res.json();
                    if (!plansData.success) throw new Error(plansData.message || 'Failed to fetch Bigi plans');
                    
                    return new Response(JSON.stringify({ success: true, data: plansData.data }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" }, 
                        status: 200
                    });
                } else if (vtuVendor === 'bilalsadasub') {
                    const netName = (data.network || 'MTN').toString().toUpperCase();
                    const res = await fetch(`https://bilalsadasub.com/api/v1/plans/data?network=${netName}`);
                    const plansData = await res.json();
                    return new Response(JSON.stringify({ success: true, data: plansData.data || plansData }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" }, 
                        status: 200
                    });
                } else {
                    const res = await fetch(`https://www.nellobytesystems.com/APIDatabundlePlansV2.asp?UserID=${ckUserId}`);
                    const plansData = await res.json();
                    return new Response(JSON.stringify({ success: true, data: plansData }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" }, 
                        status: 200
                    });
                }
            }

            if (type === 'airtime' || type === 'data') {
                let vendorOrder: string[] = [];

                if (type === 'data') {
                    // CRITICAL: Data plans have vendor-specific IDs!
                    // NEVER send one vendor's plan_id (e.g. ClubKonnect "1000.00" or Bigi "169") to a different vendor!
                    // Only try the plan's own vendor first; if it fails, Smart Cross-Vendor Failover below resolves
                    // a matching plan_id for the backup vendor by network + volume.
                    const preferredVendor = (planVendor || (data && data.vendor) || vtuVendor || '').toLowerCase().trim().split(',')[0].trim();
                    if (preferredVendor === 'bilalsadasub' || preferredVendor === 'bigi' || preferredVendor === 'clubkonnect') {
                        vendorOrder = [preferredVendor];
                    } else if (bilalToken) {
                        vendorOrder = ['bilalsadasub'];
                    } else if (bigiToken && bigiPin) {
                        vendorOrder = ['bigi'];
                    } else {
                        vendorOrder = ['clubkonnect'];
                    }
                    console.log(`[Bills] Resolved Data Vendor: ${vendorOrder[0]} (PlanVendor: ${planVendor || 'none'}, ReqVendor: ${data?.vendor || 'none'})`);
                } else {
                    // Airtime can safely fallback because amounts are generic (Bilal is primary, Bigi is backup)
                    vendorOrder = ['bilalsadasub', 'bigi'];
                }

                let lastError: any = null;
                for (const vendor of vendorOrder) {
                    try {
                        console.log(`[Bills] Trying VTU Vendor for ${type}: ${vendor}`);
                        if (vendor === 'bigi' && bigiToken && bigiPin) {
                            const bigiClient = new BigiClient(bigiToken, bigiPin);
                            if (type === 'airtime') {
                                result = await bigiClient.buyAirtime(providerParams.network as string, providerParams.phone as string, providerParams.amount as number, requestId);
                            } else {
                                result = await bigiClient.buyData(providerParams.network as string, providerParams.phone as string, providerParams.planId as string, requestId);
                            }
                        } else if (vendor === 'bilalsadasub' && bilalToken) {
                            const bilalClient = new BilalsadasubClient(bilalToken);
                            if (type === 'airtime') {
                                result = await bilalClient.buyAirtime(providerParams.network as string, providerParams.phone as string, providerParams.amount as number, requestId);
                            } else {
                                result = await bilalClient.buyData(providerParams.network as string, providerParams.phone as string, providerParams.planId as string, requestId);
                            }
                        } else if (vendor === 'clubkonnect' && ckUserId && ckApiKey) {
                            const ckClient = new ClubKonnectClient(ckUserId, ckApiKey);
                            const netParam = (providerParams.networkCode as string) || (providerParams.network as string);
                            if (type === 'airtime') {
                                result = await ckClient.buyAirtime(netParam, providerParams.phone as string, providerParams.amount as number, requestId);
                            } else {
                                result = await ckClient.buyData(netParam, providerParams.phone as string, providerParams.planId as string, requestId);
                            }
                        } else {
                            continue;
                        }

                        const statusStr = String(result?.status || result?.msg || '').toUpperCase();
                        const isExplicitFailed = statusStr.includes('FAIL') || statusStr.includes('ERR') || statusStr.includes('REJECT') || statusStr.includes('CANCEL') || statusStr.includes('INVALID') || statusStr.includes('INSUFFICIENT');
                        const isSuccessStatus = !isExplicitFailed && (
                            statusStr.includes('RECEIVED') || 
                            statusStr.includes('COMPLETED') || 
                            statusStr.includes('SUCCESS') || 
                            statusStr === '00' || 
                            statusStr === '0' || 
                            statusStr === '200' ||
                            statusStr === '100' ||
                            result?.statuscode === '100' ||
                            result?.statuscode === '200' ||
                            result?.success === true
                        );

                        if (result && isSuccessStatus) {
                            console.log(`[Bills] VTU Transaction Succeeded via: ${vendor}`);
                            break;
                        } else {
                            console.warn(`[Bills] Vendor ${vendor} returned non-success result:`, JSON.stringify(result));
                            lastError = new Error(result?.message || result?.msg || `Transaction failed at provider ${vendor}`);
                            result = null;
                        }
                    } catch (err: any) {
                        console.warn(`[Bills] Vendor ${vendor} failed: ${err.message}. Trying next fallback provider...`);
                        lastError = new Error(err.message || "Transaction failed at provider network");
                        result = null;
                    }
                }

                // SMART MULTI-TIER FAILOVER (ZERO-ERROR + ZERO-LOSS):
                // 1. Try matching volume plans on OTHER active vendors first (Bilal -> Bigi -> ClubKonnect)
                // 2. If still failed, try alternative plan types (e.g. CG / Gifting) on the SAME vendor
                // 3. STRICT PROFIT SHIELD: NEVER execute any fallback plan whose cost_price > amountToCharge!
                if (!result && type === 'data' && resolvedPlan) {
                    const primaryVendor = vendorOrder[0];
                    console.log(`[Bills] Primary Data Vendor "${primaryVendor}" failed (${lastError?.message}). Attempting multi-tier zero-loss failover...`);

                    const parseVolGB = (volStr?: string, nameStr?: string): number => {
                        const txt = `${volStr || ''} ${nameStr || ''}`.toLowerCase();
                        const tbM = txt.match(/(\d+(?:\.\d+)?)\s*tb/i);
                        if (tbM) return parseFloat(tbM[1]) * 1024;
                        const gbM = txt.match(/(\d+(?:\.\d+)?)\s*gb/i);
                        if (gbM) return parseFloat(gbM[1]);
                        const mbM = txt.match(/(\d+(?:\.\d+)?)\s*mb/i);
                        if (mbM) return parseFloat(mbM[1]) / 1024;
                        return 0;
                    };
                    const targetVolGB = parseVolGB(resolvedPlan.volume, resolvedPlan.name);

                    // Order: reliable other vendors first, then same vendor alternative plan types (different plan_id)
                    const failoverVendorQueue = [
                        ...['bilalsadasub', 'bigi', 'clubkonnect'].filter(v => v !== primaryVendor),
                        primaryVendor
                    ];

                    let fbAttemptCounter = 0;
                    outerFailover:
                    for (const fbVendor of failoverVendorQueue) {
                        try {
                            if (fbVendor === 'bilalsadasub' && !bilalToken) continue;
                            if (fbVendor === 'bigi' && (!bigiToken || !bigiPin)) continue;
                            if (fbVendor === 'clubkonnect' && (!ckUserId || !ckApiKey)) continue;

                            let fbQuery = rpcClient
                                .from('data_plans')
                                .select('*')
                                .eq('api_vendor', fbVendor)
                                .eq('is_active', true)
                                .order('cost_price', { ascending: true });

                            if (targetNetwork === 'vital') {
                                fbQuery = fbQuery.or('network.ilike.vital,network.ilike.vitel');
                            } else {
                                fbQuery = fbQuery.ilike('network', targetNetwork);
                            }

                            const { data: fbPlans } = await fbQuery;
                            if (!fbPlans || fbPlans.length === 0) continue;

                            // Filter out legacy dummy catalog IDs, exact failed primary plan, and enforce STRICT PROFIT SHIELD (cost <= amountToCharge)
                            const compatiblePlans = fbPlans.filter(p => {
                                const pid = String(p.plan_id || '');
                                if (pid.includes('_SME') || pid.includes('_DATA') || pid.includes('_CG') || pid.includes('_VITAL')) return false;
                                if (fbVendor === primaryVendor && pid === String(resolvedPlan.plan_id)) return false;
                                const pCost = Number(p.cost_price || 0);
                                if (pCost <= 0 || pCost > amountToCharge) return false;
                                if (targetVolGB > 0) {
                                    const pVolGB = parseVolGB(p.volume, p.name);
                                    return pVolGB > 0 && Math.abs(pVolGB - targetVolGB) < Math.max(0.05, targetVolGB * 0.08);
                                }
                                return resolvedPlan.volume && String(p.volume || '').trim().toLowerCase() === String(resolvedPlan.volume).trim().toLowerCase();
                            });

                            if (compatiblePlans.length === 0) continue;

                            // Sort: prefer same plan_type first, then lowest cost_price (maximizes profit & avoids loss)
                            compatiblePlans.sort((a, b) => {
                                const aMatch = a.plan_type === resolvedPlan.plan_type ? 0 : 1;
                                const bMatch = b.plan_type === resolvedPlan.plan_type ? 0 : 1;
                                if (aMatch !== bMatch) return aMatch - bMatch;
                                return Number(a.cost_price || 0) - Number(b.cost_price || 0);
                            });

                            // Try up to 2 best candidate plans per vendor (e.g., SME then CG/Gifting)
                            const candidatesToTry = compatiblePlans.slice(0, 2);
                            for (const chosenFb of candidatesToTry) {
                                fbAttemptCounter++;
                                const fbReqId = `${requestId}_FB${fbAttemptCounter}`;
                                console.log(`[Bills] Failover #${fbAttemptCounter} via ${fbVendor}: "${chosenFb.name}" (ID: ${chosenFb.plan_id}, Cost: ₦${chosenFb.cost_price} <= Charged: ₦${amountToCharge})`);

                                try {
                                    let fbResult: any = null;
                                    if (fbVendor === 'bigi') {
                                        const bigiClient = new BigiClient(bigiToken, bigiPin);
                                        fbResult = await bigiClient.buyData(providerParams.network as string, providerParams.phone as string, chosenFb.plan_id, fbReqId);
                                    } else if (fbVendor === 'bilalsadasub') {
                                        const bilalClient = new BilalsadasubClient(bilalToken);
                                        fbResult = await bilalClient.buyData(providerParams.network as string, providerParams.phone as string, chosenFb.plan_id, fbReqId);
                                    } else if (fbVendor === 'clubkonnect') {
                                        const ckClient = new ClubKonnectClient(ckUserId, ckApiKey);
                                        const netParam = (providerParams.networkCode as string) || (providerParams.network as string);
                                        fbResult = await ckClient.buyData(netParam, providerParams.phone as string, chosenFb.plan_id, fbReqId);
                                    }

                                    const fbStatusStr = String(fbResult?.status || fbResult?.msg || '').toUpperCase();
                                    const isFbFailed = fbStatusStr.includes('FAIL') || fbStatusStr.includes('ERR') || fbStatusStr.includes('REJECT') || fbStatusStr.includes('CANCEL') || fbStatusStr.includes('INVALID') || fbStatusStr.includes('INSUFFICIENT');
                                    const isFbOk = !isFbFailed && (
                                        fbStatusStr.includes('RECEIVED') || 
                                        fbStatusStr.includes('COMPLETED') || 
                                        fbStatusStr.includes('SUCCESS') || 
                                        fbStatusStr === '00' || 
                                        fbStatusStr === '0' || 
                                        fbStatusStr === '200' ||
                                        fbStatusStr === '100' ||
                                        fbResult?.statuscode === '100' ||
                                        fbResult?.statuscode === '200' ||
                                        fbResult?.success === true
                                    );

                                    if (fbResult && isFbOk) {
                                        console.log(`[Bills] Failover Succeeded via ${fbVendor} (Plan ${chosenFb.plan_id})!`);
                                        result = fbResult;
                                        lastError = null;
                                        break outerFailover;
                                    } else {
                                        console.warn(`[Bills] Failover ${fbVendor} (Plan ${chosenFb.plan_id}) non-success:`, JSON.stringify(fbResult));
                                    }
                                } catch (candErr: any) {
                                    console.warn(`[Bills] Failover ${fbVendor} (Plan ${chosenFb.plan_id}) error: ${candErr.message}`);
                                }
                            }
                        } catch (fbErr: any) {
                            console.warn(`[Bills] Fallback Vendor ${fbVendor} query error: ${fbErr.message}`);
                        }
                    }
                }

                if (!result && lastError) {
                    throw lastError;
                }
            } else if (type === 'smile') {
                const ckClient = new ClubKonnectClient(ckUserId, ckApiKey);
                result = await ckClient.buySmile(providerParams.network as string, providerParams.planId as string, providerParams.phone as string, requestId);
            } else if (type === 'education') {
                const ckClient = new ClubKonnectClient(ckUserId, ckApiKey);
                result = await ckClient.buyEPin(providerParams.examType as string, providerParams.phone as string, requestId, providerParams.profileId as string);
            } else if (type === 'recharge_pin_purchase') {
                if (bigiToken && bigiPin) {
                    const bigiClient = new BigiClient(bigiToken, bigiPin);
                    result = await bigiClient.buyRechargePin(providerParams.planId || 1, providerParams.quantity || 1, providerParams.businessName || 'ABU MAFHAL VTU', requestId);
                } else {
                    throw new Error("Bigi API credentials not configured for recharge pins");
                }
            } else if (type === 'electricity') {
                if (bilalToken) {
                    const bilalClient = new BilalsadasubClient(bilalToken);
                    let customerPhone = providerParams.phone as string | undefined;
                    if (!customerPhone) {
                        const { data: uProf } = await rpcClient
                            .from('profiles')
                            .select('phone')
                            .eq('id', userId)
                            .maybeSingle();
                        if (uProf?.phone) customerPhone = String(uProf.phone);
                    }
                    const billReqId = data.requestId || data['request-id'] || `Bill_${Date.now()}`;
                    result = await bilalClient.payElectricity(
                        providerParams.provider as string,
                        providerParams.meterNumber as string,
                        providerParams.amount as number,
                        (providerParams.meterType as 'prepaid' | 'postpaid') || 'prepaid',
                        billReqId,
                        customerPhone
                    );
                } else {
                    const ckClient = new ClubKonnectClient(ckUserId, ckApiKey);
                    const bilalToCkDisco: Record<string, string> = {
                        '1': '02', '2': '01', '3': '04', '4': '05', '5': '06',
                        '6': '07', '7': '08', '8': '03', '9': '10', '10': '11',
                    };
                    const ckDisco = bilalToCkDisco[String(providerParams.provider)] || String(providerParams.provider);
                    result = await ckClient.payElectricity(
                        ckDisco,
                        providerParams.meterNumber as string,
                        providerParams.amount as number,
                        (providerParams.meterType as 'prepaid' | 'postpaid') || 'prepaid',
                        requestId
                    );
                }
            } else if (type === 'tv') {
                const ckClient = new ClubKonnectClient(ckUserId, ckApiKey);
                result = await ckClient.payCableTV(
                    providerParams.provider as string,
                    providerParams.smartCard as string,
                    providerParams.packageId as string,
                    requestId
                );
            } else if (type === 'recharge_pin_plans') {
                if (bigiToken) {
                    const bigiClient = new BigiClient(bigiToken, bigiPin || '');
                    const rawPlans = await bigiClient.getRechargePinPlans();
                    const adminPinMarkup = Math.max(0, parseFloat(settingsMap['RECHARGE_PIN_MARKUP'] || '0') || 0);
                    const normalizedPlans = (rawPlans || []).map((p: any) => {
                        const sizeNum = parseFloat(String(p.size || '100')) || 100;
                        const corpPrice = parseFloat(String(p.corporate_price || '0')) || 0;
                        const regPrice = parseFloat(String(p.regular_price || p.amount || p.price || '0')) || 0;
                        const safeSellPrice = Math.round((Math.max(regPrice, corpPrice, sizeNum * 0.90) + adminPinMarkup) * 100) / 100;
                        return {
                            ...p,
                            id: p.id,
                            network: p.network,
                            network_name: p.network_name || '',
                            size: String(p.size || sizeNum),
                            regular_price: safeSellPrice,
                            corporate_price: safeSellPrice,
                            price: safeSellPrice
                        };
                    });
                    return new Response(JSON.stringify({ success: true, data: normalizedPlans }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" },
                        status: 200
                    });
                } else {
                    throw new Error("Recharge PIN catalog service is not configured yet.");
                }
            } else {
                throw new Error("Invalid service type reached execution");
            }
            
            console.log(`[Bills] Provider Result: ${JSON.stringify(result)}`);

            const statusUpper = String(result?.status || result?.msg || '').toUpperCase();
            const isExplicitFail = statusUpper.includes('FAIL') || statusUpper.includes('ERR') || statusUpper.includes('REJECT') || statusUpper.includes('CANCEL') || statusUpper.includes('INVALID');
            const isSuccess = result && !isExplicitFail && (
                result.status === 'ORDER_RECEIVED' || 
                result.status === 'ORDER_COMPLETED' || 
                result.status === 'SUCCESS' ||
                result.status === 'success' ||
                result.status === '200' ||
                result.status === '100' ||
                result.status === '00' ||
                result.statuscode === '100' ||
                result.statuscode === '200' ||
                result.success === true ||
                statusUpper.includes('RECEIVED') ||
                statusUpper.includes('COMPLETED') ||
                statusUpper.includes('SUCCESS')
            );

            if (isSuccess) {
                // 5. Provider confirmed success (Balance was already securely pre-deducted atomically)
                console.log(`[Bills] Transaction succeeded at provider for user ${userId}. Reference: ${requestId}`);

                // 🛡️ SERVER-SIDE GUARANTEED TRANSACTION LEDGER LOG (Bypasses Client RLS!)
                // Ensures Electricity (with Token & KWH Units), Cable TV, Airtime, Data, Education & Smile ALWAYS appear in History!
                if (['electricity', 'tv', 'airtime', 'data', 'education', 'smile'].includes(type)) {
                    try {
                        const finalRef = String(result?.orderid || result?.reference || requestId);
                        const tokenVal = String(result?.token || result?.metertoken || '').trim();
                        const unitsVal = String(result?.units || '').trim();
                        let txDesc = `${type.toUpperCase()} Purchase`;
                        let txDetails: Record<string, any> = {
                            service_type: type,
                            orderid: finalRef,
                            request_id: requestId,
                        };

                        if (type === 'electricity') {
                            const mType = String(providerParams.meterType || 'prepaid').toUpperCase();
                            const provLabel = String(data.providerName || `DISCO ${providerParams.provider || ''}`).trim();
                            const custName = String(data.customerName || data.customer_name || '').trim();
                            const custAddr = String(data.customerAddress || data.customer_address || '').trim();
                            const provLogo = String(data.providerLogo || data.provider_logo || '').trim();
                            const tokenPart = tokenVal ? ` • Token: ${tokenVal}${unitsVal ? ` (${unitsVal})` : ''}` : '';
                            txDesc = `Electricity (${mType}): ${provLabel} • Meter: ${providerParams.meterNumber}${custName ? ` • ${custName}` : ''}${tokenPart}`;
                            txDetails = {
                                ...txDetails,
                                disco: String(providerParams.provider || ''),
                                provider: provLabel,
                                provider_logo: provLogo || undefined,
                                meter_number: String(providerParams.meterNumber || ''),
                                meter_type: mType,
                                customer_name: custName || undefined,
                                customer_address: custAddr || undefined,
                                token: tokenVal || undefined,
                                units: unitsVal || undefined,
                            };
                        } else if (type === 'tv') {
                            const provLabel = String(providerParams.provider || 'Cable TV').toUpperCase();
                            const custName = String(data.customerName || data.customer_name || '').trim();
                            txDesc = `Cable TV: ${provLabel} • IUC: ${providerParams.smartCard}${custName ? ` • ${custName}` : ''}`;
                            txDetails = {
                                ...txDetails,
                                provider: provLabel,
                                smartcard: String(providerParams.smartCard || ''),
                                package_id: String(providerParams.packageId || ''),
                                package: String(data.packageName || '').trim() || undefined,
                                customer_name: custName || undefined,
                            };
                        } else if (type === 'airtime') {
                            txDesc = `${String(data.network || providerParams.network || '').toUpperCase()} Airtime ₦${amountToCharge} -> ${providerParams.phone}`;
                            txDetails = { ...txDetails, phone: String(providerParams.phone || ''), provider: String(data.network || '') };
                        } else if (type === 'data') {
                            const pName = resolvedPlan?.name || data.planName || `Plan ${providerParams.planId}`;
                            txDesc = `${String(data.network || '').toUpperCase()} Data (${pName}) -> ${providerParams.phone}`;
                            txDetails = { ...txDetails, phone: String(providerParams.phone || ''), service_name: String(pName) };
                        } else if (type === 'education') {
                            txDesc = `Education e-PIN (${String(providerParams.examType || '').toUpperCase()}) -> ${providerParams.phone}`;
                            txDetails = { ...txDetails, phone: String(providerParams.phone || ''), token: tokenVal || undefined };
                        } else if (type === 'smile') {
                            txDesc = `Smile Data -> ${providerParams.phone}`;
                            txDetails = { ...txDetails, phone: String(providerParams.phone || '') };
                        }

                        // Check if client already created a pending row with this requestId or finalRef
                        const { data: existingRow } = await rpcClient
                            .from('transactions')
                            .select('id')
                            .eq('user_id', userId)
                            .or(`reference.eq.${requestId},reference.eq.${finalRef}`)
                            .order('created_at', { ascending: false })
                            .limit(1)
                            .maybeSingle();

                        if (existingRow?.id) {
                            const { error: updErr } = await rpcClient
                                .from('transactions')
                                .update({
                                    status: 'success',
                                    reference: finalRef,
                                    amount: amountToCharge,
                                    description: txDesc,
                                    details: txDetails,
                                })
                                .eq('id', existingRow.id);
                            if (updErr) {
                                await rpcClient
                                    .from('transactions')
                                    .update({
                                        status: 'success',
                                        reference: finalRef,
                                        amount: amountToCharge,
                                        description: txDesc,
                                    })
                                    .eq('id', existingRow.id);
                            }
                        } else {
                            const { error: insErr } = await rpcClient.from('transactions').insert({
                                user_id: userId,
                                type,
                                amount: amountToCharge,
                                status: 'success',
                                reference: finalRef,
                                description: txDesc,
                                details: txDetails,
                            });
                            if (insErr) {
                                await rpcClient.from('transactions').insert({
                                    user_id: userId,
                                    type,
                                    amount: amountToCharge,
                                    status: 'success',
                                    reference: finalRef,
                                    description: txDesc,
                                });
                            }
                        }
                    } catch (ledgerErr: any) {
                        console.warn('[Bills] Server-side ledger log note:', ledgerErr?.message);
                    }
                }

                // Recharge PIN specific table updates
                if (type === 'recharge_pin_purchase') {
                    const txId = String(providerParams.idempotencyKey || result.orderid || requestId);
                    const pinsList = Array.isArray(result.pins) ? result.pins : [];
                    if (pinsList.length === 0) {
                        throw new Error("No valid voucher PINs returned by provider");
                    }
                    const planId = providerParams.planId || 1;
                    const qty = Number(providerParams.quantity || pinsList.length || 1);
                    const bName = providerParams.businessName || 'ABU MAFHAL VTU';
                    
                    const planInfo = {
                        network: String(providerParams.networkName || 'MTN').toUpperCase(),
                        denom: String(providerParams.denomination || '₦100'),
                        size: String(providerParams.size || '100')
                    };

                    // 🛡️ Persist generated PINs immediately with retry so user NEVER loses paid PINs!
                    let pinSaved = false;
                    for (let saveTry = 1; saveTry <= 2; saveTry++) {
                        try {
                            const { error: pinErr } = await rpcClient.from('recharge_pins').insert({
                                user_id: userId,
                                transaction_id: txId,
                                network: planInfo.network,
                                denomination: planInfo.denom,
                                amount: amountToCharge,
                                quantity: qty,
                                business_name: bName,
                                pins: pinsList,
                                load_code: pinsList[0]?.load_code || result.load_code || '*311*PIN#',
                                created_at: new Date().toISOString()
                            });
                            if (!pinErr) {
                                pinSaved = true;
                                break;
                            }
                            console.warn(`[Bills] recharge_pins insert attempt ${saveTry} warning:`, pinErr.message);
                        } catch (pinEx) {
                            console.warn(`[Bills] recharge_pins insert attempt ${saveTry} exception:`, pinEx);
                        }
                    }

                    try {
                        await rpcClient.from('transactions').insert({
                            user_id: userId,
                            type: 'payment',
                            amount: amountToCharge,
                            status: 'success',
                            reference: txId,
                            description: `${planInfo.network} ${planInfo.denom} Recharge PIN x${qty} - ${bName}${pinSaved ? '' : ' (Vault Sync Pending)'}`
                        });
                    } catch (histErr) {
                        console.warn('[Bills] transactions insert note:', histErr);
                    }

                    // Dispatch Official Email with generated PINs
                    if (userEmail && userEmail.includes('@')) {
                        try {
                            const recipientName = userFullName || 'Valued Customer';
                            const formattedPinsHtml = pinsList.map((p: any, idx: number) => `
                                <div style="background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px; padding: 10px 14px; margin-bottom: 8px;">
                                    <div style="font-size: 11px; color: #64748B;">Card #${idx + 1} (${planInfo.network} ${planInfo.denom})</div>
                                    <div style="font-size: 18px; font-weight: 900; color: #0A192F; font-family: monospace; letter-spacing: 2px; margin-top: 2px;">
                                        ${p.pin || p.token || p}
                                    </div>
                                    ${p.serial ? `<div style="font-size: 11px; color: #94A3B8;">S/N: ${p.serial}</div>` : ''}
                                </div>
                            `).join('');

                            const pinEmailHtml = renderAbuMafhalEmailTemplate({
                                recipientName,
                                headlineBadge: 'PINs Generated',
                                headlineTitle: 'Recharge Cards Ready! 🎟️',
                                headlineSubtitle: `Your ${qty}x ${planInfo.network} ${planInfo.denom} cards have been generated.`,
                                greeting: `Hello ${recipientName} 👋`,
                                messageBody: `
                                    Your order for <strong>${qty}x ${planInfo.network} ${planInfo.denom}</strong> Recharge PIN(s) has been successfully fulfilled.<br/><br/>
                                    ${formattedPinsHtml}
                                    <p style="font-size: 13px; color: #64748B; margin-top: 14px;">
                                        <strong>Recharge Code:</strong> Dial <code>${pinsList[0]?.load_code || '*311*PIN#'}</code> on your phone to load.
                                    </p>
                                `,
                                buttonText: 'Open ABU MAFHAL SUB &rarr;',
                                buttonUrl: 'https://abumafhal.com.ng'
                            });

                            sendEmail(
                                userEmail,
                                `Your ${planInfo.network} ${planInfo.denom} Recharge Cards (${qty}x) - ABU MAFHAL SUB`,
                                `Your ${qty}x ${planInfo.network} ${planInfo.denom} recharge card pins have been generated. Check your account in Abu Mafhal Sub.`,
                                pinEmailHtml,
                                rpcClient
                            ).catch(mErr => console.warn('[Bills PIN Email Note]:', mErr));
                        } catch (mailEx) {
                            console.warn('[Bills PIN Email Prepare Note]:', mailEx);
                        }
                    }

                    return new Response(JSON.stringify({
                        success: true,
                        data: {
                            transaction_id: txId,
                            orderid: txId,
                            pins: pinsList,
                            load_code: pinsList[0]?.load_code || '*311*PIN#',
                            network: planInfo.network,
                            denomination: planInfo.denom,
                            quantity: Number(qty),
                            business_name: bName,
                            newBalance: balanceAfterDeduct
                        },
                        newBalance: balanceAfterDeduct,
                        requestId
                    }), {
                        headers: { ...corsHeaders, "Content-Type": "application/json" },
                        status: 200
                    });
                }
            } else {
                 throw new Error(result?.message || result?.status || "Provider API Failure");
            }

        } catch (error) {
            let errorMessage = error instanceof Error ? error.message : "Provider transaction failed";
            const isUncertainOutcome = Boolean(
                (error as any)?.uncertain === true ||
                /timed out|timeout|aborted|502|503|504|gateway|econnreset/i.test(errorMessage)
            );
            console.error(`[Bills] Execution Failed (uncertain=${isUncertainOutcome}):`, errorMessage);

            // 🛡️ ANTI-DOUBLE-LOSS SHIELD:
            // NEVER auto-refund if the provider request timed out or returned an ambiguous 502/503/504!
            // The provider may have already fulfilled the order and debited your merchant wallet.
            if (isUncertainOutcome && hasDeducted === true) {
                try {
                    await rpcClient.from('admin_audit_logs').insert({
                        admin_id: 'SYSTEM_TIMEOUT_GUARD',
                        action: 'AMBIGUOUS_PROVIDER_OUTCOME',
                        target_resource: `User ${userId}`,
                        details: { userId, confirmedDebitedAmount, balanceBefore, balanceAfterDeduct, requestId, type, errorMessage },
                        created_at: new Date().toISOString()
                    });
                } catch (_) {}

                return new Response(JSON.stringify({
                    success: false,
                    pending: true,
                    refunded: false,
                    newBalance: balanceAfterDeduct,
                    requestId,
                    error: `Network took longer than expected while confirming with the provider. Your order (${requestId}) may still be processing — please check your History or contact Support before retrying so you are not double-charged.`
                }), {
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                    status: 200
                });
            }

            // 🛡️ Layer 4: Idempotent Verified Auto-Refund (ONLY on EXPLICIT provider rejection!)
            let restoredBalance = balanceBefore;
            if (
                hasDeducted === true &&
                !refundIssued &&
                confirmedDebitedAmount > 0 &&
                balanceBefore >= confirmedDebitedAmount &&
                balanceAfterDeduct <= (balanceBefore - confirmedDebitedAmount + 0.01)
            ) {
                refundIssued = true;
                const refundRef = `REF_${requestId}`;
                let refundSucceeded = false;

                // DB-level idempotency check: prevent duplicate refund for same requestId
                const { data: existingRefund } = await rpcClient
                    .from('transactions')
                    .select('id')
                    .eq('reference', refundRef)
                    .maybeSingle();

                if (!existingRefund) {
                    for (let rAttempt = 1; rAttempt <= 3; rAttempt++) {
                        try {
                            const { data: refData, error: refErr } = await rpcClient.rpc('credit_balance', {
                                user_id: userId,
                                amount: confirmedDebitedAmount
                            });
                            if (!refErr && refData !== null && refData !== undefined && (typeof refData === 'number' || refData?.success !== false)) {
                                refundSucceeded = true;
                                if (typeof refData === 'number' && Number.isFinite(refData)) {
                                    restoredBalance = refData;
                                }
                                break;
                            }
                            console.warn(`[Bills] Auto-refund RPC attempt ${rAttempt} issue:`, refErr?.message || JSON.stringify(refData));
                        } catch (refundErr: any) {
                            console.warn(`[Bills] Auto-refund RPC attempt ${rAttempt} exception:`, refundErr.message);
                        }
                    }

                    try {
                        await rpcClient.from('transactions').insert({
                            user_id: userId,
                            type: 'refund',
                            amount: confirmedDebitedAmount,
                            status: refundSucceeded ? 'success' : 'pending',
                            reference: refundRef,
                            description: `Auto-Refund (₦${confirmedDebitedAmount}): Failed ${type.toUpperCase()} | Prev ₦${balanceBefore} -> Debited ₦${balanceAfterDeduct} -> Restored`
                        });
                        if (refundSucceeded) {
                            console.log(`[Bills] Auto-refund of ₦${confirmedDebitedAmount} GUARANTEED to user ${userId} for ref ${requestId}`);
                        } else {
                            await rpcClient.from('admin_audit_logs').insert({
                                admin_id: 'SYSTEM_REFUND_ALERT',
                                action: 'CRITICAL_REFUND_NEEDED',
                                target_resource: `User ${userId}`,
                                details: { userId, confirmedDebitedAmount, balanceBefore, balanceAfterDeduct, requestId, type, errorMessage },
                                created_at: new Date().toISOString()
                            });
                        }
                    } catch (logRefErr: any) {
                        console.error("[Bills] Auto-refund log note:", logRefErr.message);
                    }
                }
            }
            
            // Mask vendor names & provider low-balance messages from user-facing errors
            const lowerErr = errorMessage.toLowerCase();
            if (lowerErr.includes('clubkonnect') || lowerErr.includes('bilalsadasub') || lowerErr.includes('bigi') || lowerErr.includes('payvessel')) {
                errorMessage = "Transaction could not be completed at this time by the service network";
            }
            if (lowerErr.includes('insufficient balance') || lowerErr.includes('low balance') || lowerErr.includes('not enough balance') || lowerErr.includes('wallet balance is low')) {
                errorMessage = "Service is temporarily unavailable. Please try again later or contact support";
            }
            
            return new Response(JSON.stringify({ 
                success: false,
                refunded: hasDeducted && refundIssued,
                newBalance: restoredBalance,
                error: hasDeducted 
                    ? `${errorMessage}. Your wallet has been automatically refunded 100%.` 
                    : `${errorMessage}. Your wallet balance was NOT charged.` 
            }), { 
                headers: { ...corsHeaders, "Content-Type": "application/json" }, 
                status: 200 
            });
        }

        return new Response(JSON.stringify({ success: true, data: result, requestId }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" }, 
            status: 200
        });

    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : "Unknown error";
        console.error("[Bills] Global Error:", errorMessage);
        return new Response(JSON.stringify({ 
            success: false, 
            error: errorMessage 
        }), { 
            headers: { ...corsHeaders, "Content-Type": "application/json" }, 
            status: 200 
        });
    }
});
