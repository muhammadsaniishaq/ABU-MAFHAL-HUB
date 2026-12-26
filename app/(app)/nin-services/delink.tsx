import { View, Text, TouchableOpacity, ScrollView, TextInput, ActivityIndicator, Alert, StyleSheet, Animated } from 'react-native';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState, useEffect } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ExpoClipboard from 'expo-clipboard';
import { api } from '../../../services/api';
import { supabase } from '../../../services/supabase';
import { StatusResult } from '../../../components/StatusResult';
import { verificationHistory } from '../../../services/verificationHistory';
import BrandAlertModal, { AlertType } from '../../../components/BrandAlertModal';
import NinFlagshipHeader from '../../../components/nin/NinFlagshipHeader';
import { useNinSpotlightGuide, NinSpotlightGuideOverlay, NinTourStep, cleanNigerianDigits } from '../../../components/nin/NinSpotlightGuide';

const DELINK_TOUR_STEPS: NinTourStep[] = [
    {
        key: 'wallet',
        icon: 'wallet',
        accent: ['#F5A623', '#D97706'],
        accentColor: '#F5A623',
        tag: 'STEP 1 • WALLET BALANCE',
        title: 'Live Wallet Balance',
        desc: 'Check your live balance right at the top before submitting a phone delink request. Tap anytime to top up.',
    },
    {
        key: 'input',
        icon: 'cut',
        accent: ['#EF4444', '#B91C1C'],
        accentColor: '#EF4444',
        tag: 'STEP 2 • SMART 11-DIGIT NIN',
        title: 'Enter or Paste 11-Digit NIN',
        desc: 'Paste any NIN with spaces or dashes — our smart cleaner strips non-digits automatically to keep the exact 11 digits.',
    },
    {
        key: 'submit',
        icon: 'shield-checkmark',
        accent: ['#10B981', '#059669'],
        accentColor: '#10B981',
        tag: 'STEP 3 • SECURE DELINK',
        title: 'Submit Delink Request',
        desc: 'Confirm the 11-digit NIN and tap Submit Delink Request to detach the old phone line securely.',
        finishLabel: 'Ready to Delink',
    },
];

