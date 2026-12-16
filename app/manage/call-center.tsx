import React, { useState, useEffect, useCallback } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    ScrollView,
    TextInput,
    ActivityIndicator,
    Alert,
    StyleSheet,
    RefreshControl,
    Linking,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import { supabase } from '../../services/supabase';

const ALL_DEPARTMENTS = [
    { id: 'data', label: 'Data' },
    { id: 'airtime', label: 'Airtime' },
    { id: 'nin', label: 'NIN' },
    { id: 'bvn', label: 'BVN' },
    { id: 'cac', label: 'CAC' },
    { id: 'wallet', label: 'Wallet' },
];

export default function AdminCallCenterConsole() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const [tab, setTab] = useState<'queue' | 'agents' | 'logs'>('queue');
    const [logFilter, setLogFilter] = useState<'all' | 'recorded' | 'callbacks' | 'rated'>('all');
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [agents, setAgents] = useState<any[]>([]);
    const [calls, setCalls] = useState<any[]>([]);
    const [busyCallId, setBusyCallId] = useState<string | null>(null);
    const [playingCallId, setPlayingCallId] = useState<string | null>(null);
    const playSoundRef = React.useRef<Audio.Sound | null>(null);

    const handleTogglePlayRecording = async (callId: string, url: string) => {
        if (playingCallId === callId) {
            if (playSoundRef.current) {
                await playSoundRef.current.stopAsync().catch(() => {});
                await playSoundRef.current.unloadAsync().catch(() => {});
                playSoundRef.current = null;
            }
            setPlayingCallId(null);
            return;
        }
        try {
            if (playSoundRef.current) {
                await playSoundRef.current.stopAsync().catch(() => {});
                await playSoundRef.current.unloadAsync().catch(() => {});
                playSoundRef.current = null;
            }
            await Audio.setAudioModeAsync({
                allowsRecordingIOS: false,
                playsInSilentModeIOS: true,
                playThroughEarpieceAndroid: false,
            });
            const { sound } = await Audio.Sound.createAsync({ uri: url }, { shouldPlay: true, volume: 1.0 });
            playSoundRef.current = sound;
            setPlayingCallId(callId);
            sound.setOnPlaybackStatusUpdate(st => {
                if (st.isLoaded && st.didJustFinish) {
                    setPlayingCallId(null);
                    sound.unloadAsync().catch(() => {});
                    playSoundRef.current = null;
                }
            });
        } catch {
            Alert.alert('Playback Error', 'Could not play this call recording.');
            setPlayingCallId(null);
        }
    };

    // Registered App Users Picker state
    const [appUsers, setAppUsers] = useState<any[]>([]);
    const [userSearch, setUserSearch] = useState('');
    const [loadingUsers, setLoadingUsers] = useState(false);

    // Add Agent form state
    const [showAddAgent, setShowAddAgent] = useState(false);
    const [emailOrPhone, setEmailOrPhone] = useState('');
    const [displayName, setDisplayName] = useState('');
    const [agentRole, setAgentRole] = useState<'agent' | 'admin'>('agent');
    const [priority, setPriority] = useState('1');
    const [selectedDepts, setSelectedDepts] = useState<string[]>(['data', 'airtime', 'nin', 'bvn', 'cac', 'wallet']);
    const [selectedLangs, setSelectedLangs] = useState<string[]>(['en', 'ha']);
    const [savingAgent, setSavingAgent] = useState(false);

    const loadAppUsers = useCallback(async (query = '') => {
        setLoadingUsers(true);
        try {
            let q = supabase
                .from('profiles')
                .select('id, full_name, email, phone, role')
                .in('role', ['admin', 'super_admin'])
                .order('created_at', { ascending: false })
                .limit(30);
            const clean = query.trim();
            if (clean) {
                q = q.or(`full_name.ilike.%${clean}%,email.ilike.%${clean}%,phone.ilike.%${clean}%`);
            }
            const { data } = await q;
            setAppUsers(data || []);
        } catch {
        } finally {
            setLoadingUsers(false);
        }
    }, []);

    const loadData = useCallback(async (silent = false) => {
        if (!silent) setRefreshing(true);
        try {
            const { data, error } = await supabase.functions.invoke('voice-call-center', {
                body: { action: 'get_console_data' },
            });
            if (!error && data?.success) {
                setAgents(data.agents || []);
                setCalls(data.calls || []);
            }
        } catch (err) {
            console.warn('[CallCenter] Load note:', err);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        loadData();
        loadAppUsers();
        const ch = supabase
            .channel('call-center-console-realtime')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'voice_calls' }, () => loadData(true))
            .on('postgres_changes', { event: '*', schema: 'public', table: 'call_center_agents' }, () => loadData(true))
            .subscribe();

        return () => {
            supabase.removeChannel(ch);
        };
    }, [loadData, loadAppUsers]);

    const handleAcceptCall = async (call: any) => {
        setBusyCallId(call.id);
        try {
            const { data, error } = await supabase.functions.invoke('voice-call-center', {
                body: { action: 'accept_call', callId: call.id },
            });
            if (error || !data?.success) {
                Alert.alert('Cannot Answer', data?.error || error?.message || 'Call is no longer active.');
                return;
            }
            if (data?.livekit?.configured && data.livekit.token && data.livekit.wsUrl) {
                // Audio runs inside the app via the global call screen (no external browser)
            } else {
                Alert.alert(
                    'Voice Server Not Configured',
                    'The call is connected, but LiveKit credentials (LIVEKIT_URL / API KEY / SECRET) are missing in the API Vault, so audio cannot flow.'
                );
            }
            loadData(true);
        } finally {
            setBusyCallId(null);
        }
    };

    const handleTransferNext = async (call: any) => {
        setBusyCallId(call.id);
        try {
            const { data } = await supabase.functions.invoke('voice-call-center', {
                body: { action: 'reroute_next_agent', callId: call.id },
            });
            if (data?.routed && data?.agent) {
                Alert.alert('Transferred', `Call routed to ${data.agent.name}.`);
            } else {
                Alert.alert('No Other Agent Available', 'Caller received the polite apology prompt and callback option.');
            }
            loadData(true);
        } finally {
            setBusyCallId(null);
        }
    };

    const handleEndCall = async (call: any) => {
        setBusyCallId(call.id);
        try {
            await supabase.functions.invoke('voice-call-center', {
                body: { action: 'end_call', callId: call.id, reason: 'agent_hangup' },
            });
            loadData(true);
        } finally {
            setBusyCallId(null);
        }
    };

    const handleSetAgentStatus = async (agentId: string, status: 'available' | 'busy' | 'offline') => {
        await supabase.functions.invoke('voice-call-center', {
            body: { action: 'set_agent_status', agentId, status },
        });
        loadData(true);
    };

    const handleSaveAgent = async () => {
        if (!emailOrPhone.trim()) {
            Alert.alert('Required', 'Enter the staff/admin email or phone number registered in the app.');
            return;
        }
        setSavingAgent(true);
        try {
            const { data, error } = await supabase.functions.invoke('voice-call-center', {
                body: {
                    action: 'upsert_agent',
                    emailOrPhone: emailOrPhone.trim(),
                    displayName: displayName.trim(),
                    role: agentRole,
                    departments: selectedDepts,
                    languages: selectedLangs,
                    priority: Number(priority) || 1,
                },
            });
            if (error || !data?.success) {
                Alert.alert('Error', data?.error || error?.message || 'Could not add agent.');
                return;
            }
            setEmailOrPhone('');
            setDisplayName('');
            setShowAddAgent(false);
            Alert.alert('Saved ✅', 'Call center agent has been configured for IVR routing.');
            loadData(true);
        } finally {
            setSavingAgent(false);
        }
    };

    const handleDeleteAgent = (agent: any) => {
        Alert.alert('Remove Agent', `Remove ${agent.display_name} from call center routing?`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Remove',
                style: 'destructive',
                onPress: async () => {
                    await supabase.functions.invoke('voice-call-center', {
                        body: { action: 'delete_agent', agentId: agent.id },
                    });
                    loadData(true);
                },
            },
        ]);
    };

    const toggleDept = (id: string) => {
        setSelectedDepts(prev => (prev.includes(id) ? prev.filter(d => d !== id) : [...prev, id]));
    };

    const toggleLang = (code: string) => {
        setSelectedLangs(prev => (prev.includes(code) ? prev.filter(l => l !== code) : [...prev, code]));
    };

    const activeQueue = calls.filter(c => c.status === 'ringing' || c.status === 'connected');
    const callbackCalls = calls.filter(c => c.status === 'callback_requested');

    return (
        <SafeAreaView style={s.safe}>
            <Stack.Screen options={{ headerShown: false }} />

            {/* Header */}
            <View style={s.header}>
                <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
                    <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
                </TouchableOpacity>
                <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={s.headerTitle}>IVR Voice Call Center</Text>
                    <Text style={s.headerSub}>🔒 256-Bit Encrypted • {agents.filter(a => a.status === 'available').length} Agents Online</Text>
                </View>
                <TouchableOpacity onPress={() => loadData()} style={s.backBtn}>
                    <Ionicons name="refresh" size={18} color="#F5A623" />
                </TouchableOpacity>
            </View>

            {/* Modern Live Status Banner */}
            <View style={{ backgroundColor: '#0D1B3E', paddingHorizontal: 14, paddingBottom: 12 }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.09)', borderRadius: 10, paddingVertical: 8, alignItems: 'center' }}>
                        <Text style={{ color: '#4ADE80', fontSize: 15, fontWeight: '900' }}>
                            {agents.filter(a => a.status === 'available').length}
                        </Text>
                        <Text style={{ color: '#CBD5E1', fontSize: 10, fontWeight: '700' }}>Online Agents</Text>
                    </View>
                    <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.09)', borderRadius: 10, paddingVertical: 8, alignItems: 'center' }}>
                        <Text style={{ color: '#F5A623', fontSize: 15, fontWeight: '900' }}>
                            {activeQueue.length}
                        </Text>
                        <Text style={{ color: '#CBD5E1', fontSize: 10, fontWeight: '700' }}>Live Calls</Text>
                    </View>
                    <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.09)', borderRadius: 10, paddingVertical: 8, alignItems: 'center' }}>
                        <Text style={{ color: '#F87171', fontSize: 15, fontWeight: '900' }}>
                            {callbackCalls.length}
                        </Text>
                        <Text style={{ color: '#CBD5E1', fontSize: 10, fontWeight: '700' }}>Pending CB</Text>
                    </View>
                </View>
            </View>

            {/* Tabs */}
            <View style={s.tabsRow}>
                <TouchableOpacity onPress={() => setTab('queue')} style={[s.tabBtn, tab === 'queue' && s.tabBtnActive]}>
                    <Text style={[s.tabText, tab === 'queue' && s.tabTextActive]}>
                        📞 Live Queue ({activeQueue.length})
                    </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setTab('agents')} style={[s.tabBtn, tab === 'agents' && s.tabBtnActive]}>
                    <Text style={[s.tabText, tab === 'agents' && s.tabTextActive]}>
                        🎧 Agents ({agents.length})
                    </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setTab('logs')} style={[s.tabBtn, tab === 'logs' && s.tabBtnActive]}>
                    <Text style={[s.tabText, tab === 'logs' && s.tabTextActive]}>
                        📋 Logs ({callbackCalls.length} CB)
                    </Text>
                </TouchableOpacity>
            </View>

            <ScrollView
                contentContainerStyle={[s.body, { paddingBottom: Math.max(insets.bottom + 36, 48) }]}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadData()} />}
            >
                {loading ? (
                    <ActivityIndicator size="large" color="#0D1B3E" style={{ marginTop: 40 }} />
                ) : null}

                {/* TAB 1: LIVE CALL QUEUE */}
                {!loading && tab === 'queue' && (
                    <View style={{ gap: 12 }}>
                        {activeQueue.length === 0 ? (
                            <View style={s.emptyCard}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, backgroundColor: '#DCFCE7', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
                                    <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#16A34A' }} />
                                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#15803D' }}>REALTIME LISTENING ACTIVE</Text>
                                </View>
                                <Ionicons name="headset-outline" size={38} color="#94A3B8" />
                                <Text style={s.emptyTitle}>No Active Calls Right Now</Text>
                                <Text style={s.emptySub}>
                                    Incoming IVR calls from customers will appear here in real time.
                                </Text>
                            </View>
                        ) : (
                            activeQueue.map(call => {
                                const isRinging = call.status === 'ringing';
                                return (
                                    <View key={call.id} style={[s.card, isRinging && s.ringingCard]}>
                                        <View style={s.rowBetween}>
                                            <View style={{ flex: 1 }}>
                                                <Text style={s.callerName}>{call.caller_name}</Text>
                                                <Text style={s.callerMeta}>
                                                    {call.caller_phone || 'App Caller'} • {String(call.department).toUpperCase()} • {call.language === 'ha' ? 'Hausa' : 'English'}
                                                </Text>
                                            </View>
                                            <View style={[s.statusPill, { backgroundColor: isRinging ? '#FEF3C7' : '#DCFCE7' }]}>
                                                <Text style={[s.statusPillText, { color: isRinging ? '#B45309' : '#15803D' }]}>
                                                    {isRinging ? 'RINGING' : 'CONNECTED'}
                                                </Text>
                                            </View>
                                        </View>

                                        <Text style={s.assignedText}>
                                            Assigned: {call.assigned_agent_name || 'Pending'}
                                        </Text>

                                        <View style={s.actionRow}>
                                            {isRinging ? (
                                                <>
                                                    <TouchableOpacity
                                                        onPress={() => handleAcceptCall(call)}
                                                        disabled={busyCallId === call.id}
                                                        style={[s.actionBtn, { backgroundColor: '#16A34A' }]}
                                                    >
                                                        <Ionicons name="call" size={15} color="#FFF" />
                                                        <Text style={s.actionBtnText}>Answer Call</Text>
                                                    </TouchableOpacity>
                                                    <TouchableOpacity
                                                        onPress={() => handleTransferNext(call)}
                                                        disabled={busyCallId === call.id}
                                                        style={[s.actionBtn, { backgroundColor: '#EA580C' }]}
                                                    >
                                                        <Ionicons name="swap-horizontal" size={15} color="#FFF" />
                                                        <Text style={s.actionBtnText}>Next Agent</Text>
                                                    </TouchableOpacity>
                                                </>
                                            ) : (
                                                <TouchableOpacity
                                                    onPress={() => handleEndCall(call)}
                                                    disabled={busyCallId === call.id}
                                                    style={[s.actionBtn, { backgroundColor: '#DC2626' }]}
                                                >
                                                    <Ionicons name="close-circle" size={15} color="#FFF" />
                                                    <Text style={s.actionBtnText}>End Call</Text>
                                                </TouchableOpacity>
                                            )}
                                        </View>
                                    </View>
                                );
                            })
                        )}
                    </View>
                )}

                {/* TAB 2: AGENTS & ROUTING SETUP */}
                {!loading && tab === 'agents' && (
                    <View style={{ gap: 12 }}>
                        <TouchableOpacity
                            onPress={() => setShowAddAgent(v => !v)}
                            style={s.addAgentBtn}
                        >
                            <Ionicons name={showAddAgent ? 'close' : 'person-add'} size={16} color="#0D1B3E" />
                            <Text style={s.addAgentBtnText}>
                                {showAddAgent ? 'Close Form' : 'Add Support Agent / Admin Fallback'}
                            </Text>
                        </TouchableOpacity>

                        {showAddAgent && (
                            <View style={s.card}>
                                <Text style={s.label}>Select Admin to Make Supporter (Admins Only)</Text>
                                <TextInput
                                    value={userSearch}
                                    onChangeText={txt => {
                                        setUserSearch(txt);
                                        loadAppUsers(txt);
                                    }}
                                    placeholder="Search admins by name, email, or phone..."
                                    autoCapitalize="none"
                                    style={s.input}
                                />

                                <View style={s.userPickerBox}>
                                    {loadingUsers ? (
                                        <ActivityIndicator size="small" color="#0D1B3E" style={{ paddingVertical: 12 }} />
                                    ) : appUsers.length === 0 ? (
                                        <Text style={s.userPickerEmpty}>No admin accounts found. Make the user an Admin first in Users.</Text>
                                    ) : (
                                        <ScrollView style={{ maxHeight: 170 }} nestedScrollEnabled>
                                            {appUsers.map(u => {
                                                const identifier = u.email || u.phone || '';
                                                const isPicked = identifier && emailOrPhone === identifier;
                                                return (
                                                    <TouchableOpacity
                                                        key={u.id}
                                                        onPress={() => {
                                                            setEmailOrPhone(identifier);
                                                            setDisplayName(u.full_name || identifier);
                                                        }}
                                                        style={[s.userPickRow, isPicked && s.userPickRowActive]}
                                                    >
                                                        <View style={{ flex: 1 }}>
                                                            <Text style={[s.userPickName, isPicked && { color: '#FFFFFF' }]}>
                                                                {u.full_name || 'App User'}
                                                            </Text>
                                                            <Text style={[s.userPickMeta, isPicked && { color: '#CBD5E1' }]}>
                                                                {u.email || u.phone || 'No contact'} • {String(u.role || 'user').toUpperCase()}
                                                            </Text>
                                                        </View>
                                                        <Ionicons
                                                            name={isPicked ? 'checkmark-circle' : 'add-circle-outline'}
                                                            size={20}
                                                            color={isPicked ? '#22C55E' : '#0D1B3E'}
                                                        />
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </ScrollView>
                                    )}
                                </View>

                                <Text style={s.label}>Selected Admin Email or Phone</Text>
                                <TextInput
                                    value={emailOrPhone}
                                    onChangeText={setEmailOrPhone}
                                    placeholder="Tap an admin above"
                                    autoCapitalize="none"
                                    style={s.input}
                                />

                                <View style={{ flexDirection: 'row', gap: 8 }}>
                                    <View style={{ flex: 2 }}>
                                        <Text style={s.label}>Display Name (Optional)</Text>
                                        <TextInput
                                            value={displayName}
                                            onChangeText={setDisplayName}
                                            placeholder="e.g. Musa Support"
                                            style={s.input}
                                        />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={s.label}>Priority (1=First)</Text>
                                        <TextInput
                                            value={priority}
                                            onChangeText={setPriority}
                                            keyboardType="numeric"
                                            style={s.input}
                                        />
                                    </View>
                                </View>

                                <Text style={s.label}>Role in Routing Queue</Text>
                                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                                    {(['agent', 'admin'] as const).map(r => (
                                        <TouchableOpacity
                                            key={r}
                                            onPress={() => setAgentRole(r)}
                                            style={[s.chip, agentRole === r && s.chipActive]}
                                        >
                                            <Text style={[s.chipText, agentRole === r && s.chipTextActive]}>
                                                {r === 'agent' ? 'Support Agent (Primary)' : 'Admin (Overflow Fallback)'}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>

                                <Text style={s.label}>Assigned Departments</Text>
                                <View style={s.wrapRow}>
                                    {ALL_DEPARTMENTS.map(d => {
                                        const active = selectedDepts.includes(d.id);
                                        return (
                                            <TouchableOpacity
                                                key={d.id}
                                                onPress={() => toggleDept(d.id)}
                                                style={[s.chip, active && s.chipActive]}
                                            >
                                                <Text style={[s.chipText, active && s.chipTextActive]}>{d.label}</Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>

                                <Text style={s.label}>Languages</Text>
                                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                                    {[
                                        { code: 'en', label: 'English' },
                                        { code: 'ha', label: 'Hausa' },
                                    ].map(l => {
                                        const active = selectedLangs.includes(l.code);
                                        return (
                                            <TouchableOpacity
                                                key={l.code}
                                                onPress={() => toggleLang(l.code)}
                                                style={[s.chip, active && s.chipActive]}
                                            >
                                                <Text style={[s.chipText, active && s.chipTextActive]}>{l.label}</Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>

                                <TouchableOpacity
                                    onPress={handleSaveAgent}
                                    disabled={savingAgent}
                                    style={s.saveBtn}
                                >
                                    {savingAgent ? (
                                        <ActivityIndicator color="#FFF" />
                                    ) : (
                                        <Text style={s.saveBtnText}>Save Agent to Call Center</Text>
                                    )}
                                </TouchableOpacity>
                            </View>
                        )}

                        {agents.map(ag => (
                            <View key={ag.id} style={s.card}>
                                <View style={s.rowBetween}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={s.callerName}>
                                            #{ag.priority} {ag.display_name} {ag.role === 'admin' ? '(Admin Fallback)' : ''}
                                        </Text>
                                        <Text style={s.callerMeta}>
                                            Depts: {(ag.departments || []).join(', ').toUpperCase()} • Lang: {(ag.languages || []).join(', ').toUpperCase()}
                                        </Text>
                                    </View>
                                    <TouchableOpacity onPress={() => handleDeleteAgent(ag)}>
                                        <Ionicons name="trash-outline" size={18} color="#DC2626" />
                                    </TouchableOpacity>
                                </View>

                                <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
                                    {(['available', 'busy', 'offline'] as const).map(st => {
                                        const isCur = ag.status === st;
                                        return (
                                            <TouchableOpacity
                                                key={st}
                                                onPress={() => handleSetAgentStatus(ag.id, st)}
                                                style={[
                                                    s.statusSwitchBtn,
                                                    isCur && {
                                                        backgroundColor:
                                                            st === 'available' ? '#16A34A' : st === 'busy' ? '#D97706' : '#64748B',
                                                        borderColor: 'transparent',
                                                    },
                                                ]}
                                            >
                                                <Text style={[s.statusSwitchText, isCur && { color: '#FFF' }]}>
                                                    {st.toUpperCase()}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>
                        ))}
                    </View>
                )}

                {/* TAB 3: CALL LOGS & CALLBACK REQUESTS */}
                {!loading && tab === 'logs' && (
                    <View style={{ gap: 10 }}>
                        {/* Summary Stats: Total Calls, Rated, Complaints/Callbacks */}
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                            <View style={[s.card, { flex: 1, alignItems: 'center', paddingVertical: 10 }]}>
                                <Text style={{ fontSize: 18, fontWeight: '900', color: '#0D1B3E' }}>{calls.length}</Text>
                                <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#64748B' }}>Total Calls</Text>
                            </View>
                            <View style={[s.card, { flex: 1, alignItems: 'center', paddingVertical: 10 }]}>
                                <Text style={{ fontSize: 18, fontWeight: '900', color: '#D97706' }}>
                                    {calls.filter(c => String(c.callback_note || '').includes('Rating:')).length}
                                </Text>
                                <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#64748B' }}>Rated</Text>
                            </View>
                            <View style={[s.card, { flex: 1, alignItems: 'center', paddingVertical: 10 }]}>
                                <Text style={{ fontSize: 18, fontWeight: '900', color: '#DC2626' }}>
                                    {calls.filter(c => String(c.callback_note || '').includes('[Recorded]')).length}
                                </Text>
                                <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#64748B' }}>Recorded</Text>
                            </View>
                            <View style={[s.card, { flex: 1, alignItems: 'center', paddingVertical: 10 }]}>
                                <Text style={{ fontSize: 18, fontWeight: '900', color: '#EA580C' }}>
                                    {callbackCalls.length}
                                </Text>
                                <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#64748B' }}>Complaints/CB</Text>
                            </View>
                        </View>

                        {/* Quick Filter Pills */}
                        <View style={{ flexDirection: 'row', gap: 6 }}>
                            {(
                                [
                                    { id: 'all', label: 'All' },
                                    { id: 'recorded', label: 'Recorded' },
                                    { id: 'callbacks', label: 'Complaints/CB' },
                                    { id: 'rated', label: 'Rated' },
                                ] as const
                            ).map(f => (
                                <TouchableOpacity
                                    key={f.id}
                                    onPress={() => setLogFilter(f.id)}
                                    style={[s.chip, logFilter === f.id && s.chipActive, { flex: 1, alignItems: 'center' }]}
                                >
                                    <Text style={[s.chipText, logFilter === f.id && s.chipTextActive, { fontSize: 10.5 }]}>
                                        {f.label}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        {calls.length === 0 ? (
                            <View style={s.emptyCard}>
                                <Text style={s.emptyTitle}>No Call History Yet</Text>
                            </View>
                        ) : (
                            calls
                                .filter(c => {
                                    if (logFilter === 'recorded') return String(c.callback_note || '').includes('[Recorded]');
                                    if (logFilter === 'callbacks') return c.status === 'callback_requested';
                                    if (logFilter === 'rated') return String(c.callback_note || '').includes('Rating:');
                                    return true;
                                })
                                .map(c => (
                                <View
                                    key={c.id}
                                    style={[
                                        s.card,
                                        c.status === 'callback_requested' && { borderColor: '#F59E0B', backgroundColor: '#FFFBEB' },
                                    ]}
                                >
                                    <View style={s.rowBetween}>
                                        <View style={{ flex: 1 }}>
                                            <Text style={s.callerName}>{c.caller_name}</Text>
                                            <Text style={s.callerMeta}>
                                                {String(c.department).toUpperCase()} • {c.language === 'ha' ? 'Hausa' : 'English'} • {c.duration_seconds || 0}s
                                            </Text>
                                        </View>
                                        <View style={{ alignItems: 'flex-end', gap: 4 }}>
                                            <Text style={s.logStatus}>{String(c.status).replace(/_/g, ' ').toUpperCase()}</Text>
                                            {String(c.callback_note || '').includes('[Recorded]') ? (
                                                <View style={{ backgroundColor: '#FEE2E2', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                                                    <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#DC2626' }}>● RECORDED</Text>
                                                </View>
                                            ) : null}
                                        </View>
                                    </View>
                                    {c.callback_note ? (
                                        <Text style={s.callbackNote}>
                                            {String(c.callback_note).replace(/\s*•?\s*REC_URL:\S+/g, '')}
                                        </Text>
                                    ) : null}
                                    {(() => {
                                        const note = String(c.callback_note || '');
                                        const m = note.match(/REC_URL:(\S+)/);
                                        if (!m) {
                                            if (!note.includes('[Recorded]')) return null;
                                            return (
                                                <Text style={{ fontSize: 11, color: '#DC2626', marginTop: 6, fontWeight: '600' }}>
                                                    Audio file not uploaded (check microphone & storage permissions)
                                                </Text>
                                            );
                                        }
                                        const isPlaying = playingCallId === c.id;
                                        return (
                                            <TouchableOpacity
                                                onPress={() => handleTogglePlayRecording(c.id, m[1])}
                                                style={{
                                                    flexDirection: 'row',
                                                    alignItems: 'center',
                                                    gap: 6,
                                                    marginTop: 8,
                                                    backgroundColor: isPlaying ? '#DC2626' : '#0D1B3E',
                                                    paddingHorizontal: 12,
                                                    paddingVertical: 7,
                                                    borderRadius: 10,
                                                    alignSelf: 'flex-start',
                                                }}
                                            >
                                                <Ionicons name={isPlaying ? 'stop-circle' : 'play-circle'} size={16} color="#FFFFFF" />
                                                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>
                                                    {isPlaying ? 'Stop Recording' : 'Play Recording'}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })()}
                                    {c.status === 'callback_requested' ? (
                                        <TouchableOpacity
                                            onPress={async () => {
                                                const prev = String(c.callback_note || '');
                                                const nextNote = prev.includes('[Resolved]')
                                                    ? prev
                                                    : prev
                                                    ? `${prev} • [Resolved]`
                                                    : '[Resolved]';
                                                await supabase
                                                    .from('voice_calls')
                                                    .update({ status: 'ended', callback_note: nextNote })
                                                    .eq('id', c.id);
                                                loadData(true);
                                            }}
                                            style={{
                                                flexDirection: 'row',
                                                alignItems: 'center',
                                                gap: 5,
                                                marginTop: 8,
                                                backgroundColor: '#16A34A',
                                                paddingHorizontal: 10,
                                                paddingVertical: 6,
                                                borderRadius: 8,
                                                alignSelf: 'flex-start',
                                            }}
                                        >
                                            <Ionicons name="checkmark-done" size={14} color="#FFFFFF" />
                                            <Text style={{ color: '#FFFFFF', fontSize: 11.5, fontWeight: '700' }}>
                                                Mark Resolved
                                            </Text>
                                        </TouchableOpacity>
                                    ) : null}
                                    {c.caller_phone ? (
                                        <TouchableOpacity
                                            onPress={() => Linking.openURL(`tel:${c.caller_phone}`)}
                                            style={s.callBackLink}
                                        >
                                            <Ionicons name="call-outline" size={13} color="#2563EB" />
                                            <Text style={s.callBackLinkText}>Call Back {c.caller_phone}</Text>
                                        </TouchableOpacity>
                                    ) : null}
                                </View>
                            ))
                        )}
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
}

const s = StyleSheet.create({
    safe: { flex: 1, backgroundColor: '#F8FAFC' },
    header: {
        backgroundColor: '#0D1B3E',
        paddingHorizontal: 16,
        paddingVertical: 14,
        flexDirection: 'row',
        alignItems: 'center',
    },
    backBtn: {
        width: 36,
        height: 36,
        borderRadius: 10,
        backgroundColor: 'rgba(255,255,255,0.1)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    headerTitle: { fontSize: 16, fontWeight: '800', color: '#FFFFFF' },
    headerSub: { fontSize: 11, color: '#94A3B8', marginTop: 1 },
    tabsRow: {
        flexDirection: 'row',
        padding: 10,
        gap: 6,
        backgroundColor: '#FFFFFF',
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
    },
    tabBtn: {
        flex: 1,
        paddingVertical: 8,
        borderRadius: 10,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
    },
    tabBtnActive: { backgroundColor: '#0D1B3E' },
    tabText: { fontSize: 11.5, fontWeight: '700', color: '#475569' },
    tabTextActive: { color: '#FFFFFF' },
    body: { padding: 14, paddingBottom: 40 },
    emptyCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 14,
        padding: 28,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    emptyTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A', marginTop: 8 },
    emptySub: { fontSize: 12, color: '#64748B', textAlign: 'center', marginTop: 4 },
    card: {
        backgroundColor: '#FFFFFF',
        borderRadius: 14,
        padding: 14,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },
    ringingCard: { borderColor: '#F59E0B', borderWidth: 1.5, backgroundColor: '#FFFBEB' },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    callerName: { fontSize: 14.5, fontWeight: '800', color: '#0F172A' },
    callerMeta: { fontSize: 11.5, color: '#64748B', marginTop: 2 },
    assignedText: { fontSize: 11.5, color: '#334155', fontWeight: '600', marginTop: 6 },
    statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
    statusPillText: { fontSize: 10, fontWeight: '800' },
    actionRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
    actionBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingVertical: 10,
        borderRadius: 10,
    },
    actionBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
    addAgentBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: '#F5A623',
        paddingVertical: 12,
        borderRadius: 12,
    },
    addAgentBtnText: { fontSize: 13, fontWeight: '800', color: '#0D1B3E' },
    label: { fontSize: 11.5, fontWeight: '700', color: '#334155', marginBottom: 4, marginTop: 6 },
    input: {
        height: 40,
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 9,
        paddingHorizontal: 10,
        fontSize: 13,
        color: '#0F172A',
        marginBottom: 6,
    },
    wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
    chip: {
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 8,
        backgroundColor: '#F1F5F9',
        borderWidth: 1,
        borderColor: '#CBD5E1',
    },
    chipActive: { backgroundColor: '#0D1B3E', borderColor: '#0D1B3E' },
    chipText: { fontSize: 11.5, fontWeight: '700', color: '#475569' },
    chipTextActive: { color: '#FFFFFF' },
    saveBtn: {
        backgroundColor: '#0D1B3E',
        paddingVertical: 12,
        borderRadius: 10,
        alignItems: 'center',
    },
    saveBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
    statusSwitchBtn: {
        flex: 1,
        paddingVertical: 6,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: '#CBD5E1',
        alignItems: 'center',
    },
    statusSwitchText: { fontSize: 10.5, fontWeight: '800', color: '#475569' },
    logStatus: { fontSize: 10, fontWeight: '800', color: '#475569' },
    callbackNote: { fontSize: 11.5, color: '#92400E', marginTop: 6, fontWeight: '600' },
    callBackLink: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8 },
    callBackLinkText: { fontSize: 12, fontWeight: '700', color: '#2563EB' },
    userPickerBox: {
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 10,
        backgroundColor: '#F8FAFC',
        overflow: 'hidden',
        marginBottom: 8,
    },
    userPickerEmpty: {
        fontSize: 12,
        color: '#64748B',
        textAlign: 'center',
        paddingVertical: 14,
    },
    userPickRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 9,
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
    },
    userPickRowActive: {
        backgroundColor: '#0D1B3E',
    },
    userPickName: {
        fontSize: 13,
        fontWeight: '700',
        color: '#0F172A',
    },
    userPickMeta: {
        fontSize: 11,
        color: '#64748B',
        marginTop: 1,
    },
});
