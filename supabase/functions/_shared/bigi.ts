export class BigiClient {
    private baseUrl = 'https://api.bigisub.ng/api/v2';
    private token: string;
    private pin: string;

    constructor(token: string, pin: string) {
        this.token = token;
        this.pin = pin;
    }

    private async fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 18000): Promise<Response> {
        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), timeoutMs);
        try {
            return await fetch(url, { ...options, signal: controller.signal });
        } catch (err: any) {
            if (err?.name === 'AbortError') {
                throw new Error(`Provider request timed out after ${Math.round(timeoutMs / 1000)}s`);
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
        const res = await fetch(`${this.baseUrl}/vtu/recharge-pin/plans/`, {
            headers: {
                'Authorization': `Token ${this.token}`,
                'Accept': 'application/json'
            }
        });
        const data = await res.json().catch(() => null);
        if (data && data.success && Array.isArray(data.data)) {
            return data.data;
        }
        throw new Error(data?.message || 'Failed to fetch recharge pin plans');
    }

    async buyRechargePin(planId: string | number, quantity: number, businessName: string, requestId: string) {
        const res = await fetch(`${this.baseUrl}/vtu/recharge-pin/purchase/`, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                plan: typeof planId === 'number' ? planId : parseInt(planId, 10),
                quantity: quantity,
                business_name: businessName || 'ABU MAFHAL VTU',
                pin: this.pin
            })
        });
        const data = await res.json().catch(() => null);
        const isExplicitFailure = 
            !data ||
            data.success === false ||
            data.status === 'failed' ||
            data.status === 'fail' ||
            data.data?.status === 'failed' ||
            data.data?.status === 'fail' ||
            (typeof data.message === 'string' && data.message.toLowerCase().includes('fail'));

        if (isExplicitFailure) {
            throw new Error(data?.message || data?.detail || data?.error || 'Failed to purchase recharge pin via Bigi');
        }

        if (data && (data.success || res.status === 200 || res.status === 201)) {
            return {
                status: 'ORDER_COMPLETED',
                orderid: data.data?.transaction_id || requestId,
                data: data.data || data,
                pins: data.data?.pins || (data.data?.pin ? [{ pin: data.data.pin, serial: data.data.serial || '1' }] : [])
            };
        } else {
            throw new Error(data?.message || data?.detail || data?.error || 'Failed to purchase recharge pin via Bigi');
        }
    }
}