export default function DelinkScreen() {
    const insets = useSafeAreaInsets();
    const guide = useNinSpotlightGuide('@nin_delink_spotlight_v1', DELINK_TOUR_STEPS);
    const [delinkNIN, setDelinkNIN] = useState('');
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<any>(null);
    const [userBalance, setUserBalance] = useState<number | null>(null);
    const [servicePrice, setServicePrice] = useState<number>(1500);

    const [alertConfig, setAlertConfig] = useState<{
        visible: boolean;
        title: string;
        message: string;
        type: AlertType;
    }>({
        visible: false,
        title: '',
        message: '',
        type: 'info',
    });

    const showAlert = (title: string, message: string, type: AlertType = 'info') => {
        setAlertConfig({ visible: true, title, message, type });
    };

    const fetchWalletBalance = async () => {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                const { data } = await supabase.from('profiles').select('balance').eq('id', user.id).single();
                if (data) setUserBalance(Number(data.balance));
            }
        } catch (e) {
            console.warn('Failed to load wallet balance', e);
        }
    };

    const fetchServicePrice = async () => {
        try {
            const { data } = await supabase
                .from('service_pricing')
                .select('cost_price, markup_price')
                .eq('id', 'nin_mod_phone')
                .maybeSingle();

            if (data) {
                const total = Number(data.cost_price || 0) + Number(data.markup_price || 0);
                if (total > 0) setServicePrice(total);
            }
        } catch (e) {
            console.warn('Failed to load delink price', e);
        }
    };

    useEffect(() => {
        fetchWalletBalance();
        fetchServicePrice();
    }, []);

    const handleVerify = async () => {
        const cleanNin = delinkNIN.trim().replace(/\D/g, '');
        if (cleanNin.length !== 11) {
            return showAlert('Invalid NIN', 'Please enter a valid 11-digit NIN.', 'warning');
        }

        if (userBalance !== null && userBalance < servicePrice) {
            return showAlert(
                'Insufficient Balance',
                `Your wallet balance is ₦${userBalance.toLocaleString()}. Required fee is ₦${servicePrice.toLocaleString()}. Please fund your wallet.`,
                'error'
            );
        }

        setLoading(true);
        setResult(null);

        try {
            const res = await api.identity.delinkAndRetrieve(cleanNin);
            if (res && res.isValid) {
                setResult(res);
                showAlert('Delink Request Submitted', 'Delink request submitted successfully.', 'success');

                await verificationHistory.save({
                    service_category: 'nin',
                    service_type: 'nin_delink',
                    search_number: cleanNin,
                    holder_name: 'NIN Delink Request',
                    layout: 'Delink Phone',
                    details: {
                        nin: cleanNin,
                        status: 'COMPLETED',
                        fee: servicePrice,
                    },
                });

                fetchWalletBalance();
            } else {
                showAlert('Request Failed', res?.message || 'Could not process delink request.', 'error');
            }
        } catch (e: any) {
            const errM = e.message || '';
            if (errM.toLowerCase().includes('not found') || errM.toLowerCase().includes('no record') || errM.toLowerCase().includes('does not exist')) {
                showAlert('No Record Found', 'The record or identity you entered does not exist.', 'error');
            } else {
                showAlert('Request Failed', errM || 'An error occurred during delink.', 'error');
            }
        } finally {
            setLoading(false);
        }
    };

    if (result) {
        return (
            <View style={styles.container}>
                <Stack.Screen options={{ headerShown: false }} />
                <StatusBar style="light" />
                <NinFlagshipHeader
                    title="Delink Status"
                    badge="SUBMITTED"
                    icon="cut"
                    balance={userBalance}
                    onBack={() => setResult(null)}
                />
                <ScrollView
                    style={{ flex: 1 }}
                    contentContainerStyle={[
                        styles.content,
                        { paddingBottom: guide.hasBottomTabBar ? Math.max(insets.bottom, 24) + 120 : 60 },
                    ]}
                >
                    <View style={{ backgroundColor: '#FFFFFF', borderRadius: 22, padding: 16, borderWidth: 1, borderBottomWidth: 4, borderColor: '#CBD5E1' }}>
                        <StatusResult result={result} title="Delink Request Status" />
                    </View>
                    <TouchableOpacity
                        onPress={() => setResult(null)}
                        activeOpacity={0.86}
                        style={{ marginTop: 16, borderRadius: 16, overflow: 'hidden', borderBottomWidth: 4, borderBottomColor: '#F5A623' }}
                    >
                        <LinearGradient colors={['#060F29', '#0D1B3E', '#1D3E8A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 52, alignItems: 'center', justifyContent: 'center' }}>
                            <Text style={{ color: '#F5A623', fontWeight: '900', fontSize: 13.5, letterSpacing: 0.5 }}>DELINK ANOTHER RECORD</Text>
                        </LinearGradient>
                    </TouchableOpacity>
                </ScrollView>
            </View>
        );
    }

    const ninReady = delinkNIN.length === 11;

    return (
        <View style={styles.container}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            <NinFlagshipHeader
                title="Delink Phone"
                badge="NIMC"
                icon="cut"
                balance={userBalance}
                onGuidePress={guide.openGuide}
                walletRef={guide.registerTarget('wallet')}
                walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
                onHeaderLayout={(y) => { guide.headerBottomRef.current = y; }}
                steps={[
                    { n: '1', label: 'Enter NIN', done: ninReady, active: !ninReady },
                    { n: '2', label: 'Confirm', done: ninReady, active: ninReady },
                    { n: '3', label: 'Delink', done: false, active: ninReady },
                ]}
                progressRatio={ninReady ? 1 : 0.35}
                progressComplete={ninReady}
            />

            <ScrollView
                ref={guide.scrollViewRef}
                onScroll={guide.handleScroll}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[
                    styles.formContainer,
                    { paddingBottom: guide.hasBottomTabBar ? Math.max(insets.bottom, 24) + 120 : 60 },
                ]}
            >
                {/* 3D Navy & Gold Info Hero Card */}
                <LinearGradient
                    colors={['#060F29', '#0D1B3E', '#19357A']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.infoBox}
                >
                    <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: 'rgba(245, 166, 35, 0.18)', borderWidth: 1, borderColor: 'rgba(245, 166, 35, 0.45)', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
                        <Ionicons name="cut" size={23} color="#F5A623" />
                    </View>
                    <Text style={styles.infoTitle}>Delink Phone from NIN</Text>
                    <Text style={styles.infoDesc}>Submit a secure request to detach an old or compromised mobile number from a NIN record.</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }}>
                        <View style={{ backgroundColor: 'rgba(245, 166, 35, 0.2)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(245, 166, 35, 0.4)' }}>
                            <Text style={{ color: '#FDE68A', fontWeight: '900', fontSize: 11.5 }}>Service Fee: ₦{servicePrice.toLocaleString()}</Text>
                        </View>
                        <TouchableOpacity
                            onPress={() => router.push('/(app)/nin-services/history?tab=nin' as any)}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.1)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 }}
                        >
                            <Ionicons name="time-outline" size={12} color="#E2E8F0" />
                            <Text style={{ color: '#E2E8F0', fontSize: 11, fontWeight: '800' }}>History</Text>
                        </TouchableOpacity>
                    </View>
                </LinearGradient>

                {/* 3D Beveled Input Card */}
                <Animated.View
                    ref={guide.registerTarget('input')}
                    onLayout={guide.registerLayoutY('input')}
                    collapsable={false}
                    style={[
                        {
                            backgroundColor: '#FFFFFF',
                            borderRadius: 22,
                            padding: 18,
                            borderWidth: 1,
                            borderBottomWidth: 4,
                            borderColor: '#CBD5E1',
                            shadowColor: '#0F172A',
                            shadowOffset: { width: 0, height: 6 },
                            shadowOpacity: 0.08,
                            shadowRadius: 12,
                            elevation: 4,
                        },
                        guide.getSpotlightAnimStyle('input'),
                    ]}
                >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <Text style={{ color: '#071630', fontSize: 11, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                            11-DIGIT NIN NUMBER ({delinkNIN.length}/11)
                        </Text>
                        <TouchableOpacity
                            onPress={async () => {
                                try {
                                    const txt = await ExpoClipboard.getStringAsync();
                                    const cleaned = cleanNigerianDigits(txt, 'nin');
                                    if (cleaned) setDelinkNIN(cleaned);
                                } catch (_) {}
                            }}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 }}
                        >
                            <Ionicons name="clipboard-outline" size={12} color="#1D4ED8" />
                            <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>Smart Paste</Text>
                        </TouchableOpacity>
                    </View>

                    <TextInput
                        placeholder="Enter or paste 11-digit NIN"
                        placeholderTextColor="#94a3b8"
                        style={styles.input}
                        keyboardType="number-pad"
                        value={delinkNIN}
                        onChangeText={(t) => setDelinkNIN(cleanNigerianDigits(t, 'nin'))}
                        editable={!loading}
                    />

                    <Animated.View
                        ref={guide.registerTarget('submit')}
                        onLayout={guide.registerLayoutY('submit')}
                        collapsable={false}
                        style={guide.getSpotlightAnimStyle('submit')}
                    >
                        <TouchableOpacity
                            onPress={handleVerify}
                            disabled={loading || !ninReady}
                            activeOpacity={0.86}
                            style={{
                                borderRadius: 16,
                                overflow: 'hidden',
                                borderBottomWidth: 4,
                                borderBottomColor: (loading || !ninReady) ? '#94A3B8' : '#F5A623',
                                opacity: (loading || !ninReady) ? 0.65 : 1,
                            }}
                        >
                            <LinearGradient
                                colors={(loading || !ninReady) ? ['#94A3B8', '#64748B'] : ['#060F29', '#0D1B3E', '#1D3E8A']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 0 }}
                                style={{ height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                            >
                                {loading ? (
                                    <ActivityIndicator color="#F5A623" />
                                ) : (
                                    <>
                                        <Ionicons name="cut" size={17} color="#F5A623" />
                                        <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 14, letterSpacing: 0.5 }}>
                                            SUBMIT DELINK • ₦{servicePrice.toLocaleString()}
                                        </Text>
                                    </>
                                )}
                            </LinearGradient>
                        </TouchableOpacity>
                    </Animated.View>
                </Animated.View>
            </ScrollView>

            <NinSpotlightGuideOverlay {...guide.overlayProps} />

            <BrandAlertModal
                visible={alertConfig.visible}
                title={alertConfig.title}
                message={alertConfig.message}
                type={alertConfig.type}
                onClose={() => setAlertConfig(prev => ({ ...prev, visible: false }))}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#F1F5F9',
    },
    content: {
        padding: 16,
    },
    formContainer: {
        padding: 16,
    },
    infoBox: {
        padding: 20,
        borderRadius: 22,
        marginBottom: 16,
        alignItems: 'center',
        borderWidth: 1,
        borderBottomWidth: 4,
        borderColor: 'rgba(245, 166, 35, 0.35)',
        shadowColor: '#040A1C',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.18,
        shadowRadius: 14,
        elevation: 6,
    },
    infoTitle: {
        color: '#FFFFFF',
        fontWeight: '900',
        fontSize: 16.5,
    },
    infoDesc: {
        color: '#CBD5E1',
        fontSize: 12,
        textAlign: 'center',
        marginTop: 5,
        lineHeight: 17.5,
    },
    input: {
        backgroundColor: '#F8FAFC',
        borderWidth: 1.5,
        borderColor: '#CBD5E1',
        borderRadius: 14,
        paddingHorizontal: 16,
        height: 54,
        marginBottom: 18,
        color: '#071630',
        fontWeight: '800',
        fontSize: 16,
        letterSpacing: 1.2,
    },
    button: {
        backgroundColor: '#F5A623',
        height: 52,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
    },
    buttonText: {
        color: '#071630',
        fontWeight: '900',
        fontSize: 14,
        letterSpacing: 0.5,
    },
});
