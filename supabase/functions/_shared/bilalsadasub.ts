export class BilalsadasubClient {
    private baseUrl = 'https://bilalsadasub.com';
    private token: string;

    constructor(token: string) {
        this.token = token;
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
        if (data && (statusStr === 'success' || statusStr === 'successful' || statusStr === 'process' || statusStr === 'processing' || statusStr === 'pending' || statusStr === 'completed' || statusStr === 'ok' || statusStr === 'true' || data.success === true || data.status === true)) {
            return {
                status: 'ORDER_COMPLETED',
                orderid: data['request-id'] || data.ident || data.transid || requestId,
                message: data.message || 'Airtime top-up successful'
            };
        } else {
            const err: any = new Error(data?.message || data?.error || `Failed to buy airtime via Bilalsadasub (HTTP ${res.status})`);
            if (res.status >= 502 && res.status <= 504) err.uncertain = true;
            throw err;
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
            statusStr === 'processing' ||
            statusStr === 'pending' ||
            statusStr === 'completed' ||
            statusStr === 'ok' ||
            statusStr === 'true' ||
            data.success === true ||
            data.status === true
        );

        if (isSuccess) {
            return {
                status: 'ORDER_COMPLETED',
                orderid: data['request-id'] || data.ident || data.transid || data.id || requestId,
                message: data.message || 'Data purchase successful'
            };
        } else {
            const errorMsg = data?.message || data?.error || data?.detail || `Failed to buy data via Bilalsadasub (HTTP ${res.status})`;
            const err: any = new Error(errorMsg);
            if (res.status >= 502 && res.status <= 504) err.uncertain = true;
            throw err;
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

    /**
     * Resolve Disco name or ID to official BilalSadaSub integer Disco ID (1–10):
     * 1 = Ikeja Electricity
     * 2 = Eko Electricity
     * 3 = Kano Electricity
     * 4 = Port Harcourt Electricity
     * 5 = Jos Electricity
     * 6 = Ibadan Electricity
     * 7 = Kaduna Electric
     * 8 = Abuja Electricity
     * 9 = Benin Electricity
     * 10 = Yola Electricity
     */
    resolveDiscoId(provider: string | number): number {
        const raw = String(provider || '').trim().toLowerCase();
        if (/^\d+$/.test(raw)) {
            const num = parseInt(raw, 10);
            if (num >= 1 && num <= 10) return num;
        }
        if (raw.includes('ikeja') || raw.includes('ikedc')) return 1;
        if (raw.includes('eko') || raw.includes('ekedc')) return 2;
        if (raw.includes('kano') || raw.includes('kedco')) return 3;
        if (raw.includes('port') || raw.includes('phed')) return 4;
        if (raw.includes('jos') || raw.includes('jed')) return 5;
        if (raw.includes('ibadan') || raw.includes('ibedc')) return 6;
        if (raw.includes('kaduna') || raw.includes('kaedco')) return 7;
        if (raw.includes('abuja') || raw.includes('aedc')) return 8;
        if (raw.includes('benin') || raw.includes('bedc')) return 9;
        if (raw.includes('yola') || raw.includes('yedc')) return 10;
        throw new Error(`Unsupported electricity disco: ${provider}`);
    }

    /**
     * List Discos programmatically
     * GET https://bilalsadasub.com/api/v1/plans/discos
     */
    async getDiscos() {
        const res = await this.fetchWithTimeout(`${this.baseUrl}/api/v1/plans/discos`, {
            method: 'GET',
            headers: { 'Accept': 'application/json' },
        }, 15000);
        const data = await res.json().catch(() => null);
        if (data && (String(data.status || '').toLowerCase() === 'success' || Array.isArray(data.data))) {
            return Array.isArray(data.data) ? data.data : [];
        }
        throw new Error(data?.message || 'Failed to fetch electricity discos');
    }

    /**
     * Validate Electricity Meter or Postpaid Account Number before charging
     * GET https://bilalsadasub.com/api/bill/bill-validation?disco=1&meter_type=prepaid&meter_number=12345678901
     */
    async validateMeter(disco: string | number, meter: string, meterType: 'prepaid' | 'postpaid' = 'prepaid') {
        const discoId = this.resolveDiscoId(disco);
        const cleanType = meterType === 'postpaid' ? 'postpaid' : 'prepaid';
        const cleanMeter = cleanType === 'postpaid'
            ? String(meter || '').replace(/[^0-9A-Za-z/-]/g, '').trim()
            : String(meter || '').replace(/\D/g, '').trim();

        if (!cleanMeter || cleanMeter.length < 6) {
            throw new Error('Please enter a valid meter or account number.');
        }

        const qs = new URLSearchParams({
            disco: String(discoId),
            meter_type: cleanType,
            meter_number: cleanMeter,
            meter: cleanMeter,
        });

        let res = await this.fetchWithTimeout(`${this.baseUrl}/api/bill/bill-validation?${qs.toString()}`, {
            method: 'GET',
            headers: this.getHeaders(),
        }, 18000);

        let data = await res.json().catch(() => null);
        console.log(`[Bilalsadasub] Meter Validation GET (HTTP ${res.status}):`, JSON.stringify(data));

        // Fallback to POST JSON if GET returns 404/405/400/422 or validation error
        const getMsgLower = String(data?.message || data?.error || '').toLowerCase();
        if (res.status === 404 || res.status === 405 || res.status === 400 || res.status === 422 || getMsgLower.includes('required')) {
            res = await this.fetchWithTimeout(`${this.baseUrl}/api/bill/bill-validation`, {
                method: 'POST',
                headers: this.getHeaders(),
                body: JSON.stringify({
                    disco: discoId,
                    meter_type: cleanType,
                    meter_number: cleanMeter,
                    meter: cleanMeter,
                }),
            }, 18000);
            data = await res.json().catch(() => null);
            console.log(`[Bilalsadasub] Meter Validation POST (HTTP ${res.status}):`, JSON.stringify(data));
        }

        const statusLower = String(data?.status || '').toLowerCase();
        const name = String(
            data?.customer_name ||
            data?.name ||
            data?.customerName ||
            data?.Customer_Name ||
            data?.data?.customer_name ||
            data?.data?.name ||
            ''
        ).trim();

        const address = String(
            data?.customer_address ||
            data?.address ||
            data?.data?.customer_address ||
            data?.data?.address ||
            ''
        ).trim();

        if (data && statusLower !== 'fail' && statusLower !== 'error' && name && !name.toLowerCase().includes('invalid')) {
            return {
                isValid: true,
                customerName: name,
                address: address || undefined,
                message: data?.message || 'Meter validated successfully',
            };
        }

        throw new Error(data?.message || data?.error || 'Could not validate meter or account number for selected disco');
    }

    /**
     * Pay Electricity Bill (Prepaid Meter or Postpaid Account)
     * POST https://bilalsadasub.com/api/bill
     */
    async payElectricity(
        disco: string | number,
        meter: string,
        amount: number,
        meterType: 'prepaid' | 'postpaid',
        requestId: string,
        phone?: string
    ) {
        const discoId = this.resolveDiscoId(disco);
        const cleanType = meterType === 'postpaid' ? 'postpaid' : 'prepaid';
        const cleanMeter = cleanType === 'postpaid'
            ? String(meter || '').replace(/[^0-9A-Za-z/-]/g, '').trim()
            : String(meter || '').replace(/\D/g, '').trim();
        const intAmount = Math.round(Number(amount || 0));

        if (!cleanMeter || cleanMeter.length < 6) {
            throw new Error('Invalid meter or account number.');
        }
        if (!Number.isFinite(intAmount) || intAmount < 500 || intAmount > 500000) {
            throw new Error('Electricity amount must be between ₦500 and ₦500,000.');
        }

        // Send BOTH `meter` and `meter_number` so BilalSadaSub's Laravel validator always accepts it!
        const payload: Record<string, any> = {
            disco: discoId,
            meter_type: cleanType,
            meter: cleanMeter,
            meter_number: cleanMeter,
            amount: intAmount,
            'request-id': requestId,
        };

        const formattedPhone = phone ? this.cleanPhone(phone) : '';
        if (formattedPhone && formattedPhone.length === 11) {
            payload.phone = formattedPhone;
        }

        console.log(`[Bilalsadasub] Dispatching Electricity Bill: Disco=${discoId}, Type=${cleanType}, Meter=${cleanMeter}, Amount=₦${intAmount}, ReqId=${requestId}`);

        let res = await this.fetchWithTimeout(`${this.baseUrl}/api/bill`, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(payload),
        }, 55000);

        if (res.status === 404 || res.status === 405) {
            res = await this.fetchWithTimeout(`${this.baseUrl}/api/bill/`, {
                method: 'POST',
                headers: this.getHeaders(),
                body: JSON.stringify(payload),
            }, 55000);
        }

        const data = await res.json().catch(() => null);
        console.log(`[Bilalsadasub] Electricity Response (HTTP ${res.status}):`, JSON.stringify(data));

        const statusStr = String(data?.status || data?.Status || '').toLowerCase();
        const extractedToken = String(data?.token || data?.metertoken || data?.data?.token || data?.data?.metertoken || '').trim();
        const extractedUnits = String(data?.units || data?.data?.units || '').trim();
        const isExplicitReject = statusStr === 'fail' || statusStr === 'failed' || statusStr === 'error' || data?.success === false;
        const isSuccess = Boolean(
            data &&
            !isExplicitReject &&
            (
                statusStr === 'success' ||
                statusStr === 'successful' ||
                statusStr === 'completed' ||
                statusStr === 'process' ||
                statusStr === 'processing' ||
                statusStr === 'pending' ||
                statusStr === 'ok' ||
                statusStr === 'true' ||
                data.success === true ||
                data.status === true ||
                extractedToken.length > 0
            )
        );

        if (isSuccess) {
            return {
                status: 'ORDER_COMPLETED',
                orderid: String(data['request-id'] || data.transid || data.ident || data.reference || requestId),
                message: data.message || 'Electricity bill paid successfully.',
                token: extractedToken,
                units: extractedUnits,
                amount: Number(data.amount || intAmount),
                oldbal: data.oldbal,
                newbal: data.newbal,
            };
        }

        const err: any = new Error(data?.message || data?.error || data?.detail || `Electricity payment failed (HTTP ${res.status})`);
        if (res.status >= 502 && res.status <= 504) err.uncertain = true;
        throw err;
    }
}
