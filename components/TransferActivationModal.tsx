import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    View,
    Text,
    Modal,
    StyleSheet,
    TouchableOpacity,
    TextInput,
    ScrollView,
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { supabase } from '../services/supabase';
import { cleanNigerianDigits } from './nin/NinSpotlightGuide';

interface TransferActivationModalProps {
    visible: boolean;
    userId: string;
    initialName?: string;
    initialEmail?: string;
    onClose: () => void;
    onSubmitted: () => void;
}

const T = {
    bg: '#F4F7FB',
    surface: '#FFFFFF',
    surfaceSoft: '#F8FAFC',
    lockedBg: '#F1F5F9',
    border: '#E2E8F0',
    borderStrong: '#CBD5E1',
    obsidian: '#050B18',
    navy: '#0B1736',
    royal: '#152C6B',
    gold: '#F5A623',
    goldBright: '#FBBF24',
    goldDark: '#D97706',
    goldDeep: '#92400E',
    goldSoft: '#FFFBEB',
    goldBorder: '#FDE68A',
    emerald: '#10B981',
    emeraldDark: '#059669',
    emeraldSoft: '#ECFDF5',
    sky: '#0284C7',
    skySoft: '#E0F2FE',
    danger: '#DC2626',
    dangerSoft: '#FEF2F2',
    ink: '#0A1328',
    inkSub: '#475569',
    inkMuted: '#64748B',
};

const STEPS = [
    { id: 1, title: 'Identity', icon: 'shield-checkmark' as const },
    { id: 2, title: 'Profile', icon: 'briefcase' as const },
    { id: 3, title: 'Address', icon: 'home' as const },
    { id: 4, title: 'Security', icon: 'lock-closed' as const },
];

const PURPOSE_PRESETS = [
    'Personal Support & Utilities',
    'Business & Vendor Payments',
    'Family Upkeep & Transfers',
    'Merchant Settlement',
];

const VOLUME_PRESETS = [
    '₦100k - ₦500k',
    '₦500k - ₦2M',
    '₦2M - ₦5M',
    '₦5M+',
];

const AVG_AMOUNT_PRESETS = [
    '₦5k - ₦20k',
    '₦20k - ₦100k',
    '₦100k - ₦500k',
    '₦500k+',
];

const FREQUENCY_PRESETS = [
    '1 - 5 / day',
    '6 - 20 / day',
    '20+ / day',
];

const SOURCE_PRESETS = [
    'Salary / Wages',
    'Business / Trading',
    'Freelance / Tech',
    'Savings / Investments',
];

const RELATIONSHIP_PRESETS = ['Sibling', 'Spouse', 'Parent', 'Business Partner', 'Relative'];

function maskSensitiveId(val: string): string {
    const clean = String(val || '').trim();
    if (clean.length <= 6) return clean;
    return `${clean.slice(0, 3)}•••••${clean.slice(-3)}`;
}

