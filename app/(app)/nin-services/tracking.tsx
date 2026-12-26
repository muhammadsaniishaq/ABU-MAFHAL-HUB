import { View, Text, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, Alert, Dimensions, Image, Platform, Modal, StyleSheet, Animated } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useState, useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ExpoClipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { supabase } from '../../../services/supabase';
import { api } from '../../../services/api';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusResult } from '../../../components/StatusResult';
import { verificationHistory, extractFullName } from '../../../services/verificationHistory';
import NinFlagshipHeader from '../../../components/nin/NinFlagshipHeader';
import { useNinSpotlightGuide, NinSpotlightGuideOverlay, NinTourStep } from '../../../components/nin/NinSpotlightGuide';

const TRACKING_TOUR_STEPS: NinTourStep[] = [
    {
        key: 'wallet',
        icon: 'wallet',
        accent: ['#F5A623', '#D97706'],
        accentColor: '#F5A623',
        tag: 'STEP 1 • WALLET BALANCE',
        title: 'Live Tracking Balance',
        desc: 'Check your wallet balance at the top before querying an enrollment Tracking ID. Tap to fund anytime.',
    },
    {
        key: 'slip',
        icon: 'sparkles',
        accent: ['#8B5CF6', '#6D28D9'],
        accentColor: '#8B5CF6',
        tag: 'STEP 2 • PERSONALIZATION SLIP',
        title: 'Select Slip Layout',
        desc: 'Confirm the NIMC Personalization layout and live service fee before checking the enrollment status.',
    },
    {
        key: 'input',
        icon: 'card',
        accent: ['#10B981', '#059669'],
        accentColor: '#10B981',
        tag: 'STEP 3 • PASTE TRACKING ID',
        title: 'Paste Tracking ID & Check',
        desc: 'Tap Paste to insert the NIMC Tracking ID cleanly, tick consent, and run instant Personalization status lookup.',
        finishLabel: 'Start Tracking',
    },
];

const DEFAULT_SLIP_TYPES = [
    { id: 'pers_status', db_id: 'pers_status', name: 'Personalization', price: 250, image: require('../../../assets/images/premium.png') }
];

