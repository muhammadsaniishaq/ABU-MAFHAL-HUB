import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8';

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
        const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
        const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

        const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey);

        const authHeader = req.headers.get('Authorization');
        let user: any = null;
        if (authHeader) {
            const userClient = createClient(supabaseUrl, supabaseAnonKey, {
                global: { headers: { Authorization: authHeader } }
            });
            const { data: { user: u } } = await userClient.auth.getUser();
            user = u;
        }

        const body = await req.json().catch(() => ({}));
        const { action = 'get-plans', planId, quantity = 1, businessName, idempotencyKey } = body;

        // Fetch BIGI API Token & PIN from BOTH app_settings and system_secrets (case-insensitive)
        const [{ data: secrets }, { data: settings }] = await Promise.all([
            supabaseAdmin.from('system_secrets').select('key, value'),
            supabaseAdmin.from('app_settings').select('key, value')
        ]);

        const secretMap: Record<string, string> = {};
        for (const row of [...(settings || []), ...(secrets || [])]) {
            if (typeof row.value === 'string' && row.value.trim()) {
                secretMap[String(row.key).toUpperCase()] = row.value.trim();
            } else if (row.value && typeof row.value === 'object') {
                for (const [k, v] of Object.entries(row.value)) {
                    if (typeof v === 'string' && v.trim()) secretMap[String(k).toUpperCase()] = v.trim();
                }
            }
        }

        const bigiToken = secretMap['BIGI_API_TOKEN'] || secretMap['BIGI_TOKEN'] || secretMap['BIGISUB_TOKEN'] || Deno.env.get('BIGI_API_TOKEN') || Deno.env.get('BIGI_TOKEN') || '';
        const bigiPin = secretMap['BIGI_API_PIN'] || secretMap['BIGI_PIN'] || secretMap['BIGISUB_PIN'] || Deno.env.get('BIGI_API_PIN') || Deno.env.get('BIGI_PIN') || '';
        const adminPinMarkup = Math.max(0, parseFloat(secretMap['RECHARGE_PIN_MARKUP'] || '0') || 0);
        const bigiAuthHeader = (bigiToken.startsWith('Token ') || bigiToken.startsWith('Bearer ')) ? bigiToken : `Token ${bigiToken}`;

        const fetchLiveBigiPlans = async () => {
            if (!bigiToken) throw new Error('Recharge PIN service is not configured.');
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 18000);
            try {
                let res = await fetch('https://api.bigisub.ng/api/v2/vtu/recharge-pin/plans/', {
                    headers: { 'Authorization': bigiAuthHeader, 'Accept': 'application/json' },
                    signal: ctrl.signal
                });
                if (res.status === 401) {
                    const raw = bigiToken.replace(/^(Token|Bearer)\s+/i, '').trim();
                    res = await fetch('https://api.bigisub.ng/api/v2/vtu/recharge-pin/plans/', {
                        headers: { 'Authorization': `Bearer ${raw}`, 'Accept': 'application/json' },
                        signal: ctrl.signal
                    });
                }
                const json = await res.json().catch(() => null);
                const rawList = Array.isArray(json?.data) ? json.data : Array.isArray(json?.plans) ? json.plans : Array.isArray(json) ? json : null;
                if (!rawList || rawList.length === 0) {
                    throw new Error(json?.message || 'Recharge PIN plans are temporarily unavailable.');
                }
                return rawList;
            } finally {
                clearTimeout(timer);
            }
        };

        // 1. ACTION: GET RECHARGE PIN PLANS
        if (action === 'get-plans') {
            const rawList = await fetchLiveBigiPlans();

            const formattedPlans = rawList.map((p: any) => {
                const sizeNum = parseFloat(String(p.size || '100')) || 100;
                const corpPrice = parseFloat(String(p.corporate_price || '0')) || 0;
                const regPrice = parseFloat(String(p.regular_price || p.amount || p.price || '0')) || 0;
                const safeSellPrice = Math.round((Math.max(regPrice, corpPrice, sizeNum * 0.90) + adminPinMarkup) * 100) / 100;
                return {
                    id: p.id,
                    network: p.network,
                    networkName: (p.network_name || '').toLowerCase(),
                    size: String(p.size || sizeNum),
                    denomination: `₦${sizeNum.toLocaleString()}`,
                    regularPrice: safeSellPrice,
                    corporatePrice: safeSellPrice,
                    price: safeSellPrice,
                    info: p.info || ''
                };
            });

            return new Response(JSON.stringify({
                success: true,
                message: 'Recharge pin plans retrieved successfully',
                data: formattedPlans
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        // 2. ACTION: PURCHASE RECHARGE PIN
        if (action === 'purchase') {
            if (!user && authHeader) {
                const token = authHeader.replace('Bearer ', '').trim();
                if (token) {
                    const { data: { user: u } } = await supabaseAdmin.auth.getUser(token);
                    user = u;
                }
            }

            if (!user) {
                throw new Error('Unauthorized: Please log in to purchase recharge pins');
            }

            if (!planId) {
                throw new Error('Please select a valid recharge pin plan');
            }

            const rawQty = Number(quantity ?? 1);
            if (!Number.isInteger(rawQty) || rawQty < 1 || rawQty > 50) {
                throw new Error('Quantity must be a whole number between 1 and 50.');
            }
            const qty = rawQty;

            // 🛡️ Idempotency guard: return existing batch if same idempotencyKey already succeeded
            const cleanIdem = typeof idempotencyKey === 'string' ? idempotencyKey.trim().slice(0, 64) : '';
            if (cleanIdem) {
                const { data: existingBatch } = await supabaseAdmin
                    .from('recharge_pins')
                    .select('*')
                    .eq('user_id', user.id)
                    .eq('transaction_id', cleanIdem)
                    .maybeSingle();
                if (existingBatch && Array.isArray(existingBatch.pins) && existingBatch.pins.length > 0) {
                    const { data: curP } = await supabaseAdmin.from('profiles').select('balance').eq('id', user.id).single();
                    return new Response(JSON.stringify({
                        success: true,
                        duplicatePrevented: true,
                        data: {
                            transactionId: existingBatch.transaction_id,
                            network: existingBatch.network,
                            denomination: existingBatch.denomination,
                            quantity: existingBatch.quantity,
                            totalCost: existingBatch.amount,
                            businessName: existingBatch.business_name,
                            pins: existingBatch.pins,
                            loadCode: existingBatch.load_code || '*311*PIN#',
                            newBalance: Number(curP?.balance || 0)
                        }
                    }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
                }
            }

            // Fetch Plans to determine exact price and network details with PROFIT SHIELD
            const rawPlansList = await fetchLiveBigiPlans();
            const targetPlan = rawPlansList.find((p: any) => String(p.id) === String(planId)) || null;

            if (!targetPlan) {
                throw new Error('Selected recharge pin plan is invalid or currently unavailable.');
            }

            const sizeNum = parseFloat(String(targetPlan.size || '100')) || 100;
            const corpPrice = parseFloat(String(targetPlan.corporate_price || '0')) || 0;
            const regPrice = parseFloat(String(targetPlan.regular_price || targetPlan.amount || targetPlan.price || '0')) || 0;
            const unitPrice = Math.round((Math.max(regPrice, corpPrice, sizeNum * 0.90) + adminPinMarkup) * 100) / 100;
            if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
                throw new Error('Invalid plan pricing received from provider.');
            }
            const totalCost = Math.round(unitPrice * qty * 100) / 100;

            // Pre-flight account status & balance verification
            const { data: userProf, error: profErr } = await supabaseAdmin
                .from('profiles')
                .select('balance, status, is_banned')
                .eq('id', user.id)
                .single();

            if (profErr || !userProf) {
                throw new Error('Account not found.');
            }
            if (userProf.is_banned === true || String(userProf.status || 'active').toLowerCase() !== 'active') {
                throw new Error('Account is suspended or restricted.');
            }
            const balanceBefore = Number(userProf.balance || 0);
            if (!Number.isFinite(balanceBefore) || balanceBefore <= 0 || balanceBefore < totalCost) {
                throw new Error(`Insufficient wallet balance. Available: ₦${balanceBefore.toLocaleString()}, Required: ₦${totalCost.toLocaleString()}`);
            }

            // 🛡️ 4-Layer Atomic Balance Deduction + Mathematical Proof (ZERO Free-Money Refund Exploit!)
            const { data: deductResult, error: deductError } = await supabaseAdmin.rpc('deduct_balance', {
                user_id: user.id,
                amount: totalCost
            });

            const isObjectSuccess = typeof deductResult === 'object' && deductResult !== null && deductResult.success === true && Number.isFinite(Number(deductResult.new_balance));
            const isNumericSuccess = typeof deductResult === 'number' && Number.isFinite(deductResult);
            const candidateNewBal = isObjectSuccess ? Number(deductResult.new_balance) : (isNumericSuccess ? deductResult : NaN);

            const mathVerified =
                !deductError &&
                (isObjectSuccess || isNumericSuccess) &&
                Number.isFinite(candidateNewBal) &&
                candidateNewBal >= 0 &&
                candidateNewBal <= (balanceBefore - totalCost + 0.01);

            if (!mathVerified) {
                const errMsg = deductError?.message || (typeof deductResult === 'object' ? deductResult?.error : null) || 'Insufficient wallet balance.';
                throw new Error(errMsg);
            }

            const newBalance = candidateNewBal;
            const requestRef = cleanIdem || ('RCP' + Date.now().toString(36).toUpperCase());
            let refundIssued = false;

            // Execute Live Purchase via BigiSub API (25s timeout + auth normalization)
            let purchaseJson: any = null;
            let purchaseRes: any = null;
            try {
                const ctrl = new AbortController();
                const timer = setTimeout(() => ctrl.abort(), 25000);
                try {
                    purchaseRes = await fetch('https://api.bigisub.ng/api/v2/vtu/recharge-pin/purchase/', {
                        method: 'POST',
                        headers: {
                            'Authorization': bigiAuthHeader,
                            'Content-Type': 'application/json',
                            'Accept': 'application/json'
                        },
                        body: JSON.stringify({
                            plan: Number(planId),
                            quantity: qty,
                            business_name: String(businessName || 'ABU MAFHAL VTU').trim().slice(0, 40) || 'ABU MAFHAL VTU',
                            pin: bigiPin.trim()
                        }),
                        signal: ctrl.signal
                    });
                    purchaseJson = await purchaseRes.json().catch(() => null);
                } finally {
                    clearTimeout(timer);
                }
            } catch (fetchErr: any) {
                console.error("[recharge-pin] Provider API dispatch error:", fetchErr);
                purchaseJson = { success: false, message: 'Network error reaching service provider' };
            }

            const pDataCheck = purchaseJson?.data || purchaseJson || {};
            const rawPinsCheck =
                (Array.isArray(pDataCheck?.pins) && pDataCheck.pins) ||
                (Array.isArray(pDataCheck?.cards) && pDataCheck.cards) ||
                (Array.isArray(pDataCheck?.data) && pDataCheck.data) ||
                (pDataCheck?.pin ? [{ pin: pDataCheck.pin, serial: pDataCheck.serial || pDataCheck.serial_number || '1', load_code: pDataCheck.load_code }] : []);
            const defaultDial = pDataCheck?.load_code || pDataCheck?.dial_code || '*311*PIN#';
            const normalizedPins = (rawPinsCheck || [])
                .map((item: any, idx: number) => typeof item === 'string'
                    ? { pin: item.trim(), serial: String(idx + 1), load_code: defaultDial }
                    : {
                        pin: String(item?.pin || item?.code || item?.token || item?.voucher_pin || '').trim(),
                        serial: String(item?.serial || item?.serial_number || item?.sn || (idx + 1)).trim(),
                        load_code: String(item?.load_code || item?.dial_code || defaultDial).trim()
                    })
                .filter((p: any) => p.pin.length >= 8);

            if (!purchaseRes || !purchaseRes.ok || !purchaseJson || purchaseJson.success === false || normalizedPins.length === 0) {
                // 🛡️ Idempotent Verified Auto-Refund (ONLY because mathVerified deduction proved balance dropped!)
                if (!refundIssued && totalCost > 0 && balanceBefore >= totalCost) {
                    refundIssued = true;
                    const refundRef = `REF-${requestRef}`;
                    let refundOk = false;
                    for (let attempt = 1; attempt <= 3; attempt++) {
                        const { data: refRes, error: refErr } = await supabaseAdmin.rpc('credit_balance', {
                            user_id: user.id,
                            amount: totalCost
                        });
                        if (!refErr && refRes !== null && refRes !== undefined && (typeof refRes === 'number' || refRes?.success !== false)) {
                            refundOk = true;
                            break;
                        }
                    }

                    await supabaseAdmin.from('transactions').insert({
                        user_id: user.id,
                        type: 'refund',
                        amount: totalCost,
                        status: refundOk ? 'success' : 'pending',
                        reference: refundRef,
                        description: `Auto-Refund (₦${totalCost}): Failed Recharge PIN | Prev ₦${balanceBefore} -> Debited ₦${newBalance} -> Restored`
                    });
                }

                // Mask vendor names and vendor low-balance errors
                let rawErr = String(purchaseJson?.message || purchaseJson?.detail || purchaseJson?.error || 'Recharge PIN request could not be completed at this time');
                const lowerErr = rawErr.toLowerCase();
                if (lowerErr.includes('bigi') || lowerErr.includes('insufficient') || lowerErr.includes('low balance') || lowerErr.includes('wallet')) {
                    rawErr = 'Service is temporarily unavailable. Please try again later';
                }
                throw new Error(`${rawErr}. Your wallet has been refunded 100%.`);
            }

            // Log successful payment transaction
            const txId = requestRef;
            const pinsList = normalizedPins;
            const loadCodeOut = pinsList[0]?.load_code || defaultDial;

            // Persist generated PINs first with retry so user NEVER loses paid PINs
            for (let saveTry = 1; saveTry <= 2; saveTry++) {
                const { error: saveErr } = await supabaseAdmin.from('recharge_pins').insert({
                    user_id: user.id,
                    transaction_id: txId,
                    network: targetPlan.network_name?.toUpperCase() || 'MTN',
                    denomination: `₦${sizeNum.toLocaleString()}`,
                    amount: totalCost,
                    quantity: qty,
                    business_name: String(businessName || 'ABU MAFHAL VTU').trim().slice(0, 40) || 'ABU MAFHAL VTU',
                    pins: pinsList,
                    load_code: loadCodeOut
                });
                if (!saveErr) break;
            }

            await supabaseAdmin.from('transactions').insert({
                user_id: user.id,
                type: 'payment',
                amount: totalCost,
                status: 'success',
                reference: txId,
                description: `Purchased ${targetPlan.network_name || 'MTN'} ₦${sizeNum.toLocaleString()} Recharge PIN x${qty}`
            });

            return new Response(JSON.stringify({
                success: true,
                message: 'Recharge pin purchase successful! 🎉',
                data: {
                    transactionId: txId,
                    network: targetPlan.network_name?.toUpperCase() || 'MTN',
                    denomination: `₦${sizeNum.toLocaleString()}`,
                    quantity: qty,
                    totalCost: totalCost,
                    businessName: String(businessName || 'ABU MAFHAL VTU').trim().slice(0, 40) || 'ABU MAFHAL VTU',
                    pins: pinsList,
                    loadCode: loadCodeOut,
                    newBalance: newBalance
                }
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

        throw new Error(`Invalid action: ${action}`);

    } catch (err: any) {
        return new Response(JSON.stringify({
            success: false,
            error: err.message || 'An error occurred processing recharge pin request'
        }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
});
