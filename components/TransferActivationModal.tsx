import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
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
    FlatList,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { supabase } from '../services/supabase';
import { NIGERIA_STATES, STATE_LIST } from '../utils/nigeriaStates';
import { cleanNigerianDigits } from './nin/NinSpotlightGuide';

interface TransferActivationModalProps {
    visible: boolean;
    userId: string;
    initialName?: string;
    initialEmail?: string;
    onClose: () => void;
    onSubmitted: () => void;
}

interface DropdownOption {
    value: string;
    label: string;
    sub?: string;
    icon?: keyof typeof Ionicons.glyphMap;
}

interface ActiveDropdownConfig {
    title: string;
    subtitle: string;
    icon: keyof typeof Ionicons.glyphMap;
    searchable?: boolean;
    options: DropdownOption[];
    selectedValue: string;
    onSelect: (val: string) => void;
}

const T = {
    bg: '#F2F6FB',
    surface: '#FFFFFF',
    surfaceSoft: '#F8FAFC',
    lockedBg: '#F1F5F9',
    border: '#E2E8F0',
    borderStrong: '#CBD5E1',
    obsidian: '#050B18',
    navy: '#0B1736',
    royal: '#152C6B',
    sapphire: '#2563EB',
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
    indigo: '#4F46E5',
    indigoSoft: '#EEF2FF',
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
    { id: 4, title: 'Review', icon: 'lock-closed' as const },
];

// ─── Curated Executive Dropdown Options ───────────────────────────────────────
const OCCUPATION_OPTIONS: DropdownOption[] = [
    { value: 'Business Owner / Trader', label: 'Business Owner / Trader', sub: 'Retail, wholesale, shop or commerce', icon: 'storefront-outline' },
    { value: 'VTU / POS / Financial Agent', label: 'VTU / POS / Financial Agent', sub: 'Telecom reseller, POS or banking agent', icon: 'phone-portrait-outline' },
    { value: 'Civil Servant / Public Sector', label: 'Civil Servant / Public Sector', sub: 'Federal, State or Local Government staff', icon: 'business-outline' },
    { value: 'Private Sector Employee', label: 'Private Sector Employee', sub: 'Corporate, bank or company employee', icon: 'briefcase-outline' },
    { value: 'Student / NYSC Corps Member', label: 'Student / NYSC Corps Member', sub: 'University, polytechnic, college or NYSC', icon: 'school-outline' },
    { value: 'Software / IT / Tech Professional', label: 'Software / IT / Tech Professional', sub: 'Developer, designer, IT or digital expert', icon: 'laptop-outline' },
    { value: 'Healthcare / Medical Practitioner', label: 'Healthcare / Medical Practitioner', sub: 'Doctor, nurse, pharmacist or lab scientist', icon: 'medkit-outline' },
    { value: 'Teacher / Lecturer / Educator', label: 'Teacher / Lecturer / Educator', sub: 'Primary, secondary or tertiary educator', icon: 'book-outline' },
    { value: 'Artisan / Technician / Craftsperson', label: 'Artisan / Technician / Craftsperson', sub: 'Tailor, mechanic, electrician or builder', icon: 'construct-outline' },
    { value: 'Farmer / Agribusiness', label: 'Farmer / Agribusiness', sub: 'Crop farming, livestock or agro-trading', icon: 'leaf-outline' },
    { value: 'Transport / Logistics / Driver', label: 'Transport / Logistics / Driver', sub: 'Logistics, dispatch, rideshare or transport', icon: 'car-outline' },
    { value: 'Freelancer / Creative / Consultant', label: 'Freelancer / Creative / Consultant', sub: 'Media, marketing, writing or consulting', icon: 'color-palette-outline' },
    { value: 'Engineer / Architect', label: 'Engineer / Architect', sub: 'Civil, electrical, mechanical or architecture', icon: 'compass-outline' },
    { value: 'Accountant / Legal / Finance', label: 'Accountant / Legal / Finance', sub: 'Audit, accounting, banking or law practice', icon: 'calculator-outline' },
    { value: 'Other', label: 'Other (Specify Below)', sub: 'Enter custom occupation manually', icon: 'create-outline' },
];

const SOURCE_OF_FUNDS_OPTIONS: DropdownOption[] = [
    { value: 'Salary / Employment Income', label: 'Salary / Employment Income', sub: 'Monthly wages, civil service or corporate pay', icon: 'briefcase-outline' },
    { value: 'Business / Trading Revenue', label: 'Business / Trading Revenue', sub: 'Retail, wholesale, shop or merchant sales', icon: 'storefront-outline' },
    { value: 'Freelance / Tech / Consulting', label: 'Freelance / Tech / Consulting', sub: 'Digital services, engineering, design or agency', icon: 'laptop-outline' },
    { value: 'Personal Savings & Investments', label: 'Personal Savings & Investments', sub: 'Accumulated savings, dividends or returns', icon: 'trending-up-outline' },
    { value: 'Agriculture & Commodities', label: 'Agriculture & Commodities', sub: 'Farming, livestock or commodity trading', icon: 'leaf-outline' },
    { value: 'Family Support / Remittance', label: 'Family Support / Remittance', sub: 'Allowances, stipends or family transfers', icon: 'people-outline' },
    { value: 'Agency / VTU Reseller Commission', label: 'Agency / VTU Reseller Commission', sub: 'Telecom, POS or bill payment commissions', icon: 'wallet-outline' },
];

const PURPOSE_OF_TRANSFER_OPTIONS: DropdownOption[] = [
    { value: 'Personal Support & Everyday Utilities', label: 'Personal Support & Everyday Utilities', sub: 'Daily expenses, upkeep & household needs', icon: 'home-outline' },
    { value: 'Business & Supplier Payments', label: 'Business & Supplier Payments', sub: 'Paying vendors, wholesalers & business bills', icon: 'business-outline' },
    { value: 'Family Upkeep & Allowances', label: 'Family Upkeep & Allowances', sub: 'Sending money to parents, spouse or siblings', icon: 'heart-outline' },
    { value: 'Merchant / Agent Settlements', label: 'Merchant / Agent Settlements', sub: 'Customer payouts & partner settlements', icon: 'swap-horizontal-outline' },
    { value: 'Education & School Fees', label: 'Education & School Fees', sub: 'Tuition, exam fees & student upkeep', icon: 'school-outline' },
    { value: 'Savings & Personal Bank Sweep', label: 'Savings & Personal Bank Sweep', sub: 'Moving funds to personal commercial bank', icon: 'shield-checkmark-outline' },
];

const MONTHLY_VOLUME_OPTIONS: DropdownOption[] = [
    { value: '₦50,000 - ₦200,000', label: '₦50,000 – ₦200,000', sub: 'Starter personal usage', icon: 'bar-chart-outline' },
    { value: '₦200,000 - ₦500,000', label: '₦200,000 – ₦500,000', sub: 'Regular personal / small trader', icon: 'bar-chart-outline' },
    { value: '₦500,000 - ₦2,000,000', label: '₦500,000 – ₦2,000,000', sub: 'Active merchant or business', icon: 'stats-chart-outline' },
    { value: '₦2,000,000 - ₦5,000,000', label: '₦2,000,000 – ₦5,000,000', sub: 'High-volume agent / SME', icon: 'trending-up-outline' },
    { value: '₦5,000,000+', label: '₦5,000,000+', sub: 'Executive / Corporate volume', icon: 'diamond-outline' },
];

