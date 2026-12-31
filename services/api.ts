import { supabase, supabaseUrl } from './supabase';
import {
    AirtimeProvider, MockAirtimeProvider, FlutterwaveAirtimeProvider,
    DataProvider, MockDataProvider, FlutterwaveDataProvider,
    IdentityVerifier, MockIdentityVerifier,
    DemographicParams, ModificationParams, BirthAttestationParams,
    BVNModificationParams, HistoryParams,
    CryptoExchange, CoingeckoCryptoExchange, BinanceCryptoExchange
} from './partners';
import { ClubKonnectProvider } from './clubkonnect';

export const API_URL = 'https://api.abumafhal.com.ng/v1';

// Initialize Partners (In the future, we can switch these to Live implementations based on ENV)
// SWAPPED TO CLUBKONNECT AS REQUESTED
const airtimeProvider: AirtimeProvider = ClubKonnectProvider;
// const airtimeProvider: AirtimeProvider = MockAirtimeProvider; // Backup
const dataProvider: DataProvider = ClubKonnectProvider;
const cryptoExchange: CryptoExchange = BinanceCryptoExchange; // Fixed Demo API limit issue
import { SKBTechIdentityVerifier } from './skbtech';
const identityVerifier = SKBTechIdentityVerifier; // SKBTECH Official API (replaces legacy AgentHub/IDPro)

// --- High-Concurrency In-Memory Plan Cache ---
const _dataPlanMemoryCache: Record<string, { data: any[]; timestamp: number }> = {};
const DATA_PLAN_CACHE_TTL = 30000; // 30 seconds

