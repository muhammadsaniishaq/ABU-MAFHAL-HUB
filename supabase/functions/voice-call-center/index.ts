import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const jsonRes = (body: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

// In-memory cache for neural HD IVR voice audio (instant repeat playback, zero delay)
const ttsAudioCache = new Map<string, string>();

// Base64URL helper for LiveKit JWT generation via Web Crypto HMAC-SHA256
function base64UrlEncode(input: Uint8Array | string): string {
    const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function generateLiveKitJwt(
    apiKey: string,
    apiSecret: string,
    roomName: string,
    identity: string,
    displayName: string
): Promise<string> {
    if (!apiKey || !apiSecret) return '';
    const now = Math.floor(Date.now() / 1000);
    const header = { alg: 'HS256', typ: 'JWT' };
    const payload = {
        iss: apiKey,
        sub: identity,
        name: displayName,
        nbf: now - 5,
        exp: now + 3600,
        jti: `${identity}_${now}`,
        video: {
            room: roomName,
            roomJoin: true,
            canPublish: true,
            canSubscribe: true,
            canPublishData: true,
        },
    };
    const encodedHeader = base64UrlEncode(JSON.stringify(header));
    const encodedPayload = base64UrlEncode(JSON.stringify(payload));
    const signingInput = `${encodedHeader}.${encodedPayload}`;

    const key = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(apiSecret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );
    const sigBuffer = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput));
    const encodedSig = base64UrlEncode(new Uint8Array(sigBuffer));
    return `${signingInput}.${encodedSig}`;
}

async function notifyAgentOfIncomingCall(
    supabaseAdmin: any,
    agentUserId: string,
    callId: string,
    callerName: string,
    department: string,
    language: string
) {
    if (!agentUserId) return;
    const deptLabel = department.toUpperCase();
    const langLabel = language === 'ha' ? 'Hausa' : 'English';
    const title = `📞 Incoming ${deptLabel} Support Call`;
    const body = `${callerName} is calling for ${deptLabel} support (${langLabel}). Tap to answer now.`;

    try {
        await supabaseAdmin.from('notifications').insert({
            user_id: agentUserId,
            title,
            body,
            type: 'voice_call',
            priority: 'high',
            is_read: false,
            data: {
                route: '/manage/call-center',
                call_id: callId,
                department,
                language,
            },
        });
    } catch (_) {}

    try {
        const { data: prof } = await supabaseAdmin
            .from('profiles')
            .select('expo_push_token')
            .eq('id', agentUserId)
            .maybeSingle();

        if (prof?.expo_push_token && String(prof.expo_push_token).startsWith('ExponentPushToken')) {
            await fetch('https://exp.host/--/api/v2/push/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    to: prof.expo_push_token,
                    title,
                    body,
                    priority: 'high',
                    channelId: 'security',
                    data: { route: '/manage/call-center', call_id: callId },
                }),
            }).catch(() => {});
        }
    } catch (_) {}
}

/**
 * 4-Tier Intelligent ACD Agent Selector:
 * 1. Available agent matching department + language (by priority)
 * 2. Available agent matching department (any language)
 * 3. Any available agent (overflow)
 * 4. Available admin fallback
 * Always skips agents who are busy, offline, or already attempted on this call.
 */