const AVERAGE_TRANSFER_OPTIONS: DropdownOption[] = [
    { value: '₦1,000 - ₦10,000', label: '₦1,000 – ₦10,000', sub: 'Micro everyday transfers', icon: 'cash-outline' },
    { value: '₦10,000 - ₦50,000', label: '₦10,000 – ₦50,000', sub: 'Standard daily transfers', icon: 'cash-outline' },
    { value: '₦50,000 - ₦200,000', label: '₦50,000 – ₦200,000', sub: 'Medium personal or vendor payouts', icon: 'card-outline' },
    { value: '₦200,000 - ₦500,000', label: '₦200,000 – ₦500,000', sub: 'Business / supplier settlements', icon: 'briefcase-outline' },
    { value: '₦500,000+', label: '₦500,000+', sub: 'Large wholesale or corporate payouts', icon: 'diamond-outline' },
];

const DAILY_FREQUENCY_OPTIONS: DropdownOption[] = [
    { value: '1 - 5 transfers/day', label: '1 – 5 transfers / day', sub: 'Light everyday activity', icon: 'pulse-outline' },
    { value: '6 - 15 transfers/day', label: '6 – 15 transfers / day', sub: 'Moderate regular activity', icon: 'speedometer-outline' },
    { value: '16 - 30 transfers/day', label: '16 – 30 transfers / day', sub: 'Active merchant / agent flow', icon: 'flash-outline' },
    { value: '30+ transfers/day', label: '30+ transfers / day', sub: 'High-frequency business operations', icon: 'rocket-outline' },
];

const RELATIONSHIP_OPTIONS: DropdownOption[] = [
    { value: 'Spouse', label: 'Spouse', sub: 'Husband or Wife', icon: 'heart-outline' },
    { value: 'Sibling', label: 'Sibling', sub: 'Brother or Sister', icon: 'people-outline' },
    { value: 'Parent', label: 'Parent', sub: 'Father or Mother', icon: 'home-outline' },
    { value: 'Child', label: 'Child', sub: 'Son or Daughter', icon: 'person-outline' },
    { value: 'Relative / Guardian', label: 'Relative / Guardian', sub: 'Uncle, Aunt, Cousin or Guardian', icon: 'shield-outline' },
    { value: 'Business Partner', label: 'Business Partner', sub: 'Co-founder or authorized associate', icon: 'briefcase-outline' },
];

const ID_TYPE_OPTIONS: DropdownOption[] = [
    { value: 'NIN', label: 'NIN (National Identity Number)', sub: '11-digit NIMC verified ID', icon: 'finger-print-outline' },
    { value: 'BVN', label: 'BVN (Bank Verification Number)', sub: '11-digit CBN bank identity', icon: 'shield-checkmark-outline' },
    { value: 'International Passport', label: 'International Passport', sub: 'Nigerian Immigration passport', icon: 'airplane-outline' },
    { value: "Driver's License", label: "Driver's License", sub: 'FRSC issued driving permit', icon: 'car-outline' },
    { value: "Voter's Card", label: "Permanent Voter's Card (PVC)", sub: 'INEC national voter ID', icon: 'id-card-outline' },
];

const NIGERIAN_BANKS_OPTIONS: DropdownOption[] = [
    { value: 'OPay Digital Services', label: 'OPay Digital Services', sub: 'Mobile Money / MFB', icon: 'business-outline' },
    { value: 'PalmPay', label: 'PalmPay', sub: 'Mobile Money / MFB', icon: 'business-outline' },
    { value: 'Moniepoint MFB', label: 'Moniepoint MFB', sub: 'Business & Personal MFB', icon: 'business-outline' },
    { value: 'Kuda Bank', label: 'Kuda Bank', sub: 'Digital Microfinance Bank', icon: 'business-outline' },
    { value: '9Payment Service Bank (9PSB)', label: '9Payment Service Bank (9PSB)', sub: 'Payment Service Bank', icon: 'business-outline' },
    { value: 'Guaranty Trust Bank (GTBank)', label: 'Guaranty Trust Bank (GTBank)', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'Zenith Bank', label: 'Zenith Bank', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'Access Bank', label: 'Access Bank', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'First Bank of Nigeria', label: 'First Bank of Nigeria', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'United Bank for Africa (UBA)', label: 'United Bank for Africa (UBA)', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'Fidelity Bank', label: 'Fidelity Bank', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'First City Monument Bank (FCMB)', label: 'First City Monument Bank (FCMB)', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'Wema Bank (ALAT)', label: 'Wema Bank (ALAT)', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'Sterling Bank', label: 'Sterling Bank', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'Union Bank of Nigeria', label: 'Union Bank of Nigeria', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'Stanbic IBTC Bank', label: 'Stanbic IBTC Bank', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'Polaris Bank', label: 'Polaris Bank', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'Jaiz Bank', label: 'Jaiz Bank', sub: 'Non-Interest Bank', icon: 'business-outline' },
    { value: 'TAJ Bank', label: 'TAJ Bank', sub: 'Non-Interest Bank', icon: 'business-outline' },
    { value: 'Lotus Bank', label: 'Lotus Bank', sub: 'Non-Interest Bank', icon: 'business-outline' },
    { value: 'Ecobank Nigeria', label: 'Ecobank Nigeria', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'Keystone Bank', label: 'Keystone Bank', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'Providus Bank', label: 'Providus Bank', sub: 'Commercial Bank', icon: 'business-outline' },
    { value: 'Globus Bank', label: 'Globus Bank', sub: 'Commercial Bank', icon: 'business-outline' },
];

function maskSensitiveId(val: string): string {
    const clean = String(val || '').trim();
    if (clean.length <= 6) return clean;
    return `${clean.slice(0, 3)}•••••${clean.slice(-3)}`;
}

// ─── Reusable Modern Input Field (Editable or Verified & Locked) ─────────────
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
                        <Ionicons name="lock-closed" size={9} color="#065F46" />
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
                    s.inputBox,
                    locked && s.inputBoxLocked,
                    !locked && focused && s.inputBoxFocused,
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
                    <View style={s.lockTrailingSq}>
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

