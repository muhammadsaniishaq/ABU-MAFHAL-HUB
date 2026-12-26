import { View, Text, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, Alert, Platform, Modal, Image, StyleSheet, Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useState, useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import * as ExpoClipboard from 'expo-clipboard';
import { supabase } from '../../../services/supabase';
import { api } from '../../../services/api';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import { verificationHistory, extractFullName } from '../../../services/verificationHistory';

import BrandAlertModal, { AlertType } from '../../../components/BrandAlertModal';
import NinFlagshipHeader from '../../../components/nin/NinFlagshipHeader';
import { useNinSpotlightGuide, NinSpotlightGuideOverlay, NinTourStep, cleanNigerianDigits } from '../../../components/nin/NinSpotlightGuide';

const BVN_SLIP_TOUR_STEPS: NinTourStep[] = [
    {
        key: 'wallet',
        icon: 'wallet',
        accent: ['#F5A623', '#D97706'],
        accentColor: '#F5A623',
        tag: 'STEP 1 • WALLET BALANCE',
        title: 'Live Premium Slip Balance',
        desc: 'Check your wallet balance right at the top before generating an official NIBSS Premium Slip. Tap to top up anytime.',
    },
    {
        key: 'input',
        icon: 'document-text',
        accent: ['#2563EB', '#1D4ED8'],
        accentColor: '#2563EB',
        tag: 'STEP 2 • SMART 11-DIGIT BVN',
        title: 'Paste BVN & Generate PDF',
        desc: 'Tap Smart Paste to auto-clean spaces or dashes from the 11-digit BVN, then generate a print-ready PDF & HD PNG slip.',
    },
    {
        key: 'history',
        icon: 'time',
        accent: ['#10B981', '#059669'],
        accentColor: '#10B981',
        tag: 'STEP 3 • FREE REPRINT VAULT',
        title: 'Access Past Slips Anytime',
        desc: 'Every generated BVN slip is saved safely in your Slip History so you can re-download without paying again.',
        finishLabel: 'Generate Slip',
    },
];

export default function BVNPremiumSlipScreen() {
    const insets = useSafeAreaInsets();
    const guide = useNinSpotlightGuide('@bvn_premium_slip_spotlight_v1', BVN_SLIP_TOUR_STEPS);
    const [bvn, setBvn] = useState('');
    const [loading, setLoading] = useState(false);
    const [userBalance, setUserBalance] = useState<number | null>(null);
    const [servicePrice, setServicePrice] = useState<number>(200);
    const [generatedPdf, setGeneratedPdf] = useState<string | null>(null);
    const [userDetails, setUserDetails] = useState<any>(null);
    const [showNoticeModal, setShowNoticeModal] = useState(false);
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
                .eq('id', 'bvn_premium_slip')
                .maybeSingle();
            if (data) {
                const total = Number(data.cost_price || 0) + Number(data.markup_price || 0);
                if (total > 0) setServicePrice(total);
            }
        } catch (e) {
            console.warn('Failed to load BVN slip price', e);
        }
    };

    useEffect(() => {
        fetchWalletBalance();
        fetchServicePrice();
    }, []);

    const showAlert = (title: string, message: string, type: AlertType = 'error') => {
        setAlertConfig({
            visible: true,
            title,
            message,
            type,
        });
    };

    const handleGenerateSlip = async () => {
        const cleanBvn = bvn.trim().replace(/\D/g, '');
        if (!cleanBvn || cleanBvn.length !== 11) {
            showAlert("Invalid BVN", "Please enter a valid 11-digit BVN number.");
            return;
        }

        if (userBalance !== null && userBalance < servicePrice) {
            showAlert("Insufficient Balance", `Your balance is ₦${userBalance.toLocaleString()}. Required fee is ₦${servicePrice.toLocaleString()}. Please fund your wallet.`);
            return;
        }

        setLoading(true);
        setGeneratedPdf(null);
        setUserDetails(null);

        try {
            const res = await api.identity.generateBVNPremiumSlip(cleanBvn, 'bvn_premium_slip');
            
            const pdfBase64 = res?.pdf_base64 || res?.data?.pdf_base64 || res?.data?.data?.pdf_base64;
            const uData = res?.data?.user_details?.data || res?.data?.user_details || res?.data?.data?.user_details || res?.data?.data || res?.data;

            if (res && res.isValid && (pdfBase64 || uData)) {
                setGeneratedPdf(pdfBase64 || 'ready');
                setUserDetails(uData);
                showAlert("Slip Generated", "BVN Premium Slip generated successfully!", "success");
                
                await verificationHistory.save({
                    service_category: 'bvn',
                    service_type: 'bvn_premium_slip',
                    search_number: cleanBvn,
                    holder_name: `${uData?.firstName || ''} ${uData?.lastName || ''}`.trim() || extractFullName(res.data) || 'BVN Holder',
                    details: {
                        ...res.data,
                        bvn: cleanBvn,
                        pdf_base64: pdfBase64,
                        generatedAt: new Date().toISOString()
                    },
                });
                fetchWalletBalance();
            } else {
                showAlert("Generation Failed", res?.message || "Could not generate slip for this BVN.");
            }
        } catch (e: any) {
            showAlert("Error", e.message || "An error occurred while connecting to the server.");
        } finally {
            setLoading(false);
        }
    };

    const convertPdfBase64ToPng = async (pdfBase64: string): Promise<string> => {
        return new Promise((resolve, reject) => {
            if (typeof window === 'undefined') return reject(new Error("Web only"));

            const runConversion = async () => {
                try {
                    const pdfjsLib = (window as any).pdfjsLib;
                    if (!pdfjsLib) return reject(new Error("pdf.js library not loaded"));
                    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

                    const binaryString = atob(pdfBase64);
                    const len = binaryString.length;
                    const bytes = new Uint8Array(len);
                    for (let i = 0; i < len; i++) {
                        bytes[i] = binaryString.charCodeAt(i);
                    }

                    const loadingTask = pdfjsLib.getDocument({ data: bytes });
                    const pdf = await loadingTask.promise;
                    const numPages = pdf.numPages;

                    const pages: { canvas: HTMLCanvasElement; width: number; height: number }[] = [];
                    let totalHeight = 0;
                    let maxWidth = 0;

                    for (let i = 1; i <= numPages; i++) {
                        const page = await pdf.getPage(i);
                        const viewport = page.getViewport({ scale: 3.0 });
                        const canvas = document.createElement('canvas');
                        canvas.width = viewport.width;
                        canvas.height = viewport.height;
                        const ctx = canvas.getContext('2d');
                        if (ctx) {
                            await page.render({ canvasContext: ctx, viewport }).promise;
                            pages.push({ canvas, width: viewport.width, height: viewport.height });
                            totalHeight += viewport.height + (i > 1 ? 20 : 0);
                            maxWidth = Math.max(maxWidth, viewport.width);
                        }
                    }

                    if (pages.length === 0) return reject(new Error("No pages rendered"));

                    const mergedCanvas = document.createElement('canvas');
                    mergedCanvas.width = maxWidth;
                    mergedCanvas.height = totalHeight;
                    const mergedCtx = mergedCanvas.getContext('2d');
                    if (!mergedCtx) return reject(new Error("Canvas context creation failed"));

                    mergedCtx.fillStyle = '#ffffff';
                    mergedCtx.fillRect(0, 0, maxWidth, totalHeight);

                    let currentY = 0;
                    for (let i = 0; i < pages.length; i++) {
                        const { canvas, width, height } = pages[i];
                        const x = Math.floor((maxWidth - width) / 2);
                        mergedCtx.drawImage(canvas, x, currentY);
                        currentY += height + 20;
                    }

                    resolve(mergedCanvas.toDataURL('image/png'));
                } catch (err) {
                    reject(err);
                }
            };

            if ((window as any).pdfjsLib) {
                runConversion();
            } else {
                const script = document.createElement('script');
                script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
                script.onload = () => runConversion();
                script.onerror = (e) => reject(e);
                document.head.appendChild(script);
            }
        });
    };

    const handleDownloadPdf = async () => {
        if (!generatedPdf) return;
        try {
            if (generatedPdf !== 'ready' && generatedPdf.length > 50) {
                if (Platform.OS === 'web') {
                    const byteCharacters = atob(generatedPdf);
                    const byteNumbers = new Array(byteCharacters.length);
                    for (let i = 0; i < byteCharacters.length; i++) {
                        byteNumbers[i] = byteCharacters.charCodeAt(i);
                    }
                    const byteArray = new Uint8Array(byteNumbers);
                    const blob = new Blob([byteArray], { type: 'application/pdf' });
                    const blobUrl = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = blobUrl;
                    link.download = `bvn_premium_slip_${bvn || 'official'}.pdf`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
                    showAlert("Download Complete", "Official BVN Premium Slip PDF downloaded.", "success");
                    return;
                } else {
                    const docDir = (FileSystem as any).documentDirectory || (FileSystem as any).cacheDirectory || '';
                    const fileUri = `${docDir}bvn_premium_slip_${bvn || 'official'}.pdf`;
                    await FileSystem.writeAsStringAsync(fileUri, generatedPdf, { encoding: ((FileSystem as any).EncodingType?.Base64 || 'base64') as any });
                    if (await Sharing.isAvailableAsync()) {
                        await Sharing.shareAsync(fileUri, { mimeType: 'application/pdf', dialogTitle: 'Download BVN Premium Slip' });
                        return;
                    }
                }
            }

            // Fallback: Generate official printable slip
            await handlePrintSlip();
        } catch (e: any) {
            showAlert("Download Error", e.message || "Failed to download slip.");
        }
    };

    const handleDownloadPng = async () => {
        if (!generatedPdf) return;
        try {
            if (generatedPdf !== 'ready' && generatedPdf.length > 50 && Platform.OS === 'web') {
                try {
                    const pngDataUrl = await convertPdfBase64ToPng(generatedPdf);
                    const link = document.createElement('a');
                    link.download = `bvn_premium_slip_${bvn || 'official'}.png`;
                    link.href = pngDataUrl;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    showAlert("Download Complete", "Official BVN Slip PNG downloaded.", "success");
                    return;
                } catch (err: any) {
                    console.warn("PDF to PNG conversion fallback:", err);
                }
            }

            await handlePrintSlip();
        } catch (e: any) {
            showAlert("PNG Download Error", e.message || "Failed to download PNG slip.");
        }
    };

    const handlePrintSlip = async () => {
        try {
            const fn = userDetails?.firstName || userDetails?.first_name || '';
            const mn = userDetails?.middleName || userDetails?.middle_name || '';
            const ln = userDetails?.lastName || userDetails?.surname || '';
            const fullName = `${fn} ${mn} ${ln}`.trim() || userDetails?.fullName || userDetails?.name || 'BVN HOLDER';
            const bvnNum = userDetails?.idNumber || userDetails?.bvn || bvn;
            const dob = userDetails?.dateOfBirth || userDetails?.dob || userDetails?.birthday || 'N/A';
            const phone = userDetails?.mobile || userDetails?.phoneNumber || userDetails?.phone || 'N/A';
            const gender = userDetails?.gender || 'N/A';
            const rawImg = userDetails?.photo || userDetails?.image || '';
            const photoSrc = rawImg ? (rawImg.startsWith('data:') ? rawImg : `data:image/jpeg;base64,${rawImg}`) : '';

            const html = `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="utf-8">
                <title>Official BVN Slip - ${bvnNum}</title>
                <style>
                    * { box-sizing: border-box; margin: 0; padding: 0; }
                    body { font-family: 'Helvetica Neue', Arial, sans-serif; background-color: #f1f5f9; padding: 24px 12px; color: #0B192C; }
                    .slip-container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 14px; border: 2.5px solid #D4AF37; box-shadow: 0 10px 25px rgba(0,0,0,0.12); overflow: hidden; position: relative; }
                    .watermark { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-30deg); font-size: 52px; font-weight: 900; color: rgba(212,175,55,0.06); letter-spacing: 6px; pointer-events: none; text-transform: uppercase; z-index: 0; }
                    .slip-header { background: linear-gradient(135deg, #0B192C 0%, #1a365d 100%); color: #ffffff; padding: 16px 14px; text-align: center; border-bottom: 3px solid #D4AF37; }
                    .slip-country { font-size: 11px; font-weight: 800; color: #D4AF37; letter-spacing: 2px; text-transform: uppercase; margin-bottom: 2px; }
                    .slip-title { font-size: 15px; font-weight: 900; letter-spacing: 0.5px; text-transform: uppercase; color: #ffffff; }
                    .slip-sub { font-size: 10px; color: #cbd5e1; margin-top: 3px; font-weight: 600; letter-spacing: 0.5px; }
                    .slip-body { padding: 18px 16px; display: flex; gap: 16px; position: relative; z-index: 1; }
                    .slip-photo-col { width: 120px; display: flex; flex-direction: column; align-items: center; flex-shrink: 0; }
                    .photo-frame { width: 110px; height: 130px; border-radius: 8px; border: 2px solid #D4AF37; background: #FEF9E7; overflow: hidden; display: flex; align-items: center; justify-content: center; margin-bottom: 8px; }
                    .photo-img { width: 100%; height: 100%; object-fit: cover; }
                    .photo-placeholder { font-size: 36px; font-weight: 900; color: #B45309; }
                    .verified-badge { background: #FEF9E7; border: 1px solid #D4AF37; color: #B45309; font-size: 9px; font-weight: 800; padding: 3px 8px; border-radius: 12px; text-transform: uppercase; text-align: center; width: 100%; }
                    .slip-info-col { flex: 1; display: flex; flex-direction: column; gap: 7px; }
                    .bvn-hero-box { background: #FEF9E7; border: 1.5px solid #D4AF37; border-radius: 8px; padding: 8px 12px; margin-bottom: 4px; }
                    .bvn-hero-label { font-size: 9px; font-weight: 800; color: #78350f; text-transform: uppercase; letter-spacing: 0.5px; }
                    .bvn-hero-val { font-size: 18px; font-weight: 900; color: #B45309; letter-spacing: 2px; }
                    .field-row { display: flex; flex-direction: column; border-bottom: 1px dashed #e2e8f0; padding-bottom: 4px; }
                    .field-label { font-size: 8.5px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 0.3px; }
                    .field-val { font-size: 12px; font-weight: 800; color: #0B192C; margin-top: 1px; }
                    .field-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
                    .slip-footer { background: #f8fafc; border-top: 1.5px solid #e2e8f0; padding: 10px 16px; display: flex; justify-content: space-between; align-items: center; font-size: 9px; color: #64748b; }
                    .seal-box { font-weight: 800; color: #0B192C; display: flex; align-items: center; gap: 4px; }
                </style>
            </head>
            <body>
                <div class="slip-container">
                    <div class="watermark">NIBSS BVN VERIFIED</div>
                    <div class="slip-header">
                        <div class="slip-country">FEDERAL REPUBLIC OF NIGERIA</div>
                        <div class="slip-title">BANK VERIFICATION NUMBER (BVN) ENROLMENT SLIP</div>
                        <div class="slip-sub">NIBSS CENTRAL REPOSITORY • OFFICIAL IDENTITY RECORD</div>
                    </div>
                    <div class="slip-body">
                        <div class="slip-photo-col">
                            <div class="photo-frame">
                                ${photoSrc ? `<img src="${photoSrc}" class="photo-img" />` : `<div class="photo-placeholder">${fullName.charAt(0)}</div>`}
                            </div>
                            <div class="verified-badge">✓ ACTIVE RECORD</div>
                        </div>
                        <div class="slip-info-col">
                            <div class="bvn-hero-box">
                                <div class="bvn-hero-label">Bank Verification Number (BVN)</div>
                                <div class="bvn-hero-val">${bvnNum}</div>
                            </div>
                            <div class="field-row">
                                <div class="field-label">Full Name (Surname First)</div>
                                <div class="field-val" style="text-transform: uppercase;">${fullName}</div>
                            </div>
                            <div class="field-grid">
                                <div class="field-row">
                                    <div class="field-label">Date of Birth</div>
                                    <div class="field-val">${dob}</div>
                                </div>
                                <div class="field-row">
                                    <div class="field-label">Gender</div>
                                    <div class="field-val" style="text-transform: uppercase;">${gender}</div>
                                </div>
                            </div>
                            <div class="field-row">
                                <div class="field-label">Phone Number</div>
                                <div class="field-val">${phone}</div>
                            </div>
                        </div>
                    </div>
                    <div class="slip-footer">
                        <div>Abu-Mafhal Hub • Gateway ID: NIBSS-${Date.now().toString(36).toUpperCase()}</div>
                        <div class="seal-box">★ OFFICIAL VERIFIED RECORD</div>
                    </div>
                </div>
            </body>
            </html>
            `;

            if (Platform.OS === 'web') {
                const printWindow = window.open('', '_blank');
                if (printWindow) {
                    printWindow.document.write(html);
                    printWindow.document.close();
                    printWindow.print();
                }
            } else {
                await Print.printAsync({ html });
            }
        } catch (e: any) {
            showAlert("Print Error", e.message || "Failed to print slip.");
        }
    };

    let userPhotoUri: string | null = null;
    if (userDetails?.photo) {
        userPhotoUri = userDetails.photo.startsWith('data:') ? userDetails.photo : `data:image/jpeg;base64,${userDetails.photo}`;
    }

    const bvnReady = bvn.length === 11;

    return (
        <View style={styles.container}>
            <Stack.Screen options={{ headerShown: false }} />
            <StatusBar style="light" />

            <NinFlagshipHeader
                title="BVN Premium Slip"
                badge="HD PDF"
                icon="document-text"
                balance={userBalance}
                onGuidePress={guide.openGuide}
                walletRef={guide.registerTarget('wallet')}
                walletAnimStyle={guide.getSpotlightAnimStyle('wallet')}
                onHeaderLayout={(y) => { guide.headerBottomRef.current = y; }}
                steps={[
                    { n: '1', label: 'Enter BVN', done: bvnReady, active: !bvnReady },
                    { n: '2', label: 'Generate', done: Boolean(generatedPdf), active: bvnReady && !generatedPdf },
                    { n: '3', label: 'Download', done: Boolean(generatedPdf), active: Boolean(generatedPdf) },
                ]}
                progressRatio={generatedPdf ? 1 : bvnReady ? 0.68 : 0.34}
                progressComplete={Boolean(generatedPdf) || bvnReady}
                subBar={
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 }}>
                        <Text style={{ color: '#CBD5E1', fontSize: 11, fontWeight: '700' }}>
                            Official Electronic NIBSS Slip
                        </Text>
                        <TouchableOpacity
                            style={styles.noticeBadge}
                            onPress={() => setShowNoticeModal(true)}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="information-circle-outline" size={13} color="#FDE68A" style={{ marginRight: 3 }} />
                            <Text style={styles.noticeBadgeText}>Guidelines</Text>
                        </TouchableOpacity>
                    </View>
                }
            />

            <ScrollView
                ref={guide.scrollViewRef}
                onScroll={guide.handleScroll}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
                style={styles.content}
                contentContainerStyle={{
                    paddingBottom: guide.hasBottomTabBar ? Math.max(insets.bottom, 24) + 120 : 60,
                }}
            >
                {/* 3D Beveled Form Card */}
                <Animated.View
                    ref={guide.registerTarget('input')}
                    onLayout={guide.registerLayoutY('input')}
                    collapsable={false}
                    style={[styles.formCard, guide.getSpotlightAnimStyle('input')]}
                >
                    <View style={styles.labelRow}>
                        <Text style={styles.inputLabel}>TARGET 11-DIGIT BVN ({bvn.length}/11)</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <View style={{ backgroundColor: '#FEF9E7', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(212,175,55,0.45)' }}>
                                <Text style={{ fontSize: 10, fontWeight: '900', color: '#B45309' }}>Fee: ₦{servicePrice.toLocaleString()}</Text>
                            </View>
                        </View>
                    </View>
                    <View style={styles.inputRow}>
                        <Ionicons name="document-text-outline" size={19} color="#64748B" style={{ marginRight: 8 }} />
                        <TextInput
                            style={styles.input}
                            placeholder="Enter or paste 11-digit BVN"
                            placeholderTextColor="#94a3b8"
                            keyboardType="numeric"
                            value={bvn}
                            onChangeText={(t) => setBvn(cleanNigerianDigits(t, 'nin'))}
                        />
                        <TouchableOpacity
                            onPress={async () => {
                                try {
                                    const txt = await ExpoClipboard.getStringAsync();
                                    const cleaned = cleanNigerianDigits(txt, 'nin');
                                    if (cleaned) setBvn(cleaned);
                                } catch (_) {}
                            }}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 }}
                            activeOpacity={0.8}
                        >
                            <Ionicons name="clipboard-outline" size={12} color="#1D4ED8" />
                            <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>Paste</Text>
                        </TouchableOpacity>
                    </View>

                    <TouchableOpacity
                        onPress={handleGenerateSlip}
                        disabled={loading || !bvnReady}
                        activeOpacity={0.86}
                        style={{
                            borderRadius: 16,
                            overflow: 'hidden',
                            borderBottomWidth: 4,
                            borderBottomColor: (loading || !bvnReady) ? '#94A3B8' : '#F5A623',
                            opacity: (loading || !bvnReady) ? 0.65 : 1,
                        }}
                    >
                        <LinearGradient
                            colors={(loading || !bvnReady) ? ['#94A3B8', '#64748B'] : ['#060F29', '#0D1B3E', '#1D3E8A']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={{ height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                        >
                            {loading ? (
                                <ActivityIndicator color="#F5A623" size="small" />
                            ) : (
                                <>
                                    <Ionicons name="document-attach" size={17} color="#F5A623" />
                                    <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '900', letterSpacing: 0.4 }}>
                                        GENERATE SLIP • ₦{servicePrice.toLocaleString()}
                                    </Text>
                                </>
                            )}
                        </LinearGradient>
                    </TouchableOpacity>
                </Animated.View>

                {/* Generated Result Card */}
                {generatedPdf && (
                    <View style={styles.resultCard}>
                        <View style={styles.resultHeader}>
                            <Ionicons name="checkmark-circle" size={20} color="#10B981" />
                            <Text style={styles.resultHeaderText}>Slip Ready for Download</Text>
                        </View>

                        {/* User Identity Snapshot */}
                        {userDetails && (
                            <View style={styles.userSnapshot}>
                                {userPhotoUri ? (
                                    <Image source={{ uri: userPhotoUri }} style={styles.userPhoto} />
                                ) : (
                                    <View style={[styles.userPhoto, styles.photoPlaceholder]}>
                                        <Ionicons name="person" size={26} color="#94a3b8" />
                                    </View>
                                )}
                                <View style={{ flex: 1, marginLeft: 12 }}>
                                    <Text style={styles.userName} numberOfLines={1}>{`${userDetails.firstName || ''} ${userDetails.middleName || ''} ${userDetails.lastName || ''}`.trim() || userDetails.nameOnCard || 'BVN Holder'}</Text>
                                    <Text style={styles.userBvn}>BVN: {userDetails.bvn || bvn}</Text>
                                    {userDetails.phoneNumber ? (
                                        <Text style={styles.userDetailRow}>Phone: {userDetails.phoneNumber}</Text>
                                    ) : null}
                                    {userDetails.gender ? (
                                        <Text style={styles.userDetailRow}>Gender: {userDetails.gender}</Text>
                                    ) : null}
                                    {userDetails.birthday ? (
                                        <Text style={styles.userDetailRow}>DOB: {userDetails.birthday}</Text>
                                    ) : null}
                                </View>
                            </View>
                        )}

                        <View style={{ gap: 8, marginTop: 4 }}>
                            <View style={{ flexDirection: 'row', gap: 8 }}>
                                <TouchableOpacity style={[styles.downloadBtn, { flex: 1 }]} onPress={handleDownloadPdf} activeOpacity={0.8}>
                                    <Ionicons name="document-text" size={15} color="#0B192C" style={{ marginRight: 6 }} />
                                    <Text style={styles.downloadBtnText}>Download PDF</Text>
                                </TouchableOpacity>

                                <TouchableOpacity 
                                    style={[styles.downloadBtn, { flex: 1, backgroundColor: '#0B192C', borderWidth: 1, borderColor: '#D4AF37' }]} 
                                    onPress={handleDownloadPng} 
                                    activeOpacity={0.8}
                                >
                                    <Ionicons name="image" size={15} color="#D4AF37" style={{ marginRight: 6 }} />
                                    <Text style={[styles.downloadBtnText, { color: '#D4AF37' }]}>Download PNG</Text>
                                </TouchableOpacity>
                            </View>

                            <TouchableOpacity 
                                style={[styles.downloadBtn, { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#cbd5e1' }]} 
                                onPress={handlePrintSlip} 
                                activeOpacity={0.8}
                            >
                                <Ionicons name="print-outline" size={15} color="#0B192C" style={{ marginRight: 6 }} />
                                <Text style={[styles.downloadBtnText, { color: '#0B192C' }]}>Print Official Slip</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                )}

                {/* Track History Card */}
                <Animated.View
                    ref={guide.registerTarget('history')}
                    onLayout={guide.registerLayoutY('history')}
                    collapsable={false}
                    style={[styles.historyCard, guide.getSpotlightAnimStyle('history')]}
                >
                    <View style={styles.historyCardHeader}>
                        <View style={styles.historyIconBox}>
                            <Ionicons name="time-outline" size={18} color="#D4AF37" />
                        </View>
                        <View style={{ flex: 1, marginLeft: 10 }}>
                            <Text style={styles.historyTitle}>Slip History</Text>
                            <Text style={styles.historyDesc}>View past slips and re-download anytime.</Text>
                        </View>
                    </View>
                    <TouchableOpacity 
                        style={styles.historyBtn}
                        onPress={() => router.push('/(app)/bvn-services/history')}
                        activeOpacity={0.8}
                    >
                        <Text style={styles.historyBtnText}>Go to Slip History</Text>
                        <Ionicons name="arrow-forward" size={14} color="#0B192C" />
                    </TouchableOpacity>
                </Animated.View>

                {/* Guidelines Card */}
                <View style={styles.guidelinesCard}>
                    <View style={styles.guidelinesHeader}>
                        <Ionicons name="information-circle-outline" size={16} color="#64748b" />
                        <Text style={styles.guidelinesHeaderText}>Important Guidelines</Text>
                    </View>
                    <Text style={styles.guidelineItem}>• Ensure the 11-digit BVN format is correct.</Text>
                    <Text style={styles.guidelineItem}>• Failed generation due to provider error is automatically refunded.</Text>
                    <Text style={styles.guidelineItem}>• Download the PDF immediately after generation.</Text>
                </View>
            </ScrollView>

            {/* Terms Modal */}
            <Modal
                visible={showNoticeModal}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setShowNoticeModal(false)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <View style={styles.modalIconBox}>
                            <Ionicons name="document-text-outline" size={24} color="#D4AF37" />
                        </View>
                        <Text style={styles.modalTitle}>Important Notice</Text>
                        <Text style={styles.modalBody}>
                            You are generating an official <Text style={{ fontWeight: 'bold', color: '#0B192C' }}>BVN Premium Slip</Text> for the provided Bank Verification Number.
                        </Text>
                        
                        <View style={styles.calloutBox}>
                            <Text style={styles.calloutText}>
                                Your wallet will only be charged upon successful generation.
                            </Text>
                        </View>

                        <Text style={[styles.modalBody, { marginTop: 6 }]}>
                            Once generated, download the PDF immediately or access it from your Slip History.
                        </Text>

                        <TouchableOpacity
                            style={styles.modalBtn}
                            onPress={() => setShowNoticeModal(false)}
                            activeOpacity={0.8}
                        >
                            <Text style={styles.modalBtnText}>I Understand</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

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
    container: { flex: 1, backgroundColor: '#F1F5F9' },
    headerGradient: { paddingHorizontal: 16, borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
    headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    backButton: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
    noticeBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(245, 166, 35, 0.2)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(245, 166, 35, 0.45)' },
    noticeBadgeText: { color: '#FDE68A', fontSize: 10.5, fontWeight: '800' },
    titleText: { color: '#ffffff', fontSize: 18, fontWeight: '900' },
    subText: { color: '#94a3b8', fontSize: 11, marginTop: 1 },
    content: { flex: 1, paddingHorizontal: 14, paddingTop: 14 },
    formCard: { backgroundColor: '#ffffff', borderRadius: 22, padding: 16, borderWidth: 1, borderBottomWidth: 4, borderColor: '#CBD5E1', marginBottom: 14, shadowColor: '#0F172A', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.07, shadowRadius: 12, elevation: 4 },
    labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    inputLabel: { fontSize: 10.5, fontWeight: '900', color: '#334155', letterSpacing: 0.4 },
    digitCounter: { fontSize: 10, fontWeight: '700', color: '#94a3b8' },
    inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: '#CBD5E1', borderRadius: 14, paddingHorizontal: 12, height: 50, marginBottom: 14, backgroundColor: '#F8FAFC' },
    input: { flex: 1, fontSize: 15, fontWeight: '800', color: '#0B192C', letterSpacing: 0.8 },
    btn: { backgroundColor: '#D4AF37', height: 48, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
    btnText: { color: '#0B192C', fontSize: 13, fontWeight: '800' },
    resultCard: { backgroundColor: '#ffffff', borderRadius: 22, padding: 16, borderWidth: 1, borderBottomWidth: 4, borderColor: '#F5A623', marginBottom: 14, shadowColor: '#0F172A', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.07, shadowRadius: 12, elevation: 4 },
    resultHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
    resultHeaderText: { fontSize: 13, fontWeight: '800', color: '#10B981', marginLeft: 6 },
    userSnapshot: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8fafc', borderRadius: 10, padding: 10, marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0' },
    userPhoto: { width: 54, height: 64, borderRadius: 6, backgroundColor: '#e2e8f0' },
    photoPlaceholder: { alignItems: 'center', justifyContent: 'center' },
    userName: { fontSize: 13, fontWeight: '800', color: '#0B192C' },
    userBvn: { fontSize: 11, fontWeight: '700', color: '#B45309', marginTop: 1 },
    userDetailRow: { fontSize: 10, color: '#64748b', marginTop: 1 },
    downloadBtn: { backgroundColor: '#D4AF37', height: 40, paddingHorizontal: 16, borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
    downloadBtnText: { color: '#0B192C', fontSize: 12, fontWeight: '800' },
    historyCard: { backgroundColor: '#ffffff', borderRadius: 20, padding: 14, borderWidth: 1, borderBottomWidth: 4, borderColor: '#CBD5E1', marginBottom: 14 },
    historyCardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
    historyIconBox: { width: 30, height: 30, borderRadius: 8, backgroundColor: '#FEF9E7', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(212,175,55,0.25)' },
    historyTitle: { fontSize: 12, fontWeight: '800', color: '#0B192C' },
    historyDesc: { fontSize: 10, color: '#64748b', marginTop: 1 },
    historyBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#FEF9E7', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)' },
    historyBtnText: { fontSize: 11, fontWeight: '700', color: '#0B192C' },
    guidelinesCard: { backgroundColor: '#ffffff', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#f1f5f9' },
    guidelinesHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
    guidelinesHeaderText: { fontSize: 11, fontWeight: '800', color: '#475569', marginLeft: 4 },
    guidelineItem: { fontSize: 10, color: '#64748b', lineHeight: 15, marginBottom: 3 },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', alignItems: 'center', padding: 20 },
    modalCard: { width: '100%', maxWidth: 360, backgroundColor: '#ffffff', borderRadius: 16, padding: 16, alignItems: 'center' },
    modalIconBox: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FEF9E7', alignItems: 'center', justifyContent: 'center', marginBottom: 8, borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)' },
    modalTitle: { fontSize: 16, fontWeight: '900', color: '#0B192C', marginBottom: 4 },
    modalBody: { fontSize: 11, color: '#475569', textAlign: 'center', lineHeight: 16 },
    calloutBox: { backgroundColor: '#FEF9E7', borderWidth: 1, borderColor: 'rgba(212,175,55,0.3)', borderRadius: 8, padding: 8, marginVertical: 8, width: '100%' },
    calloutText: { fontSize: 10, fontWeight: '700', color: '#B45309', textAlign: 'center', lineHeight: 14 },
    modalBtn: { backgroundColor: '#0B192C', width: '100%', height: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
    modalBtnText: { color: '#D4AF37', fontSize: 12, fontWeight: '800' },
});
