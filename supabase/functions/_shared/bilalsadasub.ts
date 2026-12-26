export class BilalsadasubClient {
    private baseUrl = 'https://bilalsadasub.com';
    private token: string;

    constructor(token: string) {
        this.token = token;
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
        return {
            'Authorization': `Token ${this.token}`,
            'Content-Type': 'application/json'
        };
    }

    /**
     * Map network name or code to Bilalsadasub network integer ID:
     * 1 = MTN
     * 2 = AIRTEL
     * 3 = GLO
     * 4 = 9MOBILE / T2
     * 5 = VITEL
     */
    private getNetworkId(network: string): number {
        const netLower = (network || '').toString().toLowerCase();
        if (netLower.includes('mtn') || netLower === '01' || netLower === '1') return 1;
        if (netLower.includes('airtel') || netLower === '04' || netLower === '2') return 2;
        if (netLower.includes('glo') || netLower === '02' || netLower === '3') return 3;
        if (netLower.includes('vitel') || netLower.includes('vital') || netLower === '05' || netLower === '5') return 5;
        if (netLower.includes('mobile') || netLower.includes('etisalat') || netLower.includes('t2') || netLower === '03' || netLower === '4') return 4;
        return 1;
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

    /**
     * Buy Airtime via Bilalsadasub
     */
    async buyAirtime(network: string, phone: string, amount: number, requestId: string) {
        const networkId = this.getNetworkId(network);
        const formattedPhone = this.cleanPhone(phone);
        let res = await this.fetchWithTimeout(`${this.baseUrl}/api/topup/`, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                network: networkId,
                phone: formattedPhone,
                amount: amount,
                plan_type: "VTU",
                airtime_type: "VTU",
                "request-id": requestId
            })
        });

        if (res.status === 404 || res.status === 405) {
            res = await this.fetchWithTimeout(`${this.baseUrl}/api/topup`, {
                method: 'POST',
                headers: this.getHeaders(),
                body: JSON.stringify({
                    network: networkId,
                    phone: formattedPhone,
                    amount: amount,
                    plan_type: "VTU",
                    airtime_type: "VTU",
                    "request-id": requestId
                })
            });
        }

        const data = await res.json().catch(() => null);

        const statusStr = (data?.status || data?.Status || '').toString().toLowerCase();
        if (data && (statusStr === 'success' || statusStr === 'successful' || statusStr === 'process' || statusStr === 'completed' || data.success === true)) {
            return {
                status: 'ORDER_COMPLETED',
                orderid: data['request-id'] || data.ident || requestId,
                message: data.message || 'Airtime top-up successful'
            };
        } else {
            throw new Error(data?.message || data?.error || `Failed to buy airtime via Bilalsadasub (HTTP ${res.status})`);
        }
    }

    /**
     * Buy Data Bundle via Bilalsadasub
     */
    async buyData(network: string, phone: string, planId: string, requestId: string) {
        const networkId = this.getNetworkId(network);
        const formattedPhone = this.cleanPhone(phone);
        const cleanPlanId = (planId || '').toString().replace(/^[^\d]+/, '');
        const planInt = parseInt(cleanPlanId || planId, 10);
        const finalPlanId = isNaN(planInt) ? planId : planInt;

        const payload = {
            network: networkId,
            phone: formattedPhone,
            data_plan: finalPlanId,
            bypass: true,
            "request-id": requestId
        };

        console.log(`[Bilalsadasub] Dispatching Data: Network=${networkId}, Phone=${formattedPhone}, Plan=${finalPlanId}`);

        let res = await this.fetchWithTimeout(`${this.baseUrl}/api/data/`, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(payload)
        });

        if (res.status === 404 || res.status === 405) {
            res = await this.fetchWithTimeout(`${this.baseUrl}/api/data`, {
                method: 'POST',
                headers: this.getHeaders(),
                body: JSON.stringify(payload)
            });
        }

        const data = await res.json().catch(() => null);
        console.log(`[Bilalsadasub] Data Response (HTTP ${res.status}):`, JSON.stringify(data));

        const statusStr = (data?.status || data?.Status || '').toString().toLowerCase();
        const isSuccess = data && (
            statusStr === 'success' ||
            statusStr === 'successful' ||
            statusStr === 'process' ||
            statusStr === 'completed' ||
            data.success === true
        );

        if (isSuccess) {
            return {
                status: 'ORDER_COMPLETED',
                orderid: data['request-id'] || data.ident || data.id || requestId,
                message: data.message || 'Data purchase successful'
            };
        } else {
            const errorMsg = data?.message || data?.error || data?.detail || `Failed to buy data via Bilalsadasub (HTTP ${res.status})`;
            throw new Error(errorMsg);
        }
    }

    /**
     * Airtime to Cash Step 1: Request OTP
     * POST https://bilalsadasub.com/api/cash (step=1, phone, network, token)
     */
    async requestCashOtp(network: string | number, phone: string) {
        const networkId = typeof network === 'number' ? network : this.getNetworkId(network);
        const formattedPhone = this.cleanPhone(phone);
        const params = new URLSearchParams();
        params.append('step', '1');
        params.append('phone', formattedPhone);
        params.append('network', networkId.toString());
        params.append('token', this.token);

        const res = await this.fetchWithTimeout(`${this.baseUrl}/api/cash`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Authorization': `Token ${this.token}`,
            },
            body: params.toString(),
        }, 25000);

        const data = await res.json().catch(() => null);
        const statusLower = String(data?.status || '').toLowerCase();
        if (data && statusLower === 'success' && data.data) {
            return {
                status: 'success',
                message: data.message || `OTP sent to ${formattedPhone}.`,
                data: String(data.data), // server-issued session blob — pass verbatim to step 2
                step: 1,
            };
        } else {
            throw new Error(data?.message || data?.error || data?.detail || `Failed to request OTP (HTTP ${res.status})`);
        }
    }

    /**
     * Airtime to Cash Step 2: Verify OTP & Fetch Live SIM Airtime Balance
     * POST https://bilalsadasub.com/api/cash (step=2, phone, network, otp, data, token)
     */
    async verifyCashOtp(network: string | number, phone: string, otp: string, sessionBlob: string) {
        const networkId = typeof network === 'number' ? network : this.getNetworkId(network);
        const formattedPhone = this.cleanPhone(phone);
        const params = new URLSearchParams();
        params.append('step', '2');
        params.append('phone', formattedPhone);
        params.append('network', networkId.toString());
        params.append('otp', String(otp || '').trim());
        params.append('data', String(sessionBlob || '').trim());
        params.append('token', this.token);

        const res = await this.fetchWithTimeout(`${this.baseUrl}/api/cash`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Authorization': `Token ${this.token}`,
            },
            body: params.toString(),
        }, 25000);

        const data = await res.json().catch(() => null);
        const statusLower = String(data?.status || '').toLowerCase();
        if (data && statusLower === 'success' && data.data) {
            const parsedBal = Number(data.balance);
            return {
                status: 'success',
                message: data.message || 'OTP verified. Airtime balance fetched.',
                balance: Number.isFinite(parsedBal) ? parsedBal : 0,
                data: String(data.data), // refreshed session blob — pass verbatim to step 3
                step: 2,
            };
        } else {
            throw new Error(data?.message || data?.error || data?.detail || `Failed to verify OTP (HTTP ${res.status})`);
        }
    }

    /**
     * Airtime to Cash Step 3: Finalise Conversion
     * POST https://bilalsadasub.com/api/cash (step=3, phone, network, amount, share_pin, data, [pin], token)
     */
    async finaliseCashConversion(
        network: string | number,
        phone: string,
        amount: number,
        sharePin: string,
        sessionBlob: string,
        transactionPin?: string
    ) {
        const networkId = typeof network === 'number' ? network : this.getNetworkId(network);
        const formattedPhone = this.cleanPhone(phone);
        const params = new URLSearchParams();
        params.append('step', '3');
        params.append('phone', formattedPhone);
        params.append('network', networkId.toString());
        params.append('amount', String(amount));
        params.append('share_pin', String(sharePin || '').trim());
        params.append('data', String(sessionBlob || '').trim());
        if (transactionPin && transactionPin.trim().length > 0) {
            params.append('pin', transactionPin.trim());
        }
        params.append('token', this.token);

        const res = await this.fetchWithTimeout(`${this.baseUrl}/api/cash`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Authorization': `Token ${this.token}`,
            },
            body: params.toString(),
        }, 30000);

        const data = await res.json().catch(() => null);
        const statusLower = String(data?.status || '').toLowerCase();
        const creditedNum = Number(data?.credited || 0);
        if (data && statusLower === 'success' && creditedNum > 0) {
            return {
                status: 'success',
                message: data.message || `₦${creditedNum} credited to wallet from ₦${amount} airtime.`,
                amount: Number(data.amount || amount),
                credited: creditedNum,
                discount_pct: Number(data.discount_pct || Math.round((creditedNum / Math.max(1, amount)) * 100)),
                transid: String(data.transid || `AC_${Date.now()}`),
                oldbal: data.oldbal,
                newbal: data.newbal,
            };
        } else {
            throw new Error(data?.message || data?.error || data?.detail || `Failed to finalise airtime conversion (HTTP ${res.status})`);
        }
    }

    /**
     * Fetch Live Buyback Rates
     * GET https://bilalsadasub.com/api/v1/plans/networks?service=cash
     */
    async getCashRates() {
        const res = await this.fetchWithTimeout(`${this.baseUrl}/api/v1/plans/networks?service=cash`, {
            method: 'GET',
            headers: { 'Accept': 'application/json' },
        }, 15000);
        const data = await res.json().catch(() => null);
        if (data && (String(data.status || '').toLowerCase() === 'success' || Array.isArray(data.data))) {
            return Array.isArray(data.data) ? data.data : [];
        } else {
            throw new Error(data?.message || 'Failed to fetch live buyback rates');
        }
    }
}
