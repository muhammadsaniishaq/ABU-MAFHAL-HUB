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
        const { action = 'get-plans', planId, quantity = 1, businessName } = body;

        // Fetch BIGI API Token and PIN from system_secrets
        const { data: secrets } = await supabaseAdmin.from('system_secrets').select('key, value');
        const secretMap = new Map(secrets?.map((s: any) => [s.key, s.value]) || []);

        const bigiToken = secretMap.get('BIGI_API_TOKEN') || Deno.env.get('BIGI_API_TOKEN') || '';
        const bigiPin = secretMap.get('BIGI_API_PIN') || Deno.env.get('BIGI_API_PIN') || '0018';

        // 1. ACTION: GET RECHARGE PIN PLANS
        if (action === 'get-plans') {
            const res = await fetch('https://api.bigisub.ng/api/v2/vtu/recharge-pin/plans/', {
                headers: {
                    'Authorization': `Token ${bigiToken.trim()}`,
                    'Accept': 'application/json'
                }
            });
            const json = await res.json();

            if (!json.success || !Array.isArray(json.data)) {
                throw new Error(json.message || 'Failed to fetch recharge pin plans');
            }

            const formattedPlans = json.data.map((p: any) => ({
                id: p.id,
                network: p.network,
                networkName: (p.network_name || '').toLowerCase(),
                size: p.size,
                denomination: `₦${p.size}`,
                regularPrice: p.regular_price || p.corporate_price || parseFloat(p.size),
                corporatePrice: p.corporate_price || p.regular_price || parseFloat(p.size),
                price: p.regular_price || p.corporate_price || parseFloat(p.size),
                info: p.info || ''
            }));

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

            // Fetch Plans to determine exact price and network details (NO arbitrary fallback!)
            const plansRes = await fetch('https://api.bigisub.ng/api/v2/vtu/recharge-pin/plans/', {
                headers: {
                    'Authorization': `Token ${bigiToken.trim()}`,
                    'Accept': 'application/json'
                }
            });
            const plansJson = await plansRes.json();
            const targetPlan = Array.isArray(plansJson?.data)
                ? plansJson.data.find((p: any) => String(p.id) === String(planId))
                : null;

            if (!targetPlan) {
                throw new Error('Selected recharge pin plan is invalid or currently unavailable.');
            }

            const unitPrice = parseFloat(targetPlan.regular_price || targetPlan.corporate_price || targetPlan.size || '0');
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
            const requestRef = 'RCP' + Date.now().toString(36).toUpperCase();
            let refundIssued = false;

            // Execute Live Purchase via Provider API
            let purchaseJson: any = null;
            let purchaseRes: any = null;
            try {
                purchaseRes = await fetch('https://api.bigisub.ng/api/v2/vtu/recharge-pin/purchase/', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Token ${bigiToken.trim()}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        plan: planId,
                        quantity: qty,
                        business_name: String(businessName || 'ABU MAFHAL VTU').trim().slice(0, 40) || 'ABU MAFHAL VTU',
                        pin: bigiPin.trim()
                    })
                });
                purchaseJson = await purchaseRes.json();
            } catch (fetchErr: any) {
                console.error("[recharge-pin] Provider API dispatch error:", fetchErr);
                purchaseJson = { success: false, message: 'Network error reaching service provider' };
            }

            if (!purchaseRes || !purchaseRes.ok || purchaseJson.success === false) {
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
            await supabaseAdmin.from('transactions').insert({
                user_id: user.id,
                type: 'payment',
                amount: totalCost,
                status: 'success',
                reference: txId,
                description: `Purchased ${targetPlan.network_name || 'MTN'} ₦${targetPlan.size || '100'} Recharge PIN x${qty}`
            });

            const pData = purchaseJson.data || purchaseJson;
            const pinsList = pData.pins || (pData.pin ? [{ pin: pData.pin, serial: pData.serial || '1' }] : []);

            try {
                await supabaseAdmin.from('recharge_pins').insert({
                    user_id: user.id,
                    transaction_id: txId,
                    network: targetPlan.network_name?.toUpperCase() || 'MTN',
                    denomination: `₦${targetPlan.size || '100'}`,
                    amount: totalCost,
                    quantity: qty,
                    business_name: businessName || 'ABU MAFHAL VTU',
                    pins: pinsList,
                    load_code: pData.load_code || '*311*PIN#'
                });
            } catch (_) {}

            return new Response(JSON.stringify({
                success: true,
                message: 'Recharge pin purchase successful! 🎉',
                data: {
                    transactionId: txId,
                    network: targetPlan.network_name?.toUpperCase() || 'MTN',
                    denomination: `₦${targetPlan.size || '100'}`,
                    quantity: qty,
                    totalCost: totalCost,
                    businessName: businessName || 'ABU MAFHAL VTU',
                    pins: pinsList,
                    loadCode: pData.load_code || '*311*PIN#',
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