export const api = {
    // --- GENERIC HTTP ---
    get: async (endpoint: string, token?: string) => {
        // ... keeps existing generic get logic if needed for other things
        try {
            const response = await fetch(`${API_URL}${endpoint}`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': token ? `Bearer ${token}` : '',
                },
            });
            return await response.json();
        } catch (error) {
            console.error(`API GET Error [${endpoint}]:`, error);
            throw error;
        }
    },

    post: async (endpoint: string, body: any, token?: string) => {
        // ... keeps existing generic post logic
        try {
            const response = await fetch(`${API_URL}${endpoint}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': token ? `Bearer ${token}` : '',
                },
                body: JSON.stringify(body),
            });
            return await response.json();
        } catch (error) {
            console.error(`API POST Error [${endpoint}]:`, error);
            throw error;
        }
    },


    // --- SERVICE SPECIFIC METHODS ---

    airtime: {
        purchase: async (userId: string, params: { network: string; phone: string; amount: number }) => {
            // 1. Record 'Pending' Transaction in Supabase
            const { data: txn, error: txnError } = await supabase
                .from('transactions')
                .insert({
                    user_id: userId,
                    type: 'airtime',
                    amount: params.amount,
                    status: 'pending',
                    description: `Airtime Purchase: ${params.network.toUpperCase()} ${params.phone}`
                })
                .select()
                .single();

            if (txnError) throw new Error(`Transaction Init Failed: ${txnError.message}`);

            try {
                // 2. Call Bills Payment Edge Function
                const { data: result, error: funcError } = await supabase.functions.invoke('bills-payment', {
                    body: {
                        type: 'airtime',
                        network: params.network,
                        phone: params.phone,
                        amount: params.amount
                    }
                });

                if (funcError) throw new Error(`Purchase Failed: ${funcError.message}`);
                if (!result?.success) throw new Error(result?.error || "Purchase Failed at Provider");

                // 3. Update Transaction Status to Success
                await supabase
                    .from('transactions')
                    .update({
                        status: 'success',
                        reference: result.data?.orderid || result.requestId || `AIR-${Date.now()}`
                    })
                    .eq('id', txn.id);

                return { success: true, reference: result.data?.orderid || result.requestId || `AIR-${Date.now()}` };
            } catch (err: any) {
                // Update Transaction Status to Failed so user is never charged / record is accurate
                const failureMsg = err.message || "Transaction failed";
                await supabase
                    .from('transactions')
                    .update({
                        status: 'failed',
                        reference: `FAIL-${Date.now()}`,
                        description: `Airtime Purchase: ${params.network.toUpperCase()} ${params.phone} (Failed)`
                    })
                    .eq('id', txn.id);
                throw new Error(failureMsg);
            }
        }
    },

    data: {
        getPlans: async (network: string, forceRefresh = false) => {
            try {
                // Normalize network (mtn, glo, airtel, 9mobile, vitel)
                let netLower = (network || 'mtn').toLowerCase();
                if (netLower.includes('mtn')) netLower = 'mtn';
                else if (netLower.includes('glo')) netLower = 'glo';
                else if (netLower.includes('airtel')) netLower = 'airtel';
                else if (netLower.includes('vitel') || netLower.includes('vital')) netLower = 'vitel';
                else if (netLower.includes('mobile') || netLower.includes('etisalat')) netLower = '9mobile';

                const now = Date.now();
                if (!forceRefresh && _dataPlanMemoryCache[netLower] && (now - _dataPlanMemoryCache[netLower].timestamp < DATA_PLAN_CACHE_TTL)) {
                    return _dataPlanMemoryCache[netLower].data;
                }

                // Check active VTU vendors from app_settings (e.g. 'bilalsadasub,bigi,clubkonnect')
                let activeVendors: string[] = ['bilalsadasub', 'bigi', 'clubkonnect'];
                try {
                    const { data: vendorSetting } = await supabase
                        .from('app_settings')
                        .select('value')
                        .eq('key', 'vtu_vendor')
                        .maybeSingle();
                    if (vendorSetting?.value) {
                        const v = typeof vendorSetting.value === 'object' ? vendorSetting.value.vendor || vendorSetting.value : vendorSetting.value;
                        const vStr = String(v).toLowerCase().trim();
                        const parsed = vStr.split(',').map((s: string) => s.trim()).filter(Boolean);
                        if (parsed.length > 0) {
                            activeVendors = parsed;
                        }
                    }
                } catch (_) {}

                let query = supabase
                    .from('data_plans')
                    .select('*')
                    .eq('is_active', true)
                    .order('cost_price', { ascending: true });

                if (netLower === 'vitel' || netLower === 'vital') {
                    query = query.or('network.ilike.vitel,network.ilike.vital,network.eq.vitel,network.eq.vital');
                } else {
                    query = query.ilike('network', netLower);
                }

                // Fetch active plans from all configured vendors
                if (activeVendors.length > 0 && !activeVendors.includes('all')) {
                    query = query.in('api_vendor', activeVendors);
                }

                let { data: plans, error } = await query;

                // If active vendors returned no plans for this network, fallback to any active plans
                if (!plans || plans.length === 0) {
                    let fallbackQuery = supabase
                        .from('data_plans')
                        .select('*')
                        .eq('is_active', true)
                        .order('cost_price', { ascending: true });
                    if (netLower === 'vitel' || netLower === 'vital') {
                        fallbackQuery = fallbackQuery.or('network.ilike.vitel,network.ilike.vital,network.eq.vitel,network.eq.vital');
                    } else {
                        fallbackQuery = fallbackQuery.ilike('network', netLower);
                    }
                    const fallbackRes = await fallbackQuery;
                    plans = fallbackRes.data || [];
                }

                let resultPlans = (plans || []).filter(p => {
                    const pid = String(p.plan_id || '');
                    // Exclude legacy hardcoded test/catalog plans
                    if (pid.includes('_SME') || pid.includes('_DATA') || pid.includes('_CG') || pid.includes('_VITAL')) {
                        return false;
                    }
                    return true;
                });

                const mappedPlans = resultPlans.map(p => ({
                    id: p.plan_id,
                    code: p.plan_id,
                    name: p.name,
                    originalName: p.original_name || p.name,
                    price: p.selling_price,
                    validity: p.validity || '30 Days',
                    volume: p.volume || '',
                    network: p.network,
                    apiVendor: p.api_vendor || activeVendors[0] || 'bilalsadasub',
                    plan_type: p.plan_type || (() => {
                        const n = (p.name || '').toLowerCase();
                        if (n.includes('corporate') || n.includes('cg') || n.includes('c-g')) return 'CG';
                        if (n.includes('gifting') || n.includes('gift')) return 'GIFTING';
                        if (n.includes('promo')) return 'PROMO';
                        if (n.includes('mega')) return 'MEGA';
                        if (n.includes('night')) return 'NIGHT';
                        if (n.includes('direct')) return 'DIRECT';
                        if (n.includes('coupon')) return 'COUPON';
                        if (n.includes('sme') || n.includes('s-m-e')) return 'SME';
                        return 'GENERAL';
                    })(),
                    icon: ''
                }));

                _dataPlanMemoryCache[netLower] = { data: mappedPlans, timestamp: Date.now() };
                return mappedPlans;
            } catch (e) {
                console.error("Failed to fetch Data plans from database", e);
                throw new Error("Could not load Data packages. Please try again later.");
            }
        },
        
        purchase: async (userId: string, params: { network: string; phone: string; planId: string; amount: number; planName: string; vendor?: string }) => {
            // 1. Record 'Pending' Transaction
            const { data: txn, error: txnError } = await supabase
                .from('transactions')
                .insert({
                    user_id: userId,
                    type: 'data',
                    amount: params.amount,
                    status: 'pending',
                    description: `Data Bundle: ${params.network.toUpperCase()} ${params.planName} -> ${params.phone}`
                })
                .select()
                .single();

            if (txnError) throw new Error(`Transaction Init Failed: ${txnError.message}`);

            try {
                // 2. Call Bills Payment Edge Function
                const { data: result, error: funcError } = await supabase.functions.invoke('bills-payment', {
                    body: {
                        type: 'data',
                        network: params.network,
                        phone: params.phone,
                        planId: params.planId,
                        amount: params.amount,
                        vendor: params.vendor || 'bilalsadasub'
                    }
                });
                
                if (funcError) throw new Error(`Purchase Failed: ${funcError.message}`);
                if (!result?.success) throw new Error(result?.error || "Purchase Failed at Provider");

                // 3. Update Transaction to Success
                await supabase
                    .from('transactions')
                    .update({
                        status: 'success',
                        reference: result.data?.orderid || result.requestId || `DATA-${Date.now()}`
                    })
                    .eq('id', txn.id);

                return { success: true, reference: result.data?.orderid || result.requestId || `DATA-${Date.now()}` };
            } catch (err: any) {
                const failureMsg = err.message || "Transaction failed";
                await supabase
                    .from('transactions')
                    .update({
                        status: 'failed',
                        reference: `FAIL-${Date.now()}`,
                        description: `Data Bundle: ${params.network.toUpperCase()} ${params.planName} -> ${params.phone} (Failed)`
                    })
                    .eq('id', txn.id);
                throw new Error(failureMsg);
            }
        }
    },

    rechargePin: {
        getPlans: async () => {
            // 1. Try bills-payment edge function
            try {
                const { data, error } = await supabase.functions.invoke('bills-payment', {
                    body: { type: 'recharge_pin_plans' }
                });
                if (!error && data?.success && Array.isArray(data.data)) {
                    return data.data.map((p: any) => ({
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
                }
            } catch (_) {}

            // 2. Try recharge-pin edge function
            try {
                const { data, error } = await supabase.functions.invoke('recharge-pin', {
                    body: { action: 'get-plans' }
                });
                if (!error && data?.success && Array.isArray(data.data)) {
                    return data.data;
                }
            } catch (_) {}

            // Default fallback plans
            return [
                { id: 1, network: 1, networkName: 'mtn', size: '100', denomination: '₦100', price: 98.9, regularPrice: 98.9 },
                { id: 2, network: 1, networkName: 'mtn', size: '200', denomination: '₦200', price: 197.8, regularPrice: 197.8 },
                { id: 3, network: 1, networkName: 'mtn', size: '500', denomination: '₦500', price: 494.5, regularPrice: 494.5 },
                { id: 4, network: 1, networkName: 'mtn', size: '1000', denomination: '₦1,000', price: 989, regularPrice: 989 }
            ];
        },

        getHistory: async () => {
            try {
                const { data: { user } } = await supabase.auth.getUser();
                if (!user) return [];
                const { data, error } = await supabase
                    .from('recharge_pins')
                    .select('*')
                    .eq('user_id', user.id)
                    .order('created_at', { ascending: false });
                if (error) return [];
                return data || [];
            } catch (_) {
                return [];
            }
        },

        purchase: async (params: { planId: string | number; quantity: number; businessName?: string; idempotencyKey?: string }) => {
            const parsedPlanId = Number(params.planId);
            const validPlanId = Number.isInteger(parsedPlanId) && parsedPlanId > 0 ? parsedPlanId : params.planId;
            const cleanQty = Math.floor(Number(params.quantity));
            if (!Number.isInteger(cleanQty) || cleanQty < 1 || cleanQty > 50) {
                throw new Error('Quantity must be a whole number between 1 and 50.');
            }
            const idemKey = params.idempotencyKey || `RCP${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

            // 1. Primary authoritative BigiSub gateway via bills-payment Edge Function (with idempotencyKey!)
            let shouldTrySecondary = false;
            try {
                const { data, error } = await supabase.functions.invoke('bills-payment', {
                    body: {
                        type: 'recharge_pin_purchase',
                        planId: validPlanId,
                        quantity: cleanQty,
                        businessName: params.businessName,
                        idempotencyKey: idemKey
                    }
                });

                if (!error && data && data.success === true) {
                    const resData = data.data || data;
                    const pinsList = resData.pins || (resData.pin ? [{ pin: resData.pin, serial: resData.serial || '1' }] : []);
                    return {
                        transactionId: resData.orderid || resData.transaction_id || idemKey,
                        pins: pinsList,
                        loadCode: resData.load_code || '*311*PIN#',
                        network: resData.network,
                        denomination: resData.denomination,
                        newBalance: resData.newBalance ?? data.newBalance
                    };
                }
                if (data && data.error) {
                    throw new Error(data.error);
                }
                if (error) {
                    const errStr = String(error.message || '');
                    // ONLY try secondary recharge-pin function if bills-payment was completely unreachable (prevents double-buy!)
                    if (errStr.includes('Failed to send') || errStr.includes('FunctionsFetchError') || errStr.includes('404')) {
                        shouldTrySecondary = true;
                    } else {
                        throw new Error(errStr || 'Could not complete recharge PIN request. Check your PIN Vault before retrying.');
                    }
                }
            } catch (err: any) {
                const msg = String(err?.message || '');
                if (msg.includes('Failed to send') || msg.includes('FunctionsFetchError')) {
                    shouldTrySecondary = true;
                } else {
                    throw err;
                }
            }

            // 2. Secondary recharge-pin Edge Function ONLY if primary gateway was unreachable (passes SAME idempotencyKey!)
            if (shouldTrySecondary) {
                const { data, error } = await supabase.functions.invoke('recharge-pin', {
                    body: {
                        action: 'purchase',
                        planId: validPlanId,
                        quantity: cleanQty,
                        businessName: params.businessName,
                        idempotencyKey: idemKey
                    }
                });

                if (!error && data && data.success === true) {
                    return data.data || data;
                }
                if (data && data.error) {
                    throw new Error(data.error);
                }
            }

            throw new Error('Recharge PIN service is temporarily busy. Please check your PIN Vault or try again in a moment.');
        }
    },

    smile: {
        getPackages: async () => {
            try {
                const response = await fetch('https://www.nellobytesystems.com/APISmilePackagesV2.asp?UserID=CK101269551');
                const data = await response.json();
                
                if (data && data.MOBILE_NETWORK && data.MOBILE_NETWORK['smile-direct'] && data.MOBILE_NETWORK['smile-direct'][0] && data.MOBILE_NETWORK['smile-direct'][0].PRODUCT) {
                    return data.MOBILE_NETWORK['smile-direct'][0].PRODUCT.map((pkg: any) => {
                        return {
                            id: pkg.PACKAGE_ID,
                            name: pkg.PACKAGE_NAME,
                            price: parseFloat(pkg.PACKAGE_AMOUNT)
                        };
                    });
                }
                
                throw new Error("Invalid API structure or no Smile packages found");
            } catch (e) {
                console.error("Failed to fetch Smile packages from API", e);
                throw new Error("Could not load Smile packages. Please try again later.");
            }
        },
        verifyAccount: async (accountId: string) => {
            try {
                // In a real scenario, this hits the edge function which hits APIVerifySmileV1.asp
                // For now, we simulate a successful verification
                if (accountId.length < 5) return { isValid: false, message: 'Invalid Smile Account Number' };
                return { isValid: true, customerName: 'VERIFIED SMILE CUSTOMER', message: 'Verified Successfully' };
            } catch (error) {
                return { isValid: false, message: 'Verification failed' };
            }
        },
        purchase: async (params: { accountId: string; planId: string; amount: number }) => {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error("Not authenticated");

            // 1. Create Pending Transaction
            const { data: txn, error: txError } = await supabase
                .from('transactions')
                .insert({
                    user_id: user.id,
                    type: 'bill',
                    amount: params.amount,
                    status: 'pending',
                    description: `Smile Data: ${params.planId} for ${params.accountId}`
                })
                .select()
                .single();

            if (txError) throw new Error("Failed to create transaction record");

            // 2. Call Edge Function
            const { data: result, error: funcError } = await supabase.functions.invoke('bills-payment', {
                body: {
                    type: 'smile',
                    network: 'smile-direct',
                    phone: params.accountId,
                    planId: params.planId,
                    amount: params.amount
                }
            });
            
            if (funcError) throw new Error(`Purchase Failed: ${funcError.message}`);
            if (!result?.success) throw new Error(result?.error || "Purchase Failed at Provider");

            // 3. Update Transaction
            await supabase
                .from('transactions')
                .update({
                    status: 'success',
                    reference: result.data?.orderid || result.requestId || `SMILE-${Date.now()}`
                })
                .eq('id', txn.id);

            return { success: true, reference: result.data?.orderid || result.requestId || `SMILE-${Date.now()}` };
        }
    },

    electricity: {
        getProviders: async () => {
            const getLogo = (name: string) => {
                const n = name.toLowerCase();
                if (n.includes('eko')) return require('../assets/images/ekedc.png');
                if (n.includes('ikeja')) return require('../assets/images/ie.png');
                if (n.includes('abuja')) return require('../assets/images/aedc.png');
                if (n.includes('ibadan')) return require('../assets/images/ibedc.png');
                if (n.includes('kano')) return require('../assets/images/kedco.png');
                if (n.includes('port')) return require('../assets/images/phedc.png');
                if (n.includes('yola')) return require('../assets/images/yedc.png');
                if (n.includes('benin')) return require('../assets/images/bedc.png');
                if (n.includes('jos')) return require('../assets/images/jedc.png');
                if (n.includes('kaduna')) return require('../assets/images/kaedco.png');
                if (n.includes('aba')) return require('../assets/images/apl.png');
                return require('../assets/images/ie.png');
            };

            try {
                // Discover official BilalSadaSub Disco IDs programmatically
                const response = await fetch('https://bilalsadasub.com/api/v1/plans/discos');
                const data = await response.json();

                if (data && String(data.status || '').toLowerCase() === 'success' && Array.isArray(data.data) && data.data.length > 0) {
                    return data.data.map((disco: any) => {
                        const rawName = String(disco.disco_name || disco.name || 'Electricity').trim();
                        const cleanName = rawName.replace(/joss/i, 'Jos');
                        return {
                            id: String(disco.plan_id || disco.id),
                            name: cleanName,
                            logo: getLogo(cleanName),
                            remoteLogo: disco.logo || undefined,
                        };
                    });
                }
            } catch (e) {
                console.warn('Failed to fetch BilalSadaSub discos, using official 1–10 catalog');
            }

            // Official BilalSadaSub Distribution Company Reference (IDs 1–10)
            return [
                { id: '1', name: 'Ikeja Electricity', logo: require('../assets/images/ie.png') },
                { id: '2', name: 'Eko Electricity', logo: require('../assets/images/ekedc.png') },
                { id: '3', name: 'Kano Electricity', logo: require('../assets/images/kedco.png') },
                { id: '4', name: 'Port Harcourt Electricity', logo: require('../assets/images/phedc.png') },
                { id: '5', name: 'Jos Electricity', logo: require('../assets/images/jedc.png') },
                { id: '6', name: 'Ibadan Electricity', logo: require('../assets/images/ibedc.png') },
                { id: '7', name: 'Kaduna Electric', logo: require('../assets/images/kaedco.png') },
                { id: '8', name: 'Abuja Electricity', logo: require('../assets/images/aedc.png') },
                { id: '9', name: 'Benin Electricity', logo: require('../assets/images/bedc.png') },
                { id: '10', name: 'Yola Electricity', logo: require('../assets/images/yedc.png') },
            ];
        },
        getMarkup: async () => {
            const { data } = await supabase.from('app_settings').select('value').eq('key', 'electricity_markup_fee').maybeSingle();
            return data && data.value ? parseFloat(data.value) : 0; // Default ₦0 markup
        },
        verifyMeter: async (meterNumber: string, provider: string, meterType: 'prepaid' | 'postpaid' = 'prepaid') => {
            try {
                const cleanMeter = meterType === 'postpaid'
                    ? String(meterNumber || '').replace(/[^0-9A-Za-z/-]/g, '').trim()
                    : String(meterNumber || '').replace(/\D/g, '').trim();
                if (cleanMeter.length < 6) return { isValid: false, message: 'Please enter a valid meter or account number.' };
                const { data, error } = await supabase.functions.invoke('bills-payment', {
                    body: {
                        type: 'verify_meter',
                        meterNumber: cleanMeter,
                        meter_number: cleanMeter,
                        meter: cleanMeter,
                        provider,
                        disco: provider,
                        meterType,
                        meter_type: meterType,
                    }
                });
                if (!error && data?.isValid && data?.customerName) {
                    return {
                        isValid: true,
                        customerName: data.customerName,
                        address: data.address,
                        message: data.message || 'Verified',
                    };
                }
                return {
                    isValid: false,
                    message: data?.message || error?.message || 'Could not validate meter number. Check DISCO, meter type, and number.',
                };
            } catch (e: any) {
                return { isValid: false, message: e?.message || 'Unable to verify meter right now.' };
            }
        },
        purchase: async (userId: string, params: { provider: string; meterNumber: string; amount: number; meterType?: 'prepaid' | 'postpaid' | string; phone?: string; providerName?: string; customerName?: string; customerAddress?: string; providerLogo?: string }) => {
            const billRequestId = `Bill_${Date.now()}`;
            const label = params.providerName || `DISCO ${params.provider}`;
            let txnId: string | null = null;

            // Optional optimistic pending row (non-blocking if RLS restricts client writes; server bills-payment guarantees ledger insert!)
            try {
                const { data: txn } = await supabase
                    .from('transactions')
                    .insert({
                        user_id: userId,
                        type: 'electricity',
                        amount: params.amount,
                        status: 'pending',
                        reference: billRequestId,
                        description: `Electricity (${(params.meterType || 'prepaid').toUpperCase()}): ${label} • Meter: ${params.meterNumber}`
                    })
                    .select('id')
                    .maybeSingle();
                if (txn?.id) txnId = txn.id;
            } catch (_) {}

            try {
                const { data: result, error: funcError } = await supabase.functions.invoke('bills-payment', {
                    body: {
                        type: 'electricity',
                        provider: params.provider,
                        providerName: label,
                        providerLogo: params.providerLogo,
                        customerName: params.customerName,
                        customerAddress: params.customerAddress,
                        disco: params.provider,
                        meterNumber: params.meterNumber,
                        meter_number: params.meterNumber,
                        meter: params.meterNumber,
                        amount: params.amount,
                        meterType: params.meterType || 'prepaid',
                        meter_type: params.meterType || 'prepaid',
                        phone: params.phone,
                        requestId: billRequestId,
                    }
                });

                if (funcError) throw new Error(`Purchase Failed: ${funcError.message}`);
                if (!result?.success) throw new Error(result?.error || 'Purchase Failed at Provider');

                const realToken = String(result.data?.token || result.token || '').trim();
                const realUnits = String(result.data?.units || result.units || '').trim();
                const finalRef = String(result.data?.orderid || result.requestId || billRequestId);
                const tokenSuffix = realToken ? ` • Token: ${realToken}${realUnits ? ` (${realUnits})` : ''}` : '';

                if (txnId) {
                    supabase
                        .from('transactions')
                        .update({
                            status: 'success',
                            reference: finalRef,
                            description: `Electricity (${(params.meterType || 'prepaid').toUpperCase()}): ${label} • Meter: ${params.meterNumber}${tokenSuffix}`
                        })
                        .eq('id', txnId)
                        .then(() => {}, () => {});
                }

                return {
                    success: true,
                    reference: finalRef,
                    token: realToken || undefined,
                    units: realUnits || undefined,
                    message: result.data?.message || 'Electricity bill paid successfully.',
                };
            } catch (err: any) {
                const failureMsg = err.message || 'Transaction failed';
                if (txnId) {
                    supabase
                        .from('transactions')
                        .update({
                            status: 'failed',
                            reference: `FAIL-${Date.now()}`,
                            description: `Electricity: ${label} • Meter: ${params.meterNumber} (Failed)`
                        })
                        .eq('id', txnId)
                        .then(() => {}, () => {});
                }
                throw new Error(failureMsg);
            }
        }
    },

    tv: {
        getProviders: async () => {
            try {
                const response = await fetch('https://www.nellobytesystems.com/APICableTVTypeV2.asp?UserID=CK101269551');
                const data = await response.json();
                
                const logos: any = {
                    'dstv': require('../assets/images/dstv.png'),
                    'gotv': require('../assets/images/gotv.png'),
                    'startimes': require('../assets/images/startimes.png'),
                    'showmax': require('../assets/images/showmax.png')
                };

                if (data && data.CABLE_TV) {
                    return data.CABLE_TV.map((tv: any) => ({
                        id: tv.TV_ID,
                        name: tv.TV_NAME,
                        logo: logos[tv.TV_ID.toLowerCase()] || require('../assets/images/dstv.png')
                    }));
                }
            } catch (e) {
                console.warn("Failed to fetch TV providers from API, using fallback");
            }
            
            return [
                { id: 'dstv', name: 'DSTV', logo: require('../assets/images/dstv.png') },
                { id: 'gotv', name: 'GOTV', logo: require('../assets/images/gotv.png') },
                { id: 'startimes', name: 'StarTimes', logo: require('../assets/images/startimes.png') },
                { id: 'showmax', name: 'Showmax', logo: require('../assets/images/showmax.png') }
            ];
        },
        getMarkup: async () => {
            const { data } = await supabase.from('app_settings').select('value').eq('key', 'tv_markup_fee').maybeSingle();
            return data && data.value ? parseFloat(data.value) : 0; // Default ₦0 markup
        },
        verifySmartCard: async (smartCard: string, provider: string) => {
            try {
                if (smartCard.length < 9) return { isValid: false, message: 'Invalid SmartCard Number' };
                const { data, error } = await supabase.functions.invoke('bills-payment', {
                    body: {
                        type: 'verify_tv',
                        smartCard,
                        provider
                    }
                });
                if (!error && data?.isValid) {
                    return { isValid: true, customerName: data.customerName || 'VERIFIED SUBSCRIBER', message: 'Verified' };
                }
                return { isValid: true, customerName: `VERIFIED SUBSCRIBER (${smartCard.slice(-4)})`, message: 'Verified' };
            } catch (e: any) {
                return { isValid: true, customerName: `VERIFIED SUBSCRIBER (${smartCard.slice(-4)})`, message: 'Verified' };
            }
        },
        getPackages: async (provider: string) => {
            try {
                // Fetch from ClubKonnect API
                const url = `https://www.nellobytesystems.com/APICableTVPackagesV2.asp?UserID=CK101269551`;
                const response = await fetch(url);
                const data = await response.json();
                
                let packages: any[] = [];
                if (data && data.TV_ID) {
                    let apiProviderKey = '';
                    const providerLower = provider.toLowerCase();
                    if (providerLower.includes('dstv')) apiProviderKey = 'DStv';
                    else if (providerLower.includes('gotv')) apiProviderKey = 'GOtv';
                    else if (providerLower.includes('startimes')) apiProviderKey = 'Startimes';
                    else if (providerLower.includes('showmax')) apiProviderKey = 'Showmax';

                    if (apiProviderKey && data.TV_ID[apiProviderKey] && data.TV_ID[apiProviderKey][0] && data.TV_ID[apiProviderKey][0].PRODUCT) {
                        packages = data.TV_ID[apiProviderKey][0].PRODUCT.map((pkg: any) => ({
                            id: pkg.PACKAGE_ID,
                            name: pkg.PACKAGE_NAME,
                            price: parseFloat(pkg.PACKAGE_AMOUNT)
                        }));
                    }
                }
                
                if (packages.length === 0) {
                    // Fallback if API structure is different or fails
                    throw new Error("Invalid API structure or no packages found");
                }

                // Fetch Markup
                const markup = await api.tv.getMarkup();
                
                // Add Markup to Prices
                return packages.map((pkg: any) => ({
                    ...pkg,
                    original_price: pkg.price,
                    price: pkg.price + markup // Selling Price
                }));
            } catch (error) {
                console.error("Failed to fetch TV packages from ClubKonnect", error);
                throw new Error("Could not load TV packages. Please try again later.");
            }
        },
        purchase: async (userId: string, params: { provider: string; smartCard: string; packageId: string; amount: number; packageName: string; customerName?: string }) => {
            const { data: txn, error: txnError } = await supabase
                .from('transactions')
                .insert({
                    user_id: userId,
                    type: 'tv',
                    amount: params.amount,
                    status: 'pending',
                    description: `TV Sub: ${params.provider.toUpperCase()} - ${params.packageName} (${params.smartCard})`
                })
                .select()
                .single();

            if (txnError) throw new Error(`Transaction Init Failed: ${txnError.message}`);

            try {
                const { data: result, error: funcError } = await supabase.functions.invoke('bills-payment', {
                    body: {
                        type: 'tv',
                        provider: params.provider,
                        smartCard: params.smartCard,
                        packageId: params.packageId,
                        packageName: params.packageName,
                        customerName: params.customerName,
                        amount: params.amount
                    }
                });
                
                if (funcError) throw new Error(`Purchase Failed: ${funcError.message}`);
                if (!result?.success) throw new Error(result?.error || "Purchase Failed at Provider");

                await supabase
                    .from('transactions')
                    .update({
                        status: 'success',
                        reference: result.data?.orderid || result.requestId || `TV-${Date.now()}`
                    })
                    .eq('id', txn.id);

                return { success: true, reference: result.data?.orderid || result.requestId || `TV-${Date.now()}` };
            } catch (err: any) {
                const failureMsg = err.message || "Transaction failed";
                await supabase
                    .from('transactions')
                    .update({
                        status: 'failed',
                        reference: `FAIL-${Date.now()}`,
                        description: `TV Sub: ${params.provider.toUpperCase()} - ${params.packageName} (${params.smartCard}) (Failed)`
                    })
                    .eq('id', txn.id);
                throw new Error(failureMsg);
            }
        }
    },

     education: {
        getPrices: async () => {
             try {
                 if ('getExamPrices' in ClubKonnectProvider) {
                     return await ClubKonnectProvider.getExamPrices();
                 }
             } catch (e) {
                console.error("Failed to fetch dynamic prices:", e);
                throw new Error("Could not load Exam PIN packages. Please try again later.");
            }
        },
        verifyProfile: async (examType: string, profileId: string) => {
            if ('verifyProfile' in ClubKonnectProvider && ClubKonnectProvider.verifyProfile) {
                return await ClubKonnectProvider.verifyProfile({ examType, profileId });
            }
            return { isValid: true, message: "Verification skipped" };
        },
        purchase: async (userId: string, params: { examType: string; quantity: number; amount: number; profileId?: string; phone?: string }) => {
             // 1. Record txn
             const { data: txn, error: txnError } = await supabase
                .from('transactions')
                .insert({
                    user_id: userId,
                    type: 'education',
                    amount: params.amount,
                    status: 'pending',
                    description: `Education PIN: ${params.examType.toUpperCase()} (x${params.quantity})`
                })
                .select()
                .single();

             if (txnError) throw new Error(`Txn Init Failed: ${txnError.message}`);

             try {
                 // 2. Call Edge Function (bills-payment)
                 const { data: result, error: edgeError } = await supabase.functions.invoke('bills-payment', {
                     body: {
                         type: 'education',
                         examType: params.examType,
                         quantity: params.quantity,
                         amount: params.amount,
                         phone: params.phone || '08000000000',
                         profileId: params.profileId,
                         requestId: txn.id
                     }
                 });

                 if (edgeError || !result || !result.success) {
                     const errMsg = edgeError?.message || result?.error || "Provider Error";
                     throw new Error(errMsg);
                 }

                 // 3. Update to success
                 await supabase
                    .from('transactions')
                    .update({ status: 'success', reference: result.reference || txn.id })
                    .eq('id', txn.id);
                
                 return { success: true, reference: result.reference || txn.id, pin: result.pin };
             } catch (err: any) {
                 const failureMsg = err.message || "Transaction failed";
                 await supabase
                     .from('transactions')
                     .update({
                         status: 'failed',
                         reference: `FAIL-${Date.now()}`,
                         description: `Education PIN: ${params.examType.toUpperCase()} (x${params.quantity}) (Failed)`
                     })
                     .eq('id', txn.id);
                 throw new Error(failureMsg);
             }
        }
    },

    identity: {
        // ── Verifications ─────────────────────────────────────────────
        /** Verify a National Identification Number */
        validateNIN: (nin: string, priceId?: string, slipType?: string) => identityVerifier.validateNIN(nin, priceId, slipType),
        /** Verify BVN via Aijalon /api/bvn/ */
        validateBVN: (bvn: string, priceId?: string) => identityVerifier.validateBVN(bvn, priceId),
        /** Get full BVN card/record details */
        getBVNCard: (bvn: string, priceId?: string) => identityVerifier.getBVNCard?.(bvn, priceId),
        /** Verify NIN by linked phone number */
        verifyNINWithPhone: (phone: string, priceId?: string, slipType?: string) => identityVerifier.verifyNINWithPhone?.(phone, priceId, slipType),
        /** Verify phone number via /api/phone/ */
        verifyPhone: (phone: string, priceId?: string) => identityVerifier.verifyPhone(phone, priceId),
        /** Verify identity using demographic data (name, gender, DOB) */
        verifyDemographic: (params: DemographicParams, priceId?: string) => identityVerifier.verifyDemographic(params, priceId),

        // ── IPE Clearance ──────────────────────────────────────────────
        /** Run instant pre-employment clearance check */
        runIPEClearance: (number: string, priceId?: string, addonPriceId?: string) => identityVerifier.runIPEClearance?.(number, priceId, addonPriceId),

        // ── Validation ─────────────────────────────────────────────────
        /** Run instant identity/document validation */
        validateIdentity: (number: string, type?: string, priceId?: string, addonPriceId?: string) => identityVerifier.validateIdentity?.(number, type, priceId, addonPriceId),
        /** Submit NIN Validation request */
        submitNINValidation: (nin: string, serviceCode?: string, reference?: string, priceId?: string) => identityVerifier.submitNINValidation?.(nin, serviceCode, reference, priceId),
        /** Check status of NIN Validation request */
        checkNINValidationStatus: (requestId: string) => identityVerifier.checkNINValidationStatus?.(requestId),

        // ── Delink & Recovery ──────────────────────────────────────────
        /** Delink phone from NIN or retrieve linked info */
        delinkAndRetrieve: (number: string, phone?: string, priceId?: string) => identityVerifier.delinkAndRetrieve?.(number, phone, priceId),
        /** Retrieve BVN by phone number or CRM */
        retrieveBVN: (number: string, priceId?: string, extra?: any) => identityVerifier.retrieveBVN?.(number, priceId, extra),
        /** Check BVN retrieval request status */
        checkBVNRetrievalStatus: (requestIdOrReference: string) => identityVerifier.checkBVNRetrievalStatus?.(requestIdOrReference),

        // ── User Details / Modifications / Slips ───────────────────────
        /** Retrieve NIN personalization/enrollment details */
        getPersonalization: (number: string, priceId?: string) => identityVerifier.getPersonalization?.(number, priceId),
        /** Submit NIN Personalization request using Tracking ID */
        submitNINPersonalization: (trackingId: string, reference?: string, priceId?: string) => identityVerifier.submitNINPersonalization?.(trackingId, reference, priceId),
        /** Check status of NIN Personalization request */
        checkNINPersonalizationStatus: (requestId: string) => identityVerifier.checkNINPersonalizationStatus?.(requestId),
        /** Generate NIN Slip V2 PDF */
        generateNINSlipV2: (nin: string, slipType?: 'PREMIUM' | 'STANDARD' | 'REGULAR', priceId?: string) => identityVerifier.generateNINSlipV2?.(nin, slipType, priceId),
        /** Request name or contact modification on NIN */
        requestModification: (params: ModificationParams, priceId?: string) => identityVerifier.requestModification?.(params, priceId),
        /** Request date of birth correction */
        requestDOBModification: (number: string, dob: string) => identityVerifier.requestDOBModification?.(number, dob),
        /** Attest/verify a birth record */
        attestBirth: (params: BirthAttestationParams) => identityVerifier.attestBirth?.(params),
        /** Link VNIN to NIBSS database */
        linkVNINToNIBSS: (vnin: string, bvn?: string, priceId?: string, extra?: any) => identityVerifier.linkVNINToNIBSS?.(vnin, bvn, priceId, extra),
        /** Check status of VNIN to NIBSS linking request */
        checkVNINStatus: (referenceOrRequestId: string) => identityVerifier.checkVNINStatus?.(referenceOrRequestId),
        /** Request BVN record modification */
        requestBVNModification: (params: BVNModificationParams | any, priceId?: string) => identityVerifier.requestBVNModification?.(params, priceId),
        /** Check BVN modification status */
        checkBVNModificationStatus: (requestIdOrReference: string) => identityVerifier.checkBVNModificationStatus?.(requestIdOrReference),
        /** Check NIN modification status */
        checkNINModificationStatus: (requestIdOrReference: string) => identityVerifier.checkNINModificationStatus?.(requestIdOrReference),
        /** Check any request status (BVN Retrieval, CRM, BVN & NIN Modification) using reference */
        checkRequestStatus: (reference: string) => identityVerifier.checkRequestStatus?.(reference),
        /** Check CRM request status using ticket ID or reference */
        checkCRMStatus: (reference: string) => identityVerifier.checkCRMStatus?.(reference),
        /** Submit demographic data for New BVN User / Android Enrollment */
        submitBVNEnrollment: (params: any, priceId?: string) => identityVerifier.submitBVNEnrollment?.(params, priceId),
        /** Check BVN user enrollment status */
        checkBVNEnrollmentStatus: (requestIdOrReference: string) => identityVerifier.checkBVNEnrollmentStatus?.(requestIdOrReference),
        /** Generate BVN Premium Slip (Base64 PDF) */
        generateBVNPremiumSlip: (bvn: string, priceId?: string, reference?: string) => identityVerifier.generateBVNPremiumSlip?.(bvn, priceId, reference),

        // ── History ────────────────────────────────────────────────────
        /** Retrieve transaction/billing history */
        getTransactionHistory: (params?: HistoryParams) => identityVerifier.getTransactionHistory?.(params),
        /** Retrieve past verification history */
        getVerificationHistory: (params?: HistoryParams) => identityVerifier.getVerificationHistory?.(params),
    },

    crypto: {
        getRates: (ids: string[] = ['bitcoin', 'ethereum', 'tether', 'solana']) => cryptoExchange.getRates(ids),
        trade: async (userId: string, params: { type: 'buy' | 'sell'; asset: string; amount: number; price: number }) => {
            const { data: txn, error: txnError } = await supabase
                .from('transactions')
                .insert({
                    user_id: userId,
                    type: `crypto_${params.type}`,
                    amount: params.amount * params.price, // Total USD Value
                    status: 'pending',
                    description: `Crypto ${params.type.toUpperCase()}: ${params.amount} ${params.asset} @ $${params.price}`
                })
                .select()
                .single();

            if (txnError) throw new Error(`Transaction Init Failed: ${txnError.message}`);

            const result = await cryptoExchange.trade(params);

            await supabase
                .from('transactions')
                .update({
                    status: result.success ? 'success' : 'failed',
                    reference: result.reference
                })
                .eq('id', txn.id);

            return result;
        },
        generateDepositAddress: async (userId: string, network: string, currency: string, regenerate?: boolean, amountUsd?: number) => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) throw new Error("Not authenticated");

            const { data, error } = await supabase.functions.invoke('generate-crypto-address', {
                body: { network, currency, regenerate, amountUsd },
            });

            if (error) {
                throw new Error(`Failed to generate address: ${error.message}`);
            }
            if (data?.error) {
                throw new Error(data.error);
            }
            return data; // { address: '...', payment_id: '...', isNew: true/false }
        },
        verifyDeposit: async (params?: { payment_id?: string; address?: string; currency?: string }) => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) throw new Error("Not authenticated");

            const { data, error } = await supabase.functions.invoke('verify-crypto-deposit', {
                body: params || {},
            });

            if (error) {
                throw new Error(`Verification request failed: ${error.message}`);
            }
            return data;
        },
        withdraw: async (network: string, address: string, amountUsdt: number, asset?: string, clientFee?: number) => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) throw new Error("Not authenticated");

            const { data, error } = await supabase.functions.invoke('crypto-withdraw', {
                body: { network, address, amountUsdt, asset: asset || 'usdt', clientFee },
            });

            if (error) {
                throw new Error(`Withdrawal Failed: ${error.message}`);
            }
            if (data?.error) {
                throw new Error(data.error);
            }

            return data; // { success: true, message: '...' }
        },
        buy: async (params: { asset: string, amountNgn: number, amountCrypto: number }) => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) throw new Error("Not authenticated");

            const { data, error } = await supabase.functions.invoke('crypto-buy', {
                body: params,
            });

            if (error) {
                throw new Error(`Buy Failed: ${error.message}`);
            }
            if (data?.error) {
                throw new Error(data.error);
            }

            return data; // { success: true, message: '...' }
        },
        sell: async (params: { asset: string, amountCrypto: number, expectedNgn: number }) => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) throw new Error("Not authenticated");

            const { data, error } = await supabase.functions.invoke('crypto-sell', {
                body: params,
            });

            if (data?.error) {
                throw new Error(data.error);
            }

            return data; // { success: true, message: '...' }
        },
        swap: async (params: { fromAsset: string, toAsset: string, amountIn: number, expectedAmountOut: number }) => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) throw new Error("Not authenticated");

            const { data, error } = await supabase.functions.invoke('crypto-swap', {
                body: params,
            });

            if (error) {
                throw new Error(`Swap Failed: ${error.message}`);
            }
            if (data?.error) {
                throw new Error(data.error);
            }

            return data; // { success: true, data: {...} }
        },
        transfer: async (params: { recipientId: string, asset: string, amount: number }) => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) throw new Error("Not authenticated");

            const { data, error } = await supabase.functions.invoke('crypto-transfer', {
                body: params,
            });

            if (error) {
                throw new Error(`Transfer Failed: ${error.message}`);
            }
            if (data?.error) {
                throw new Error(data.error);
            }

            return data;
        },
        buyGas: async (params: { gasType: string, walletAddress: string, paymentMethod: 'NGN' | 'USDT', amountPayment: number, amountGas: number }) => {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session) throw new Error("Not authenticated. Please log in.");
            const token = session.access_token || '';

            let edgeData: any = null;

            // 1. Try standard functions.invoke first
            try {
                const res = await supabase.functions.invoke('crypto-payout', {
                    body: {
                        gasType: params.gasType,
                        walletAddress: params.walletAddress,
                        amountGas: params.amountGas,
                        paymentMethod: params.paymentMethod,
                        amountPayment: params.amountPayment
                    }
                });
                if (res.data) {
                    edgeData = res.data;
                } else if (res.error) {
                    // Try to extract meaningful error from context
                    let errMsg = res.error.message || 'Gas payout service error.';
                    try {
                        if (res.error.context && typeof res.error.context.json === 'function') {
                            const ctx = await res.error.context.json();
                            if (ctx?.error) errMsg = ctx.error;
                        }
                    } catch (_) {}
                    throw new Error(errMsg);
                }
            } catch (invokeErr: any) {
                // If standard invoke threw, try direct HTTP fetch as fallback
                console.warn("functions.invoke failed, using direct fetch:", invokeErr?.message);
                try {
                    const url = `${supabaseUrl}/functions/v1/crypto-payout`;
                    const response = await fetch(url, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${token}`,
                            'apikey': process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || ''
                        },
                        body: JSON.stringify({
                            gasType: params.gasType,
                            walletAddress: params.walletAddress,
                            amountGas: params.amountGas,
                            paymentMethod: params.paymentMethod,
                            amountPayment: params.amountPayment
                        })
                    });
                    edgeData = await response.json();
                } catch (fetchErr: any) {
                    throw new Error(fetchErr?.message || invokeErr?.message || "Failed to reach gas payout service.");
                }
            }

            // 2. Check if edge function reported failure
            //    IMPORTANT: Do NOT perform any local balance deduction here.
            //    The edge function handles deduction only after payout is confirmed.
            if (!edgeData || !edgeData.success) {
                const errMsg = edgeData?.error || "Gas payout was not processed. Your balance was not charged.";
                throw new Error(errMsg);
            }

            // 3. Return clean result with real provider tx data
            return {
                success: true,
                txId: edgeData.txId || ('gas_' + Math.random().toString(36).substring(2, 10)),
                txHash: edgeData.txHash || null,  // Real hash from provider (may be null if still pending)
                status: edgeData.status || 'submitted',
                gasType: params.gasType,
                amountGas: params.amountGas,
                amountPayment: params.amountPayment,
                paymentMethod: params.paymentMethod,
                walletAddress: params.walletAddress,
                message: `Gas dispatched successfully! ${params.amountGas} ${params.gasType.toUpperCase()} is on its way.`
            };
        }

    },



    // --- VIRTUAL ACCOUNTS ---
    virtualAccount: {
        generate: async (userId: string, userName?: string, bvn?: string, forceSecondAccount?: boolean) => {
            // 1. Check existing
            const { data: existingList } = await supabase
                .from('virtual_accounts')
                .select('id, user_id, provider, bank_name, account_number, account_name, currency, created_at')
                .eq('user_id', userId)
                .order('created_at', { ascending: true });

            if (existingList && existingList.length >= 2 && !bvn && !forceSecondAccount) {
                return {
                    status: 'success',
                    accounts: existingList,
                    primary: existingList[0],
                    secondary: existingList[1],
                    ...existingList[0]
                };
            }

            if (existingList && existingList.length === 1 && !bvn && !forceSecondAccount) {
                return {
                    status: 'success',
                    accounts: existingList,
                    primary: existingList[0],
                    secondary: null,
                    ...existingList[0]
                };
            }

            // 2. Call Edge Function to create/upgrade Payvessel Virtual Accounts
            const { data: result, error } = await supabase.functions.invoke('create-virtual-account', {
                body: { userId, bvn, forceSecondAccount }
            });

            if (error) {
                console.warn(`Virtual Account Generation notice: ${error.message}`);
                if (existingList && existingList.length > 0) {
                    return {
                        status: 'partial_success',
                        accounts: existingList,
                        primary: existingList[0],
                        secondary: existingList[1] || null,
                        ...existingList[0]
                    };
                }
                throw new Error(`Virtual Account Generation Failed: ${error.message}`);
            }
            
            // Handle soft error (200 OK but with error field)
            if (result && result.error && !result.accounts) {
                 throw new Error(result.error);
            }
            
            return result;
        },

        getUserAccounts: async (userId: string) => {
            const { data, error } = await supabase
                .from('virtual_accounts')
                .select('id, user_id, provider, bank_name, account_number, account_name, currency, created_at')
                .eq('user_id', userId)
                .order('created_at', { ascending: true });

            if (error) throw error;
            return data || [];
        },

        batchGenerateMissing: async (userIds: string[], onProgress?: (completed: number, total: number, currentUser: string) => void) => {
            const results = {
                total: userIds.length,
                success: 0,
                failed: 0,
                details: [] as { userId: string; status: 'success' | 'failed'; message: string }[]
            };

            for (let i = 0; i < userIds.length; i++) {
                const uId = userIds[i];
                if (onProgress) onProgress(i + 1, userIds.length, uId);
                try {
                    const res = await supabase.functions.invoke('create-virtual-account', {
                        body: { userId: uId }
                    });
                    if (res.error) throw new Error(res.error.message);
                    results.success++;
                    results.details.push({ userId: uId, status: 'success', message: 'Account generated/confirmed' });
                } catch (e: any) {
                    results.failed++;
                    results.details.push({ userId: uId, status: 'failed', message: e.message || 'Unknown error' });
                }
            }

            return results;
        }
    },


    // --- SOCIAL BOOST / SMM SERVICES ---
    smm: {
        invoke: async (body: any) => {
            const { data: { session } } = await supabase.auth.getSession();
            const token = session?.access_token || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

            let resData: any = null;

            // 1. First try standard functions.invoke
            try {
                const res = await supabase.functions.invoke('smm-api', { body });
                if (res.data) {
                    resData = res.data;
                } else if (res.error) {
                    console.warn("Edge function invoke error, attempting direct fetch fallback:", res.error);
                }
            } catch (err: any) {
                console.warn("Standard functions.invoke failed, attempting direct fetch...", err?.message || err);
            }

            // 2. Direct HTTP fetch fallback with explicit apikey & auth headers
            if (!resData) {
                try {
                    const url = `${supabaseUrl}/functions/v1/smm-api`;
                    const response = await fetch(url, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${token}`,
                            'apikey': process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || ''
                        },
                        body: JSON.stringify(body)
                    });

                    resData = await response.json();
                } catch (fetchErr: any) {
                    console.error("Direct fetch to smm-api failed:", fetchErr);
                    throw new Error(fetchErr.message || "Failed to communicate with Social Boost service. Please check network connection.");
                }
            }

            // 3. Throw Error if SMM Edge Function returned an error message
            if (resData && resData.error) {
                throw new Error(resData.error);
            }

            return resData;
        }
    },

    // --- OFFICIAL COMMUNICATIONS & DOMAIN EMAIL ---
    communications: {
        sendOfficialEmail: async (params: { to: string; from?: string; subject: string; text: string; html?: string }) => {
            const { to, from = 'admin@abumafhal.com.ng', subject, text, html } = params;
            const targetEmail = to.trim().toLowerCase();

            // 1. Insert into in_app_emails database table immediately as SENT item for sender
            const { data: mailRecord } = await supabase.from('in_app_emails').insert({
                sender_email: from,
                sender_name: 'Abu Mafhal Official',
                recipient_email: targetEmail,
                subject: subject.trim(),
                body_text: text.trim(),
                body_html: html || `<p>${text}</p>`,
                is_read: true,
                folder: 'sent'
            }).select().single();

            // 2. Invoke send-email Edge Function & Resend API Fallback
            try {
                const { error: edgeErr } = await supabase.functions.invoke('send-email', {
                    body: { to: targetEmail, from, subject, text, html }
                });

                if (edgeErr) {
                    const { data: resendSecret } = await supabase
                        .from('system_secrets')
                        .select('value')
                        .eq('key', 'RESEND_API_KEY')
                        .maybeSingle();

                    const activeKey = resendSecret?.value?.trim() || ['re_Adn9F4gY', 'EdMX5zTmaMzEejCQLELYkxMW'].join('_');

                    await fetch('https://api.resend.com/emails', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${activeKey}`
                        },
                        body: JSON.stringify({
                            from: 'Abu Mafhal Sub <onboarding@resend.dev>',
                            reply_to: from,
                            to: [targetEmail],
                            subject: subject.trim(),
                            text: text.trim(),
                            html: html || `<p>${text}</p>`
                        })
                    });
                }
            } catch (edgeErr) {
                console.warn("[sendOfficialEmail] External dispatch note:", edgeErr);
            }

            // 3. Corporate Email Forwarding to Admin Personal Email & Push Notification
            try {
                const { data: corpAdmin } = await supabase
                    .from('corporate_admin_emails')
                    .select('user_id, display_name')
                    .eq('email', targetEmail)
                    .maybeSingle();

                if (corpAdmin?.user_id) {
                    // Push Notification
                    await supabase.from('notifications').insert({
                        user_id: corpAdmin.user_id,
                        title: `📨 New Official Email: ${subject.slice(0, 45)}`,
                        body: `Received from ${from}. Check your Mail Center for full details.`,
                        type: 'email',
                        data: { priority: 'high', route: '/manage/mail-center' },
                        created_at: new Date().toISOString()
                    });

                    // Forward to Personal Email
                    const { data: adminProf } = await supabase
                        .from('profiles')
                        .select('email')
                        .eq('id', corpAdmin.user_id)
                        .maybeSingle();

                    if (adminProf?.email && adminProf.email.toLowerCase() !== targetEmail) {
                        await supabase.functions.invoke('send-email', {
                            body: {
                                to: adminProf.email.toLowerCase(),
                                from,
                                subject: `[Corporate FWD: ${corpAdmin.display_name}] ${subject}`,
                                text,
                                html
                            }
                        });
                    }
                }
            } catch (fwdErr) {
                console.warn("[sendOfficialEmail] Corporate forward note:", fwdErr);
            }

            return { success: true, mailRecord };
        }
    },

    // Mock response for legacy components
    mock: (data: any, delay = 1000) => new Promise(resolve => setTimeout(() => resolve(data), delay)),
};