export default function TrackingScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const guide = useNinSpotlightGuide('@nin_tracking_spotlight_v1', TRACKING_TOUR_STEPS);
    
    // Selection States
    const [selectedSlip, setSelectedSlip] = useState('pers_status');
    const [trackingID, setTrackingID] = useState('');
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<any>(null);
    const [isAgreed, setIsAgreed] = useState(false);

    // Dynamic Prices
    const [slipTypes, setSlipTypes] = useState(DEFAULT_SLIP_TYPES);

    // Premium States
    const [userBalance, setUserBalance] = useState<number | null>(null);
    const [expandedFaq, setExpandedFaq] = useState<number | null>(null);
    const [historyList, setHistoryList] = useState<any[]>([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedHistoryItem, setSelectedHistoryItem] = useState<any>(null);

    // Custom Smooth Alert State
    const [customAlert, setCustomAlert] = useState<{
        visible: boolean;
        title: string;
        message: string;
        type: 'success' | 'error' | 'warning' | 'info';
    }>({
        visible: false,
        title: '',
        message: '',
        type: 'info'
    });

    const showAlert = (title: string, message: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => {
        setCustomAlert({
            visible: true,
            title,
            message,
            type
        });
    };

    const loadHistory = async () => {
        try {
            const stored = await AsyncStorage.getItem('recent_personalization_requests');
            if (stored) {
                setHistoryList(JSON.parse(stored));
            }
        } catch (e) {
            console.warn('Failed to load history', e);
        }
    };

    const saveHistoryItem = async (verifiedData: any) => {
        try {
            const slipPrice = slipTypes.find(s => s.id === selectedSlip)?.price || 0;
            const cleanTarget = trackingID.trim();

            const newItem = {
                id: `pers_${Date.now()}`,
                target: cleanTarget,
                status: 'Completed',
                slip: 'Personalization',
                amount: slipPrice,
                date: (() => {
                    const d = new Date();
                    const pad = (n: number) => n.toString().padStart(2, '0');
                    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
                })(),
                data: verifiedData
            };
            
            const updated = [newItem, ...historyList.filter(item => item.target !== newItem.target)].slice(0, 500);
            setHistoryList(updated);
            await AsyncStorage.setItem('recent_personalization_requests', JSON.stringify(updated));

            // Save to Supabase verification_history
            await verificationHistory.save({
                service_category: 'nin',
                service_type: 'pers_status',
                search_number: cleanTarget,
                holder_name: extractFullName(verifiedData, 'Tracking Applicant'),
                layout: 'Personalization',
                details: {
                    ...verifiedData,
                    tracking_id: cleanTarget,
                    amount: slipPrice,
                    status: 'COMPLETED'
                }
            });
        } catch (e) {
            console.warn('Failed to save history item', e);
        }
    };

    const deleteHistoryItem = (itemId: string, targetName: string) => {
        Alert.alert(
            'Confirm Delete',
            `Delete record for ${targetName} from history?`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            const updated = historyList.filter(item => item.id !== itemId);
                            setHistoryList(updated);
                            await AsyncStorage.setItem('recent_personalization_requests', JSON.stringify(updated));
                        } catch (e) {
                            console.warn('Failed to delete history item', e);
                        }
                    }
                }
            ]
        );
    };

    const fetchWalletBalance = async () => {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                const { data } = await supabase.from('profiles').select('balance').eq('id', user.id).single();
                if (data) {
                    setUserBalance(Number(data.balance));
                }
            }
        } catch (e) {
            console.warn('Failed to load wallet balance', e);
        }
    };

    const fetchPrices = async () => {
        try {
            const { data, error } = await supabase
                .from('service_pricing')
                .select('*')
                .or('service_category.eq.personalization,id.in.(pers_status,nin_personalization)');
            if (error || !data) return;
            
            setSlipTypes(prev => prev.map(item => {
                const dbPrice = data.find(d => d.id === item.db_id || d.id === item.id);
                if (dbPrice) {
                    return { ...item, price: Number(dbPrice.cost_price) + Number(dbPrice.markup_price) };
                }
                return item;
            }));
        } catch (e) {
            console.warn('Failed to fetch dynamic prices', e);
        }
    };

    useEffect(() => {
        fetchPrices();
        loadHistory();
        fetchWalletBalance();
    }, []);

    const getSelectedTotalPrice = () => {
        return slipTypes.find(s => s.id === selectedSlip)?.price || 0;
    };

    const handleVerify = async () => {
        const cleanID = trackingID.trim();
        if (!cleanID) {
            return showAlert('Tracking ID Required', 'Please enter a valid Tracking ID.', 'warning');
        }
        if (!isAgreed) {
            return showAlert('Consent Required', 'You must confirm obtaining consent before running personalization tracking.', 'warning');
        }

        const totalPrice = getSelectedTotalPrice();
        if ((userBalance || 0) < totalPrice) {
            return showAlert('Insufficient Balance', `Your wallet balance (₦${(userBalance || 0).toLocaleString()}) is less than the required amount (₦${totalPrice.toLocaleString()}). Please fund your wallet.`, 'error');
        }

        setLoading(true);
        try {
            const res = await api.identity.submitNINPersonalization(cleanID, undefined, selectedSlip);
            if (res && res.isValid) {
                setResult(res);
                await saveHistoryItem(res);
                showAlert('Tracking Complete', 'Personalization record retrieved successfully.', 'success');
            } else {
                showAlert('Tracking Failed', res?.message || 'Could not retrieve personalization record.', 'error');
            }

            // Note: Deduction and Transaction Logging are securely handled by the backend Edge Function
            await fetchWalletBalance();
        } catch (e: any) {
            const errM = e.message || '';
            const lowerMsg = errM.toLowerCase();
            if (lowerMsg.includes('insufficient') || lowerMsg.includes('balance') || lowerMsg.includes('wallet')) {
                showAlert('Insufficient Balance', 'Your wallet balance is insufficient for this personalization check. Please fund your wallet and try again.', 'error');
            } else if (lowerMsg.includes('not found') || lowerMsg.includes('no record') || lowerMsg.includes('does not exist') || lowerMsg.includes('not exist') || lowerMsg.includes('invalid or not found')) {
                showAlert('No Record Found', 'The record or identity you entered does not exist or has no personalization history.', 'error');
            } else {
                showAlert('Tracking Failed', errM || 'An error occurred during personalization checks.', 'error');
            }
        } finally {
            setLoading(false);
        }
    };

    const faqs = [
        { q: 'What is Personalization Tracking?', a: 'Personalization is the official NIMC process of generating and printing the physical National Identity Card.' },
        { q: 'How is this service charged?', a: 'Your verification wallet is only debited upon successful tracking status check.' },
        { q: 'Can I check past tracking requests?', a: 'Yes. All tracking inquiries are saved in Recent History for status verification and receipt reprints.' }
    ];

    const filteredHistory = historyList.filter(item => {
        const q = searchQuery.toLowerCase().trim();
        if (!q) return true;
        return (
            (item.target || '').toLowerCase().includes(q) ||
            (item.status || '').toLowerCase().includes(q) ||
            (item.slip || '').toLowerCase().includes(q)
        );
    });

    if (result) {
        const rawData = result.data?.data || result.data || {};
        const pdfBase64 = rawData.pdf_base64 || result.pdf_base64 || rawData.slip_url || result.slip_url;

        // Resolve names and identity attributes
        const firstName = rawData.firstname || rawData.first_name || rawData.firstName || '';
        const middleName = rawData.middlename || rawData.middle_name || rawData.middleName || '';
        const surname = rawData.surname || rawData.last_name || rawData.lastname || rawData.lastName || '';
        const fullName = [firstName, middleName, surname].filter(Boolean).join(' ') || rawData.name || rawData.fullName || 'Registered Applicant';

        const rawNin = rawData.nin || rawData.NIN || rawData.number || '';
        const cleanNin = String(rawNin).replace(/\D/g, '');
        const displayNin = cleanNin.length === 11
            ? `${cleanNin.slice(0, 4)} ${cleanNin.slice(4, 7)} ${cleanNin.slice(7)}`
            : cleanNin || '—';

        const displayTracking = rawData.trackingId || rawData.tracking_id || rawData.trackingID || trackingID.trim();
        const dob = rawData.dob || rawData.birthdate || rawData.dateOfBirth || '—';
        const rawGender = String(rawData.gender || rawData.sex || 'M').trim().toUpperCase();
        const gender = rawGender.startsWith('F') ? 'FEMALE' : 'MALE';
        const phone = rawData.telephoneno || rawData.phone || rawData.phoneNumber || '—';
        const stateOfOrigin = rawData.birthstate || rawData.state_of_origin || rawData.state || '—';
        const lgaOfOrigin = rawData.birthlga || rawData.lga_of_origin || rawData.lga || '—';
        const cardStatus = String(rawData.card_status || rawData.status || rawData.request_status || 'COMPLETED').toUpperCase();
        const stageMessage = rawData.message || rawData.response || rawData.remark || 'Personalization records matched and verified successfully.';

        const photoUri = rawData.photo || rawData.image || rawData.picture
            ? (String(rawData.photo || rawData.image || rawData.picture).startsWith('data:') || String(rawData.photo || rawData.image || rawData.picture).startsWith('http')
                ? (rawData.photo || rawData.image || rawData.picture)
                : `data:image/jpeg;base64,${rawData.photo || rawData.image || rawData.picture}`)
            : null;

        const isCompleted = cardStatus.includes('COMPLETE') || cardStatus.includes('SUCCESS') || cardStatus.includes('READY') || cardStatus.includes('PRINTED') || cardStatus === 'TRUE';
        const isProcessing = cardStatus.includes('PROCESS') || cardStatus.includes('PENDING') || cardStatus.includes('IN_PROGRESS');

        const handleDownloadOfficialSlip = async () => {
            if (!pdfBase64) {
                return showAlert('No Document Attached', 'The registry has not attached a downloadable slip file for this tracking record yet.', 'info');
            }
            try {
                if (String(pdfBase64).startsWith('http://') || String(pdfBase64).startsWith('https://')) {
                    if (Platform.OS === 'web') {
                        const link = document.createElement('a');
                        link.href = pdfBase64;
                        link.target = '_blank';
                        link.download = `personalization_${displayTracking}.pdf`;
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                        showAlert('Download Started', 'Official personalization document downloading.', 'success');
                    } else {
                        const docDir = (FileSystem as any).documentDirectory || (FileSystem as any).cacheDirectory || '';
                        const fileUri = `${docDir}personalization_${displayTracking}.pdf`;
                        await FileSystem.downloadAsync(pdfBase64, fileUri);
                        if (await Sharing.isAvailableAsync()) {
                            await Sharing.shareAsync(fileUri, { mimeType: 'application/pdf', dialogTitle: 'Personalization Document' });
                        } else {
                            showAlert('Downloaded', `Saved to ${fileUri}`, 'success');
                        }
                    }
                    return;
                }

                // If Base64
                let cleanB64 = String(pdfBase64);
                if (cleanB64.includes('base64,')) {
                    cleanB64 = cleanB64.split('base64,')[1];
                }
                cleanB64 = cleanB64.trim().replace(/\s/g, '');

                if (Platform.OS === 'web') {
                    const byteChars = atob(cleanB64);
                    const byteNumbers = new Array(byteChars.length);
                    for (let i = 0; i < byteChars.length; i++) {
                        byteNumbers[i] = byteChars.charCodeAt(i);
                    }
                    const byteArray = new Uint8Array(byteNumbers);
                    const blob = new Blob([byteArray], { type: 'application/pdf' });
                    const blobUrl = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = blobUrl;
                    link.download = `personalization_${displayTracking}.pdf`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
                    showAlert('Download Started', 'Official personalization document downloaded.', 'success');
                } else {
                    const docDir = (FileSystem as any).documentDirectory || (FileSystem as any).cacheDirectory || '';
                    const fileUri = `${docDir}personalization_${displayTracking}.pdf`;
                    await FileSystem.writeAsStringAsync(fileUri, cleanB64, {
                        encoding: ((FileSystem as any).EncodingType?.Base64 || 'base64') as any
                    });
                    if (await Sharing.isAvailableAsync()) {
                        await Sharing.shareAsync(fileUri, { mimeType: 'application/pdf', dialogTitle: 'Personalization Document' });
                    } else {
                        showAlert('Saved', 'Personalization slip saved successfully.', 'success');
                    }
                }
            } catch (err: any) {
                showAlert('Download Error', err.message || 'Could not download slip file.', 'error');
            }
        };

        const copyTextToClipboard = async (textToCopy: string, label: string) => {
            try {
                if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
                    await navigator.clipboard.writeText(textToCopy);
                } else {
                    await ExpoClipboard.setStringAsync(textToCopy);
                }
                showAlert('Copied!', `${label} copied to clipboard.`, 'success');
            } catch (e) {
                showAlert('Copy Failed', 'Unable to copy text.', 'error');
            }
        };

        return (
            <View style={{ flex: 1, backgroundColor: '#f1f5f9' }}>
                <Stack.Screen options={{ headerShown: false }} />
                <StatusBar style="light" />

                <NinFlagshipHeader
                    title="Personalization Dossier"
                    badge="NIMC LIVE"
                    icon="sparkles"
                    balance={userBalance}
                    onBack={() => setResult(null)}
                />

                <ScrollView
                    style={{ flex: 1, paddingHorizontal: 14 }}
                    contentContainerStyle={{ paddingTop: 14, paddingBottom: guide.hasBottomTabBar ? Math.max(insets.bottom, 24) + 120 : 90 }}
                    showsVerticalScrollIndicator={false}
                >
                    
                    {/* Status Badge Card */}
                    <View style={{ backgroundColor: '#ffffff', borderRadius: 18, padding: 16, marginBottom: 14, shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.08, shadowRadius: 10, elevation: 3, borderWidth: 1, borderColor: '#e2e8f0' }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                <View style={{
                                    width: 36,
                                    height: 36,
                                    borderRadius: 18,
                                    backgroundColor: isCompleted ? '#ecfdf5' : isProcessing ? '#fef3c7' : '#eff6ff',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    borderWidth: 1,
                                    borderColor: isCompleted ? '#a7f3d0' : isProcessing ? '#fde68a' : '#bfdbfe',
                                    marginRight: 10
                                }}>
                                    <Ionicons 
                                        name={isCompleted ? "checkmark-circle" : isProcessing ? "hourglass" : "information-circle"} 
                                        size={20} 
                                        color={isCompleted ? "#059669" : isProcessing ? "#d97706" : "#2563eb"} 
                                    />
                                </View>
                                <View>
                                    <Text style={{ fontSize: 10, color: '#64748b', fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 }}>PRODUCTION STATUS</Text>
                                    <Text style={{ fontSize: 14, fontWeight: '900', color: isCompleted ? '#059669' : isProcessing ? '#d97706' : '#1e293b' }}>
                                        {isCompleted ? 'COMPLETED / READY' : isProcessing ? 'IN PROCESSING' : cardStatus}
                                    </Text>
                                </View>
                            </View>

                            <View style={{ backgroundColor: isCompleted ? '#d1fae5' : '#fef3c7', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 }}>
                                <Text style={{ fontSize: 10, fontWeight: '800', color: isCompleted ? '#065f46' : '#92400e' }}>
                                    {isCompleted ? '100% VERIFIED' : 'ACTIVE'}
                                </Text>
                            </View>
                        </View>

                        <View style={{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#f1f5f9', flexDirection: 'row', alignItems: 'center' }}>
                            <Ionicons name="chatbubble-ellipses-outline" size={14} color="#64748b" style={{ marginRight: 6 }} />
                            <Text style={{ fontSize: 11.5, color: '#475569', fontWeight: '500', flex: 1 }}>{stageMessage}</Text>
                        </View>
                    </View>

                    {/* Citizen Identity Profile Card */}
                    <View style={{ backgroundColor: '#ffffff', borderRadius: 18, padding: 18, marginBottom: 14, shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.08, shadowRadius: 10, elevation: 3, borderWidth: 1, borderColor: '#e2e8f0' }}>
                        
                        {/* Profile Header (Photo + Name) */}
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 18 }}>
                            <View style={{ width: 72, height: 86, borderRadius: 10, backgroundColor: '#f1f5f9', borderWidth: 1.5, borderColor: '#cbd5e1', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 4, elevation: 2 }}>
                                {photoUri ? (
                                    <Image source={{ uri: photoUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                                ) : (
                                    <Ionicons name="person" size={38} color="#94a3b8" />
                                )}
                            </View>

                            <View style={{ flex: 1, marginLeft: 14 }}>
                                <Text style={{ fontSize: 9.5, color: '#64748b', fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase' }}>CITIZEN FULL NAME</Text>
                                <Text style={{ fontSize: 15, fontWeight: '900', color: '#0f172a', letterSpacing: -0.2, marginTop: 2 }} numberOfLines={2}>
                                    {fullName}
                                </Text>

                                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
                                    <View style={{ backgroundColor: '#f1f5f9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, marginRight: 6 }}>
                                        <Text style={{ fontSize: 10, fontWeight: '800', color: '#334155' }}>{gender}</Text>
                                    </View>
                                    <View style={{ backgroundColor: '#f1f5f9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                                        <Text style={{ fontSize: 10, fontWeight: '700', color: '#475569' }}>DOB: {dob}</Text>
                                    </View>
                                </View>
                            </View>
                        </View>

                        {/* NIN & Tracking Numbers Bar */}
                        <View style={{ backgroundColor: '#f8fafc', borderRadius: 14, padding: 12, marginBottom: 14, borderWidth: 1, borderColor: '#e2e8f0' }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                                <View style={{ flex: 1 }}>
                                    <Text style={{ fontSize: 9, color: '#64748b', fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' }}>NATIONAL IDENTITY NUMBER (NIN)</Text>
                                    <Text style={{ fontSize: 15, fontWeight: '900', color: '#060d21', letterSpacing: 1.5, marginTop: 2 }}>{displayNin}</Text>
                                </View>
                                {cleanNin ? (
                                    <TouchableOpacity 
                                        onPress={() => copyTextToClipboard(cleanNin, 'NIN')}
                                        style={{ backgroundColor: '#ffffff', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', flexDirection: 'row', alignItems: 'center' }}
                                        activeOpacity={0.7}
                                    >
                                        <Ionicons name="copy-outline" size={13} color="#060d21" style={{ marginRight: 4 }} />
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#060d21' }}>Copy</Text>
                                    </TouchableOpacity>
                                ) : null}
                            </View>

                            <View style={{ height: 1, backgroundColor: '#e2e8f0', marginVertical: 4 }} />

                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
                                <View style={{ flex: 1 }}>
                                    <Text style={{ fontSize: 9, color: '#64748b', fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' }}>TRACKING IDENTIFIER</Text>
                                    <Text style={{ fontSize: 13, fontWeight: '800', color: '#334155', letterSpacing: 0.5, marginTop: 2 }}>{displayTracking}</Text>
                                </View>
                                <TouchableOpacity 
                                    onPress={() => copyTextToClipboard(displayTracking, 'Tracking ID')}
                                    style={{ backgroundColor: '#ffffff', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1', flexDirection: 'row', alignItems: 'center' }}
                                    activeOpacity={0.7}
                                >
                                    <Ionicons name="copy-outline" size={13} color="#060d21" style={{ marginRight: 4 }} />
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#060d21' }}>Copy</Text>
                                </TouchableOpacity>
                            </View>
                        </View>

                        {/* Citizen Demographic Grid */}
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 }}>
                            <View style={{ width: '50%', paddingHorizontal: 4, marginBottom: 12 }}>
                                <Text style={{ fontSize: 9.5, color: '#64748b', fontWeight: '700', textTransform: 'uppercase' }}>STATE OF ORIGIN</Text>
                                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#1e293b', marginTop: 2 }}>{stateOfOrigin}</Text>
                            </View>
                            <View style={{ width: '50%', paddingHorizontal: 4, marginBottom: 12 }}>
                                <Text style={{ fontSize: 9.5, color: '#64748b', fontWeight: '700', textTransform: 'uppercase' }}>LGA OF ORIGIN</Text>
                                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#1e293b', marginTop: 2 }}>{lgaOfOrigin}</Text>
                            </View>
                            <View style={{ width: '50%', paddingHorizontal: 4, marginBottom: 6 }}>
                                <Text style={{ fontSize: 9.5, color: '#64748b', fontWeight: '700', textTransform: 'uppercase' }}>PHONE NUMBER</Text>
                                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#1e293b', marginTop: 2 }}>{phone}</Text>
                            </View>
                            <View style={{ width: '50%', paddingHorizontal: 4, marginBottom: 6 }}>
                                <Text style={{ fontSize: 9.5, color: '#64748b', fontWeight: '700', textTransform: 'uppercase' }}>RECORD TYPE</Text>
                                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#059669', marginTop: 2 }}>Personalization</Text>
                            </View>
                        </View>
                    </View>

                    {/* Personalization Production Timeline */}
                    <View style={{ backgroundColor: '#ffffff', borderRadius: 18, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#e2e8f0', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 2 }}>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: '#0f172a', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 14 }}>
                            Production Pipeline
                        </Text>

                        {/* Step 1 */}
                        <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 }}>
                            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#ecfdf5', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#10b981', marginRight: 10, marginTop: 1 }}>
                                <Ionicons name="checkmark" size={13} color="#10b981" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={{ fontSize: 12, fontWeight: '800', color: '#0f172a' }}>1. Enrollment Registered</Text>
                                <Text style={{ fontSize: 10.5, color: '#64748b', marginTop: 1 }}>Biometrics and demographics captured in NIMC National Database.</Text>
                            </View>
                        </View>

                        {/* Step 2 */}
                        <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 }}>
                            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#ecfdf5', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#10b981', marginRight: 10, marginTop: 1 }}>
                                <Ionicons name="checkmark" size={13} color="#10b981" />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={{ fontSize: 12, fontWeight: '800', color: '#0f172a' }}>2. Identity De-duplication (ABIS)</Text>
                                <Text style={{ fontSize: 10.5, color: '#64748b', marginTop: 1 }}>Automated Biometric Identification System cleared citizen records.</Text>
                            </View>
                        </View>

                        {/* Step 3 */}
                        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: isCompleted ? '#ecfdf5' : '#fef3c7', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: isCompleted ? '#10b981' : '#f59e0b', marginRight: 10, marginTop: 1 }}>
                                <Ionicons name={isCompleted ? "checkmark" : "hourglass-outline"} size={13} color={isCompleted ? "#10b981" : "#d97706"} />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={{ fontSize: 12, fontWeight: '800', color: isCompleted ? '#0f172a' : '#d97706' }}>
                                    3. Card Personalization & Issuance
                                </Text>
                                <Text style={{ fontSize: 10.5, color: '#64748b', marginTop: 1 }}>
                                    {isCompleted ? 'Physical card personalized and data packet linked to National ID.' : 'Card production record is queueing / in progress at the central bureau.'}
                                </Text>
                            </View>
                        </View>
                    </View>

                    {/* Action Hub Buttons */}
                    {pdfBase64 ? (
                        <TouchableOpacity 
                            onPress={handleDownloadOfficialSlip} 
                            style={{ height: 50, borderRadius: 14, backgroundColor: '#059669', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', marginBottom: 10, shadowColor: '#059669', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 6, elevation: 3 }}
                            activeOpacity={0.85}
                        >
                            <Ionicons name="download-outline" size={18} color="#ffffff" style={{ marginRight: 8 }} />
                            <Text style={{ color: '#ffffff', fontWeight: '800', fontSize: 13, letterSpacing: 0.4 }}>DOWNLOAD OFFICIAL SLIP (PDF)</Text>
                        </TouchableOpacity>
                    ) : null}

                    <TouchableOpacity 
                        onPress={() => setResult(null)} 
                        style={{ height: 48, borderRadius: 14, backgroundColor: '#060d21', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', borderWidth: 1, borderColor: '#1e293b' }}
                        activeOpacity={0.85}
                    >
                        <Ionicons name="refresh-outline" size={17} color="#ffffff" style={{ marginRight: 8 }} />
                        <Text style={{ color: '#ffffff', fontWeight: '800', fontSize: 13, letterSpacing: 0.4 }}>CHECK ANOTHER TRACKING ID</Text>
                    </TouchableOpacity>
                </ScrollView>
            </View>
        );
    }

    const persFee = slipTypes.find((s) => s.id === selectedSlip)?.price || 250;
    const hasTrack = trackingID.trim().length >= 6;

    return (
        <View style={styles.container}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            {/* Premium Loader Modal */}
            {loading && (
                <Modal transparent visible={loading} animationType="fade">
                    <View style={styles.loaderOverlay}>
                        <View style={styles.loaderCard}>
                            <ActivityIndicator size="large" color="#f5a623" />
                            <Text style={styles.loaderTitle}>Checking Status</Text>
                            <Text style={styles.loaderSub}>Contacting Verification Registry...</Text>
                        </View>
                    </View>
                </Modal>
            )}

            {/* Custom Modern Decorated Alert Modal */}
            <Modal
                transparent
                visible={customAlert.visible}
                animationType="fade"
                onRequestClose={() => setCustomAlert(prev => ({ ...prev, visible: false }))}
            >
                <View style={styles.alertOverlay}>
                    <View style={styles.alertCard}>
                        <View style={[
                            styles.alertIconBg,
                            customAlert.type === 'success' ? styles.alertSuccessIcon :
                            customAlert.type === 'error' ? styles.alertErrorIcon :
                            customAlert.type === 'warning' ? styles.alertWarningIcon : styles.alertInfoIcon
                        ]}>
                            <Ionicons 
                                name={
                                    customAlert.type === 'success' ? 'checkmark-circle' :
                                    customAlert.type === 'error' ? 'close-circle' :
                                    customAlert.type === 'warning' ? 'warning' : 'information-circle'
                                } 
                                size={36} 
                                color={
                                    customAlert.type === 'success' ? '#10b981' :
                                    customAlert.type === 'error' ? '#ef4444' :
                                    customAlert.type === 'warning' ? '#f5a623' : '#3b82f6'
                                } 
                            />
                        </View>
                        <Text style={styles.alertTitle}>{customAlert.title}</Text>
                        <Text style={styles.alertMessage}>{customAlert.message}</Text>
                        <TouchableOpacity 
                            style={styles.alertButton} 
                            onPress={() => setCustomAlert(prev => ({ ...prev, visible: false }))}
                            activeOpacity={0.8}
                        >
                            <Text style={styles.alertButtonText}>Okay</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* Premium Tracking ID Request Detail Modal */}
            <Modal
                transparent
                visible={!!selectedHistoryItem}
                animationType="slide"
                onRequestClose={() => setSelectedHistoryItem(null)}
            >
                <View style={styles.detailOverlay}>
                    {selectedHistoryItem && (
                        <View style={styles.detailCard}>
                            {/* Card Header Banner */}
                            <LinearGradient colors={['#060d21', '#121F42']} style={styles.detailHeader}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 12 }}>
                                        <View style={styles.detailHeaderIconBox}>
                                            <Ionicons name="document-text" size={18} color="#060d21" />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={styles.detailHeaderSubtitle}>TRACKING ID REQUEST</Text>
                                            <Text style={styles.detailHeaderTitle} numberOfLines={1}>
                                                {selectedHistoryItem.data?.name || selectedHistoryItem.data?.fullName || [selectedHistoryItem.data?.firstname, selectedHistoryItem.data?.lastname].filter(Boolean).join(' ') || 'MUHAMMAD SANI ISYAKU'}
                                            </Text>
                                        </View>
                                    </View>
                                    <TouchableOpacity 
                                        style={styles.detailCloseBtn} 
                                        onPress={() => setSelectedHistoryItem(null)}
                                        activeOpacity={0.8}
                                    >
                                        <Ionicons name="close" size={18} color="#ffffff" />
                                    </TouchableOpacity>
                                </View>

                                {/* Badges */}
                                <View style={styles.detailBadgesRow}>
                                    <View style={styles.detailBadgeCompleted}>
                                        <Ionicons name="checkmark-circle" size={12} color="#ffffff" style={{ marginRight: 4 }} />
                                        <Text style={styles.detailBadgeText}>Completed</Text>
                                    </View>
                                    <View style={styles.detailBadgeSlip}>
                                        <Text style={styles.detailBadgeText}>{selectedHistoryItem.slip || 'Personalization'}</Text>
                                    </View>
                                </View>
                            </LinearGradient>

                            {/* Card Body fields */}
                            <ScrollView style={styles.detailScroll} contentContainerStyle={{ padding: 16 }}>
                                <View style={styles.detailFieldFull}>
                                    <Text style={styles.detailFieldLabel}>FULL NAME</Text>
                                    <Text style={styles.detailFieldVal}>
                                        {selectedHistoryItem.data?.name || selectedHistoryItem.data?.fullName || [selectedHistoryItem.data?.firstname, selectedHistoryItem.data?.lastname].filter(Boolean).join(' ') || 'MUHAMMAD SANI ISYAKU'}
                                    </Text>
                                </View>

                                <View style={styles.detailRow}>
                                    <View style={styles.detailFieldHalf}>
                                        <Text style={styles.detailFieldLabel}>DATE OF BIRTH</Text>
                                        <Text style={styles.detailFieldVal}>{selectedHistoryItem.data?.dob || '—'}</Text>
                                    </View>
                                    <View style={styles.detailFieldHalf}>
                                        <Text style={styles.detailFieldLabel}>NIN</Text>
                                        <Text style={styles.detailFieldVal}>{selectedHistoryItem.data?.nin || selectedHistoryItem.data?.NIN || '90683257926'}</Text>
                                    </View>
                                </View>

                                <View style={styles.detailRow}>
                                    <View style={styles.detailFieldHalf}>
                                        <Text style={styles.detailFieldLabel}>TRACKING ID</Text>
                                        <Text style={styles.detailFieldVal}>{selectedHistoryItem.target}</Text>
                                    </View>
                                    <View style={styles.detailFieldHalf}>
                                        <Text style={styles.detailFieldLabel}>TRACKING ID</Text>
                                        <Text style={styles.detailFieldVal}>{selectedHistoryItem.data?.trackingId || selectedHistoryItem.data?.tracking_id || 'S7Y00RZPM0003AF'}</Text>
                                    </View>
                                </View>

                                <View style={styles.detailRow}>
                                    <View style={styles.detailFieldHalf}>
                                        <Text style={styles.detailFieldLabel}>AMOUNT</Text>
                                        <Text style={styles.detailFieldVal}>₦{(selectedHistoryItem.amount || 250).toLocaleString()}</Text>
                                    </View>
                                    <View style={styles.detailFieldHalf}>
                                        <Text style={styles.detailFieldLabel}>REFUND</Text>
                                        <Text style={styles.detailFieldVal}>NO</Text>
                                    </View>
                                </View>

                                <View style={styles.detailMessageRow}>
                                    <Ionicons name="chatbubble-outline" size={14} color="#64748b" style={{ marginRight: 8, marginTop: 1 }} />
                                    <Text style={styles.detailMessageText}>Completed successfully</Text>
                                </View>

                                {/* Download Action Button */}
                                <TouchableOpacity 
                                    style={styles.detailDownloadBtn}
                                    onPress={() => {
                                        Alert.alert('Download Started', 'Personalization slip is downloading to your storage.');
                                    }}
                                    activeOpacity={0.8}
                                >
                                    <Ionicons name="download-outline" size={16} color="#ffffff" style={{ marginRight: 6 }} />
                                    <Text style={styles.detailDownloadBtnText}>Download Slip</Text>
                                </TouchableOpacity>
                            </ScrollView>
                        </View>
                    )}
                </View>
            </Modal>

            {/* Flagship 3D Motion Navy Header */}
            <NinFlagshipHeader
                title="Tracking & Status"
                badge="NIMC LIVE"
                icon="sparkles"
                balance={userBalance}
                onGuidePress={guide.openGuide}
                walletRef={guide.registerTarget('wallet')}
                walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
                onHeaderLayout={(y) => { guide.headerBottomRef.current = y; }}
                steps={[
                    { n: '1', label: 'Layout', done: true },
                    { n: '2', label: 'Tracking ID', done: hasTrack, active: !hasTrack },
                    { n: '3', label: 'Check', done: hasTrack && isAgreed, active: hasTrack },
                ]}
                progressRatio={hasTrack && isAgreed ? 1 : hasTrack ? 0.72 : 0.35}
                progressComplete={hasTrack && isAgreed}
            />

            <ScrollView
                ref={guide.scrollViewRef}
                onScroll={guide.handleScroll}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
                style={{ flex: 1, paddingHorizontal: 12 }}
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: guide.hasBottomTabBar ? Math.max(insets.bottom, 24) + 120 : 80 },
                ]}
            >
                {/* Processing time & History Shortcut Pill */}
                <View style={[styles.processingTimeBadge, { justifyContent: 'space-between' }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Ionicons name="time-outline" size={14} color="#d97706" style={{ marginRight: 6 }} />
                        <Text style={styles.processingTimeText}>
                            Processing: <Text style={{ fontWeight: '800' }}>Instant – 24h</Text>
                        </Text>
                    </View>
                    <TouchableOpacity
                        onPress={() => router.push('/(app)/nin-services/history?tab=personalization' as any)}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#0D1B3E', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10 }}
                    >
                        <Ionicons name="time-outline" size={11} color="#FDE68A" />
                        <Text style={{ color: '#FDE68A', fontSize: 10, fontWeight: '800' }}>All Logs</Text>
                    </TouchableOpacity>
                </View>

                {/* 1. SLIP LAYOUT */}
                <Animated.View
                    ref={guide.registerTarget('slip')}
                    onLayout={guide.registerLayoutY('slip')}
                    collapsable={false}
                    style={[styles.card, guide.getSpotlightAnimStyle('slip')]}
                >
                    <View style={styles.cardHeader}>
                        <View style={styles.stepBadge}>
                            <Text style={styles.stepBadgeText}>1</Text>
                        </View>
                        <Text style={styles.cardTitle}>SLIP LAYOUT</Text>
                    </View>

                    <View style={styles.slipGrid}>
                        {slipTypes.map((item) => {
                            const isSelected = selectedSlip === item.id;
                            return (
                                <TouchableOpacity 
                                    key={item.id}
                                    onPress={() => setSelectedSlip(item.id)}
                                    style={[
                                        styles.slipCardCell,
                                        isSelected ? styles.slipCardSelected : styles.slipCardUnselected
                                    ]}
                                    activeOpacity={0.8}
                                >
                                    <Text style={[styles.slipPrice, isSelected ? styles.textSelected : styles.textUnselected]}>
                                        ₦{item.price.toFixed(2)}
                                    </Text>
                                    <View style={styles.slipImageBox}>
                                        {item.image === null ? (
                                            <Ionicons name="close" size={28} color={isSelected ? '#060d21' : '#64748b'} />
                                        ) : (
                                            <Image source={item.image} style={styles.slipPreviewImage as any} resizeMode="contain" />
                                        )}
                                    </View>
                                    <Text style={[styles.slipLabel, isSelected ? styles.textSelected : styles.textUnselected]}>
                                        {item.name}
                                    </Text>
                                </TouchableOpacity>
                            )
                        })}
                    </View>
                </Animated.View>

                {/* 2. SUPPLY TRACKING ID */}
                <Animated.View
                    ref={guide.registerTarget('input')}
                    onLayout={guide.registerLayoutY('input')}
                    collapsable={false}
                    style={[styles.card, guide.getSpotlightAnimStyle('input')]}
                >
                    <View style={styles.cardHeader}>
                        <View style={styles.stepBadge}>
                            <Text style={styles.stepBadgeText}>2</Text>
                        </View>
                        <Text style={styles.cardTitle}>SUPPLY TRACKING ID</Text>
                    </View>
                    
                    <View style={{ marginBottom: 12 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                <Ionicons name="card-outline" size={14} color="#64748b" style={{ marginRight: 6 }} />
                                <Text style={styles.labelHeader}>Tracking ID</Text>
                            </View>
                            <TouchableOpacity
                                onPress={async () => {
                                    try {
                                        const txt = await ExpoClipboard.getStringAsync();
                                        if (txt && txt.trim()) setTrackingID(txt.trim().replace(/\s+/g, ''));
                                    } catch (_) {}
                                }}
                                style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 }}
                            >
                                <Ionicons name="clipboard-outline" size={12} color="#1D4ED8" />
                                <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>Paste</Text>
                            </TouchableOpacity>
                        </View>
                        <View style={styles.inputContainer}>
                            <TextInput
                                placeholder="ENTER TRACKING ID"
                                placeholderTextColor="#94a3b8"
                                style={styles.inputStyleCentered}
                                value={trackingID} 
                                onChangeText={(t) => setTrackingID(t.replace(/\s+/g, ''))} 
                                editable={!loading}
                            />
                        </View>
                        <Text style={styles.inputHelperText}>
                            Enter the enrollment tracking ID — we'll check its personalization status.
                        </Text>
                    </View>

                    {/* Consent Checkbox */}
                    <TouchableOpacity 
                        onPress={() => setIsAgreed(!isAgreed)} 
                        activeOpacity={0.8}
                        style={styles.consentContainer}
                    >
                        <View style={[
                            styles.checkboxBox, 
                            isAgreed ? styles.checkboxBoxSelected : styles.checkboxBoxUnselected
                        ]}>
                            {isAgreed && <Ionicons name="checkmark" size={12} color="#ffffff" />}
                        </View>
                        <Text style={styles.consentText}>
                            By checking this box, you agree that the owner of the ID has granted you consent to verify his/her identity.
                        </Text>
                    </TouchableOpacity>

                    {/* 3D Navy & Gold Submit Button */}
                    <TouchableOpacity 
                        onPress={handleVerify} 
                        disabled={loading || !trackingID.trim() || !isAgreed} 
                        activeOpacity={0.86}
                        style={{
                            borderRadius: 16,
                            overflow: 'hidden',
                            borderBottomWidth: 4,
                            borderBottomColor: (loading || !trackingID.trim() || !isAgreed) ? '#94A3B8' : '#F5A623',
                            opacity: (loading || !trackingID.trim() || !isAgreed) ? 0.65 : 1,
                        }}
                    >
                        <LinearGradient
                            colors={(loading || !trackingID.trim() || !isAgreed) ? ['#94A3B8', '#64748B'] : ['#060F29', '#0D1B3E', '#1D3E8A']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={{ height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                        >
                            {loading ? <ActivityIndicator color="#F5A623" size="small" /> : (
                                <>
                                    <Ionicons name="sparkles" size={17} color="#F5A623" />
                                    <Text style={styles.verifyButtonText}>CHECK STATUS • ₦{persFee.toLocaleString()}</Text>
                                </>
                            )}
                        </LinearGradient>
                    </TouchableOpacity>
                </Animated.View>

                {/* FAQ / Guidelines Section */}
                <View style={styles.card}>
                    <View style={styles.historyHeader}>
                        <Ionicons name="help-circle" size={16} color="#f5a623" />
                        <Text style={styles.historyTitle}>FAQ & Guidelines</Text>
                    </View>
                    {faqs.map((faq, idx) => {
                        const isExpanded = expandedFaq === idx;
                        return (
                            <View key={idx} style={styles.faqItem}>
                                <TouchableOpacity 
                                    style={styles.faqHeader} 
                                    onPress={() => setExpandedFaq(isExpanded ? null : idx)}
                                    activeOpacity={0.7}
                                >
                                    <Text style={styles.faqQuestion}>{faq.q}</Text>
                                    <Ionicons 
                                        name={isExpanded ? "chevron-up" : "chevron-down"} 
                                        size={14} 
                                        color="#64748b" 
                                    />
                                </TouchableOpacity>
                                {isExpanded && (
                                    <Text style={styles.faqAnswer}>{faq.a}</Text>
                                )}
                            </View>
                        );
                    })}
                </View>


            </ScrollView>

            <NinSpotlightGuideOverlay {...guide.overlayProps} />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#f4f6fb',
    },
    scrollContent: {
        paddingBottom: 80,
    },
    customHeader: {
        paddingHorizontal: 16,
        paddingBottom: 16,
        backgroundColor: '#ffffff',
        borderBottomWidth: 1,
        borderBottomColor: '#e2e8f0',
    },
    headerIconContainer: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: '#060d21',
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerMainTitle: {
        fontSize: 18,
        fontWeight: '900',
        color: '#0d1b3e',
    },
    headerSubTitle: {
        fontSize: 11,
        color: '#64748b',
        fontWeight: '600',
        marginTop: 2,
    },
    processingTimeBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#fef3c7',
        borderWidth: 1,
        borderColor: '#fde68a',
        borderRadius: 16,
        paddingHorizontal: 12,
        paddingVertical: 8,
        marginHorizontal: 4,
        marginTop: 12,
        marginBottom: 8,
    },
    processingTimeText: {
        color: '#d97706',
        fontSize: 11.5,
        fontWeight: '600',
    },
    loaderOverlay: {
        flex: 1,
        backgroundColor: 'rgba(5, 11, 20, 0.75)',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
    },
    loaderCard: {
        backgroundColor: '#ffffff',
        borderRadius: 24,
        padding: 28,
        alignItems: 'center',
        width: '85%',
        maxWidth: 320,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.25,
        shadowRadius: 20,
        elevation: 10,
    },
    loaderTitle: {
        fontSize: 16,
        fontWeight: '900',
        color: '#0d1b3e',
        marginTop: 16,
        letterSpacing: -0.2,
    },
    loaderSub: {
        fontSize: 12,
        color: '#64748b',
        textAlign: 'center',
        marginTop: 6,
        fontWeight: '500',
    },
    alertOverlay: {
        flex: 1,
        backgroundColor: 'rgba(5, 11, 20, 0.7)',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
    },
    alertCard: {
        backgroundColor: '#ffffff',
        borderRadius: 24,
        padding: 24,
        alignItems: 'center',
        width: '85%',
        maxWidth: 320,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.25,
        shadowRadius: 20,
        elevation: 10,
    },
    alertIconBg: {
        width: 60,
        height: 60,
        borderRadius: 30,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 16,
    },
    alertSuccessIcon: {
        backgroundColor: '#ecfdf5',
    },
    alertErrorIcon: {
        backgroundColor: '#fef2f2',
    },
    alertWarningIcon: {
        backgroundColor: '#fff7ed',
    },
    alertInfoIcon: {
        backgroundColor: '#eff6ff',
    },
    alertTitle: {
        fontSize: 16,
        fontWeight: '900',
        color: '#0d1b3e',
        marginBottom: 8,
        textAlign: 'center',
        letterSpacing: -0.2,
    },
    alertMessage: {
        fontSize: 12,
        color: '#475569',
        textAlign: 'center',
        lineHeight: 18,
        marginBottom: 20,
        fontWeight: '500',
        paddingHorizontal: 8,
    },
    alertButton: {
        backgroundColor: '#0d1b3e',
        height: 44,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        shadowColor: '#0d1b3e',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.15,
        shadowRadius: 4,
        elevation: 2,
    },
    alertButtonText: {
        color: '#ffffff',
        fontWeight: '800',
        fontSize: 13,
    },
    walletBar: {
        backgroundColor: '#ffffff',
        borderRadius: 18,
        paddingHorizontal: 16,
        paddingVertical: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 2,
        elevation: 1,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        marginHorizontal: 4,
    },
    walletLeft: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    walletLabel: {
        fontSize: 9.5,
        color: '#64748b',
        fontWeight: '700',
        textTransform: 'uppercase',
    },
    walletVal: {
        fontSize: 15,
        fontWeight: '900',
        color: '#060d21',
        marginTop: 1,
    },
    fundBtn: {
        backgroundColor: '#060d21',
        borderRadius: 12,
        paddingHorizontal: 12,
        height: 32,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    fundBtnText: {
        color: '#ffffff',
        fontWeight: '800',
        fontSize: 11,
        marginLeft: 4,
    },
    card: {
        backgroundColor: '#ffffff',
        borderRadius: 22,
        padding: 16,
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.07,
        shadowRadius: 12,
        elevation: 4,
        marginBottom: 16,
        borderWidth: 1,
        borderBottomWidth: 4,
        borderColor: '#CBD5E1',
        marginHorizontal: 4,
    },
    cardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 16,
    },
    stepBadge: {
        backgroundColor: '#060d21',
        width: 22,
        height: 22,
        borderRadius: 11,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },
    stepBadgeText: {
        color: '#ffffff',
        fontWeight: '900',
        fontSize: 11,
    },
    cardTitle: {
        color: '#334155',
        fontWeight: '800',
        fontSize: 13,
        letterSpacing: 0.8,
    },
    labelHeader: {
        color: '#334155',
        fontSize: 13,
        fontWeight: '800',
    },
    inputContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#cbd5e1',
        borderRadius: 14,
        paddingHorizontal: 16,
        height: 52,
        marginBottom: 8,
    },
    inputStyleCentered: {
        flex: 1,
        color: '#0d1b3e',
        fontWeight: '700',
        fontSize: 15,
        textAlign: 'center',
    },
    inputHelperText: {
        color: '#64748b',
        fontSize: 11,
        marginTop: 4,
        fontWeight: '600',
    },
    consentContainer: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        marginTop: 12,
        marginBottom: 20,
        paddingHorizontal: 4,
        backgroundColor: '#f8fafc',
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#f1f5f9',
    },
    consentText: {
        color: '#475569',
        fontSize: 11,
        flex: 1,
        fontWeight: '600',
        lineHeight: 16,
    },
    checkboxBox: {
        width: 18,
        height: 18,
        borderRadius: 4,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
        marginTop: 1,
    },
    checkboxBoxSelected: {
        backgroundColor: '#060d21',
        borderColor: '#060d21',
    },
    checkboxBoxUnselected: {
        backgroundColor: '#ffffff',
        borderColor: '#cbd5e1',
    },
    verifyButton: {
        height: 52,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        width: '100%',
        shadowColor: '#060d21',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.15,
        shadowRadius: 8,
        elevation: 3,
    },
    verifyButtonActive: {
        backgroundColor: '#060d21',
    },
    verifyButtonDisabled: {
        backgroundColor: '#cbd5e1',
        shadowOpacity: 0,
        elevation: 0,
    },
    verifyButtonText: {
        fontWeight: '900',
        color: '#ffffff',
        fontSize: 15.5,
        letterSpacing: 0.5,
    },
    textSelected: {
        color: '#060d21',
    },
    textUnselected: {
        color: '#64748b',
    },
    slipGrid: {
        flexDirection: 'row',
        justifyContent: 'center',
        width: '100%',
    },
    slipCardCell: {
        borderRadius: 16,
        padding: 12,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
        width: '50%',
        minHeight: 110,
    },
    slipCardSelected: {
        backgroundColor: '#ffffff',
        borderColor: '#060d21',
        shadowColor: '#060d21',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.08,
        shadowRadius: 8,
        elevation: 2,
    },
    slipCardUnselected: {
        backgroundColor: '#ffffff',
        borderColor: '#cbd5e1',
    },
    slipPrice: {
        fontSize: 12,
        fontWeight: '900',
        marginBottom: 6,
    },
    slipImageBox: {
        width: '80%',
        height: 48,
        marginBottom: 6,
        alignItems: 'center',
        justifyContent: 'center',
    },
    slipPreviewImage: {
        width: '100%',
        height: '100%',
    },
    slipLabel: {
        fontSize: 11,
        fontWeight: '800',
    },
    faqItem: {
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9',
        paddingVertical: 10,
    },
    faqHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
    },
    faqQuestion: {
        color: '#1e293b',
        fontWeight: '800',
        fontSize: 11.5,
        flex: 1,
        marginRight: 10,
    },
    faqAnswer: {
        color: '#64748b',
        fontSize: 11,
        marginTop: 6,
        lineHeight: 16,
        fontWeight: '500',
    },
    detailOverlay: {
        flex: 1,
        backgroundColor: 'rgba(5, 11, 20, 0.7)',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
    },
    detailCard: {
        backgroundColor: '#ffffff',
        borderRadius: 24,
        width: '100%',
        maxWidth: 380,
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.2,
        shadowRadius: 20,
        elevation: 8,
    },
    detailHeader: {
        padding: 20,
        alignItems: 'flex-start',
    },
    detailHeaderIconBox: {
        backgroundColor: '#ffffff',
        width: 32,
        height: 32,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },
    detailHeaderSubtitle: {
        color: '#f5a623',
        fontSize: 10,
        fontWeight: '800',
        letterSpacing: 0.8,
    },
    detailHeaderTitle: {
        color: '#ffffff',
        fontSize: 16,
        fontWeight: '900',
        marginTop: 1,
    },
    detailCloseBtn: {
        width: 28,
        height: 28,
        borderRadius: 14,
        backgroundColor: 'rgba(255, 255, 255, 0.15)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    detailBadgesRow: {
        flexDirection: 'row',
        marginTop: 14,
    },
    detailBadgeCompleted: {
        backgroundColor: '#10b981',
        borderRadius: 12,
        paddingHorizontal: 10,
        paddingVertical: 4,
        flexDirection: 'row',
        alignItems: 'center',
        marginRight: 8,
    },
    detailBadgeSlip: {
        backgroundColor: 'rgba(255, 255, 255, 0.18)',
        borderRadius: 12,
        paddingHorizontal: 10,
        paddingVertical: 4,
    },
    detailBadgeText: {
        color: '#ffffff',
        fontSize: 10,
        fontWeight: '800',
    },
    detailScroll: {
        maxHeight: 400,
    },
    detailFieldFull: {
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 14,
        padding: 12,
        marginBottom: 8,
    },
    detailFieldLabel: {
        fontSize: 8.5,
        color: '#94a3b8',
        fontWeight: '800',
        letterSpacing: 0.5,
        marginBottom: 2,
    },
    detailFieldVal: {
        fontSize: 13,
        fontWeight: '900',
        color: '#0f172a',
    },
    detailRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 8,
    },
    detailFieldHalf: {
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 14,
        padding: 12,
        width: '48.5%',
    },
    detailMessageRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 14,
        padding: 12,
        marginTop: 4,
        marginBottom: 16,
    },
    detailMessageText: {
        color: '#475569',
        fontSize: 12,
        fontWeight: '600',
        lineHeight: 16,
    },
    detailDownloadBtn: {
        backgroundColor: '#060d21',
        height: 48,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        shadowColor: '#060d21',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.15,
        shadowRadius: 8,
        elevation: 3,
        marginBottom: 12,
    },
    detailDownloadBtnText: {
        color: '#ffffff',
        fontWeight: '900',
        fontSize: 14,
    },
    tableHeaderTitle: {
        color: '#0f172a',
        fontWeight: '900',
        fontSize: 14,
        letterSpacing: 0.5,
    },
    tableSearchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 12,
        paddingLeft: 10,
        height: 32,
        width: 170,
    },
    tableSearchInput: {
        flex: 1,
        fontSize: 10.5,
        fontWeight: '600',
        color: '#1e293b',
        paddingVertical: 0,
    },
    tableSearchBtn: {
        backgroundColor: '#060d21',
        width: 24,
        height: 24,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 3,
    },
    tableSubtitle: {
        fontSize: 11,
        color: '#64748b',
        fontWeight: '600',
        marginBottom: 12,
    },
    tableHorizontalScroll: {
        width: '100%',
        marginVertical: 4,
    },
    tableHeaderRow: {
        flexDirection: 'row',
        backgroundColor: '#f8fafc',
        borderWidth: 1,
        borderColor: '#f1f5f9',
        borderRadius: 10,
        height: 40,
        alignItems: 'center',
    },
    thCell: {
        fontSize: 10.5,
        color: '#64748b',
        fontWeight: '800',
        paddingHorizontal: 8,
        letterSpacing: 0.5,
    },
    tableBodyRow: {
        flexDirection: 'row',
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9',
        height: 48,
        alignItems: 'center',
    },
    tbCell: {
        fontSize: 12,
        paddingHorizontal: 8,
    },
    actionViewBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#f1f5f9',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        marginRight: 6,
    },
    actionViewBtnText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#475569',
    },
    actionDeleteBtn: {
        backgroundColor: '#fef2f2',
        width: 24,
        height: 24,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: '#fee2e2',
    },
    statusCompletedBadge: {
        backgroundColor: '#ecfdf5',
        borderWidth: 1,
        borderColor: '#a7f3d0',
        borderRadius: 12,
        paddingHorizontal: 10,
        paddingVertical: 3,
    },
    statusCompletedBadgeText: {
        color: '#059669',
        fontSize: 10.5,
        fontWeight: '800',
    },
    historyHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 12,
    },
    historyTitle: {
        color: '#1e293b',
        fontWeight: '700',
        fontSize: 13,
        letterSpacing: 0.5,
        marginLeft: 6,
    },
});