async function pickBestAvailableAgent(
    supabaseAdmin: any,
    department: string,
    language: string,
    attemptedIds: string[] = []
) {
    const { data: agents, error } = await supabaseAdmin
        .from('call_center_agents')
        .select('*')
        .eq('status', 'available')
        .order('priority', { ascending: true });

    const attemptedSet = new Set(attemptedIds.map(String));

    if (!error && agents && agents.length > 0) {
        const eligible = agents.filter((a: any) => !attemptedSet.has(String(a.id)));
        if (eligible.length > 0) {
            const deptLower = (department || 'general').toLowerCase();
            const langLower = (language || 'en').toLowerCase();

            const hasDept = (a: any) =>
                Array.isArray(a.departments) &&
                (a.departments.map((d: string) => d.toLowerCase()).includes(deptLower) ||
                    a.departments.map((d: string) => d.toLowerCase()).includes('all'));

            const hasLang = (a: any) =>
                Array.isArray(a.languages) &&
                a.languages.map((l: string) => l.toLowerCase()).includes(langLower);

            // Tier 1: Department Agent + Language match
            const t1 = eligible.find((a: any) => a.role === 'agent' && hasDept(a) && hasLang(a));
            if (t1) return t1;

            // Tier 2: Department Agent (any language)
            const t2 = eligible.find((a: any) => a.role === 'agent' && hasDept(a));
            if (t2) return t2;

            // Tier 3: Any available Agent (overflow)
            const t3 = eligible.find((a: any) => a.role === 'agent');
            if (t3) return t3;

            // Tier 4: Admin Fallback (language match first, then any available admin)
            const t4Lang = eligible.find((a: any) => a.role === 'admin' && hasLang(a));
            if (t4Lang) return t4Lang;

            const t4Any = eligible.find((a: any) => a.role === 'admin');
            if (t4Any) return t4Any;

            return eligible[0];
        }
    }

    // Tier 5 Auto-Bootstrap: If no call_center_agents row was configured for Admin yet,
    // auto-register the main Admin account as 'available' fallback unless they manually set offline/busy.
    const { data: allExisting } = await supabaseAdmin.from('call_center_agents').select('user_id');
    const registeredUserIds = new Set((allExisting || []).map((x: any) => String(x.user_id)));

    const { data: adminProfiles } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name, phone')
        .eq('role', 'admin')
        .limit(3);

    if (adminProfiles && adminProfiles.length > 0) {
        for (const adm of adminProfiles) {
            if (!registeredUserIds.has(String(adm.id))) {
                const { data: insertedAdmin } = await supabaseAdmin
                    .from('call_center_agents')
                    .upsert({
                        user_id: adm.id,
                        display_name: adm.full_name || 'Admin Support',
                        phone: adm.phone || '',
                        role: 'admin',
                        departments: ['data', 'airtime', 'nin', 'bvn', 'cac', 'wallet'],
                        languages: ['en', 'ha'],
                        status: 'available',
                        priority: 99,
                    }, { onConflict: 'user_id' })
                    .select('*')
                    .single();
                if (insertedAdmin && !attemptedSet.has(String(insertedAdmin.id))) {
                    return insertedAdmin;
                }
            }
        }
    }

    return null;
}

