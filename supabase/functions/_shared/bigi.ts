export class BigiClient {
    private baseUrl = 'https://api.bigisub.ng/api/v2';
    private token: string;
    private pin: string;

    constructor(token: string, pin: string) {
        this.token = token;
        this.pin = pin;
    }

    private async fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 55000): Promise<Response> {
        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), timeoutMs);
        try {
            return await fetch(url, { ...options, signal: controller.signal });
        } catch (err: any) {
            if (err?.name === 'AbortError') {
                const timeoutErr: any = new Error(`Provider request timed out after ${Math.round(timeoutMs / 1000)}s`);
                timeoutErr.uncertain = true;
                throw timeoutErr;
            }
            throw err;
        } finally {
            clearTimeout(id);
        }
    }

    private getHeaders() {
        const auth = this.token.startsWith('Bearer ') || this.token.startsWith('Token ')
            ? this.token
            : `Token ${this.token}`;
        return {
            'Authorization': auth,
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        };
    }

    private cleanPhone(phone: string): string {
        let p = (phone || '').replace(/\D/g, '');
        if (p.startsWith('234')) {
            p = '0' + p.slice(3);
        } else if (p.length === 10 && !p.startsWith('0')) {
            p = '0' + p;
        }
        return p;
    }

    private getNetworkId(network: string): number {
        const netLower = (network || '').toString().toLowerCase();
        if (netLower.includes('mtn') || netLower === '01' || netLower === '1') return 1;
        if (netLower.includes('glo') || netLower === '02' || netLower === '2') return 2;
        if (netLower.includes('airtel') || netLower === '04' || netLower === '3') return 3;
        if (netLower.includes('mobile') || netLower.includes('etisalat') || netLower === '03' || netLower === '4') return 4;
        if (netLower.includes('vit') || netLower === '05' || netLower === '5') return 5;
        return 1;
    }

    async buyAirtime(network: string, phone: string, amount: number, requestId: string) {
        const networkId = this.getNetworkId(network);
        const formattedPhone = this.cleanPhone(phone);
        const roundedAmount = Math.round(Number(amount)).toString();

        console.log(`[BigiClient] Dispatching Airtime: Network=${networkId}, Phone=${formattedPhone}, Amount=${roundedAmount}`);

        let res = await this.fetchWithTimeout(`${this.baseUrl}/vtu/airtime/purchase/`, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                network: networkId,
                phone_number: formattedPhone,
                amount: roundedAmount,
                airtime_type: "vtu",
                pin: this.pin
            })
        });

        if (res.status === 404 || res.status === 405) {
            res = await this.fetchWithTimeout(`${this.baseUrl}/vtu/airtime/purchase`, {
                method: 'POST',
                headers: this.getHeaders(),
                body: JSON.stringify({
                    network: networkId,
                    phone_number: formattedPhone,
                    amount: roundedAmount,
                    airtime_type: "vtu",
                    pin: this.pin
                })
            });
        }

        const data = await res.json().catch(() => null);
        console.log(`[BigiClient] Airtime Response (Status ${res.status}):`, JSON.stringify(data));

        // Strict verification: BigiSub returns HTTP 201 with success: true even when data.status is 'failed'!
        const isExplicitFailure = 
            !data ||
            data.success === false ||
            data.status === 'failed' ||
            data.status === 'fail' ||
            data.data?.status === 'failed' ||
            data.data?.status === 'fail' ||
            (typeof data.message === 'string' && data.message.toLowerCase().includes('fail')) ||
            (typeof data.data?.status_message === 'string' && data.data?.status_message.toLowerCase().includes('fail'));

        if (isExplicitFailure) {
            const errorMsg = data?.message || data?.data?.status_message || data?.error || data?.detail || `BigiSub airtime purchase failed (HTTP ${res.status})`;
            throw new Error(errorMsg);
        }

        const isSuccess = 
            (res.status === 200 || res.status === 201) &&
            (data.success === true || data.status === 'success') &&
            (data.data?.status === 'successful' || data.data?.status === 'success' || !data.data?.status);

        if (isSuccess) {
            return {
                status: 'ORDER_COMPLETED',
                orderid: data.data?.transaction_id || data.transaction_id || data.reference || requestId,
                message: data.message || 'Airtime top-up successful via BigiSub'
            };
        } else {
            const errorMsg = data?.message || data?.error || data?.detail || `BigiSub error (HTTP ${res.status})`;
            throw new Error(errorMsg);
        }
    }

    async buyData(network: string, phone: string, planId: string, requestId: string) {
        const networkId = this.getNetworkId(network);
        const formattedPhone = this.cleanPhone(phone);

        // Strip prefixes like "bigi_" or non-digits to ensure clean integer plan ID
        const cleanPlanId = (planId || '').toString().replace(/^bigi_/i, '').replace(/^[^\d]+/, '');
        const planInt = parseInt(cleanPlanId || planId, 10);
        const finalPlanId = isNaN(planInt) ? planId : planInt;

        const payload = {
            network: networkId,
            phone_number: formattedPhone,
            plan: finalPlanId,
            pin: this.pin
        };

        console.log(`[BigiClient] Dispatching Data: Network=${networkId}, Phone=${formattedPhone}, Plan=${finalPlanId}`);

        let res = await this.fetchWithTimeout(`${this.baseUrl}/vtu/data/purchase/`, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(payload)
        });

        if (res.status === 404 || res.status === 405) {
            res = await this.fetchWithTimeout(`${this.baseUrl}/vtu/data/purchase`, {
                method: 'POST',
                headers: this.getHeaders(),
                body: JSON.stringify(payload)
            });
        }

        // If 401 Unauthorized with Token, try Bearer
        if (res.status === 401 && this.token) {
            res = await this.fetchWithTimeout(`${this.baseUrl}/vtu/data/purchase/`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${this.token}`,
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                body: JSON.stringify(payload)
            });
        }

        const data = await res.json().catch(() => null);
        console.log(`[BigiClient] Data Response (Status ${res.status}):`, JSON.stringify(data));
        
        const isExplicitFailure = 
            !data ||
            data.success === false ||
            data.status === 'failed' ||
            data.status === 'fail' ||
            data.data?.status === 'failed' ||
            data.data?.status === 'fail' ||
            (typeof data.message === 'string' && data.message.toLowerCase().includes('fail')) ||
            (typeof data.data?.status_message === 'string' && data.data?.status_message.toLowerCase().includes('fail'));

        if (isExplicitFailure) {
            const fieldErrors = data?.errors
                ? Object.entries(data.errors).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('; ')
                : '';
            const baseMsg = data?.message || data?.data?.status_message || data?.error || data?.detail || `BigiSub data purchase failed (HTTP ${res.status})`;
            const errorMsg = fieldErrors ? `${baseMsg} (${fieldErrors})` : baseMsg;
            throw new Error(errorMsg);
        }

        const isSuccess = 
            (res.status === 200 || res.status === 201) &&
            (data.success === true || data.status === 'success') &&
            (data.data?.status === 'successful' || data.data?.status === 'success' || !data.data?.status);

        if (isSuccess) {
            return {
                status: 'ORDER_COMPLETED',
                orderid: data.data?.transaction_id || data.transaction_id || data.reference || requestId,
                message: data.message || 'Data purchase successful via BigiSub'
            };
        } else {
            const errorMsg = data?.message || data?.error || data?.detail || `BigiSub data error (HTTP ${res.status})`;
            throw new Error(errorMsg);
        }
    }

    async getRechargePinPlans() {
        let res = await this.fetchWithTimeout(`${this.baseUrl}/vtu/recharge-pin/plans/`, {
            headers: this.getHeaders()
        }, 18000);

        if (res.status === 404 || res.status === 405) {
            res = await this.fetchWithTimeout(`${this.baseUrl}/vtu/recharge-pin/plans`, {
                headers: this.getHeaders()
            }, 18000);
        }

        if (res.status === 401 && this.token) {
            const rawToken = this.token.replace(/^(Token|Bearer)\s+/i, '').trim();
            res = await this.fetchWithTimeout(`${this.baseUrl}/vtu/recharge-pin/plans/`, {
                headers: {
                    'Authorization': `Bearer ${rawToken}`,
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                }
            }, 18000);
        }

        const data = await res.json().catch(() => null);
        const rawList = Array.isArray(data?.data)
            ? data.data
            : Array.isArray(data?.plans)
            ? data.plans
            : Array.isArray(data?.results)
            ? data.results
            : Array.isArray(data)
            ? data
            : null;

        if (rawList && rawList.length > 0) {
            return rawList;
        }
        throw new Error(data?.message || data?.detail || data?.error || `Failed to fetch recharge pin plans (HTTP ${res.status})`);
    }

    async buyRechargePin(planId: string | number, quantity: number, businessName: string, requestId: string) {
        const cleanPlan = typeof planId === 'number' ? planId : parseInt(String(planId), 10);
        const payload = {
            plan: Number.isInteger(cleanPlan) ? cleanPlan : planId,
            quantity: Math.floor(Number(quantity)),
            business_name: (businessName || 'ABU MAFHAL VTU').trim().slice(0, 40) || 'ABU MAFHAL VTU',
            pin: this.pin
        };

        console.log(`[BigiClient] Dispatching Recharge PIN: Plan=${payload.plan}, Qty=${payload.quantity}, Biz=${payload.business_name}`);

        let res = await this.fetchWithTimeout(`${this.baseUrl}/vtu/recharge-pin/purchase/`, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(payload)
        }, 25000);

        if (res.status === 404 || res.status === 405) {
            res = await this.fetchWithTimeout(`${this.baseUrl}/vtu/recharge-pin/purchase`, {
                method: 'POST',
                headers: this.getHeaders(),
                body: JSON.stringify(payload)
            }, 25000);
        }

        if (res.status === 401 && this.token) {
            const rawToken = this.token.replace(/^(Token|Bearer)\s+/i, '').trim();
            res = await this.fetchWithTimeout(`${this.baseUrl}/vtu/recharge-pin/purchase/`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${rawToken}`,
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                body: JSON.stringify(payload)
            }, 25000);
        }

        const data = await res.json().catch(() => null);
        console.log(`[BigiClient] Recharge PIN Response (HTTP ${res.status}):`, JSON.stringify(data)?.slice(0, 500));

        const isExplicitFailure =
            !data ||
            res.status >= 400 ||
            data.success === false ||
            data.status === 'failed' ||
            data.status === 'fail' ||
            data.data?.status === 'failed' ||
            data.data?.status === 'fail' ||
            (typeof data.message === 'string' && data.message.toLowerCase().includes('fail')) ||
            (typeof data.data?.status_message === 'string' && data.data.status_message.toLowerCase().includes('fail'));

        if (isExplicitFailure) {
            throw new Error(data?.message || data?.data?.status_message || data?.detail || data?.error || `Failed to purchase recharge pin (HTTP ${res.status})`);
        }

        // Normalize ALL possible BigiSub PIN response structures cleanly
        const pData = data.data || data;
        const rawPins =
            (Array.isArray(pData?.pins) && pData.pins) ||
            (Array.isArray(pData?.cards) && pData.cards) ||
            (Array.isArray(pData?.data) && pData.data) ||
            (Array.isArray(pData?.pin_list) && pData.pin_list) ||
            (Array.isArray(data?.pins) && data.pins) ||
            (pData?.pin ? [{ pin: pData.pin, serial: pData.serial || pData.serial_number || '1', load_code: pData.load_code }] : []);

        const defaultLoadCode = pData?.load_code || pData?.dial_code || pData?.recharge_code || '*311*PIN#';

        const normalizedPins = (rawPins || [])
            .map((item: any, idx: number) => {
                if (typeof item === 'string') {
                    return { pin: item.trim(), serial: String(idx + 1), load_code: defaultLoadCode };
                }
                const pinVal = String(item?.pin || item?.code || item?.token || item?.voucher_pin || item?.recharge_pin || '').trim();
                const serialVal = String(item?.serial || item?.serial_number || item?.serial_no || item?.sn || (idx + 1)).trim();
                const dialVal = String(item?.load_code || item?.dial_code || item?.recharge_code || defaultLoadCode).trim();
                return { pin: pinVal, serial: serialVal, load_code: dialVal };
            })
            .filter((p: any) => p.pin.length >= 8);

        // 🛡️ ZERO-USER-LOSS GUARD: Never mark successful if provider returned 0 valid PINs!
        if (normalizedPins.length === 0) {
            throw new Error('Provider did not return valid voucher PINs. Your wallet will be refunded automatically.');
        }

        return {
            status: 'ORDER_COMPLETED',
            orderid: pData?.transaction_id || pData?.reference || data?.transaction_id || requestId,
            data: pData,
            load_code: defaultLoadCode,
            pins: normalizedPins
        };
    }
}