// Reusable Modern Locked or Editable Neo-Bank Field
function ModernField({
    label,
    required,
    icon,
    value,
    displayValue,
    onChangeText,
    placeholder,
    locked,
    keyboardType,
    maxLength,
    autoCapitalize,
    badgeText,
}: {
    label: string;
    required?: boolean;
    icon: keyof typeof Ionicons.glyphMap;
    value: string;
    displayValue?: string;
    onChangeText?: (t: string) => void;
    placeholder?: string;
    locked?: boolean;
    keyboardType?: any;
    maxLength?: number;
    autoCapitalize?: any;
    badgeText?: string;
}) {
    const [focused, setFocused] = useState(false);

    return (
        <View style={s.fieldWrap}>
            <View style={s.fieldLabelRow}>
                <Text style={s.fieldLabel}>
                    {label}
                    {required ? <Text style={{ color: T.danger }}> *</Text> : null}
                </Text>
                {locked ? (
                    <View style={s.lockedBadge}>
                        <Ionicons name="lock-closed" size={9.5} color="#065F46" />
                        <Text style={s.lockedBadgeTxt}>VERIFIED &amp; LOCKED</Text>
                    </View>
                ) : badgeText ? (
                    <View style={s.optionalPill}>
                        <Text style={s.optionalPillTxt}>{badgeText}</Text>
                    </View>
                ) : null}
            </View>

            <View
                style={[
                    s.inputContainer,
                    locked && s.inputContainerLocked,
                    !locked && focused && s.inputContainerFocused,
                ]}
            >
                <View style={[s.inputIconSq, locked && s.inputIconSqLocked]}>
                    <Ionicons
                        name={locked ? 'shield-checkmark' : icon}
                        size={16}
                        color={locked ? T.emeraldDark : focused ? T.navy : T.inkMuted}
                    />
                </View>

                {locked ? (
                    <Text style={s.lockedValueTxt} numberOfLines={1}>
                        {displayValue || value}
                    </Text>
                ) : (
                    <TextInput
                        style={s.textInput}
                        value={value}
                        onChangeText={onChangeText}
                        placeholder={placeholder}
                        placeholderTextColor="#94A3B8"
                        keyboardType={keyboardType}
                        maxLength={maxLength}
                        autoCapitalize={autoCapitalize}
                        onFocus={() => setFocused(true)}
                        onBlur={() => setFocused(false)}
                    />
                )}

                {locked ? (
                    <View style={s.lockTrailingPill}>
                        <Ionicons name="lock-closed" size={12} color={T.emeraldDark} />
                    </View>
                ) : value ? (
                    <TouchableOpacity onPress={() => onChangeText?.('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <Ionicons name="close-circle" size={17} color="#94A3B8" />
                    </TouchableOpacity>
                ) : null}
            </View>
        </View>
    );
}

export default function TransferActivationModal({
    visible,
    userId,
    initialName = '',
    initialEmail = '',
    onClose,
    onSubmitted,
}: TransferActivationModalProps) {
    const [step, setStep] = useState<number>(1);
    const [loadingProfile, setLoadingProfile] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [submittedSuccess, setSubmittedSuccess] = useState(false);
    const [errorBanner, setErrorBanner] = useState<string | null>(null);

    const scrollRef = useRef<ScrollView | null>(null);
    const progressAnim = useRef(new Animated.Value(0.25)).current;

    // Locked flags for fields auto-pulled from verified Profile / KYC
    const [locked, setLocked] = useState({
        fullName: false,
        phone: false,
        email: false,
        bvn: false,
        idNumber: false,
        address: false,
        city: false,
        stateName: false,
    });

    // Step 1: Account Type & Verified Identity
    const [accountCategory, setAccountCategory] = useState<'Individual' | 'Corporate'>('Individual');
    const [fullName, setFullName] = useState(initialName);
    const [phone, setPhone] = useState('');
    const [email, setEmail] = useState(initialEmail);
    const [bvn, setBvn] = useState('');

    // Step 2: Occupation, Financial Profile & Settlement Bank
    const [occupation, setOccupation] = useState('');
    const [employerBusinessName, setEmployerBusinessName] = useState('');
    const [cacNumber, setCacNumber] = useState('');
    const [purpose, setPurpose] = useState('Personal Support & Utilities');
    const [monthlyVolume, setMonthlyVolume] = useState('₦100k - ₦500k');
    const [averageAmount, setAverageAmount] = useState('₦20k - ₦100k');
    const [dailyFrequency, setDailyFrequency] = useState('1 - 5 / day');
    const [sourceOfFunds, setSourceOfFunds] = useState('Salary / Wages');
    const [originatingBank, setOriginatingBank] = useState('');
    const [destinationBank, setDestinationBank] = useState('');
    const [destinationAccountNumber, setDestinationAccountNumber] = useState('');
    const [destinationAccountName, setDestinationAccountName] = useState('');

    // Step 3: Residential Address & Next of Kin
    const [address, setAddress] = useState('');
    const [city, setCity] = useState('');
    const [stateName, setStateName] = useState('');
    const [landmark, setLandmark] = useState('');
    const [nextOfKinName, setNextOfKinName] = useState('');
    const [nextOfKinRelationship, setNextOfKinRelationship] = useState('Sibling');
    const [nextOfKinPhone, setNextOfKinPhone] = useState('');
    const [nextOfKinAddress, setNextOfKinAddress] = useState('');

    // Step 4: Government ID, Security Word & Declarations
    const [idType, setIdType] = useState('NIN');
    const [idNumber, setIdNumber] = useState('');
    const [securitySecretWord, setSecuritySecretWord] = useState('');
    const [notPepConfirmed, setNotPepConfirmed] = useState(true);
    const [amlAgreed, setAmlAgreed] = useState(true);

    // Animate top progress bar cleanly
    useEffect(() => {
        Animated.spring(progressAnim, {
            toValue: step / 4,
            friction: 8,
            tension: 60,
            useNativeDriver: false,
        }).start();
    }, [step, progressAnim]);

    // Auto-fetch verified profile, KYC submission & virtual account when modal opens — AND LOCK verified fields!
    const loadVerifiedUserInfo = useCallback(async () => {
        if (!userId) return;
        setLoadingProfile(true);
        setErrorBanner(null);

        try {
            const [{ data: authRes }, { data: prof }, { data: kycRow }, { data: vaRow }] = await Promise.all([
                supabase.auth.getUser().catch(() => ({ data: { user: null } })),
                supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
                supabase
                    .from('kyc_requests')
                    .select('document_type, document_number, admin_note, status')
                    .eq('user_id', userId)
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .maybeSingle()
                    .then((r) => r, () => ({ data: null })),
                supabase
                    .from('virtual_accounts')
                    .select('bank_name, account_name')
                    .eq('user_id', userId)
                    .limit(1)
                    .maybeSingle()
                    .then((r) => r, () => ({ data: null })),
            ]);

            // Parse kyc admin_note JSON safely if present
            let kycMeta: Record<string, any> = {};
            if (kycRow?.admin_note) {
                try {
                    kycMeta = typeof kycRow.admin_note === 'string' ? JSON.parse(kycRow.admin_note) : kycRow.admin_note;
                } catch {}
            }

            const resolvedName = String(prof?.full_name || initialName || '').trim();
            const resolvedPhone = String(prof?.phone || prof?.whatsapp_number || '').trim();
            const resolvedEmail = String(prof?.email || authRes?.user?.email || initialEmail || '').trim();
            const resolvedBvn = String(prof?.bvn || kycMeta?.bvn || '').replace(/\D/g, '').slice(0, 11);
            const resolvedNin = String(prof?.nin || kycMeta?.nin || '').replace(/\D/g, '').slice(0, 11);
            const resolvedAddr = String(prof?.address || kycMeta?.address || '').trim();
            const resolvedCity = String(prof?.city || prof?.lga || kycMeta?.lga || kycMeta?.city || '').trim();
            const resolvedState = String(prof?.state || kycMeta?.state || '').trim();

            if (resolvedName) setFullName(resolvedName);
            if (resolvedPhone) setPhone(resolvedPhone);
            if (resolvedEmail) setEmail(resolvedEmail);
            if (resolvedBvn.length === 11) setBvn(resolvedBvn);

            if (resolvedNin.length === 11) {
                setIdType('NIN');
                setIdNumber(resolvedNin);
            } else if (resolvedBvn.length === 11) {
                setIdType('BVN');
                setIdNumber(resolvedBvn);
            }

            if (resolvedAddr) setAddress(resolvedAddr);
            if (resolvedCity) setCity(resolvedCity);
            if (resolvedState) setStateName(resolvedState);

            if (vaRow?.bank_name && !originatingBank) {
                setOriginatingBank(String(vaRow.bank_name));
            }
            if (resolvedName && !destinationAccountName) {
                setDestinationAccountName(resolvedName.toUpperCase());
            }

            setLocked({
                fullName: Boolean(resolvedName),
                phone: Boolean(resolvedPhone.replace(/\D/g, '').length >= 10),
                email: Boolean(resolvedEmail && resolvedEmail.includes('@')),
                bvn: resolvedBvn.length === 11,
                idNumber: resolvedNin.length === 11 || resolvedBvn.length === 11,
                address: Boolean(resolvedAddr.length >= 4),
                city: Boolean(resolvedCity.length >= 2),
                stateName: Boolean(resolvedState.length >= 2),
            });
        } catch (err) {
            console.warn('TransferActivationModal profile sync warning:', err);
        } finally {
            setLoadingProfile(false);
        }
    }, [userId, initialName, initialEmail]);

    useEffect(() => {
        if (visible && userId) {
            setStep(1);
            setSubmittedSuccess(false);
            setErrorBanner(null);
            loadVerifiedUserInfo();
        }
    }, [visible, userId, loadVerifiedUserInfo]);

    const scrollToTop = () => {
        scrollRef.current?.scrollTo({ y: 0, animated: true });
    };

    const validateStep = (targetStep: number): string | null => {
        if (targetStep === 1) {
            if (!fullName.trim()) return 'Full Legal Name is required.';
            if (phone.replace(/\D/g, '').length < 10) return 'A valid 11-digit phone number is required.';
            if (bvn.trim() && bvn.replace(/\D/g, '').length !== 11) return 'BVN must be exactly 11 digits.';
            return null;
        }
        if (targetStep === 2) {
            if (!occupation.trim()) return 'Please enter your Occupation / Nature of Work.';
            if (!employerBusinessName.trim()) return 'Please enter your Employer or Business Name.';
            if (!purpose.trim()) return 'Please specify the primary purpose of transfers.';
            if (!sourceOfFunds.trim()) return 'Please specify your primary source of funds.';
            if (destinationAccountNumber.trim() && destinationAccountNumber.replace(/\D/g, '').length !== 10) {
                return 'Destination NUBAN account number must be 10 digits if entered.';
            }
            return null;
        }
        if (targetStep === 3) {
            if (!address.trim()) return 'Residential street address is required.';
            if (!city.trim()) return 'City / LGA is required.';
            if (!stateName.trim()) return 'State is required.';
            if (!nextOfKinName.trim()) return 'Next of Kin full legal name is required.';
            if (nextOfKinPhone.replace(/\D/g, '').length < 10) return 'A valid Next of Kin phone number is required.';
            return null;
        }
        if (targetStep === 4) {
            if (!idNumber.trim()) return 'Government ID / Document Number is required.';
            if (!amlAgreed) return 'Please accept the AML/CFT compliance declaration to submit.';
            return null;
        }
        return null;
    };

    const handleNextStep = () => {
        const err = validateStep(step);
        if (err) {
            setErrorBanner(err);
            if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
            scrollToTop();
            return;
        }
        setErrorBanner(null);
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setStep((sPrev) => Math.min(4, sPrev + 1));
        scrollToTop();
    };

    const handlePrevStep = () => {
        setErrorBanner(null);
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setStep((sPrev) => Math.max(1, sPrev - 1));
        scrollToTop();
    };

    const handleSubmit = async () => {
        for (let idx = 1; idx <= 4; idx++) {
            const err = validateStep(idx);
            if (err) {
                setStep(idx);
                setErrorBanner(err);
                if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
                scrollToTop();
                return;
            }
        }

        setSubmitting(true);
        setErrorBanner(null);

        try {
            const cleanPhone = cleanNigerianDigits(phone, 'phone') || phone.trim();
            const cleanNokPhone = cleanNigerianDigits(nextOfKinPhone, 'phone') || nextOfKinPhone.trim();

            const basePayload = {
                user_id: userId,
                full_name: fullName.trim(),
                phone: cleanPhone,
                email: email.trim(),
                occupation: occupation.trim(),
                employer_business_name: employerBusinessName.trim(),
                cac_number: cacNumber.trim() || null,
                purpose: purpose.trim(),
                estimated_monthly_volume: monthlyVolume.trim(),
                average_transfer_amount: averageAmount.trim(),
                source_of_funds: sourceOfFunds.trim(),
                originating_bank: originatingBank.trim() || 'Commercial Bank',
                residential_address: address.trim(),
                city: city.trim(),
                state: stateName.trim(),
                nearest_landmark: landmark.trim() || null,
                next_of_kin_name: nextOfKinName.trim(),
                next_of_kin_relationship: nextOfKinRelationship.trim(),
                next_of_kin_phone: cleanNokPhone,
                id_type: idType.trim(),
                id_number: idNumber.trim(),
                aml_agreement: true,
                status: 'pending',
            };

            const fullPayload = {
                ...basePayload,
                account_category: accountCategory,
                bvn: bvn.replace(/\D/g, '') || null,
                destination_bank: destinationBank.trim() || null,
                destination_account_number: destinationAccountNumber.replace(/\D/g, '') || null,
                destination_account_name: destinationAccountName.trim() || null,
                daily_transfer_frequency: dailyFrequency,
                next_of_kin_address: nextOfKinAddress.trim() || null,
                security_secret_word: securitySecretWord.trim() || null,
                pep_declared: !notPepConfirmed,
            };

            let { error: reqError } = await supabase.from('transfer_activation_requests').insert(fullPayload);
            if (reqError && reqError.message && (reqError.message.includes('column') || reqError.code === '42703')) {
                const retry = await supabase.from('transfer_activation_requests').insert(basePayload);
                reqError = retry.error;
            }
            if (reqError) throw reqError;

            await supabase
                .from('profiles')
                .update({
                    transfer_status: 'pending',
                    transfer_approved: false,
                })
                .eq('id', userId);

            if (Platform.OS !== 'web') {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            }
            setSubmittedSuccess(true);
        } catch (err: any) {
            setErrorBanner(err?.message || 'Unable to submit application. Please check connection and retry.');
            scrollToTop();
        } finally {
            setSubmitting(false);
        }
    };

    const lockedCount = Object.values(locked).filter(Boolean).length;

    return (
        <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.backdrop}>
                <View style={s.sheet}>
                    {/* ── 3D ROYAL NAVY & GOLD EXECUTIVE HEADER ── */}
                    <LinearGradient colors={[T.obsidian, T.navy, T.royal]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.header}>
                        <View pointerEvents="none" style={s.headerOrb} />
                        <View style={s.dragHandle} />

                        <View style={s.headerTopRow}>
                            <LinearGradient colors={['#FBBF24', '#F59E0B', '#D97706']} style={s.headerIconSq}>
                                <Ionicons name="shield-checkmark" size={20} color={T.obsidian} />
                            </LinearGradient>
                            <View style={{ flex: 1 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                    <Text style={s.headerTitle}>Transfer Activation</Text>
                                    <View style={s.tierPill}>
                                        <Text style={s.tierPillTxt}>TIER 3 COMPLIANCE</Text>
                                    </View>
                                </View>
                                <Text style={s.headerSub}>
                                    Step {step} of 4 • {STEPS[step - 1].title} • ABU MAFHAL LTD
                                </Text>
                            </View>
                            <TouchableOpacity onPress={onClose} style={s.closeBtn} activeOpacity={0.75}>
                                <Ionicons name="close" size={18} color="#FDE68A" />
                            </TouchableOpacity>
                        </View>

                        {/* Interactive 4-Step Progress Tracker */}
                        {!submittedSuccess && (
                            <View style={s.stepperWrap}>
                                <View style={s.stepPillsRow}>
                                    {STEPS.map((st) => {
                                        const isDone = step > st.id;
                                        const isActive = step === st.id;
                                        return (
                                            <TouchableOpacity
                                                key={st.id}
                                                onPress={() => {
                                                    if (st.id < step) {
                                                        setErrorBanner(null);
                                                        setStep(st.id);
                                                        scrollToTop();
                                                    }
                                                }}
                                                activeOpacity={st.id < step ? 0.75 : 1}
                                                style={[
                                                    s.stepPill,
                                                    isActive && s.stepPillActive,
                                                    isDone && s.stepPillDone,
                                                ]}
                                            >
                                                <Ionicons
                                                    name={isDone ? 'checkmark-circle' : st.icon}
                                                    size={12}
                                                    color={isDone ? '#4ADE80' : isActive ? T.obsidian : '#94A3B8'}
                                                />
                                                <Text
                                                    style={[
                                                        s.stepPillTxt,
                                                        isActive && s.stepPillTxtActive,
                                                        isDone && s.stepPillTxtDone,
                                                    ]}
                                                    numberOfLines={1}
                                                >
                                                    {st.title}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                                <View style={s.progressTrack}>
                                    <Animated.View
                                        style={[
                                            s.progressFill,
                                            {
                                                width: progressAnim.interpolate({
                                                    inputRange: [0, 1],
                                                    outputRange: ['0%', '100%'],
                                                }),
                                            },
                                        ]}
                                    />
                                </View>
                            </View>
                        )}
                    </LinearGradient>

                    {/* ── BODY CONTENT ── */}
                    {submittedSuccess ? (
                        <ScrollView contentContainerStyle={s.successWrap} showsVerticalScrollIndicator={false}>
                            <LinearGradient colors={['#10B981', '#059669']} style={s.successCircle}>
                                <Ionicons name="checkmark-done" size={40} color="#FFFFFF" />
                            </LinearGradient>
                            <Text style={s.successTitle}>Application Submitted! 🛡️</Text>
                            <Text style={s.successDesc}>
                                Your Transfer Activation Application has been received by the Compliance Team for audit. Once approved, a mandatory 24-hour anti-theft maturation buffer begins before bank &amp; member transfers unlock.
                            </Text>
                            <View style={s.successSummaryBox}>
                                <View style={s.successSummaryRow}>
                                    <Text style={s.successSummaryLbl}>Applicant</Text>
                                    <Text style={s.successSummaryVal}>{fullName}</Text>
                                </View>
                                <View style={s.successSummaryRow}>
                                    <Text style={s.successSummaryLbl}>Category</Text>
                                    <Text style={s.successSummaryVal}>{accountCategory}</Text>
                                </View>
                                <View style={s.successSummaryRow}>
                                    <Text style={s.successSummaryLbl}>Status</Text>
                                    <Text style={[s.successSummaryVal, { color: T.goldDark }]}>PENDING COMPLIANCE AUDIT</Text>
                                </View>
                            </View>
                            <TouchableOpacity onPress={onSubmitted} activeOpacity={0.86} style={{ width: '100%', marginTop: 18 }}>
                                <LinearGradient colors={[T.obsidian, T.navy, T.royal]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.bottomPrimaryGrad}>
                                    <Ionicons name="checkmark-circle" size={18} color={T.gold} />
                                    <Text style={s.bottomPrimaryTxt}>DONE • RETURN TO TRANSFER</Text>
                                </LinearGradient>
                            </TouchableOpacity>
                        </ScrollView>
                    ) : loadingProfile ? (
                        <View style={s.loadingWrap}>
                            <ActivityIndicator size="large" color={T.goldDark} />
                            <Text style={s.loadingTitle}>Syncing Verified KYC Profile...</Text>
                            <Text style={s.loadingSub}>Locking your verified identity records securely</Text>
                        </View>
                    ) : (
                        <>
                            <ScrollView
                                ref={scrollRef}
                                style={s.scrollArea}
                                contentContainerStyle={s.scrollContent}
                                showsVerticalScrollIndicator={false}
                                keyboardShouldPersistTaps="handled"
                            >
                                {/* Auto-Sync Security Notice */}
                                {lockedCount > 0 && step === 1 && (
                                    <View style={s.autoSyncBanner}>
                                        <View style={s.autoSyncIcon}>
                                            <Ionicons name="lock-closed" size={15} color="#065F46" />
                                        </View>
                                        <View style={{ flex: 1 }}>
                                            <Text style={s.autoSyncTitle}>
                                                {lockedCount} Verified Profile Fields Auto-Locked 🔒
                                            </Text>
                                            <Text style={s.autoSyncSub}>
                                                Your verified identity details were pulled securely from your KYC record and locked to prevent tampering.
                                            </Text>
                                        </View>
                                    </View>
                                )}

                                {/* Inline Validation Error Banner */}
                                {errorBanner && (
                                    <View style={s.errorBanner}>
                                        <Ionicons name="alert-circle" size={17} color={T.danger} />
                                        <Text style={s.errorBannerTxt}>{errorBanner}</Text>
                                        <TouchableOpacity onPress={() => setErrorBanner(null)}>
                                            <Ionicons name="close" size={16} color="#991B1B" />
                                        </TouchableOpacity>
                                    </View>
                                )}

                                {/* ════════ STEP 1: ACCOUNT CATEGORY & VERIFIED IDENTITY ════════ */}
                                {step === 1 && (
                                    <View style={s.stepCard}>
                                        <View style={s.cardHeadingRow}>
                                            <LinearGradient colors={[T.navy, T.royal]} style={s.cardHeadingSq}>
                                                <Ionicons name="person" size={16} color={T.gold} />
                                            </LinearGradient>
                                            <View style={{ flex: 1 }}>
                                                <Text style={s.cardHeadingTitle}>1. Verified Account Identity</Text>
                                                <Text style={s.cardHeadingSub}>Choose operating category &amp; confirm locked records</Text>
                                            </View>
                                        </View>

                                        <Text style={s.fieldLabel}>Account Operating Category <Text style={{ color: T.danger }}>*</Text></Text>
                                        <View style={s.categoryGrid}>
                                            {([
                                                { id: 'Individual', title: 'Individual', sub: 'Personal Wallet', icon: 'person' as const },
                                                { id: 'Corporate', title: 'Corporate', sub: 'Business / Agent', icon: 'business' as const },
                                            ] as const).map((cat) => {
                                                const active = accountCategory === cat.id;
                                                return (
                                                    <TouchableOpacity
                                                        key={cat.id}
                                                        onPress={() => {
                                                            setAccountCategory(cat.id);
                                                            if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                                                        }}
                                                        style={[s.categoryTile, active && s.categoryTileActive]}
                                                        activeOpacity={0.8}
                                                    >
                                                        <View style={[s.catIconCircle, active && s.catIconCircleActive]}>
                                                            <Ionicons name={cat.icon} size={16} color={active ? T.obsidian : T.inkSub} />
                                                        </View>
                                                        <View style={{ flex: 1 }}>
                                                            <Text style={[s.catTitle, active && s.catTitleActive]}>{cat.title}</Text>
                                                            <Text style={[s.catSub, active && { color: '#CBD5E1' }]}>{cat.sub}</Text>
                                                        </View>
                                                        {active && <Ionicons name="checkmark-circle" size={18} color={T.gold} />}
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </View>

                                        <ModernField
                                            label="Full Legal Name"
                                            required
                                            icon="person-outline"
                                            value={fullName}
                                            onChangeText={setFullName}
                                            placeholder="Full legal name"
                                            locked={locked.fullName}
                                        />

                                        <ModernField
                                            label="Verified Phone Number"
                                            required
                                            icon="call-outline"
                                            value={phone}
                                            onChangeText={(t) => setPhone(cleanNigerianDigits(t, 'phone'))}
                                            placeholder="08012345678"
                                            keyboardType="phone-pad"
                                            maxLength={14}
                                            locked={locked.phone}
                                        />

                                        <ModernField
                                            label="Verified Email Address"
                                            icon="mail-outline"
                                            value={email}
                                            onChangeText={setEmail}
                                            placeholder="you@example.com"
                                            keyboardType="email-address"
                                            autoCapitalize="none"
                                            locked={locked.email}
                                        />

                                        <ModernField
                                            label="Bank Verification Number (BVN)"
                                            icon="finger-print-outline"
                                            value={bvn}
                                            displayValue={maskSensitiveId(bvn)}
                                            onChangeText={(t) => setBvn(t.replace(/\D/g, '').slice(0, 11))}
                                            placeholder="11-digit BVN (Optional if unlinked)"
                                            keyboardType="number-pad"
                                            maxLength={11}
                                            locked={locked.bvn}
                                            badgeText="11 DIGITS"
                                        />
                                    </View>
                                )}

                                {/* ════════ STEP 2: OCCUPATION, FINANCIAL PROFILE & SETTLEMENT ════════ */}
                                {step === 2 && (
                                    <View style={s.stepCard}>
                                        <View style={s.cardHeadingRow}>
                                            <LinearGradient colors={['#F59E0B', '#D97706']} style={s.cardHeadingSq}>
                                                <Ionicons name="briefcase" size={16} color={T.obsidian} />
                                            </LinearGradient>
                                            <View style={{ flex: 1 }}>
                                                <Text style={s.cardHeadingTitle}>2. Financial &amp; Work Profile</Text>
                                                <Text style={s.cardHeadingSub}>Helps compliance set optimal transfer limits</Text>
                                            </View>
                                        </View>

                                        <ModernField
                                            label="Occupation / Profession"
                                            required
                                            icon="briefcase-outline"
                                            value={occupation}
                                            onChangeText={setOccupation}
                                            placeholder="e.g. Trader, Civil Servant, Engineer"
                                        />

                                        <ModernField
                                            label="Employer / Business Name"
                                            required
                                            icon="storefront-outline"
                                            value={employerBusinessName}
                                            onChangeText={setEmployerBusinessName}
                                            placeholder="e.g. Abu Mafhal Enterprises or Ministry"
                                        />

                                        <ModernField
                                            label="CAC Registration Number"
                                            icon="document-text-outline"
                                            value={cacNumber}
                                            onChangeText={setCacNumber}
                                            placeholder="e.g. RC-8979939 or BN-1234567"
                                            autoCapitalize="characters"
                                            badgeText="OPTIONAL"
                                        />

                                        <Text style={s.fieldLabel}>Primary Source of Funds <Text style={{ color: T.danger }}>*</Text></Text>
                                        <View style={s.chipWrap}>
                                            {SOURCE_PRESETS.map((src) => {
                                                const active = sourceOfFunds === src;
                                                return (
                                                    <TouchableOpacity
                                                        key={src}
                                                        onPress={() => setSourceOfFunds(src)}
                                                        style={[s.selectChip, active && s.selectChipActive]}
                                                        activeOpacity={0.78}
                                                    >
                                                        <Text style={[s.selectChipTxt, active && s.selectChipTxtActive]}>{src}</Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </View>

                                        <Text style={s.fieldLabel}>Primary Purpose of Transfers <Text style={{ color: T.danger }}>*</Text></Text>
                                        <View style={s.chipWrap}>
                                            {PURPOSE_PRESETS.map((p) => {
                                                const active = purpose === p;
                                                return (
                                                    <TouchableOpacity
                                                        key={p}
                                                        onPress={() => setPurpose(p)}
                                                        style={[s.selectChip, active && s.selectChipActive]}
                                                        activeOpacity={0.78}
                                                    >
                                                        <Text style={[s.selectChipTxt, active && s.selectChipTxtActive]}>{p}</Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </View>

                                        <Text style={s.fieldLabel}>Estimated Monthly Volume</Text>
                                        <View style={s.chipWrap}>
                                            {VOLUME_PRESETS.map((v) => {
                                                const active = monthlyVolume === v;
                                                return (
                                                    <TouchableOpacity
                                                        key={v}
                                                        onPress={() => setMonthlyVolume(v)}
                                                        style={[s.selectChip, active && s.selectChipActive]}
                                                        activeOpacity={0.78}
                                                    >
                                                        <Text style={[s.selectChipTxt, active && s.selectChipTxtActive]}>{v}</Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </View>

                                        <Text style={s.fieldLabel}>Average per Transfer</Text>
                                        <View style={s.chipWrap}>
                                            {AVG_AMOUNT_PRESETS.map((a) => {
                                                const active = averageAmount === a;
                                                return (
                                                    <TouchableOpacity
                                                        key={a}
                                                        onPress={() => setAverageAmount(a)}
                                                        style={[s.selectChip, active && s.selectChipActive]}
                                                        activeOpacity={0.78}
                                                    >
                                                        <Text style={[s.selectChipTxt, active && s.selectChipTxtActive]}>{a}</Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </View>

                                        <Text style={s.fieldLabel}>Expected Daily Frequency</Text>
                                        <View style={s.chipWrap}>
                                            {FREQUENCY_PRESETS.map((f) => {
                                                const active = dailyFrequency === f;
                                                return (
                                                    <TouchableOpacity
                                                        key={f}
                                                        onPress={() => setDailyFrequency(f)}
                                                        style={[s.selectChip, active && s.selectChipActive]}
                                                        activeOpacity={0.78}
                                                    >
                                                        <Text style={[s.selectChipTxt, active && s.selectChipTxtActive]}>{f}</Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </View>

                                        <View style={s.subDivider} />
                                        <Text style={s.subSectionLabel}>SETTLEMENT BANK DETAILS (OPTIONAL)</Text>

                                        <ModernField
                                            label="Primary Originating Bank"
                                            icon="business-outline"
                                            value={originatingBank}
                                            onChangeText={setOriginatingBank}
                                            placeholder="e.g. OPay, Moniepoint, GTBank"
                                        />

                                        <ModernField
                                            label="Primary Destination Bank"
                                            icon="card-outline"
                                            value={destinationBank}
                                            onChangeText={setDestinationBank}
                                            placeholder="e.g. Access Bank, Zenith, PalmPay"
                                        />

                                        <ModernField
                                            label="Destination Account Number (10-Digit NUBAN)"
                                            icon="keypad-outline"
                                            value={destinationAccountNumber}
                                            onChangeText={(t) => setDestinationAccountNumber(t.replace(/\D/g, '').slice(0, 10))}
                                            placeholder="0123456789"
                                            keyboardType="number-pad"
                                            maxLength={10}
                                        />

                                        <ModernField
                                            label="Destination Account Name"
                                            icon="person-circle-outline"
                                            value={destinationAccountName}
                                            onChangeText={setDestinationAccountName}
                                            placeholder="Account holder full name"
                                        />
                                    </View>
                                )}

                                {/* ════════ STEP 3: RESIDENTIAL ADDRESS & NEXT OF KIN ════════ */}
                                {step === 3 && (
                                    <View style={s.stepCard}>
                                        <View style={s.cardHeadingRow}>
                                            <LinearGradient colors={['#0EA5E9', '#0284C7']} style={s.cardHeadingSq}>
                                                <Ionicons name="home" size={16} color="#FFFFFF" />
                                            </LinearGradient>
                                            <View style={{ flex: 1 }}>
                                                <Text style={s.cardHeadingTitle}>3. Address &amp; Next of Kin</Text>
                                                <Text style={s.cardHeadingSub}>Verified KYC address fields are locked automatically</Text>
                                            </View>
                                        </View>

                                        <ModernField
                                            label="Residential Street Address"
                                            required
                                            icon="location-outline"
                                            value={address}
                                            onChangeText={setAddress}
                                            placeholder="e.g. Plot 124, Zoo Road"
                                            locked={locked.address}
                                        />

                                        <View style={s.twoColRow}>
                                            <View style={{ flex: 1 }}>
                                                <ModernField
                                                    label="City / LGA"
                                                    required
                                                    icon="map-outline"
                                                    value={city}
                                                    onChangeText={setCity}
                                                    placeholder="e.g. Kano"
                                                    locked={locked.city}
                                                />
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <ModernField
                                                    label="State"
                                                    required
                                                    icon="flag-outline"
                                                    value={stateName}
                                                    onChangeText={setStateName}
                                                    placeholder="e.g. Kano State"
                                                    locked={locked.stateName}
                                                />
                                            </View>
                                        </View>

                                        <ModernField
                                            label="Nearest Landmark"
                                            icon="navigate-outline"
                                            value={landmark}
                                            onChangeText={setLandmark}
                                            placeholder="e.g. Opposite Central Mosque / Plaza"
                                            badgeText="OPTIONAL"
                                        />

                                        <View style={s.subDivider} />
                                        <Text style={s.subSectionLabel}>EMERGENCY CONTACT / NEXT OF KIN</Text>

                                        <ModernField
                                            label="Next of Kin Full Legal Name"
                                            required
                                            icon="people-outline"
                                            value={nextOfKinName}
                                            onChangeText={setNextOfKinName}
                                            placeholder="Full legal name of next of kin"
                                        />

                                        <Text style={s.fieldLabel}>Relationship <Text style={{ color: T.danger }}>*</Text></Text>
                                        <View style={s.chipWrap}>
                                            {RELATIONSHIP_PRESETS.map((rel) => {
                                                const active = nextOfKinRelationship === rel;
                                                return (
                                                    <TouchableOpacity
                                                        key={rel}
                                                        onPress={() => setNextOfKinRelationship(rel)}
                                                        style={[s.selectChip, active && s.selectChipActive]}
                                                        activeOpacity={0.78}
                                                    >
                                                        <Text style={[s.selectChipTxt, active && s.selectChipTxtActive]}>{rel}</Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </View>

                                        <ModernField
                                            label="Next of Kin Phone Number"
                                            required
                                            icon="call-outline"
                                            value={nextOfKinPhone}
                                            onChangeText={(t) => setNextOfKinPhone(cleanNigerianDigits(t, 'phone'))}
                                            placeholder="08012345678"
                                            keyboardType="phone-pad"
                                            maxLength={14}
                                        />

                                        <ModernField
                                            label="Next of Kin City / State"
                                            icon="location-outline"
                                            value={nextOfKinAddress}
                                            onChangeText={setNextOfKinAddress}
                                            placeholder="e.g. Kano, Kano State"
                                            badgeText="OPTIONAL"
                                        />
                                    </View>
                                )}

                                {/* ════════ STEP 4: GOVERNMENT ID, SECURITY & DECLARATION ════════ */}
                                {step === 4 && (
                                    <View style={s.stepCard}>
                                        <View style={s.cardHeadingRow}>
                                            <LinearGradient colors={['#10B981', '#059669']} style={s.cardHeadingSq}>
                                                <Ionicons name="shield-checkmark" size={16} color="#FFFFFF" />
                                            </LinearGradient>
                                            <View style={{ flex: 1 }}>
                                                <Text style={s.cardHeadingTitle}>4. ID &amp; Compliance Sign-Off</Text>
                                                <Text style={s.cardHeadingSub}>Final security check before submitting for audit</Text>
                                            </View>
                                        </View>

                                        {!locked.idNumber && (
                                            <>
                                                <Text style={s.fieldLabel}>Government ID Type <Text style={{ color: T.danger }}>*</Text></Text>
                                                <View style={s.chipWrap}>
                                                    {['NIN', 'BVN', "Voter's Card", "Driver's License", 'Passport'].map((type) => {
                                                        const active = idType === type;
                                                        return (
                                                            <TouchableOpacity
                                                                key={type}
                                                                onPress={() => setIdType(type)}
                                                                style={[s.selectChip, active && s.selectChipActive]}
                                                                activeOpacity={0.78}
                                                            >
                                                                <Text style={[s.selectChipTxt, active && s.selectChipTxtActive]}>{type}</Text>
                                                            </TouchableOpacity>
                                                        );
                                                    })}
                                                </View>
                                            </>
                                        )}

                                        <ModernField
                                            label={locked.idNumber ? `Verified ${idType} Number` : 'Document Identification Number'}
                                            required
                                            icon="id-card-outline"
                                            value={idNumber}
                                            displayValue={`${idType}: ${maskSensitiveId(idNumber)}`}
                                            onChangeText={setIdNumber}
                                            placeholder="Enter government ID number"
                                            locked={locked.idNumber}
                                        />

                                        <ModernField
                                            label="Security Audit Secret Word"
                                            icon="key-outline"
                                            value={securitySecretWord}
                                            onChangeText={setSecuritySecretWord}
                                            placeholder="Optional secret word for compliance call check"
                                            autoCapitalize="none"
                                            badgeText="OPTIONAL"
                                        />

                                        {/* PEP Declaration (Native-Safe Text, NO HTML tags!) */}
                                        <TouchableOpacity
                                            onPress={() => setNotPepConfirmed((v) => !v)}
                                            style={[s.declCard, notPepConfirmed && s.declCardActive]}
                                            activeOpacity={0.8}
                                        >
                                            <Ionicons
                                                name={notPepConfirmed ? 'checkbox' : 'square-outline'}
                                                size={20}
                                                color={notPepConfirmed ? T.emeraldDark : '#94A3B8'}
                                            />
                                            <Text style={s.declTxt}>
                                                I confirm that I am <Text style={{ fontWeight: '900', color: T.ink }}>NOT</Text> a Politically Exposed Person (PEP), nor an immediate associate of a senior government official.
                                            </Text>
                                        </TouchableOpacity>

                                        {/* AML / CFT Declaration */}
                                        <TouchableOpacity
                                            onPress={() => setAmlAgreed((v) => !v)}
                                            style={[s.declCard, amlAgreed && s.declCardActive]}
                                            activeOpacity={0.8}
                                        >
                                            <Ionicons
                                                name={amlAgreed ? 'checkbox' : 'square-outline'}
                                                size={20}
                                                color={amlAgreed ? T.emeraldDark : '#94A3B8'}
                                            />
                                            <Text style={s.declTxt}>
                                                I declare that all details are genuine and all transfers come from legitimate activities in strict compliance with Nigerian AML/CFT regulations.
                                            </Text>
                                        </TouchableOpacity>

                                        {/* 24-Hour Security Maturation Info */}
                                        <View style={s.cooldownCard}>
                                            <View style={s.cooldownIconSq}>
                                                <Ionicons name="timer" size={16} color={T.sky} />
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text style={s.cooldownTitle}>Mandatory 24-Hour Security Buffer</Text>
                                                <Text style={s.cooldownSub}>
                                                    Once approved by Compliance Admin, transfers unlock automatically after 24 hours to safeguard your wallet against account takeover.
                                                </Text>
                                            </View>
                                        </View>
                                    </View>
                                )}
                            </ScrollView>

                            {/* ── STICKY MODERN 3D BOTTOM ACTION BAR ── */}
                            <View style={s.bottomBar}>
                                {step > 1 ? (
                                    <TouchableOpacity onPress={handlePrevStep} style={s.bottomBackBtn} activeOpacity={0.78} disabled={submitting}>
                                        <Ionicons name="arrow-back" size={16} color={T.inkSub} />
                                        <Text style={s.bottomBackTxt}>Back</Text>
                                    </TouchableOpacity>
                                ) : (
                                    <TouchableOpacity onPress={onClose} style={s.bottomBackBtn} activeOpacity={0.78} disabled={submitting}>
                                        <Text style={s.bottomBackTxt}>Cancel</Text>
                                    </TouchableOpacity>
                                )}

                                {step < 4 ? (
                                    <TouchableOpacity onPress={handleNextStep} activeOpacity={0.86} style={{ flex: 2 }}>
                                        <LinearGradient colors={[T.obsidian, T.navy, T.royal]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.bottomPrimaryGrad}>
                                            <Text style={s.bottomPrimaryTxt}>Continue • Step {step + 1}</Text>
                                            <View style={s.bottomArrowOrb}>
                                                <Ionicons name="arrow-forward" size={15} color={T.obsidian} />
                                            </View>
                                        </LinearGradient>
                                    </TouchableOpacity>
                                ) : (
                                    <TouchableOpacity onPress={handleSubmit} disabled={submitting} activeOpacity={0.86} style={{ flex: 2.2 }}>
                                        <LinearGradient colors={['#FBBF24', '#F59E0B', '#D97706']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.bottomSubmitGrad}>
                                            {submitting ? (
                                                <ActivityIndicator color={T.obsidian} size="small" />
                                            ) : (
                                                <>
                                                    <Ionicons name="shield-checkmark" size={17} color={T.obsidian} />
                                                    <Text style={s.bottomSubmitTxt}>SUBMIT APPLICATION</Text>
                                                </>
                                            )}
                                        </LinearGradient>
                                    </TouchableOpacity>
                                )}
                            </View>
                        </>
                    )}
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

const s = StyleSheet.create({
    backdrop: {
        flex: 1,
        backgroundColor: 'rgba(5, 11, 24, 0.72)',
        justifyContent: 'flex-end',
    },
    sheet: {
        backgroundColor: T.bg,
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        maxHeight: '94%',
        width: '100%',
        maxWidth: 640,
        alignSelf: 'center',
        overflow: 'hidden',
        shadowColor: T.obsidian,
        shadowOffset: { width: 0, height: -10 },
        shadowOpacity: 0.3,
        shadowRadius: 20,
        elevation: 16,
    },
    header: {
        paddingHorizontal: 18,
        paddingTop: 10,
        paddingBottom: 16,
        borderBottomWidth: 2,
        borderBottomColor: 'rgba(245, 166, 35, 0.45)',
        position: 'relative',
        overflow: 'hidden',
    },
    headerOrb: {
        position: 'absolute',
        right: -32,
        top: -32,
        width: 120,
        height: 120,
        borderRadius: 60,
        borderWidth: 12,
        borderColor: 'rgba(245, 166, 35, 0.14)',
    },
    dragHandle: {
        width: 42,
        height: 4.5,
        borderRadius: 3,
        backgroundColor: 'rgba(255,255,255,0.25)',
        alignSelf: 'center',
        marginBottom: 12,
    },
    headerTopRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
    headerIconSq: {
        width: 42,
        height: 42,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.2,
        borderColor: 'rgba(255,255,255,0.45)',
    },
    headerTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '900', letterSpacing: -0.2 },
    tierPill: {
        backgroundColor: 'rgba(245, 166, 35, 0.2)',
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.5)',
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 6,
    },
    tierPillTxt: { color: '#FDE68A', fontSize: 8.5, fontWeight: '900', letterSpacing: 0.6 },
    headerSub: { color: '#CBD5E1', fontSize: 11, fontWeight: '600', marginTop: 2 },
    closeBtn: {
        width: 34,
        height: 34,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.1)',
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.35)',
        alignItems: 'center',
        justifyContent: 'center',
    },

    // Stepper
    stepperWrap: { marginTop: 14, gap: 8 },
    stepPillsRow: { flexDirection: 'row', gap: 6 },
    stepPill: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        paddingVertical: 6.5,
        paddingHorizontal: 4,
        borderRadius: 10,
        backgroundColor: 'rgba(255,255,255,0.08)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
    },
    stepPillActive: { backgroundColor: T.gold, borderColor: '#FDE68A' },
    stepPillDone: { backgroundColor: 'rgba(16, 185, 129, 0.2)', borderColor: 'rgba(74, 222, 128, 0.4)' },
    stepPillTxt: { color: '#94A3B8', fontSize: 10, fontWeight: '800' },
    stepPillTxtActive: { color: T.obsidian, fontWeight: '900' },
    stepPillTxtDone: { color: '#A7F3D0', fontWeight: '800' },
    progressTrack: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.15)', overflow: 'hidden' },
    progressFill: { height: '100%', backgroundColor: T.gold, borderRadius: 2 },

    scrollArea: { maxHeight: 540 },
    scrollContent: { padding: 16, paddingBottom: 24 },

    // Loading & Success States
    loadingWrap: { paddingVertical: 64, alignItems: 'center', gap: 10 },
    loadingTitle: { color: T.ink, fontSize: 15, fontWeight: '900' },
    loadingSub: { color: T.inkMuted, fontSize: 12, fontWeight: '600' },
    successWrap: { padding: 24, alignItems: 'center' },
    successCircle: { width: 76, height: 76, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
    successTitle: { color: T.ink, fontSize: 20, fontWeight: '900', textAlign: 'center' },
    successDesc: { color: T.inkSub, fontSize: 13, textAlign: 'center', lineHeight: 20, marginTop: 8 },
    successSummaryBox: {
        width: '100%',
        backgroundColor: '#FFFFFF',
        borderRadius: 18,
        padding: 15,
        borderWidth: 1,
        borderColor: T.border,
        marginTop: 18,
        gap: 9,
    },
    successSummaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    successSummaryLbl: { color: T.inkMuted, fontSize: 12, fontWeight: '700' },
    successSummaryVal: { color: T.ink, fontSize: 12.5, fontWeight: '900' },

    // Auto-Sync Security Banner & Errors
    autoSyncBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: T.emeraldSoft,
        borderWidth: 1.2,
        borderColor: '#A7F3D0',
        borderRadius: 16,
        padding: 12,
        marginBottom: 14,
    },
    autoSyncIcon: {
        width: 34,
        height: 34,
        borderRadius: 11,
        backgroundColor: '#DCFCE7',
        alignItems: 'center',
        justifyContent: 'center',
    },
    autoSyncTitle: { color: '#065F46', fontSize: 12, fontWeight: '900' },
    autoSyncSub: { color: '#047857', fontSize: 11, fontWeight: '600', lineHeight: 15.5, marginTop: 1 },
    errorBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: T.dangerSoft,
        borderWidth: 1.2,
        borderColor: '#FECACA',
        borderRadius: 14,
        padding: 11,
        marginBottom: 14,
    },
    errorBannerTxt: { flex: 1, color: '#991B1B', fontSize: 12, fontWeight: '800' },

    // Step Card
    stepCard: {
        backgroundColor: T.surface,
        borderRadius: 22,
        padding: 16,
        borderWidth: 1,
        borderColor: T.border,
        shadowColor: T.navy,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
        elevation: 2,
    },
    cardHeadingRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 11,
        marginBottom: 16,
        paddingBottom: 12,
        borderBottomWidth: 1,
        borderColor: '#F1F5F9',
    },
    cardHeadingSq: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    cardHeadingTitle: { color: T.ink, fontSize: 14.5, fontWeight: '900' },
    cardHeadingSub: { color: T.inkMuted, fontSize: 11, fontWeight: '600', marginTop: 1 },

    // Category Tiles
    categoryGrid: { flexDirection: 'row', gap: 9, marginBottom: 14 },
    categoryTile: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        backgroundColor: T.surfaceSoft,
        borderWidth: 1.4,
        borderColor: T.border,
        borderRadius: 16,
        padding: 11,
    },
    categoryTileActive: { backgroundColor: T.navy, borderColor: T.gold },
    catIconCircle: {
        width: 32,
        height: 32,
        borderRadius: 10,
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    catIconCircleActive: { backgroundColor: T.gold },
    catTitle: { color: T.ink, fontSize: 12.5, fontWeight: '900' },
    catTitleActive: { color: '#FFFFFF' },
    catSub: { color: T.inkMuted, fontSize: 10, fontWeight: '600' },

    // Modern Inputs & Locked Verified Inputs
    fieldWrap: { marginBottom: 13 },
    fieldLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, gap: 6 },
    fieldLabel: { color: T.ink, fontSize: 12, fontWeight: '800', marginBottom: 5 },
    lockedBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: T.emeraldSoft,
        borderWidth: 1,
        borderColor: '#A7F3D0',
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 7,
    },
    lockedBadgeTxt: { color: '#065F46', fontSize: 8.5, fontWeight: '900', letterSpacing: 0.4 },
    optionalPill: {
        backgroundColor: '#F1F5F9',
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 6,
    },
    optionalPillTxt: { color: T.inkMuted, fontSize: 8.5, fontWeight: '900' },
    inputContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: T.surfaceSoft,
        borderWidth: 1.5,
        borderColor: T.border,
        borderRadius: 15,
        height: 52,
        paddingHorizontal: 11,
        gap: 9,
    },
    inputContainerFocused: { backgroundColor: '#FFFFFF', borderColor: T.gold },
    inputContainerLocked: { backgroundColor: T.lockedBg, borderColor: '#A7F3D0', borderStyle: 'solid' },
    inputIconSq: {
        width: 32,
        height: 32,
        borderRadius: 10,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: T.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    inputIconSqLocked: { backgroundColor: T.emeraldSoft, borderColor: '#A7F3D0' },
    textInput: { flex: 1, color: T.ink, fontSize: 13.5, fontWeight: '700' },
    lockedValueTxt: { flex: 1, color: '#1E293B', fontSize: 13.5, fontWeight: '800' },
    lockTrailingPill: {
        width: 26,
        height: 26,
        borderRadius: 8,
        backgroundColor: T.emeraldSoft,
        alignItems: 'center',
        justifyContent: 'center',
    },

    twoColRow: { flexDirection: 'row', gap: 10 },
    subDivider: { height: 1, backgroundColor: T.border, marginVertical: 14 },
    subSectionLabel: { color: T.inkMuted, fontSize: 10, fontWeight: '900', letterSpacing: 0.8, marginBottom: 12 },

    // Selection Chips
    chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 14 },
    selectChip: {
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 12,
        backgroundColor: T.surfaceSoft,
        borderWidth: 1.2,
        borderColor: T.border,
    },
    selectChipActive: { backgroundColor: T.navy, borderColor: T.gold },
    selectChipTxt: { color: T.inkSub, fontSize: 11.5, fontWeight: '800' },
    selectChipTxtActive: { color: T.goldBright, fontWeight: '900' },

    // Declarations & Cooldown
    declCard: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        backgroundColor: T.surfaceSoft,
        borderWidth: 1.2,
        borderColor: T.border,
        borderRadius: 15,
        padding: 12,
        marginBottom: 10,
    },
    declCardActive: { backgroundColor: '#F0FDF4', borderColor: '#A7F3D0' },
    declTxt: { flex: 1, color: T.inkSub, fontSize: 11.5, lineHeight: 17.5, fontWeight: '600' },
    cooldownCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: T.skySoft,
        borderWidth: 1,
        borderColor: '#BAE6FD',
        borderRadius: 15,
        padding: 12,
        marginTop: 4,
    },
    cooldownIconSq: {
        width: 34,
        height: 34,
        borderRadius: 11,
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    cooldownTitle: { color: '#0369A1', fontSize: 12, fontWeight: '900' },
    cooldownSub: { color: '#075985', fontSize: 11, lineHeight: 16, fontWeight: '600', marginTop: 1 },

    // Sticky Modern 3D Bottom Action Bar
    bottomBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: Platform.OS === 'ios' ? 28 : 16,
        backgroundColor: '#FFFFFF',
        borderTopWidth: 1,
        borderColor: T.border,
        shadowColor: T.obsidian,
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
        elevation: 8,
    },
    bottomBackBtn: {
        flex: 1,
        height: 52,
        borderRadius: 16,
        backgroundColor: '#F1F5F9',
        borderWidth: 1,
        borderColor: T.borderStrong,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
    },
    bottomBackTxt: { color: T.inkSub, fontSize: 13, fontWeight: '900' },
    bottomPrimaryGrad: {
        height: 52,
        borderRadius: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        borderWidth: 1,
        borderColor: 'rgba(245, 166, 35, 0.45)',
    },
    bottomPrimaryTxt: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '900', letterSpacing: 0.2 },
    bottomArrowOrb: {
        width: 28,
        height: 28,
        borderRadius: 10,
        backgroundColor: T.gold,
        alignItems: 'center',
        justifyContent: 'center',
    },
    bottomSubmitGrad: {
        height: 52,
        borderRadius: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    bottomSubmitTxt: { color: T.obsidian, fontSize: 13.5, fontWeight: '900', letterSpacing: 0.4 },
});