async function getLiveKitVault(supabaseAdmin: any) {
    let wsUrl = Deno.env.get('LIVEKIT_URL') || '';
    let apiKey = Deno.env.get('LIVEKIT_API_KEY') || '';
    let apiSecret = Deno.env.get('LIVEKIT_API_SECRET') || '';

    try {
        const { data: secrets } = await supabaseAdmin
            .from('system_secrets')
            .select('key, value')
            .in('key', ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET']);
        if (secrets) {
            secrets.forEach((s: any) => {
                if (s.key === 'LIVEKIT_URL' && s.value) wsUrl = String(s.value).trim();
                if (s.key === 'LIVEKIT_API_KEY' && s.value) apiKey = String(s.value).trim();
                if (s.key === 'LIVEKIT_API_SECRET' && s.value) apiSecret = String(s.value).trim();
            });
        }
    } catch (_) {}

    if (wsUrl && !wsUrl.startsWith('wss://') && !wsUrl.startsWith('ws://')) {
        wsUrl = `wss://${wsUrl}`;
    }
    return { wsUrl, apiKey, apiSecret };
}

Deno.serve(async (req: Request) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    if (req.method === 'GET') {
        return jsonRes({ status: 'online', service: 'Abu Mafhal IVR Voice Call Center' });
    }

    try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
        const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
        const supabaseAdmin = createClient(supabaseUrl, serviceKey);

        // Authenticate caller via Authorization Bearer JWT
        const authHeader = req.headers.get('Authorization') || '';
        const token = authHeader.replace(/^Bearer\s+/i, '').trim();
        let callerUser: any = null;
        if (token) {
            const { data: authData } = await supabaseAdmin.auth.getUser(token);
            callerUser = authData?.user || null;
        }
        if (!callerUser) {
            return jsonRes({ success: false, error: 'Authentication required' }, 401);
        }

        const { data: callerProfile } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name, phone, role')
            .eq('id', callerUser.id)
            .maybeSingle();

        const isAdmin = ['admin', 'super_admin', 'owner'].includes(String(callerProfile?.role || '').toLowerCase());
        const body = await req.json().catch(() => ({}));
        const action = String(body?.action || '').trim();

        // ─── 0. NEURAL HD TTS (Crystal Clear Hausa & English IVR Voice) ─────
        if (action === 'tts') {
            const text = String(body?.text || '').trim();
            const lang = String(body?.language || 'en').toLowerCase();
            if (!text) return jsonRes({ success: false, fallbackTts: true });

            const cacheKey = `${lang}:${text}`;
            const cached = ttsAudioCache.get(cacheKey);
            if (cached) {
                return jsonRes({ success: true, audioBase64: cached, mimeType: 'audio/mpeg', cached: true });
            }

            let openAiKey = Deno.env.get('OPENAI_API_KEY') || Deno.env.get('EXPO_PUBLIC_OPENAI_KEY') || '';
            if (!openAiKey) {
                try {
                    const { data: keyRows } = await supabaseAdmin
                        .from('system_secrets')
                        .select('key, value')
                        .in('key', ['OPENAI_API_KEY', 'EXPO_PUBLIC_OPENAI_KEY']);
                    if (keyRows && keyRows.length > 0) {
                        openAiKey = String(keyRows[0].value || '').trim();
                    }
                } catch (_) {}
            }

            if (!openAiKey) {
                return jsonRes({ success: false, fallbackTts: true, reason: 'no_openai_key' });
            }

            try {
                const ttsRes = await fetch('https://api.openai.com/v1/audio/speech', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${openAiKey}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        model: 'tts-1',
                        voice: lang === 'ha' ? 'onyx' : 'nova',
                        input: text,
                        response_format: 'mp3',
                        speed: lang === 'ha' ? 0.9 : 0.96,
                    }),
                });

                if (!ttsRes.ok) {
                    return jsonRes({ success: false, fallbackTts: true, reason: `openai_${ttsRes.status}` });
                }

                const arrBuf = await ttsRes.arrayBuffer();
                const bytes = new Uint8Array(arrBuf);
                let binary = '';
                const chunkSize = 0x8000;
                for (let i = 0; i < bytes.length; i += chunkSize) {
                    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
                }
                const b64 = btoa(binary);
                if (ttsAudioCache.size < 40) {
                    ttsAudioCache.set(cacheKey, b64);
                }
                return jsonRes({ success: true, audioBase64: b64, mimeType: 'audio/mpeg', cached: false });
            } catch (ttsErr: any) {
                return jsonRes({ success: false, fallbackTts: true, reason: ttsErr?.message });
            }
        }

        // ─── 1. START CALL (Initialize IVR Session) ──────────────────────────
        if (action === 'start_call') {
            const roomName = `AMH_CALL_${Date.now().toString(36).toUpperCase()}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
            const { data: call, error } = await supabaseAdmin
                .from('voice_calls')
                .insert({
                    caller_id: callerUser.id,
                    caller_name: callerProfile?.full_name || callerUser.email?.split('@')[0] || 'Customer',
                    caller_phone: callerProfile?.phone || '',
                    department: 'general',
                    language: 'en',
                    room_name: roomName,
                    status: 'ivr',
                    ivr_path: [],
                })
                .select('*')
                .single();

            if (error) {
                return jsonRes({ success: false, error: error.message });
            }
            return jsonRes({ success: true, call });
        }

        // ─── 2. ROUTE CALL (After IVR Service + Language Selected) ───────────
        if (action === 'route_call') {
            const callId = String(body.callId || '').trim();
            const department = String(body.department || 'general').toLowerCase().trim();
            const language = String(body.language || 'en').toLowerCase().trim();
            const ivrPath = Array.isArray(body.ivrPath) ? body.ivrPath : [];

            if (!callId) return jsonRes({ success: false, error: 'callId is required' });

            const { data: existingCall } = await supabaseAdmin
                .from('voice_calls')
                .select('*')
                .eq('id', callId)
                .single();

            if (!existingCall) return jsonRes({ success: false, error: 'Call session not found' });

            const attempted: string[] = Array.isArray(existingCall.attempted_agent_ids) ? existingCall.attempted_agent_ids : [];
            const agent = await pickBestAvailableAgent(supabaseAdmin, department, language, attempted);

            if (!agent) {
                // No available agent or admin -> Polite Apology state
                await supabaseAdmin
                    .from('voice_calls')
                    .update({
                        department,
                        language,
                        ivr_path: ivrPath,
                        status: 'missed_apology',
                        end_reason: 'no_agent_available',
                        updated_at: new Date().toISOString(),
                    })
                    .eq('id', callId);

                return jsonRes({
                    success: true,
                    routed: false,
                    reason: 'no_agent_available',
                });
            }

            const updatedAttempted = [...attempted, agent.id];
            const { data: updatedCall } = await supabaseAdmin
                .from('voice_calls')
                .update({
                    department,
                    language,
                    ivr_path: ivrPath,
                    assigned_agent_id: agent.id,
                    assigned_agent_user_id: agent.user_id,
                    assigned_agent_name: agent.display_name,
                    attempted_agent_ids: updatedAttempted,
                    status: 'ringing',
                    ring_started_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                })
                .eq('id', callId)
                .select('*')
                .single();

            await notifyAgentOfIncomingCall(
                supabaseAdmin,
                agent.user_id,
                callId,
                existingCall.caller_name || 'Customer',
                department,
                language
            );

            return jsonRes({
                success: true,
                routed: true,
                call: updatedCall,
                agent: {
                    id: agent.id,
                    name: agent.display_name,
                    role: agent.role,
                },
                ringTimeoutSeconds: 25,
            });
        }

        // ─── 3. REROUTE TO NEXT AGENT (Busy / Declined / 25s No-Answer) ─────
        if (action === 'reroute_next_agent') {
            const callId = String(body.callId || '').trim();
            if (!callId) return jsonRes({ success: false, error: 'callId is required' });

            const { data: existingCall } = await supabaseAdmin
                .from('voice_calls')
                .select('*')
                .eq('id', callId)
                .single();

            if (!existingCall) return jsonRes({ success: false, error: 'Call not found' });
            if (
                existingCall.caller_user_id !== callerUser.id &&
                existingCall.assigned_agent_user_id !== callerUser.id &&
                !isAdmin
            ) {
                return jsonRes({ success: false, error: 'Unauthorized for this call' }, 403);
            }
            if (existingCall.status === 'connected' || existingCall.status === 'ended') {
                return jsonRes({ success: true, routed: false, alreadyResolved: true, status: existingCall.status });
            }

            const attempted: string[] = Array.isArray(existingCall.attempted_agent_ids) ? existingCall.attempted_agent_ids : [];
            const nextAgent = await pickBestAvailableAgent(
                supabaseAdmin,
                existingCall.department,
                existingCall.language,
                attempted
            );

            if (!nextAgent) {
                await supabaseAdmin
                    .from('voice_calls')
                    .update({
                        status: 'missed_apology',
                        end_reason: 'ring_timeout_apology',
                        updated_at: new Date().toISOString(),
                    })
                    .eq('id', callId);

                return jsonRes({
                    success: true,
                    routed: false,
                    reason: 'ring_timeout_apology',
                });
            }

            const updatedAttempted = [...attempted, nextAgent.id];
            const { data: updatedCall } = await supabaseAdmin
                .from('voice_calls')
                .update({
                    assigned_agent_id: nextAgent.id,
                    assigned_agent_user_id: nextAgent.user_id,
                    assigned_agent_name: nextAgent.display_name,
                    attempted_agent_ids: updatedAttempted,
                    status: 'ringing',
                    ring_started_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                })
                .eq('id', callId)
                .select('*')
                .single();

            await notifyAgentOfIncomingCall(
                supabaseAdmin,
                nextAgent.user_id,
                callId,
                existingCall.caller_name || 'Customer',
                existingCall.department,
                existingCall.language
            );

            return jsonRes({
                success: true,
                routed: true,
                call: updatedCall,
                agent: {
                    id: nextAgent.id,
                    name: nextAgent.display_name,
                    role: nextAgent.role,
                },
                ringTimeoutSeconds: 25,
            });
        }

        // ─── 4. ACCEPT CALL (Agent / Admin Answers) ──────────────────────────
        if (action === 'accept_call') {
            const callId = String(body.callId || '').trim();
            if (!callId) return jsonRes({ success: false, error: 'callId is required' });

            const { data: existingCall } = await supabaseAdmin
                .from('voice_calls')
                .select('*')
                .eq('id', callId)
                .single();

            if (!existingCall) return jsonRes({ success: false, error: 'Call not found' });
            if (
                existingCall.caller_user_id !== callerUser.id &&
                existingCall.assigned_agent_user_id !== callerUser.id &&
                !isAdmin
            ) {
                return jsonRes({ success: false, error: 'Unauthorized for this call' }, 403);
            }
            if (existingCall.status === 'ended') {
                return jsonRes({ success: false, error: 'Caller already hung up' });
            }

            // Mark agent as busy so new callers automatically overflow to other agents
            if (existingCall.assigned_agent_id) {
                await supabaseAdmin
                    .from('call_center_agents')
                    .update({ status: 'busy', last_seen: new Date().toISOString() })
                    .eq('id', existingCall.assigned_agent_id);
            } else {
                await supabaseAdmin
                    .from('call_center_agents')
                    .update({ status: 'busy', last_seen: new Date().toISOString() })
                    .eq('user_id', callerUser.id);
            }

            const agentName = callerProfile?.full_name || existingCall.assigned_agent_name || 'Support Agent';
            const { data: updatedCall } = await supabaseAdmin
                .from('voice_calls')
                .update({
                    status: 'connected',
                    assigned_agent_user_id: callerUser.id,
                    assigned_agent_name: agentName,
                    connected_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                })
                .eq('id', callId)
                .select('*')
                .single();

            const lk = await getLiveKitVault(supabaseAdmin);
            const livekitToken = await generateLiveKitJwt(
                lk.apiKey,
                lk.apiSecret,
                existingCall.room_name,
                `agent_${callerUser.id}`,
                agentName
            );

            return jsonRes({
                success: true,
                call: updatedCall,
                livekit: {
                    wsUrl: lk.wsUrl,
                    token: livekitToken,
                    roomName: existingCall.room_name,
                    configured: Boolean(lk.wsUrl && livekitToken),
                },
            });
        }

        // ─── 5. GET LIVEKIT TOKEN (For Caller Once Connected) ────────────────
        if (action === 'get_token') {
            const callId = String(body.callId || '').trim();
            const { data: existingCall } = await supabaseAdmin
                .from('voice_calls')
                .select('*')
                .eq('id', callId)
                .single();

            if (!existingCall) return jsonRes({ success: false, error: 'Call not found' });
            if (
                existingCall.caller_user_id !== callerUser.id &&
                existingCall.assigned_agent_user_id !== callerUser.id &&
                !isAdmin
            ) {
                return jsonRes({ success: false, error: 'Unauthorized for this call' }, 403);
            }

            const lk = await getLiveKitVault(supabaseAdmin);
            const wantsAgent = Boolean(body.asAgent) &&
                (existingCall.assigned_agent_user_id === callerUser.id || isAdmin);
            const displayName = callerProfile?.full_name || (wantsAgent ? 'Support Agent' : 'Customer');
            const livekitToken = await generateLiveKitJwt(
                lk.apiKey,
                lk.apiSecret,
                existingCall.room_name,
                `${wantsAgent ? 'agent' : 'user'}_${callerUser.id}`,
                displayName
            );

            return jsonRes({
                success: true,
                livekit: {
                    wsUrl: lk.wsUrl,
                    token: livekitToken,
                    roomName: existingCall.room_name,
                    configured: Boolean(lk.wsUrl && livekitToken),
                },
            });
        }

        // ─── 6. END CALL (Hangup & Free Agent Automatically) ─────────────────
        if (action === 'end_call') {
            const callId = String(body.callId || '').trim();
            const reason = String(body.reason || 'caller_hangup');
            if (!callId) return jsonRes({ success: false, error: 'callId is required' });

            const { data: existingCall } = await supabaseAdmin
                .from('voice_calls')
                .select('*')
                .eq('id', callId)
                .single();

            if (!existingCall) return jsonRes({ success: true });

            let durationSec = 0;
            if (existingCall.connected_at) {
                durationSec = Math.max(1, Math.round((Date.now() - new Date(existingCall.connected_at).getTime()) / 1000));
            }

            await supabaseAdmin
                .from('voice_calls')
                .update({
                    status: 'ended',
                    ended_at: new Date().toISOString(),
                    duration_seconds: durationSec,
                    end_reason: reason,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', callId);

            // Free the assigned agent back to 'available' if they were 'busy'
            if (existingCall.assigned_agent_id) {
                await supabaseAdmin
                    .from('call_center_agents')
                    .update({ status: 'available', last_seen: new Date().toISOString() })
                    .eq('id', existingCall.assigned_agent_id)
                    .eq('status', 'busy');
            }

            return jsonRes({ success: true, duration_seconds: durationSec });
        }

        // ─── 7. REQUEST CALLBACK (When No Agent Answered — Apology Option) ───
        if (action === 'request_callback') {
            const callId = String(body.callId || '').trim();
            const note = String(body.note || 'Customer requested a callback after IVR apology.').trim();
            if (!callId) return jsonRes({ success: false, error: 'callId is required' });

            const { data: updatedCall } = await supabaseAdmin
                .from('voice_calls')
                .update({
                    status: 'callback_requested',
                    callback_note: note,
                    ended_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                })
                .eq('id', callId)
                .select('*')
                .single();

            // Notify admins of priority callback request
            try {
                const { data: admins } = await supabaseAdmin
                    .from('profiles')
                    .select('id')
                    .eq('role', 'admin');
                if (admins) {
                    for (const adm of admins) {
                        await supabaseAdmin.from('notifications').insert({
                            user_id: adm.id,
                            title: `📞 Callback Requested (${String(updatedCall?.department || 'Support').toUpperCase()})`,
                            body: `${updatedCall?.caller_name || 'Customer'} (${updatedCall?.caller_phone || 'N/A'}) missed an agent and requested a callback.`,
                            type: 'voice_call',
                            priority: 'high',
                            is_read: false,
                            data: { route: '/manage/call-center', call_id: callId },
                        });
                    }
                }
            } catch (_) {}

            return jsonRes({ success: true, call: updatedCall });
        }

        // ─── 8. AGENT / ADMIN CONSOLE ACTIONS ────────────────────────────────
        if (action === 'get_console_data') {
            const { data: agents } = await supabaseAdmin
                .from('call_center_agents')
                .select('*')
                .order('priority', { ascending: true });

            const { data: calls } = await supabaseAdmin
                .from('voice_calls')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(50);

            return jsonRes({
                success: true,
                isAdmin,
                agents: agents || [],
                calls: calls || [],
            });
        }

        if (action === 'set_agent_status') {
            const agentId = String(body.agentId || '').trim();
            const newStatus = String(body.status || 'available').toLowerCase();
            if (!['available', 'busy', 'offline'].includes(newStatus)) {
                return jsonRes({ success: false, error: 'Invalid status' });
            }
            const { error } = await supabaseAdmin
                .from('call_center_agents')
                .update({ status: newStatus, last_seen: new Date().toISOString(), updated_at: new Date().toISOString() })
                .eq('id', agentId);
            if (error) return jsonRes({ success: false, error: error.message });
            return jsonRes({ success: true });
        }

        if (action === 'upsert_agent') {
            if (!isAdmin) return jsonRes({ success: false, error: 'Admin privileges required' }, 403);
            const emailOrPhone = String(body.emailOrPhone || '').trim();
            let targetUserId = String(body.userId || '').trim();
            let displayName = String(body.displayName || '').trim();
            let phone = String(body.phone || '').trim();

            if (!targetUserId && emailOrPhone) {
                const { data: foundProf } = await supabaseAdmin
                    .from('profiles')
                    .select('id, full_name, phone, email')
                    .or(`email.ilike.${emailOrPhone},phone.eq.${emailOrPhone}`)
                    .limit(1)
                    .maybeSingle();
                if (!foundProf) {
                    return jsonRes({ success: false, error: `No registered user found with "${emailOrPhone}"` });
                }
                targetUserId = foundProf.id;
                if (!displayName) displayName = foundProf.full_name || foundProf.email || 'Agent';
                if (!phone) phone = foundProf.phone || '';
            }

            if (!targetUserId) {
                return jsonRes({ success: false, error: 'Select a registered user or enter their email/phone' });
            }

            // Only Admin accounts can be made call-center supporters
            const { data: targetProf } = await supabaseAdmin
                .from('profiles')
                .select('role, email')
                .eq('id', targetUserId)
                .maybeSingle();
            const targetRole = String(targetProf?.role || '').toLowerCase();
            const targetEmail = String(targetProf?.email || '').toLowerCase().trim();
            const knownAdminEmails = ['sale.abumafhal@gmail.com', 'admin@abumafhal.com', 'abumafhal@gmail.com'];
            if (!['admin', 'super_admin'].includes(targetRole) && !knownAdminEmails.includes(targetEmail)) {
                return jsonRes({ success: false, error: 'Only Admin accounts can be made supporters. Make this user an Admin first.' });
            }

            const role = body.role === 'admin' ? 'admin' : 'agent';
            const departments = Array.isArray(body.departments) && body.departments.length > 0
                ? body.departments
                : ['data', 'airtime', 'nin', 'bvn', 'cac', 'wallet'];
            const languages = Array.isArray(body.languages) && body.languages.length > 0
                ? body.languages
                : ['en', 'ha'];
            const priority = Math.max(1, Number(body.priority || 1));

            const { data: saved, error } = await supabaseAdmin
                .from('call_center_agents')
                .upsert({
                    user_id: targetUserId,
                    display_name: displayName || 'Support Agent',
                    phone,
                    role,
                    departments,
                    languages,
                    priority,
                    status: body.status || 'available',
                    updated_at: new Date().toISOString(),
                }, { onConflict: 'user_id' })
                .select('*')
                .single();

            if (error) return jsonRes({ success: false, error: error.message });
            return jsonRes({ success: true, agent: saved });
        }

        if (action === 'delete_agent') {
            if (!isAdmin) return jsonRes({ success: false, error: 'Admin privileges required' }, 403);
            const agentId = String(body.agentId || '').trim();
            const { error } = await supabaseAdmin.from('call_center_agents').delete().eq('id', agentId);
            if (error) return jsonRes({ success: false, error: error.message });
            return jsonRes({ success: true });
        }

        return jsonRes({ success: false, error: `Unknown action: ${action}` }, 400);
    } catch (err: any) {
        console.error('[voice-call-center] Error:', err);
        return jsonRes({ success: false, error: err?.message || 'Internal server error' }, 500);
    }
});