// ─── Reusable Executive Dropdown Trigger ─────────────────────────────────────
function ModernDropdown({
    label,
    required,
    icon,
    value,
    placeholder = 'Select an option...',
    badgeText,
    locked,
    onPress,
}: {
    label: string;
    required?: boolean;
    icon: keyof typeof Ionicons.glyphMap;
    value: string;
    placeholder?: string;
    badgeText?: string;
    locked?: boolean;
    onPress: () => void;
}) {
    const filled = Boolean(value && value.trim());
    return (
        <View style={s.fieldWrap}>
            <View style={s.fieldLabelRow}>
                <Text style={s.fieldLabel}>
                    {label}
                    {required ? <Text style={{ color: T.danger }}> *</Text> : null}
                </Text>
                {locked ? (
                    <View style={s.lockedBadge}>
                        <Ionicons name="lock-closed" size={9} color="#065F46" />
                        <Text style={s.lockedBadgeTxt}>VERIFIED &amp; LOCKED</Text>
                    </View>
                ) : badgeText ? (
                    <View style={s.optionalPill}>
                        <Text style={s.optionalPillTxt}>{badgeText}</Text>
                    </View>
                ) : null}
            </View>

            <TouchableOpacity
                onPress={locked ? undefined : onPress}
                disabled={locked}
                activeOpacity={0.78}
                style={[
                    s.inputBox,
                    filled && !locked && s.dropdownFilled,
                    locked && s.inputBoxLocked,
                ]}
            >
                <View style={[s.inputIconSq, filled && !locked && s.dropdownIconActive, locked && s.inputIconSqLocked]}>
                    <Ionicons
                        name={locked ? 'shield-checkmark' : icon}
                        size={16}
                        color={locked ? T.emeraldDark : filled ? T.navy : T.inkMuted}
                    />
                </View>

                <Text
                    style={[
                        s.dropdownValueTxt,
                        !filled && { color: '#94A3B8', fontWeight: '600' },
                        locked && { color: '#1E293B' },
                    ]}
                    numberOfLines={1}
                >
                    {filled ? value : placeholder}
                </Text>

                {locked ? (
                    <View style={s.lockTrailingSq}>
                        <Ionicons name="lock-closed" size={12} color={T.emeraldDark} />
                    </View>
                ) : (
                    <View style={[s.chevronSq, filled && s.chevronSqActive]}>
                        <Ionicons name="chevron-down" size={14} color={filled ? T.obsidian : T.inkSub} />
                    </View>
                )}
            </TouchableOpacity>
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
    const [showOptionalSettlement, setShowOptionalSettlement] = useState(false);

    // Unified In-Modal Bottom-Sheet Dropdown Overlay (Zero iOS nested-modal glitches!)
    const [activeDropdown, setActiveDropdown] = useState<ActiveDropdownConfig | null>(null);
    const [dropdownSearch, setDropdownSearch] = useState('');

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

    // Step 2: Occupation, Financial Profile (Dropdowns!) & Optional Settlement Bank
    const [occupation, setOccupation] = useState('');
    const [customOccupation, setCustomOccupation] = useState('');
    const [employerBusinessName, setEmployerBusinessName] = useState('');
    const [cacNumber, setCacNumber] = useState('');
    const [sourceOfFunds, setSourceOfFunds] = useState('Salary / Employment Income');
    const [purpose, setPurpose] = useState('Personal Support & Everyday Utilities');
    const [monthlyVolume, setMonthlyVolume] = useState('₦200,000 - ₦500,000');
    const [averageAmount, setAverageAmount] = useState('₦10,000 - ₦50,000');
    const [dailyFrequency, setDailyFrequency] = useState('1 - 5 transfers/day');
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

    // Animate top progress bar
    useEffect(() => {
        Animated.spring(progressAnim, {
            toValue: step / 4,
            friction: 8,
            tension: 60,
            useNativeDriver: false,
        }).start();
    }, [step, progressAnim]);

    const openDropdown = useCallback((cfg: ActiveDropdownConfig) => {
        setDropdownSearch('');
        setActiveDropdown(cfg);
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }, []);

    const closeDropdown = useCallback(() => {
        setActiveDropdown(null);
        setDropdownSearch('');
    }, []);

    const filteredDropdownOptions = useMemo(() => {
        if (!activeDropdown) return [];
        const q = dropdownSearch.trim().toLowerCase();
        if (!q) return activeDropdown.options;
        return activeDropdown.options.filter(
            (o) =>
                o.label.toLowerCase().includes(q) ||
                o.value.toLowerCase().includes(q) ||
                (o.sub && o.sub.toLowerCase().includes(q))
        );
    }, [activeDropdown, dropdownSearch]);

    const stateDropdownOptions = useMemo<DropdownOption[]>(
        () => STATE_LIST.map((st) => ({ value: st, label: st, sub: `${(NIGERIA_STATES[st] || []).length} LGAs`, icon: 'flag-outline' })),
        []
    );

    const lgaDropdownOptions = useMemo<DropdownOption[]>(() => {
        const cleanSt = stateName.replace(/\s+State$/i, '').trim();
        const lgas = NIGERIA_STATES[cleanSt] || NIGERIA_STATES[stateName] || [];
        return lgas.map((lga) => ({ value: lga, label: lga, sub: cleanSt || stateName, icon: 'map-outline' }));
    }, [stateName]);

    // Auto-fetch verified profile, KYC submission & virtual account — LOCK verified fields automatically!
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
            setActiveDropdown(null);
            loadVerifiedUserInfo();
        }
    }, [visible, userId, loadVerifiedUserInfo]);

    const scrollToTop = () => scrollRef.current?.scrollTo({ y: 0, animated: true });

    const validateStep = (targetStep: number): string | null => {
        if (targetStep === 1) {
            if (!fullName.trim()) return 'Full Legal Name is required.';
            if (phone.replace(/\D/g, '').length < 10) return 'A valid 11-digit phone number is required.';
            if (bvn.trim() && bvn.replace(/\D/g, '').length !== 11) return 'BVN must be exactly 11 digits.';
            return null;
        }
        if (targetStep === 2) {
            const finalOcc = occupation === 'Other' ? customOccupation.trim() : occupation.trim();
            if (!finalOcc) return 'Please select your Occupation / Profession.';
            if (!employerBusinessName.trim()) {
                return accountCategory === 'Corporate'
                    ? 'Please enter your Registered Business Name.'
                    : 'Please enter your Workplace, School, or Business Name.';
            }
            if (!sourceOfFunds.trim()) return 'Please choose your Primary Source of Funds.';
            if (!purpose.trim()) return 'Please choose your Primary Purpose of Transfers.';
            if (destinationAccountNumber.trim() && destinationAccountNumber.replace(/\D/g, '').length !== 10) {
                return 'Destination NUBAN account number must be exactly 10 digits.';
            }
            return null;
        }
        if (targetStep === 3) {
            if (!address.trim()) return 'Residential street address is required.';
            if (!stateName.trim()) return 'Please select your State of residence.';
            if (!city.trim()) return 'Please select or enter your City / LGA.';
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
        setStep((p) => Math.min(4, p + 1));
        scrollToTop();
    };

    const handlePrevStep = () => {
        setErrorBanner(null);
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setStep((p) => Math.max(1, p - 1));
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

            const finalOccupation = occupation === 'Other' ? customOccupation.trim() : occupation.trim();
            const finalCac = accountCategory === 'Corporate' ? (cacNumber.trim() || null) : null;

            const basePayload = {
                user_id: userId,
                full_name: fullName.trim(),
                phone: cleanPhone,
                email: email.trim(),
                occupation: finalOccupation,
                employer_business_name: employerBusinessName.trim(),
                cac_number: finalCac,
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
        <Modal visible={visible} animationType="slide" transparent onRequestClose={activeDropdown ? closeDropdown : onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.backdrop}>
                <View style={s.sheet}>
                    {/* ── 3D ROYAL NAVY & GOLD EXECUTIVE HEADER ── */}
                    <LinearGradient colors={[T.obsidian, T.navy, T.royal]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.header}>
                        <View pointerEvents="none" style={s.headerOrb} />
                        <View style={s.dragHandle} />

                        <View style={s.headerTopRow}>
                            <LinearGradient colors={['#FBBF24', '#F59E0B', '#D97706']} style={s.headerIconSq}>
                                <Ionicons name="shield-checkmark" size={21} color={T.obsidian} />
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

                    {/* ── MAIN BODY (FLEXES CLEANLY ON EVERY SCREEN HEIGHT!) ── */}
                    {submittedSuccess ? (
                        <ScrollView style={{ flex: 1 }} contentContainerStyle={s.successWrap} showsVerticalScrollIndicator={false}>
                            <LinearGradient colors={['#10B981', '#059669']} style={s.successCircle}>
                                <Ionicons name="checkmark-done" size={42} color="#FFFFFF" />
                            </LinearGradient>
                            <Text style={s.successTitle}>Application Submitted! 🛡️</Text>
                            <Text style={s.successDesc}>
                                Your Transfer Activation Application has been received by our Compliance Team. Once approved, a mandatory 24-hour anti-theft maturation buffer begins before transfers unlock.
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
                                    <Text style={s.successSummaryLbl}>Monthly Volume</Text>
                                    <Text style={s.successSummaryVal}>{monthlyVolume}</Text>
                                </View>
                                <View style={[s.successSummaryRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
                                    <Text style={s.successSummaryLbl}>Status</Text>
                                    <Text style={[s.successSummaryVal, { color: T.goldDark }]}>PENDING AUDIT</Text>
                                </View>
                            </View>
                            <TouchableOpacity onPress={onSubmitted} activeOpacity={0.86} style={{ width: '100%', marginTop: 20 }}>
                                <LinearGradient colors={[T.obsidian, T.navy, T.royal]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.bottomPrimaryGrad}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                        <Ionicons name="checkmark-circle" size={18} color={T.gold} />
                                        <Text style={s.bottomPrimaryTxt}>DONE • RETURN TO TRANSFER</Text>
                                    </View>
                                    <View style={s.bottomArrowOrb}>
                                        <Ionicons name="arrow-forward" size={15} color={T.obsidian} />
                                    </View>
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
                                style={{ flex: 1 }}
                                contentContainerStyle={s.scrollContent}
                                showsVerticalScrollIndicator={false}
                                keyboardShouldPersistTaps="handled"
                            >
                                {/* Inline Validation Error Banner */}
                                {errorBanner && (
                                    <View style={s.errorBanner}>
                                        <Ionicons name="alert-circle" size={18} color={T.danger} />
                                        <Text style={s.errorBannerTxt}>{errorBanner}</Text>
                                        <TouchableOpacity onPress={() => setErrorBanner(null)}>
                                            <Ionicons name="close" size={16} color="#991B1B" />
                                        </TouchableOpacity>
                                    </View>
                                )}

                                {/* ════════ STEP 1: OPERATING CATEGORY & VERIFIED IDENTITY VAULT ════════ */}
                                {step === 1 && (
                                    <>
                                        {/* Category Selector Card */}
                                        <View style={s.card}>
                                            <View style={s.cardHead}>
                                                <LinearGradient colors={[T.navy, T.sapphire]} style={s.cardHeadIcon}>
                                                    <Ionicons name="layers" size={16} color={T.goldBright} />
                                                </LinearGradient>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={s.cardHeadTitle}>Account Operating Type</Text>
                                                    <Text style={s.cardHeadSub}>Select how you will use outgoing transfers</Text>
                                                </View>
                                            </View>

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
                                                                if (cat.id === 'Individual') setCacNumber('');
                                                                if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                                                            }}
                                                            style={[s.categoryTile, active && s.categoryTileActive]}
                                                            activeOpacity={0.82}
                                                        >
                                                            <View style={[s.catIconSq, active && s.catIconSqActive]}>
                                                                <Ionicons name={cat.icon} size={17} color={active ? T.obsidian : T.inkSub} />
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
                                        </View>

                                        {/* Verified Identity Vault Card */}
                                        <View style={[s.card, { marginTop: 12 }]}>
                                            <View style={s.cardHead}>
                                                <LinearGradient colors={['#10B981', '#059669']} style={s.cardHeadIcon}>
                                                    <Ionicons name="shield-checkmark" size={17} color="#FFFFFF" />
                                                </LinearGradient>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={s.cardHeadTitle}>Verified Identity Vault</Text>
                                                    <Text style={s.cardHeadSub}>
                                                        {lockedCount > 0
                                                            ? `${lockedCount} verified fields auto-filled & locked 🔒`
                                                            : 'Confirm your personal identity details'}
                                                    </Text>
                                                </View>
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
                                                label="Phone Number"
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
                                                label="Email Address"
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
                                    </>
                                )}

                                {/* ════════ STEP 2: OCCUPATION & ALL DROPDOWN FINANCIAL PROFILE ════════ */}
                                {step === 2 && (
                                    <>
                                        {/* Card A: Work & Business */}
                                        <View style={s.card}>
                                            <View style={s.cardHead}>
                                                <LinearGradient colors={['#F59E0B', '#D97706']} style={s.cardHeadIcon}>
                                                    <Ionicons name="briefcase" size={16} color={T.obsidian} />
                                                </LinearGradient>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={s.cardHeadTitle}>Work &amp; Business Details</Text>
                                                    <Text style={s.cardHeadSub}>Tell compliance about your occupation</Text>
                                                </View>
                                            </View>

                                            <ModernDropdown
                                                label="Occupation / Profession"
                                                required
                                                icon="briefcase-outline"
                                                value={occupation === 'Other' && customOccupation.trim() ? customOccupation.trim() : occupation}
                                                placeholder="Select your occupation..."
                                                onPress={() =>
                                                    openDropdown({
                                                        title: 'Occupation / Profession',
                                                        subtitle: 'Choose what best describes your work',
                                                        icon: 'briefcase',
                                                        searchable: true,
                                                        options: OCCUPATION_OPTIONS,
                                                        selectedValue: occupation,
                                                        onSelect: (v) => {
                                                            setOccupation(v);
                                                            if (v !== 'Other') setCustomOccupation('');
                                                            closeDropdown();
                                                        },
                                                    })
                                                }
                                            />

                                            {occupation === 'Other' && (
                                                <ModernField
                                                    label="Specify Your Occupation"
                                                    required
                                                    icon="create-outline"
                                                    value={customOccupation}
                                                    onChangeText={setCustomOccupation}
                                                    placeholder="Enter your exact occupation"
                                                />
                                            )}

                                            <ModernField
                                                label={accountCategory === 'Corporate' ? 'Registered Business Name' : 'Workplace / School / Business Name'}
                                                required
                                                icon="storefront-outline"
                                                value={employerBusinessName}
                                                onChangeText={setEmployerBusinessName}
                                                placeholder={
                                                    accountCategory === 'Corporate'
                                                        ? 'e.g. Abu Mafhal Enterprises Ltd'
                                                        : 'e.g. Ministry, University, Shop or Self-Employed'
                                                }
                                            />

                                            {accountCategory === 'Corporate' && (
                                                <ModernField
                                                    label="CAC Registration Number (RC / BN)"
                                                    icon="document-text-outline"
                                                    value={cacNumber}
                                                    onChangeText={setCacNumber}
                                                    placeholder="e.g. RC-8979939 or BN-1234567"
                                                    autoCapitalize="characters"
                                                    badgeText="CORPORATE"
                                                />
                                            )}
                                        </View>

                                        {/* Card B: Transfer Activity Profile (ALL SLEEK DROPDOWNS!) */}
                                        <View style={[s.card, { marginTop: 12 }]}>
                                            <View style={s.cardHead}>
                                                <LinearGradient colors={[T.navy, T.indigo]} style={s.cardHeadIcon}>
                                                    <Ionicons name="stats-chart" size={16} color={T.goldBright} />
                                                </LinearGradient>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={s.cardHeadTitle}>Transfer Activity Profile</Text>
                                                    <Text style={s.cardHeadSub}>Tap each dropdown to select cleanly</Text>
                                                </View>
                                            </View>

                                            <ModernDropdown
                                                label="Primary Source of Funds"
                                                required
                                                icon="wallet-outline"
                                                value={sourceOfFunds}
                                                placeholder="Choose primary source of funds..."
                                                onPress={() =>
                                                    openDropdown({
                                                        title: 'Primary Source of Funds',
                                                        subtitle: 'Where your wallet funding originates from',
                                                        icon: 'wallet',
                                                        options: SOURCE_OF_FUNDS_OPTIONS,
                                                        selectedValue: sourceOfFunds,
                                                        onSelect: (v) => {
                                                            setSourceOfFunds(v);
                                                            closeDropdown();
                                                        },
                                                    })
                                                }
                                            />

                                            <ModernDropdown
                                                label="Primary Purpose of Transfers"
                                                required
                                                icon="paper-plane-outline"
                                                value={purpose}
                                                placeholder="Choose main transfer purpose..."
                                                onPress={() =>
                                                    openDropdown({
                                                        title: 'Primary Purpose of Transfers',
                                                        subtitle: 'Select your main outgoing transfer reason',
                                                        icon: 'paper-plane',
                                                        options: PURPOSE_OF_TRANSFER_OPTIONS,
                                                        selectedValue: purpose,
                                                        onSelect: (v) => {
                                                            setPurpose(v);
                                                            closeDropdown();
                                                        },
                                                    })
                                                }
                                            />

                                            <ModernDropdown
                                                label="Estimated Monthly Volume"
                                                required
                                                icon="bar-chart-outline"
                                                value={monthlyVolume}
                                                placeholder="Select monthly transfer volume..."
                                                onPress={() =>
                                                    openDropdown({
                                                        title: 'Estimated Monthly Volume',
                                                        subtitle: 'Expected total outgoing amount per month',
                                                        icon: 'bar-chart',
                                                        options: MONTHLY_VOLUME_OPTIONS,
                                                        selectedValue: monthlyVolume,
                                                        onSelect: (v) => {
                                                            setMonthlyVolume(v);
                                                            closeDropdown();
                                                        },
                                                    })
                                                }
                                            />

                                            <ModernDropdown
                                                label="Average Amount per Transfer"
                                                required
                                                icon="cash-outline"
                                                value={averageAmount}
                                                placeholder="Select average single transfer..."
                                                onPress={() =>
                                                    openDropdown({
                                                        title: 'Average Amount per Transfer',
                                                        subtitle: 'Typical size of each transfer you send',
                                                        icon: 'cash',
                                                        options: AVERAGE_TRANSFER_OPTIONS,
                                                        selectedValue: averageAmount,
                                                        onSelect: (v) => {
                                                            setAverageAmount(v);
                                                            closeDropdown();
                                                        },
                                                    })
                                                }
                                            />

                                            <ModernDropdown
                                                label="Expected Daily Frequency"
                                                required
                                                icon="speedometer-outline"
                                                value={dailyFrequency}
                                                placeholder="Select daily transfer count..."
                                                onPress={() =>
                                                    openDropdown({
                                                        title: 'Expected Daily Frequency',
                                                        subtitle: 'How often you expect to send transfers daily',
                                                        icon: 'speedometer',
                                                        options: DAILY_FREQUENCY_OPTIONS,
                                                        selectedValue: dailyFrequency,
                                                        onSelect: (v) => {
                                                            setDailyFrequency(v);
                                                            closeDropdown();
                                                        },
                                                    })
                                                }
                                            />

                                            <ModernDropdown
                                                label="Primary Originating Bank"
                                                icon="business-outline"
                                                value={originatingBank}
                                                placeholder="Select bank you fund wallet from..."
                                                badgeText="OPTIONAL"
                                                onPress={() =>
                                                    openDropdown({
                                                        title: 'Primary Originating Bank',
                                                        subtitle: 'Bank you commonly use to fund ABU MAFHAL',
                                                        icon: 'business',
                                                        searchable: true,
                                                        options: NIGERIAN_BANKS_OPTIONS,
                                                        selectedValue: originatingBank,
                                                        onSelect: (v) => {
                                                            setOriginatingBank(v);
                                                            closeDropdown();
                                                        },
                                                    })
                                                }
                                            />
                                        </View>

                                        {/* Card C: Collapsible Optional Settlement Account */}
                                        <View style={[s.card, { marginTop: 12 }]}>
                                            <TouchableOpacity
                                                onPress={() => setShowOptionalSettlement((v) => !v)}
                                                style={[
                                                    s.cardHead,
                                                    !showOptionalSettlement && { marginBottom: 0, paddingBottom: 0, borderBottomWidth: 0 },
                                                ]}
                                                activeOpacity={0.8}
                                            >
                                                <LinearGradient colors={['#0EA5E9', '#0284C7']} style={s.cardHeadIcon}>
                                                    <Ionicons name="card" size={16} color="#FFFFFF" />
                                                </LinearGradient>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={s.cardHeadTitle}>Preferred Settlement Account</Text>
                                                    <Text style={s.cardHeadSub}>Optional • Tap to {showOptionalSettlement ? 'hide' : 'add'} bank details</Text>
                                                </View>
                                                <View style={s.togglePill}>
                                                    <Ionicons name={showOptionalSettlement ? 'chevron-up' : 'chevron-down'} size={14} color={T.navy} />
                                                </View>
                                            </TouchableOpacity>

                                            {showOptionalSettlement && (
                                                <>
                                                    <ModernDropdown
                                                        label="Destination Bank"
                                                        icon="business-outline"
                                                        value={destinationBank}
                                                        placeholder="Choose destination bank..."
                                                        onPress={() =>
                                                            openDropdown({
                                                                title: 'Destination Settlement Bank',
                                                                subtitle: 'Select your preferred payout bank',
                                                                icon: 'business',
                                                                searchable: true,
                                                                options: NIGERIAN_BANKS_OPTIONS,
                                                                selectedValue: destinationBank,
                                                                onSelect: (v) => {
                                                                    setDestinationBank(v);
                                                                    closeDropdown();
                                                                },
                                                            })
                                                        }
                                                    />

                                                    <ModernField
                                                        label="Account Number (10-Digit NUBAN)"
                                                        icon="keypad-outline"
                                                        value={destinationAccountNumber}
                                                        onChangeText={(t) => setDestinationAccountNumber(t.replace(/\D/g, '').slice(0, 10))}
                                                        placeholder="0123456789"
                                                        keyboardType="number-pad"
                                                        maxLength={10}
                                                    />

                                                    <ModernField
                                                        label="Account Holder Name"
                                                        icon="person-circle-outline"
                                                        value={destinationAccountName}
                                                        onChangeText={setDestinationAccountName}
                                                        placeholder="Full account holder name"
                                                    />
                                                </>
                                            )}
                                        </View>
                                    </>
                                )}

                                {/* ════════ STEP 3: RESIDENTIAL ADDRESS & NEXT OF KIN ════════ */}
                                {step === 3 && (
                                    <>
                                        {/* Card A: Residential Address */}
                                        <View style={s.card}>
                                            <View style={s.cardHead}>
                                                <LinearGradient colors={['#0EA5E9', '#0284C7']} style={s.cardHeadIcon}>
                                                    <Ionicons name="home" size={16} color="#FFFFFF" />
                                                </LinearGradient>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={s.cardHeadTitle}>Residential Address</Text>
                                                    <Text style={s.cardHeadSub}>
                                                        {locked.address ? 'Auto-synced & locked from KYC 🔒' : 'Enter your verified residential address'}
                                                    </Text>
                                                </View>
                                            </View>

                                            <ModernField
                                                label="Street Address"
                                                required
                                                icon="location-outline"
                                                value={address}
                                                onChangeText={setAddress}
                                                placeholder="e.g. Plot 124, Zoo Road"
                                                locked={locked.address}
                                            />

                                            <ModernDropdown
                                                label="State of Residence"
                                                required
                                                icon="flag-outline"
                                                value={stateName}
                                                placeholder="Select Nigerian State..."
                                                locked={locked.stateName}
                                                onPress={() =>
                                                    openDropdown({
                                                        title: 'Select State of Residence',
                                                        subtitle: '36 Nigerian States & FCT Abuja',
                                                        icon: 'flag',
                                                        searchable: true,
                                                        options: stateDropdownOptions,
                                                        selectedValue: stateName,
                                                        onSelect: (v) => {
                                                            setStateName(v);
                                                            if (!locked.city) setCity('');
                                                            closeDropdown();
                                                        },
                                                    })
                                                }
                                            />

                                            {!locked.city && lgaDropdownOptions.length > 0 ? (
                                                <ModernDropdown
                                                    label="City / Local Government (LGA)"
                                                    required
                                                    icon="map-outline"
                                                    value={city}
                                                    placeholder={`Select LGA in ${stateName}...`}
                                                    onPress={() =>
                                                        openDropdown({
                                                            title: `Select LGA (${stateName})`,
                                                            subtitle: 'Choose your Local Government Area',
                                                            icon: 'map',
                                                            searchable: true,
                                                            options: lgaDropdownOptions,
                                                            selectedValue: city,
                                                            onSelect: (v) => {
                                                                setCity(v);
                                                                closeDropdown();
                                                            },
                                                        })
                                                    }
                                                />
                                            ) : (
                                                <ModernField
                                                    label="City / Local Government (LGA)"
                                                    required
                                                    icon="map-outline"
                                                    value={city}
                                                    onChangeText={setCity}
                                                    placeholder="e.g. Kano Municipal"
                                                    locked={locked.city}
                                                />
                                            )}

                                            <ModernField
                                                label="Nearest Landmark"
                                                icon="navigate-outline"
                                                value={landmark}
                                                onChangeText={setLandmark}
                                                placeholder="e.g. Opposite Central Mosque / Plaza"
                                                badgeText="OPTIONAL"
                                            />
                                        </View>

                                        {/* Card B: Emergency Contact / Next of Kin */}
                                        <View style={[s.card, { marginTop: 12 }]}>
                                            <View style={s.cardHead}>
                                                <LinearGradient colors={[T.indigo, '#4338CA']} style={s.cardHeadIcon}>
                                                    <Ionicons name="people" size={16} color="#FFFFFF" />
                                                </LinearGradient>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={s.cardHeadTitle}>Next of Kin / Emergency Contact</Text>
                                                    <Text style={s.cardHeadSub}>Trusted contact for account recovery &amp; safety</Text>
                                                </View>
                                            </View>

                                            <ModernField
                                                label="Next of Kin Full Legal Name"
                                                required
                                                icon="person-outline"
                                                value={nextOfKinName}
                                                onChangeText={setNextOfKinName}
                                                placeholder="Full legal name of next of kin"
                                            />

                                            <ModernDropdown
                                                label="Relationship"
                                                required
                                                icon="heart-outline"
                                                value={nextOfKinRelationship}
                                                placeholder="Select relationship..."
                                                onPress={() =>
                                                    openDropdown({
                                                        title: 'Next of Kin Relationship',
                                                        subtitle: 'How this person is related to you',
                                                        icon: 'people',
                                                        options: RELATIONSHIP_OPTIONS,
                                                        selectedValue: nextOfKinRelationship,
                                                        onSelect: (v) => {
                                                            setNextOfKinRelationship(v);
                                                            closeDropdown();
                                                        },
                                                    })
                                                }
                                            />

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
                                    </>
                                )}

                                {/* ════════ STEP 4: FINAL REVIEW, ID & COMPLIANCE SIGN-OFF ════════ */}
                                {step === 4 && (
                                    <>
                                        {/* Executive Summary Preview Card */}
                                        <LinearGradient colors={[T.obsidian, T.navy]} style={s.reviewHeroCard}>
                                            <View style={s.reviewHeroHead}>
                                                <Ionicons name="document-text" size={16} color={T.gold} />
                                                <Text style={s.reviewHeroTitle}>APPLICATION SUMMARY REVIEW</Text>
                                            </View>
                                            {[
                                                { k: 'Applicant', v: fullName || '—' },
                                                { k: 'Category', v: accountCategory },
                                                { k: 'Occupation', v: (occupation === 'Other' ? customOccupation : occupation) || '—' },
                                                { k: 'Source', v: sourceOfFunds },
                                                { k: 'Purpose', v: purpose },
                                                { k: 'Volume / Avg', v: `${monthlyVolume} • ${averageAmount}` },
                                                { k: 'Next of Kin', v: `${nextOfKinName || '—'} (${nextOfKinRelationship})` },
                                            ].map((row, i) => (
                                                <View key={i} style={s.reviewRow}>
                                                    <Text style={s.reviewKey}>{row.k}</Text>
                                                    <Text style={s.reviewVal} numberOfLines={1}>{row.v}</Text>
                                                </View>
                                            ))}
                                        </LinearGradient>

                                        {/* Government ID & Compliance Declarations */}
                                        <View style={[s.card, { marginTop: 12 }]}>
                                            <View style={s.cardHead}>
                                                <LinearGradient colors={['#10B981', '#059669']} style={s.cardHeadIcon}>
                                                    <Ionicons name="shield-checkmark" size={16} color="#FFFFFF" />
                                                </LinearGradient>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={s.cardHeadTitle}>ID &amp; Compliance Sign-Off</Text>
                                                    <Text style={s.cardHeadSub}>Confirm identity &amp; AML declarations</Text>
                                                </View>
                                            </View>

                                            {!locked.idNumber && (
                                                <ModernDropdown
                                                    label="Government ID Type"
                                                    required
                                                    icon="id-card-outline"
                                                    value={idType}
                                                    placeholder="Select ID document type..."
                                                    onPress={() =>
                                                        openDropdown({
                                                            title: 'Government ID Document Type',
                                                            subtitle: 'Select an official Nigerian identity document',
                                                            icon: 'id-card',
                                                            options: ID_TYPE_OPTIONS,
                                                            selectedValue: idType,
                                                            onSelect: (v) => {
                                                                setIdType(v);
                                                                closeDropdown();
                                                            },
                                                        })
                                                    }
                                                />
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
                                                label="Security Audit Passphrase"
                                                icon="key-outline"
                                                value={securitySecretWord}
                                                onChangeText={setSecuritySecretWord}
                                                placeholder="Secret word for compliance call check"
                                                autoCapitalize="none"
                                                badgeText="OPTIONAL"
                                            />

                                            {/* PEP Declaration */}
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
                                                    I declare that all supplied details are genuine and all transfers are funded from legitimate activities in strict compliance with Nigerian AML/CFT regulations.
                                                </Text>
                                            </TouchableOpacity>

                                            {/* 24-Hour Maturation Buffer Notice */}
                                            <View style={s.cooldownCard}>
                                                <View style={s.cooldownIconSq}>
                                                    <Ionicons name="timer" size={16} color={T.sky} />
                                                </View>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={s.cooldownTitle}>Mandatory 24-Hour Security Buffer</Text>
                                                    <Text style={s.cooldownSub}>
                                                        Upon Compliance Admin approval, transfers automatically unlock 24 hours later to protect your wallet against unauthorized takeover.
                                                    </Text>
                                                </View>
                                            </View>
                                        </View>
                                    </>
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
                                    <TouchableOpacity onPress={handleNextStep} activeOpacity={0.86} style={{ flex: 2.1 }}>
                                        <LinearGradient colors={[T.obsidian, T.navy, T.royal]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.bottomPrimaryGrad}>
                                            <Text style={s.bottomPrimaryTxt}>Continue • {STEPS[step].title}</Text>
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

                    {/* ── UNIFIED SLEEK IN-SHEET DROPDOWN PICKER OVERLAY ── */}
                    {activeDropdown && (
                        <View style={s.dropdownOverlay}>
                            <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={closeDropdown} />
                            <View style={s.dropdownSheet}>
                                <View style={s.dropdownDrag} />
                                <View style={s.dropdownHead}>
                                    <LinearGradient colors={[T.navy, T.royal]} style={s.dropdownHeadSq}>
                                        <Ionicons name={activeDropdown.icon} size={17} color={T.goldBright} />
                                    </LinearGradient>
                                    <View style={{ flex: 1 }}>
                                        <Text style={s.dropdownTitle}>{activeDropdown.title}</Text>
                                        <Text style={s.dropdownSub}>{activeDropdown.subtitle}</Text>
                                    </View>
                                    <TouchableOpacity onPress={closeDropdown} style={s.dropdownCloseBtn} activeOpacity={0.75}>
                                        <Ionicons name="close" size={18} color={T.inkSub} />
                                    </TouchableOpacity>
                                </View>

                                {activeDropdown.searchable && (
                                    <View style={s.dropdownSearchBox}>
                                        <Ionicons name="search" size={16} color="#94A3B8" style={{ marginRight: 8 }} />
                                        <TextInput
                                            style={s.dropdownSearchInput}
                                            value={dropdownSearch}
                                            onChangeText={setDropdownSearch}
                                            placeholder="Search..."
                                            placeholderTextColor="#94A3B8"
                                            autoCorrect={false}
                                        />
                                        {dropdownSearch ? (
                                            <TouchableOpacity onPress={() => setDropdownSearch('')}>
                                                <Ionicons name="close-circle" size={16} color="#94A3B8" />
                                            </TouchableOpacity>
                                        ) : null}
                                    </View>
                                )}

                                <FlatList
                                    data={filteredDropdownOptions}
                                    keyExtractor={(item) => item.value}
                                    style={{ maxHeight: 340 }}
                                    showsVerticalScrollIndicator
                                    keyboardShouldPersistTaps="handled"
                                    renderItem={({ item }) => {
                                        const isSelected = activeDropdown.selectedValue === item.value;
                                        return (
                                            <TouchableOpacity
                                                onPress={() => {
                                                    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                                                    activeDropdown.onSelect(item.value);
                                                }}
                                                style={[s.optionRow, isSelected && s.optionRowActive]}
                                                activeOpacity={0.78}
                                            >
                                                <View style={[s.optionIconSq, isSelected && s.optionIconSqActive]}>
                                                    <Ionicons
                                                        name={item.icon || 'ellipse-outline'}
                                                        size={16}
                                                        color={isSelected ? T.obsidian : T.inkSub}
                                                    />
                                                </View>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={[s.optionLabel, isSelected && s.optionLabelActive]} numberOfLines={1}>
                                                        {item.label}
                                                    </Text>
                                                    {item.sub ? (
                                                        <Text style={s.optionSub} numberOfLines={1}>{item.sub}</Text>
                                                    ) : null}
                                                </View>
                                                {isSelected ? (
                                                    <Ionicons name="checkmark-circle" size={20} color={T.goldDark} />
                                                ) : (
                                                    <Ionicons name="chevron-forward" size={15} color="#CBD5E1" />
                                                )}
                                            </TouchableOpacity>
                                        );
                                    }}
                                    ListEmptyComponent={() => (
                                        <View style={{ paddingVertical: 28, alignItems: 'center', gap: 6 }}>
                                            <Ionicons name="search-outline" size={26} color="#94A3B8" />
                                            <Text style={{ color: T.inkSub, fontSize: 13, fontWeight: '800' }}>No matching option found</Text>
                                        </View>
                                    )}
                                />
                            </View>
                        </View>
                    )}
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

const s = StyleSheet.create({
    backdrop: {
        flex: 1,
        backgroundColor: 'rgba(5, 11, 24, 0.74)',
        justifyContent: 'flex-end',
    },
    sheet: {
        backgroundColor: T.bg,
        borderTopLeftRadius: 30,
        borderTopRightRadius: 30,
        height: '92%',
        width: '100%',
        maxWidth: 640,
        alignSelf: 'center',
        overflow: 'hidden',
        flexDirection: 'column',
        shadowColor: T.obsidian,
        shadowOffset: { width: 0, height: -12 },
        shadowOpacity: 0.34,
        shadowRadius: 24,
        elevation: 18,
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
        right: -34,
        top: -34,
        width: 126,
        height: 126,
        borderRadius: 63,
        borderWidth: 13,
        borderColor: 'rgba(245, 166, 35, 0.14)',
    },
    dragHandle: {
        width: 44,
        height: 4.5,
        borderRadius: 3,
        backgroundColor: 'rgba(255,255,255,0.26)',
        alignSelf: 'center',
        marginBottom: 12,
    },
    headerTopRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
    headerIconSq: {
        width: 44,
        height: 44,
        borderRadius: 15,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.3,
        borderColor: 'rgba(255,255,255,0.45)',
    },
    headerTitle: { color: '#FFFFFF', fontSize: 16.5, fontWeight: '900', letterSpacing: -0.2 },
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
        paddingVertical: 7,
        paddingHorizontal: 4,
        borderRadius: 11,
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

    scrollContent: { padding: 15, paddingBottom: 26 },

    // Loading & Success
    loadingWrap: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10, padding: 24 },
    loadingTitle: { color: T.ink, fontSize: 15.5, fontWeight: '900' },
    loadingSub: { color: T.inkMuted, fontSize: 12, fontWeight: '600' },
    successWrap: { padding: 24, alignItems: 'center' },
    successCircle: { width: 78, height: 78, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
    successTitle: { color: T.ink, fontSize: 21, fontWeight: '900', textAlign: 'center' },
    successDesc: { color: T.inkSub, fontSize: 13, textAlign: 'center', lineHeight: 20, marginTop: 8 },
    successSummaryBox: {
        width: '100%',
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        padding: 16,
        borderWidth: 1,
        borderColor: T.border,
        marginTop: 18,
    },
    successSummaryRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 9,
        borderBottomWidth: 1,
        borderColor: '#F1F5F9',
    },
    successSummaryLbl: { color: T.inkMuted, fontSize: 12, fontWeight: '700' },
    successSummaryVal: { color: T.ink, fontSize: 12.5, fontWeight: '900' },

    // Error Banner
    errorBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        backgroundColor: T.dangerSoft,
        borderWidth: 1.2,
        borderColor: '#FECACA',
        borderRadius: 15,
        padding: 12,
        marginBottom: 12,
    },
    errorBannerTxt: { flex: 1, color: '#991B1B', fontSize: 12, fontWeight: '800' },

    // Cards
    card: {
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
    cardHead: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 11,
        marginBottom: 15,
        paddingBottom: 12,
        borderBottomWidth: 1,
        borderColor: '#F1F5F9',
    },
    cardHeadIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    cardHeadTitle: { color: T.ink, fontSize: 14.5, fontWeight: '900' },
    cardHeadSub: { color: T.inkMuted, fontSize: 11, fontWeight: '600', marginTop: 1 },
    togglePill: {
        width: 30,
        height: 30,
        borderRadius: 10,
        backgroundColor: T.surfaceSoft,
        borderWidth: 1,
        borderColor: T.border,
        alignItems: 'center',
        justifyContent: 'center',
    },

    // Category Tiles
    categoryGrid: { flexDirection: 'row', gap: 10 },
    categoryTile: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        backgroundColor: T.surfaceSoft,
        borderWidth: 1.5,
        borderColor: T.border,
        borderRadius: 16,
        padding: 12,
    },
    categoryTileActive: { backgroundColor: T.navy, borderColor: T.gold },
    catIconSq: {
        width: 34,
        height: 34,
        borderRadius: 11,
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    catIconSqActive: { backgroundColor: T.gold },
    catTitle: { color: T.ink, fontSize: 12.5, fontWeight: '900' },
    catTitleActive: { color: '#FFFFFF' },
    catSub: { color: T.inkMuted, fontSize: 10, fontWeight: '600' },

    // Modern Inputs & Dropdown Triggers
    fieldWrap: { marginBottom: 13 },
    fieldLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, gap: 6 },
    fieldLabel: { color: T.ink, fontSize: 12, fontWeight: '800' },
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
    optionalPill: { backgroundColor: '#F1F5F9', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
    optionalPillTxt: { color: T.inkMuted, fontSize: 8.5, fontWeight: '900' },
    inputBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: T.surfaceSoft,
        borderWidth: 1.5,
        borderColor: T.border,
        borderRadius: 16,
        height: 54,
        paddingHorizontal: 11,
        gap: 10,
    },
    inputBoxFocused: { backgroundColor: '#FFFFFF', borderColor: T.gold },
    inputBoxLocked: { backgroundColor: T.lockedBg, borderColor: '#A7F3D0' },
    dropdownFilled: { backgroundColor: '#FFFFFF', borderColor: '#CBD5E1' },
    inputIconSq: {
        width: 34,
        height: 34,
        borderRadius: 11,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: T.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    inputIconSqLocked: { backgroundColor: T.emeraldSoft, borderColor: '#A7F3D0' },
    dropdownIconActive: { backgroundColor: T.goldSoft, borderColor: T.goldBorder },
    textInput: { flex: 1, color: T.ink, fontSize: 13.5, fontWeight: '700' },
    lockedValueTxt: { flex: 1, color: '#1E293B', fontSize: 13.5, fontWeight: '800' },
    dropdownValueTxt: { flex: 1, color: T.ink, fontSize: 13.5, fontWeight: '800' },
    lockTrailingSq: {
        width: 28,
        height: 28,
        borderRadius: 9,
        backgroundColor: T.emeraldSoft,
        alignItems: 'center',
        justifyContent: 'center',
    },
    chevronSq: {
        width: 28,
        height: 28,
        borderRadius: 9,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
        justifyContent: 'center',
    },
    chevronSqActive: { backgroundColor: T.gold },

    // Step 4 Executive Review Hero Card
    reviewHeroCard: {
        borderRadius: 22,
        padding: 16,
        borderWidth: 1.2,
        borderColor: 'rgba(245, 166, 35, 0.4)',
    },
    reviewHeroHead: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 10 },
    reviewHeroTitle: { color: '#FDE68A', fontSize: 10.5, fontWeight: '900', letterSpacing: 0.9 },
    reviewRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 5.5,
        borderBottomWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
    },
    reviewKey: { color: '#94A3B8', fontSize: 11.5, fontWeight: '700' },
    reviewVal: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800', flex: 1, textAlign: 'right' },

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
        height: 54,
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
        height: 54,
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
        width: 30,
        height: 30,
        borderRadius: 10,
        backgroundColor: T.gold,
        alignItems: 'center',
        justifyContent: 'center',
    },
    bottomSubmitGrad: {
        height: 54,
        borderRadius: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    bottomSubmitTxt: { color: T.obsidian, fontSize: 13.5, fontWeight: '900', letterSpacing: 0.4 },

    // Sleek In-Sheet Bottom-Sheet Dropdown Overlay
    dropdownOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(5, 11, 24, 0.58)',
        justifyContent: 'flex-end',
        zIndex: 50,
    },
    dropdownSheet: {
        backgroundColor: '#FFFFFF',
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        paddingHorizontal: 18,
        paddingTop: 10,
        paddingBottom: Platform.OS === 'ios' ? 30 : 18,
        maxHeight: '78%',
        shadowColor: T.obsidian,
        shadowOffset: { width: 0, height: -8 },
        shadowOpacity: 0.25,
        shadowRadius: 18,
        elevation: 20,
    },
    dropdownDrag: {
        width: 42,
        height: 4.5,
        borderRadius: 3,
        backgroundColor: '#CBD5E1',
        alignSelf: 'center',
        marginBottom: 12,
    },
    dropdownHead: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 14 },
    dropdownHeadSq: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    dropdownTitle: { color: T.ink, fontSize: 15.5, fontWeight: '900' },
    dropdownSub: { color: T.inkMuted, fontSize: 11, fontWeight: '600', marginTop: 1 },
    dropdownCloseBtn: {
        width: 34,
        height: 34,
        borderRadius: 12,
        backgroundColor: '#F1F5F9',
        alignItems: 'center',
        justifyContent: 'center',
    },
    dropdownSearchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: T.surfaceSoft,
        borderWidth: 1.2,
        borderColor: T.borderStrong,
        borderRadius: 14,
        height: 46,
        paddingHorizontal: 12,
        marginBottom: 12,
    },
    dropdownSearchInput: { flex: 1, color: T.ink, fontSize: 13.5, fontWeight: '600' },
    optionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 11,
        paddingVertical: 11,
        paddingHorizontal: 11,
        borderRadius: 15,
        marginBottom: 6,
        backgroundColor: T.surfaceSoft,
        borderWidth: 1,
        borderColor: T.border,
    },
    optionRowActive: { backgroundColor: T.goldSoft, borderColor: T.gold, borderWidth: 1.5 },
    optionIconSq: {
        width: 34,
        height: 34,
        borderRadius: 11,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: T.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    optionIconSqActive: { backgroundColor: T.gold, borderColor: T.goldDark },
    optionLabel: { color: T.ink, fontSize: 13, fontWeight: '800' },
    optionLabelActive: { color: T.navy, fontWeight: '900' },
    optionSub: { color: T.inkMuted, fontSize: 10.5, fontWeight: '600', marginTop: 1 },
});
