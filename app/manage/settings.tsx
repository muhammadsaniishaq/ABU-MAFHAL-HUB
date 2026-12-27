import { View, Text, Switch, TextInput, ScrollView, TouchableOpacity, ActivityIndicator, Alert, StyleSheet, Platform, KeyboardAvoidingView, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../services/supabase';
import { Stack, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Video, ResizeMode } from 'expo-av';
import { safeLaunchPicker } from '../../services/systemPickerTracker';
import { uploadMediaFile } from '../../services/mediaUpload';

const ToggleRow = ({ title, subtitle, value, onValueChange, icon, color }: any) => (
    <View style={s.toggleRow}>
        <View style={s.toggleLeft}>
            <View style={[s.iconBox, { backgroundColor: `${color}15` }]}>
                <Ionicons name={icon} size={18} color={color} />
            </View>
            <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={s.toggleTitle}>{title}</Text>
                <Text style={s.toggleSubtitle}>{subtitle}</Text>
            </View>
        </View>
        <Switch 
            value={value} 
            onValueChange={(val) => {
                if (Platform.OS !== 'web') Haptics.selectionAsync();
                onValueChange(val);
            }} 
            trackColor={{ true: color, false: '#e2e8f0' }} 
            thumbColor="#fff" 
        />
    </View>
);

const InputRow = ({ label, value, onChangeText, prefix, placeholder = "", keyboardType = "default" }: any) => (
    <View style={s.inputGroup}>
        <Text style={s.label}>{label}</Text>
        <View style={s.inputWrapper}>
            {prefix && (
                <View style={s.prefixBox}>
                    <Text style={s.inputPrefix}>{prefix}</Text>
                </View>
            )}
            <TextInput 
                value={value} 
                onChangeText={onChangeText} 
                style={s.input} 
                keyboardType={keyboardType}
                placeholder={placeholder}
                placeholderTextColor="#94a3b8"
            />
        </View>
    </View>
);

const ApiInputRow = ({ placeholder, value, onChangeText, isSecret = false }: any) => (
    <TextInput 
        value={value} 
        onChangeText={onChangeText} 
        placeholder={placeholder} 
        secureTextEntry={isSecret} 
        style={s.inputMono} 
        placeholderTextColor="#94a3b8" 
    />
);

export default function AdminSettings() {
    const router = useRouter();
    
    // Core Settings
    const [maintenance, setMaintenance] = useState(false);
    const [registrations, setRegistrations] = useState(true);
    const [requireEmailVerif, setRequireEmailVerif] = useState(false);
    const [forceAppUpdate, setForceAppUpdate] = useState(false);
    const [minAppVersion, setMinAppVersion] = useState('1.0.4');
    const [latestAppVersion, setLatestAppVersion] = useState('1.0.4');
    const [broadcastWhatsAppOnUpdate, setBroadcastWhatsAppOnUpdate] = useState(true);
    const [playStoreUrl, setPlayStoreUrl] = useState('https://play.google.com/store/apps/details?id=com.muhammmadsaniishaq.abumafhalsub');
    const [appStoreUrl, setAppStoreUrl] = useState('https://apps.apple.com/app/abu-mafhal-sub');
    const [appStoreStatus, setAppStoreStatus] = useState<'coming_soon' | 'live'>('coming_soon');
    const [appUpdateMessage, setAppUpdateMessage] = useState('');
    const [allowBiometrics, setAllowBiometrics] = useState(true);
    const [autoApproveKyc, setAutoApproveKyc] = useState(false);
    const [hideUserBalances, setHideUserBalances] = useState(false);

    // Economics
    const [usdNgnRate, setUsdNgnRate] = useState('1450.00');
    const [agentCommission, setAgentCommission] = useState('2.5');
    const [dailyWithdrawalLimit, setDailyWithdrawalLimit] = useState('50000');
    const [minWithdrawal, setMinWithdrawal] = useState('1000');
    const [referralBonus, setReferralBonus] = useState('500');
    const [welcomeBonus, setWelcomeBonus] = useState('0');
    const [fundingFeeValue, setFundingFeeValue] = useState('0');
    const [fundingFeeType, setFundingFeeType] = useState('percentage');
    const [fundingFeeFixedThreshold, setFundingFeeFixedThreshold] = useState('5000');
    const [fundingFeeUnderThreshold, setFundingFeeUnderThreshold] = useState('50');
    const [fundingFeeAboveThreshold, setFundingFeeAboveThreshold] = useState('1');
    const [transferFeeThreshold, setTransferFeeThreshold] = useState('10000');
    const [transferFeeBelow10k, setTransferFeeBelow10k] = useState('22');
    const [transferFeeAbove10k, setTransferFeeAbove10k] = useState('62');
    const [transferProvider, setTransferProvider] = useState<'flutterwave' | 'paystack'>('flutterwave');
    const [checkingFlwBal, setCheckingFlwBal] = useState(false);
    const [flwBalanceDisplay, setFlwBalanceDisplay] = useState<string | null>(null);
    const [userBulkSmsPrice, setUserBulkSmsPrice] = useState('10.00');

    // Comms
    const [supportWhatsapp, setSupportWhatsapp] = useState('');
    const [supportWhatsappGroup, setSupportWhatsappGroup] = useState('');
    const [supportWhatsappChannel, setSupportWhatsappChannel] = useState('');
    const [supportEmail, setSupportEmail] = useState('');
    const [supportFacebook, setSupportFacebook] = useState('');
    const [supportTwitter, setSupportTwitter] = useState('');
    const [supportInstagram, setSupportInstagram] = useState('');
    const [supportTelegram, setSupportTelegram] = useState('');
    const [supportTiktok, setSupportTiktok] = useState('');
    const [supportYoutube, setSupportYoutube] = useState('');
    const [supportLinkedin, setSupportLinkedin] = useState('');
    const [supportOfficeAddress, setSupportOfficeAddress] = useState('');

    // WhatsApp VTU Bot & Automation
    const [whatsappBotEnabled, setWhatsappBotEnabled] = useState(true);
    const [whatsappBotNumber, setWhatsappBotNumber] = useState('');
    const [whatsappPhoneNumberId, setWhatsappPhoneNumberId] = useState('');
    const [whatsappAccessToken, setWhatsappAccessToken] = useState('');
    const [whatsappVerifyToken, setWhatsappVerifyToken] = useState('abumafhal_wa_verify_2026');
    const [whatsappAdminCallPhone, setWhatsappAdminCallPhone] = useState('');
    const [whatsappOtpTemplateName, setWhatsappOtpTemplateName] = useState('verification_code');
    const [whatsappOtpTemplateLang, setWhatsappOtpTemplateLang] = useState('en_US');
    const [otpTestPhone, setOtpTestPhone] = useState('');
    const [testingOtp, setTestingOtp] = useState(false);
    const [otpTestResult, setOtpTestResult] = useState<any>(null);
    
    // Global Announcement
    const [announcementText, setAnnouncementText] = useState('');
    const [announcementUrl, setAnnouncementUrl] = useState('');
    const [announcementType, setAnnouncementType] = useState('image');
    const [announcementActive, setAnnouncementActive] = useState(false);
    const [announcementFitMode, setAnnouncementFitMode] = useState<'contain' | 'cover'>('contain');

    // Offer Alert State
    const [offerActive, setOfferActive] = useState(false);
    const [offerBadge, setOfferBadge] = useState('HOT DEAL 🔥');
    const [offerTitle, setOfferTitle] = useState('');
    const [offerDescription, setOfferDescription] = useState('');
    const [offerTargetPage, setOfferTargetPage] = useState('/data');
    const [offerCustomUrl, setOfferCustomUrl] = useState('');
    const [offerButtonText, setOfferButtonText] = useState('Buy Now ➔');
    const [offerTheme, setOfferTheme] = useState<'amber' | 'emerald' | 'navy' | 'crimson' | 'indigo'>('amber');
    
    // UI State
    const [loading, setLoading] = useState(false);
    const [keysLoading, setKeysLoading] = useState(false);
    const [activeTab, setActiveTab] = useState<'system' | 'features' | 'economics' | 'api'>('system');

    const allKnownFeatures = [
      'feature_transfer', 'feature_airtime', 'feature_data', 'feature_sim', 'feature_telecom_sim', 'feature_education',
      'feature_bills', 'feature_cards',
      'feature_crypto', 'feature_analytics', 'feature_rewards', 'feature_qr',
      'feature_bvn', 'feature_nin', 'feature_cac',
      'feature_smile', 'feature_social', 'feature_bulk_sms'
    ];
    
    const [features, setFeatures] = useState<Record<string, boolean>>(
        allKnownFeatures.reduce((acc, key) => ({ ...acc, [key]: true }), {})
    );
    const [expandedApi, setExpandedApi] = useState<string | null>('all');

    const isVendorSelected = (vendorKey: string) => {
        if (!vtuVendor) return vendorKey === 'clubkonnect';
        if (vtuVendor === 'auto') return true;
        return vtuVendor.split(',').map(v => v.trim()).includes(vendorKey);
    };

    const toggleVendorSelect = (vendorKey: string) => {
        let list = vtuVendor ? vtuVendor.split(',').map(v => v.trim()) : ['clubkonnect'];
        if (list.includes(vendorKey)) {
            if (list.length > 1) {
                list = list.filter(v => v !== vendorKey);
            } else {
                Alert.alert("Notice", "You must keep at least 1 API provider active.");
                return;
            }
        } else {
            list.push(vendorKey);
        }
        setVtuVendor(list.join(','));
    };

    // Virtual Accounts & Payment Keys
    const [payvesselKey, setPayvesselKey] = useState('');
    const [payvesselSecret, setPayvesselSecret] = useState('');
    const [payvesselBusinessId, setPayvesselBusinessId] = useState('');
    const [paystackKey, setPaystackKey] = useState('');
    const [flutterwaveKey, setFlutterwaveKey] = useState('');

    // Identity & Communication Keys
    const [identityApiKey, setIdentityApiKey] = useState('');
    const [agentHubApiKey, setAgentHubApiKey] = useState('');
    const [smileIdKey, setSmileIdKey] = useState('');
    const [smilePartnerId, setSmilePartnerId] = useState('');
    const [smileEnv, setSmileEnv] = useState('sandbox');
    const [termiiKey, setTermiiKey] = useState('');
    const [openAiKey, setOpenAiKey] = useState('');
    const [bigiToken, setBigiToken] = useState('');
    const [bigiPin, setBigiPin] = useState('');
    const [bilalToken, setBilalToken] = useState('');

    // Bigi API & Vendor Setting
    const [vtuVendor, setVtuVendor] = useState('clubkonnect');

    useEffect(() => {
        fetchSettings();
    }, []);

    const fetchSettings = async () => {
        try {
            // Economics
            const { data } = await supabase.from('exchange_rates').select('sell_rate').eq('pair', 'USDT / NGN').single();
            if (data) setUsdNgnRate(String(data.sell_rate));

            // System Secrets for WhatsApp Bot
            const { data: systemSecrets } = await supabase.from('system_secrets').select('key, value');
            if (systemSecrets) {
                systemSecrets.forEach(s => {
                    if (s.key === 'WHATSAPP_PHONE_NUMBER_ID' && s.value) setWhatsappPhoneNumberId(s.value);
                    if (s.key === 'WHATSAPP_ACCESS_TOKEN' && s.value) setWhatsappAccessToken(s.value);
                    if (s.key === 'WHATSAPP_VERIFY_TOKEN' && s.value) setWhatsappVerifyToken(s.value);
                    if (s.key === 'WHATSAPP_BOT_NUMBER' && s.value) setWhatsappBotNumber(s.value);
                    if (s.key === 'WHATSAPP_ADMIN_CALL_PHONE' && s.value) setWhatsappAdminCallPhone(s.value);
                    if (s.key === 'WHATSAPP_OTP_TEMPLATE_NAME' && s.value) setWhatsappOtpTemplateName(s.value);
                    if (s.key === 'WHATSAPP_OTP_TEMPLATE_LANG' && s.value) setWhatsappOtpTemplateLang(s.value);
                });
            }

            const { data: appSettings } = await supabase.from('app_settings').select('*');
            if (appSettings) {
                appSettings.forEach(s => {
                    if (s.key === 'maintenance_mode') setMaintenance(s.value === 'true');
                    if (s.key === 'allow_registrations') setRegistrations(s.value === 'true');
                    if (s.key === 'require_email_verif') setRequireEmailVerif(s.value === 'true');
                    if (s.key === 'force_app_update') setForceAppUpdate(s.value === 'true');
                    if (s.key === 'min_app_version') setMinAppVersion(s.value || '1.0.4');
                    if (s.key === 'latest_app_version') setLatestAppVersion(s.value || '1.0.4');
                    if (s.key === 'broadcast_whatsapp_on_update') setBroadcastWhatsAppOnUpdate(s.value !== 'false');
                    if (s.key === 'play_store_url') setPlayStoreUrl(s.value || 'https://play.google.com/store/apps/details?id=com.muhammmadsaniishaq.abumafhalsub');
                    if (s.key === 'app_store_url') setAppStoreUrl(s.value || 'https://apps.apple.com/app/abu-mafhal-sub');
                    if (s.key === 'app_store_status') setAppStoreStatus(s.value === 'live' ? 'live' : 'coming_soon');
                    if (s.key === 'app_update_message') setAppUpdateMessage(s.value || '');
                    if (s.key === 'allow_biometrics') setAllowBiometrics(s.value === 'true');
                    if (s.key === 'auto_approve_kyc') setAutoApproveKyc(s.value === 'true');
                    if (s.key === 'hide_user_balances') setHideUserBalances(s.value === 'true');
                    
                    if (s.key === 'agent_commission') setAgentCommission(s.value);
                    if (s.key === 'daily_withdrawal_limit') setDailyWithdrawalLimit(s.value);
                    if (s.key === 'min_withdrawal') setMinWithdrawal(s.value);
                    if (s.key === 'referral_bonus') setReferralBonus(s.value);
                    if (s.key === 'welcome_bonus') setWelcomeBonus(s.value);
                    if (s.key === 'funding_fee_percentage') setFundingFeeValue(s.value); // Legacy migration
                    if (s.key === 'funding_fee_value') setFundingFeeValue(s.value);
                    if (s.key === 'funding_fee_type') setFundingFeeType(s.value);
                    if (s.key === 'funding_fee_fixed_threshold') setFundingFeeFixedThreshold(s.value);
                    if (s.key === 'funding_fee_under_threshold') setFundingFeeUnderThreshold(s.value);
                    if (s.key === 'funding_fee_above_threshold') setFundingFeeAboveThreshold(s.value);
                    if (s.key === 'transfer_fee_threshold') setTransferFeeThreshold(s.value);
                    if (s.key === 'transfer_fee_below_10k') setTransferFeeBelow10k(s.value);
                    if (s.key === 'transfer_fee_above_10k') setTransferFeeAbove10k(s.value);
                    if (s.key === 'transfer_provider') setTransferProvider(s.value === 'paystack' ? 'paystack' : 'flutterwave');
                    if (s.key === 'user_bulk_sms_price') setUserBulkSmsPrice(s.value);
                    
                    if (s.key === 'support_whatsapp') setSupportWhatsapp(s.value);
                    if (s.key === 'support_whatsapp_group' || s.key === 'whatsapp_group_link') setSupportWhatsappGroup(s.value || '');
                    if (s.key === 'support_whatsapp_channel' || s.key === 'whatsapp_channel_link') setSupportWhatsappChannel(s.value || '');
                    if (s.key === 'support_email') setSupportEmail(s.value);
                    if (s.key === 'support_facebook') setSupportFacebook(s.value);
                    if (s.key === 'support_twitter') setSupportTwitter(s.value);
                    if (s.key === 'support_instagram') setSupportInstagram(s.value);
                    if (s.key === 'support_telegram') setSupportTelegram(s.value);
                    if (s.key === 'support_tiktok') setSupportTiktok(s.value || '');
                    if (s.key === 'support_youtube') setSupportYoutube(s.value || '');
                    if (s.key === 'support_linkedin') setSupportLinkedin(s.value || '');
                    if (s.key === 'support_office_address') setSupportOfficeAddress(s.value);
                    if (s.key === 'whatsapp_bot_enabled') setWhatsappBotEnabled(s.value === 'true' || s.value === true);
                    if (s.key === 'whatsapp_bot_number') setWhatsappBotNumber(prev => prev || s.value || '');
                    if (s.key === 'whatsapp_admin_call_phone') setWhatsappAdminCallPhone(prev => prev || s.value || '');
                    if (s.key === 'WHATSAPP_PHONE_NUMBER_ID') setWhatsappPhoneNumberId(prev => prev || s.value || '');
                    if (s.key === 'WHATSAPP_ACCESS_TOKEN') setWhatsappAccessToken(prev => prev || s.value || '');
                    if (s.key === 'WHATSAPP_VERIFY_TOKEN') setWhatsappVerifyToken(prev => prev || s.value || 'abumafhal_wa_verify_2026');
                    if (s.key === 'WHATSAPP_OTP_TEMPLATE_NAME') setWhatsappOtpTemplateName(prev => s.value || prev || 'verification_code');
                    if (s.key === 'WHATSAPP_OTP_TEMPLATE_LANG') setWhatsappOtpTemplateLang(prev => s.value || prev || 'en_US');
                    if (s.key === 'global_announcement') {
                        try {
                            const parsed = JSON.parse(s.value);
                            setAnnouncementText(parsed.text || '');
                            setAnnouncementUrl(parsed.mediaUrl || '');
                            setAnnouncementType(parsed.mediaType || 'image');
                            setAnnouncementActive(parsed.isActive === true);
                            setAnnouncementFitMode(parsed.fitMode || 'contain');
                        } catch (e) {
                            setAnnouncementText(s.value);
                        }
                    }
                    if (s.key === 'offer_alert') {
                        try {
                            const parsed = typeof s.value === 'string' ? JSON.parse(s.value) : s.value;
                            if (parsed) {
                                setOfferActive(parsed.is_active === true);
                                if (parsed.badge) setOfferBadge(parsed.badge);
                                if (parsed.title) setOfferTitle(parsed.title);
                                if (parsed.description) setOfferDescription(parsed.description);
                                if (parsed.target_page) setOfferTargetPage(parsed.target_page);
                                if (parsed.custom_url !== undefined) setOfferCustomUrl(parsed.custom_url);
                                if (parsed.button_text) setOfferButtonText(parsed.button_text);
                                if (parsed.theme) setOfferTheme(parsed.theme);
                            }
                        } catch (_) {}
                    }
                    if (s.key === 'hidden_features') {
                        try {
                            const hiddenList: string[] = JSON.parse(s.value);
                            setFeatures(prev => {
                                const newFeatures = { ...prev };
                                hiddenList.forEach(feat => { newFeatures[feat] = false; });
                                return newFeatures;
                            });
                        } catch (e) { }
                    }
                    if (s.key === 'vtu_vendor') setVtuVendor(s.value || 'clubkonnect');
                });
            }

            // API Keys
            const { data: secrets } = await supabase.from('system_secrets').select('key, value');
            if (secrets) {
                secrets.forEach((secret) => {
                    if (secret.key === 'PAYSTACK_SECRET_KEY') setPaystackKey(secret.value);
                    if (secret.key === 'PAYVESSEL_API_KEY') setPayvesselKey(secret.value);
                    if (secret.key === 'PAYVESSEL_API_SECRET') setPayvesselSecret(secret.value);
                    if (secret.key === 'PAYVESSEL_BUSINESS_ID') setPayvesselBusinessId(secret.value);
                    if (secret.key === 'FLUTTERWAVE_SECRET_KEY') setFlutterwaveKey(secret.value);
                    if (secret.key === 'IDENTITY_API_KEY') setIdentityApiKey(secret.value);
                    if (secret.key === 'AGENTHUB_API_KEY') setAgentHubApiKey(secret.value);
                    if (secret.key === 'SMILE_ID_KEY') setSmileIdKey(secret.value);
                    if (secret.key === 'SMILE_ID_PARTNER_ID') setSmilePartnerId(secret.value);
                    if (secret.key === 'SMILE_ID_ENVIRONMENT') setSmileEnv(secret.value || 'sandbox');
                    if (secret.key === 'TERMII_API_KEY') setTermiiKey(secret.value);
                    if (secret.key === 'OPENAI_API_KEY') setOpenAiKey(secret.value);
                    if (secret.key === 'BIGI_API_TOKEN') setBigiToken(secret.value);
                    if (secret.key === 'BIGI_API_PIN') setBigiPin(secret.value);
                    if (secret.key === 'BILALSADASUB_TOKEN') setBilalToken(secret.value);
                });
            }
        } catch (e) { console.error(e); }
    };

    const handleSaveKeys = async () => {
        setKeysLoading(true);
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        try {
            const keysToSave = [
                { key: 'PAYSTACK_SECRET_KEY', value: paystackKey, description: 'Paystack Secret Key' },
                { key: 'PAYVESSEL_API_KEY', value: payvesselKey, description: 'Payvessel API Key' },
                { key: 'PAYVESSEL_API_SECRET', value: payvesselSecret, description: 'Payvessel API Secret' },
                { key: 'PAYVESSEL_BUSINESS_ID', value: payvesselBusinessId, description: 'Payvessel Business ID' },
                { key: 'FLUTTERWAVE_SECRET_KEY', value: flutterwaveKey, description: 'Flutterwave Secret Key' },
                { key: 'IDENTITY_API_KEY', value: identityApiKey, description: 'Identity Provider API Key' },
                { key: 'AGENTHUB_API_KEY', value: agentHubApiKey, description: 'AgentHub API Key (agenthub.ng)' },
                { key: 'SMILE_ID_KEY', value: smileIdKey, description: 'SmileID API Key' },
                { key: 'SMILE_ID_PARTNER_ID', value: smilePartnerId, description: 'SmileID Partner ID' },
                { key: 'SMILE_ID_ENVIRONMENT', value: smileEnv, description: 'SmileID Environment (sandbox or production)' },
                { key: 'TERMII_API_KEY', value: termiiKey, description: 'Termii SMS API Key' },
                { key: 'OPENAI_API_KEY', value: openAiKey, description: 'OpenAI API Key for Cortex AI' },
                { key: 'BIGI_API_TOKEN', value: bigiToken, description: 'Bigisub SMS API Token' },
                { key: 'BIGI_API_PIN', value: bigiPin, description: 'Bigisub SMS API PIN' },
                { key: 'BILALSADASUB_TOKEN', value: bilalToken, description: 'Bilalsadasub API Token' }
            ].filter(k => k.value && k.value.trim() !== '');

            if (keysToSave.length > 0) {
                const { error } = await supabase.from('system_secrets').upsert(keysToSave);
                if (error) throw error;
            }
            if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            Alert.alert('Success', 'API keys have been securely encrypted and stored.');
        } catch (error: any) {
            Alert.alert('Error', error.message);
        } finally {
            setKeysLoading(false);
        }
    };

    const handleCheckFlwBalance = async () => {
        setCheckingFlwBal(true);
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        try {
            const { data, error } = await supabase.functions.invoke('payment-webhook', {
                body: { action: 'check_flutterwave_balance' }
            });
            if (error || !data?.success) {
                Alert.alert("Flutterwave Balance Check", data?.error || error?.message || "Could not retrieve Flutterwave balance.");
            } else {
                const avail = typeof data.available_balance === 'number' ? data.available_balance : parseFloat(data.available_balance || '0');
                const formatted = `₦${avail.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;
                setFlwBalanceDisplay(formatted);
                if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                Alert.alert(
                    "Flutterwave Settlement Balance", 
                    `Available NGN Balance: ${formatted}\nMode: ${data.is_live ? 'Live Mode' : 'Test Mode'}\n\nThis balance is used for instant automated user bank transfers.`
                );
            }
        } catch (e: any) {
            Alert.alert("Balance Check Error", e.message || "Failed to query Flutterwave balance");
        } finally {
            setCheckingFlwBal(false);
        }
    };

    const handleUpdateSettings = async () => {
        setLoading(true);
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        try {
            // Update Economics
            await supabase
                .from('exchange_rates')
                .update({ sell_rate: parseFloat(usdNgnRate), updated_at: new Date().toISOString() })
                .eq('pair', 'USDT / NGN');

            // Update System Settings
            const hiddenFeaturesList = Object.entries(features)
                .filter(([_, isVisible]) => !isVisible)
                .map(([key, _]) => key);

            const settingsToSave = [
                { key: 'maintenance_mode', value: String(maintenance) },
                { key: 'allow_registrations', value: String(registrations) },
                { key: 'require_email_verif', value: String(requireEmailVerif) },
                { key: 'force_app_update', value: String(forceAppUpdate) },
                { key: 'min_app_version', value: minAppVersion },
                { key: 'latest_app_version', value: latestAppVersion },
                { key: 'broadcast_whatsapp_on_update', value: String(broadcastWhatsAppOnUpdate) },
                { key: 'play_store_url', value: playStoreUrl },
                { key: 'app_store_url', value: appStoreUrl },
                { key: 'app_store_status', value: appStoreStatus },
                { key: 'app_update_message', value: appUpdateMessage },
                { key: 'allow_biometrics', value: String(allowBiometrics) },
                { key: 'auto_approve_kyc', value: String(autoApproveKyc) },
                { key: 'hide_user_balances', value: String(hideUserBalances) },
                { key: 'hidden_features', value: JSON.stringify(hiddenFeaturesList) },
                { key: 'agent_commission', value: agentCommission },
                { key: 'daily_withdrawal_limit', value: dailyWithdrawalLimit },
                { key: 'min_withdrawal', value: minWithdrawal },
                { key: 'referral_bonus', value: referralBonus },
                { key: 'welcome_bonus', value: welcomeBonus },
                { key: 'funding_fee_value', value: fundingFeeValue },
                { key: 'funding_fee_type', value: fundingFeeType },
                { key: 'funding_fee_fixed_threshold', value: fundingFeeFixedThreshold },
                { key: 'funding_fee_under_threshold', value: fundingFeeUnderThreshold },
                { key: 'funding_fee_above_threshold', value: fundingFeeAboveThreshold },
                { key: 'transfer_fee_threshold', value: transferFeeThreshold },
                { key: 'transfer_fee_below_10k', value: transferFeeBelow10k },
                { key: 'transfer_fee_above_10k', value: transferFeeAbove10k },
                { key: 'transfer_provider', value: transferProvider },
                { key: 'user_bulk_sms_price', value: userBulkSmsPrice },
                { key: 'support_whatsapp', value: supportWhatsapp },
                { key: 'support_whatsapp_group', value: supportWhatsappGroup },
                { key: 'support_whatsapp_channel', value: supportWhatsappChannel },
                { key: 'support_email', value: supportEmail },
                { key: 'support_facebook', value: supportFacebook },
                { key: 'support_twitter', value: supportTwitter },
                { key: 'support_instagram', value: supportInstagram },
                { key: 'support_telegram', value: supportTelegram },
                { key: 'support_tiktok', value: supportTiktok },
                { key: 'support_youtube', value: supportYoutube },
                { key: 'support_linkedin', value: supportLinkedin },
                { key: 'support_office_address', value: supportOfficeAddress },
                { key: 'whatsapp_bot_enabled', value: String(whatsappBotEnabled) },
                { key: 'whatsapp_bot_number', value: whatsappBotNumber },
                { key: 'WHATSAPP_BOT_NUMBER', value: whatsappBotNumber },
                { key: 'whatsapp_admin_call_phone', value: whatsappAdminCallPhone },
                { key: 'WHATSAPP_ADMIN_CALL_PHONE', value: whatsappAdminCallPhone },
                { key: 'WHATSAPP_PHONE_NUMBER_ID', value: whatsappPhoneNumberId },
                { key: 'WHATSAPP_ACCESS_TOKEN', value: whatsappAccessToken },
                { key: 'WHATSAPP_VERIFY_TOKEN', value: whatsappVerifyToken },
                { key: 'WHATSAPP_OTP_TEMPLATE_NAME', value: whatsappOtpTemplateName.trim() },
                { key: 'WHATSAPP_OTP_TEMPLATE_LANG', value: whatsappOtpTemplateLang.trim() || 'en_US' },
                { key: 'vtu_vendor', value: vtuVendor },
                { key: 'global_announcement', value: JSON.stringify({
                    text: announcementText,
                    mediaUrl: announcementUrl,
                    mediaType: announcementType,
                    isActive: announcementActive,
                    fitMode: announcementFitMode,
                }) },
                { key: 'offer_alert', value: JSON.stringify({
                    is_active: offerActive,
                    badge: offerBadge,
                    title: offerTitle,
                    description: offerDescription,
                    target_page: offerTargetPage,
                    custom_url: offerCustomUrl,
                    button_text: offerButtonText,
                    theme: offerTheme,
                    updated_at: Date.now(),
                }) }
            ];
            
            const { error } = await supabase.from('app_settings').upsert(settingsToSave, { onConflict: 'key' });
            if (error) throw error;

            // Sync WhatsApp secrets to system_secrets table
            const waSecretsToSync = [
                { key: 'WHATSAPP_PHONE_NUMBER_ID', value: whatsappPhoneNumberId },
                { key: 'WHATSAPP_ACCESS_TOKEN', value: whatsappAccessToken },
                { key: 'WHATSAPP_VERIFY_TOKEN', value: whatsappVerifyToken },
                { key: 'WHATSAPP_OTP_TEMPLATE_NAME', value: whatsappOtpTemplateName.trim() },
                { key: 'WHATSAPP_OTP_TEMPLATE_LANG', value: whatsappOtpTemplateLang.trim() || 'en_US' },
                { key: 'WHATSAPP_BOT_NUMBER', value: whatsappBotNumber },
                { key: 'WHATSAPP_ADMIN_CALL_PHONE', value: whatsappAdminCallPhone },
                { key: 'WHATSAPP_OTP_TEMPLATE_NAME', value: whatsappOtpTemplateName.trim() },
                { key: 'WHATSAPP_OTP_TEMPLATE_LANG', value: whatsappOtpTemplateLang.trim() || 'en_US' }
            ];
            for (const item of waSecretsToSync) {
                if (item.value) {
                    await supabase.from('system_secrets').upsert({ key: item.key, value: item.value }, { onConflict: 'key' });
                }
            }
            
            try {
                await AsyncStorage.setItem('@app_hidden_features_cache', JSON.stringify(hiddenFeaturesList));
                // Sync feature_flags table
                const flagUpdates = Object.entries(features).map(([key, isEnabled]) => 
                    supabase.from('feature_flags').update({ is_enabled: isEnabled }).eq('feature_key', key)
                );
                await Promise.allSettled(flagUpdates);
            } catch (_) {}

            // Automatic WhatsApp release broadcast to all users
            if (broadcastWhatsAppOnUpdate && latestAppVersion) {
                try {
                    const waBody = `🚀 *SABON APPLICATION VERSION YA FITO! (NEW UPDATE ALERT)*\n\nSanarwa ga dukkan abokan huldar *ABU MAFHAL SUB*:\n\nAn fitar da sabon Application Update: *v${latestAppVersion}*!\n\n${appUpdateMessage ? `🌟 *Bayani:* ${appUpdateMessage}\n\n` : ''}📥 *Danna nan domin sabuntawa kai tsaye (Download / Update Now):*\n🔗 Google Play Store:\n${playStoreUrl}\n\nKu gaggauta sabunta manhajarku domin cin gajiyar sabbin tsare-tsare masu inganci da sauri.\n\nNagode da kasancewa tare da *ABU MAFHAL SUB*! 🛡️⚡`;
                    supabase.functions.invoke('send-communication', {
                        body: {
                            type: 'whatsapp',
                            recipient_mode: 'all',
                            subject: `🚀 Sabon Update v${latestAppVersion} Ya Fito!`,
                            body: waBody,
                            version: latestAppVersion,
                            playStoreUrl: playStoreUrl,
                            priority: 'high'
                        }
                    }).catch(() => {});
                } catch (_) {}
            }
            
            if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            Alert.alert(
                'Success', 
                `System preferences saved and synced across all devices.${broadcastWhatsAppOnUpdate ? ' WhatsApp announcement queued for all users.' : ''}`
            );
        } catch (error: any) {
            Alert.alert('Error', error.message);
        } finally {
            setLoading(false);
        }
    };
    const handleSaveVtuVendor = async () => {
        setLoading(true);
        try {
            const { error } = await supabase.from('app_settings').upsert([
                { key: 'vtu_vendor', value: vtuVendor }
            ], { onConflict: 'key' });
            
            if (error) throw error;
            if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            Alert.alert('Success', `VTU Vendor successfully switched to ${vtuVendor.toUpperCase()}`);
        } catch (error: any) {
            Alert.alert('Error', error.message);
        } finally {
            setLoading(false);
        }
    };

    const pickAnnouncementMedia = async () => {
        try {
            let result = await safeLaunchPicker(() => ImagePicker.launchImageLibraryAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.All,
                allowsEditing: false, // Prevents phone gallery from cropping or trimming the banner
                quality: 1, // 100% Maximum High Quality
                videoExportPreset: ImagePicker.VideoExportPreset.Passthrough, // Uncompressed HD master quality
                videoMaxDuration: 180,
            }));

            if (!result.canceled && result.assets && result.assets[0]?.uri) {
                setLoading(true);
                const asset = result.assets[0];
                const isVideo = asset.type === 'video' || 
                    asset.uri.toLowerCase().endsWith('.mp4') || 
                    asset.uri.toLowerCase().endsWith('.mov') ||
                    asset.uri.toLowerCase().endsWith('.webm');
                
                const fileExt = isVideo ? 'mp4' : 'jpg';
                const fileName = `announcements/announcement_${Date.now()}.${fileExt}`;
                const mimeType = isVideo ? 'video/mp4' : 'image/jpeg';
                
                const uploadRes = await uploadMediaFile({
                    uri: asset.uri,
                    bucket: 'banners',
                    folder: 'announcements',
                    fileName,
                    mimeType,
                    base64: asset.base64,
                    isVideo,
                });

                if (uploadRes.success && uploadRes.publicUrl) {
                    setAnnouncementType(isVideo ? 'video' : 'image');
                    setAnnouncementUrl(uploadRes.publicUrl);
                    Alert.alert('Media Uploaded! 🎉', isVideo ? 'Video uploaded successfully in original quality.' : 'Media uploaded successfully.');
                } else {
                    Alert.alert('Upload Notice', uploadRes.error || 'Could not upload media. Please try again.');
                }
            }
        } catch (error: any) {
            Alert.alert('Error', error.message);
        } finally {
            setLoading(false);
        }
    };



    return (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.container}>
            <Stack.Screen options={{ headerShown: false }} />
            
            {/* Premium Header */}
            <LinearGradient colors={['#060d21', '#121F42']} style={s.header}>
                <SafeAreaView edges={['top']}>
                    <View style={s.headerContent}>
                        <TouchableOpacity onPress={() => router.back()} style={s.backBtn} activeOpacity={0.7}>
                            <Ionicons name="arrow-back" size={20} color="#ffffff" />
                        </TouchableOpacity>
                        <View style={{ flex: 1, alignItems: 'center' }}>
                            <Text style={s.headerTitle}>Admin Settings</Text>
                            <Text style={s.headerSubtitle}>System Control Panel</Text>
                        </View>
                        <View style={{ width: 40 }} />
                    </View>

                    {/* Custom Tabs */}
                    <View style={s.tabContainer}>
                        <TouchableOpacity onPress={() => setActiveTab('system')} style={[s.tabBtn, activeTab === 'system' && s.tabBtnActive]}>
                            <Ionicons name="settings-outline" size={14} color={activeTab === 'system' ? '#0d1b3e' : '#94a3b8'} style={{ marginRight: 4 }} />
                            <Text style={[s.tabText, activeTab === 'system' && s.tabTextActive]}>System</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => setActiveTab('features')} style={[s.tabBtn, activeTab === 'features' && s.tabBtnActive]}>
                            <Ionicons name="apps-outline" size={14} color={activeTab === 'features' ? '#0d1b3e' : '#94a3b8'} style={{ marginRight: 4 }} />
                            <Text style={[s.tabText, activeTab === 'features' && s.tabTextActive]}>Features</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => setActiveTab('economics')} style={[s.tabBtn, activeTab === 'economics' && s.tabBtnActive]}>
                            <Ionicons name="cash-outline" size={14} color={activeTab === 'economics' ? '#0d1b3e' : '#94a3b8'} style={{ marginRight: 4 }} />
                            <Text style={[s.tabText, activeTab === 'economics' && s.tabTextActive]}>Economics</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => setActiveTab('api')} style={[s.tabBtn, activeTab === 'api' && s.tabBtnActive]}>
                            <Ionicons name="key-outline" size={14} color={activeTab === 'api' ? '#0d1b3e' : '#94a3b8'} style={{ marginRight: 4 }} />
                            <Text style={[s.tabText, activeTab === 'api' && s.tabTextActive]}>API Keys</Text>
                        </TouchableOpacity>
                    </View>
                </SafeAreaView>
            </LinearGradient>

            <ScrollView contentContainerStyle={[s.scrollContent, Platform.OS === 'web' && { maxWidth: 1200, width: '100%', alignSelf: 'center' }]} showsVerticalScrollIndicator={false}>
                
                {activeTab === 'system' && (
                    <View style={s.section}>
                        <View style={s.card}>
                            <ToggleRow 
                                title="Maintenance Mode" subtitle="Disable app access for all regular users"
                                icon="power" color="#EF4444" value={maintenance} onValueChange={setMaintenance}
                            />
                            <View style={s.divider} />
                            <ToggleRow 
                                title="Allow Registrations" subtitle="Open the gates for new users to sign up"
                                icon="person-add" color="#10B981" value={registrations} onValueChange={setRegistrations}
                            />
                            <View style={s.divider} />
                            <ToggleRow 
                                title="Require Email Verif." subtitle="Users must verify their email before using the app"
                                icon="mail-unread" color="#4F46E5" value={requireEmailVerif} onValueChange={setRequireEmailVerif}
                            />
                            <View style={s.divider} />
                            <ToggleRow 
                                title="Allow Biometrics" subtitle="Allow fingerprint or face ID for quick login"
                                icon="finger-print" color="#D97706" value={allowBiometrics} onValueChange={setAllowBiometrics}
                            />
                            <View style={s.divider} />
                            <ToggleRow 
                                title="Force App Update" subtitle="Require users with older versions to update before accessing the app"
                                icon="cloud-download" color="#DB2777" value={forceAppUpdate} onValueChange={setForceAppUpdate}
                            />
                            <TouchableOpacity
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    backgroundColor: '#FEF3C7',
                                    borderWidth: 1,
                                    borderColor: '#FDE68A',
                                    borderRadius: 14,
                                    padding: 12,
                                    marginVertical: 10,
                                }}
                                onPress={() => router.push('/manage/app-update')}
                            >
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                                    <Ionicons name="sparkles" size={20} color="#D97706" />
                                    <View style={{ flex: 1 }}>
                                        <Text style={{ fontSize: 13, fontWeight: '800', color: '#B45309' }}>
                                            Dedicated App Update & Release Manager 🚀
                                        </Text>
                                        <Text style={{ fontSize: 11, color: '#92400E' }}>
                                            Upload APK binaries, configure AI features, and broadcast updates.
                                        </Text>
                                    </View>
                                </View>
                                <Ionicons name="arrow-forward" size={16} color="#B45309" />
                            </TouchableOpacity>
                            <InputRow 
                                label="Latest App Version" 
                                value={latestAppVersion} 
                                onChangeText={setLatestAppVersion} 
                                placeholder="e.g. 1.0.5" 
                            />
                            <InputRow 
                                label="Minimum Required Version" 
                                value={minAppVersion} 
                                onChangeText={setMinAppVersion} 
                                placeholder="e.g. 1.0.4" 
                            />
                            <InputRow 
                                label="Play Store URL (Android)" 
                                value={playStoreUrl} 
                                onChangeText={setPlayStoreUrl} 
                                placeholder="https://play.google.com/store/apps/details?id=..." 
                            />
                            <InputRow 
                                label="Apple App Store URL (iOS)" 
                                value={appStoreUrl} 
                                onChangeText={setAppStoreUrl} 
                                placeholder="https://apps.apple.com/app/abu-mafhal-sub" 
                            />
                            <ToggleRow 
                                title="Apple App Store Live Status" 
                                subtitle={appStoreStatus === 'live' ? 'App Store link is LIVE (Active)' : 'Marked as COMING SOON (Default)'}
                                icon="logo-apple" 
                                color="#F59E0B" 
                                value={appStoreStatus === 'live'} 
                                onValueChange={(val: boolean) => setAppStoreStatus(val ? 'live' : 'coming_soon')}
                            />
                            <InputRow 
                                label="Update Release Notes" 
                                value={appUpdateMessage} 
                                onChangeText={setAppUpdateMessage} 
                                placeholder="Bayani game da sabon update..." 
                                multiline 
                            />
                            <ToggleRow 
                                title="Broadcast New Versions on WhatsApp" 
                                subtitle="Automatically dispatch release announcement to all users on WhatsApp when new version is saved"
                                icon="logo-whatsapp" 
                                color="#16A34A" 
                                value={broadcastWhatsAppOnUpdate} 
                                onValueChange={setBroadcastWhatsAppOnUpdate}
                            />
                            <View style={s.divider} />
                            <ToggleRow 
                                title="Auto Approve KYC" subtitle="Automatically verify valid BVN/NIN without manual review"
                                icon="checkmark-done" color="#0284C7" value={autoApproveKyc} onValueChange={setAutoApproveKyc}
                            />
                            <View style={s.divider} />
                            <ToggleRow 
                                title="Hide User Balances" subtitle="Conceal wallet balances on the dashboard globally"
                                icon="eye-off" color="#4B5563" value={hideUserBalances} onValueChange={setHideUserBalances}
                            />
                        </View>

                        <Text style={s.groupLabel}>App Communication & Communities</Text>
                        <View style={s.card}>
                            <InputRow label="WhatsApp Support (Direct Phone)" value={supportWhatsapp} onChangeText={setSupportWhatsapp} prefix="WA" keyboardType="phone-pad" placeholder="2348145853539" />
                            <InputRow label="WhatsApp Group Link" value={supportWhatsappGroup} onChangeText={setSupportWhatsappGroup} placeholder="https://chat.whatsapp.com/..." keyboardType="url" />
                            <InputRow label="WhatsApp Channel Link" value={supportWhatsappChannel} onChangeText={setSupportWhatsappChannel} placeholder="https://whatsapp.com/channel/..." keyboardType="url" />
                            <InputRow label="Support Email" value={supportEmail} onChangeText={setSupportEmail} placeholder="help@abumafhal.com" keyboardType="email-address" />
                            <InputRow label="Facebook Link" value={supportFacebook} onChangeText={setSupportFacebook} placeholder="https://facebook.com/..." keyboardType="url" />
                            <InputRow label="Instagram Link" value={supportInstagram} onChangeText={setSupportInstagram} placeholder="https://instagram.com/..." keyboardType="url" />
                            <InputRow label="TikTok Profile Link" value={supportTiktok} onChangeText={setSupportTiktok} placeholder="https://tiktok.com/@..." keyboardType="url" />
                            <InputRow label="Twitter (X) Link" value={supportTwitter} onChangeText={setSupportTwitter} placeholder="https://twitter.com/..." keyboardType="url" />
                            <InputRow label="Telegram Link" value={supportTelegram} onChangeText={setSupportTelegram} placeholder="https://t.me/..." keyboardType="url" />
                            <InputRow label="YouTube Channel Link" value={supportYoutube} onChangeText={setSupportYoutube} placeholder="https://youtube.com/@..." keyboardType="url" />
                            <InputRow label="LinkedIn Profile Link" value={supportLinkedin} onChangeText={setSupportLinkedin} placeholder="https://linkedin.com/in/..." keyboardType="url" />
                            <InputRow label="Office Address" value={supportOfficeAddress} onChangeText={setSupportOfficeAddress} placeholder="No. 1 Abu Mafhal Ltd Goni Aji Street, Yobe State..." />
                        </View>

                        <Text style={s.groupLabel}>WhatsApp VTU Chatbot & Automation</Text>
                        <View style={s.card}>
                            <ToggleRow 
                                title="Enable WhatsApp Bot" 
                                subtitle="Bada damar siyan data, katin kira da duba balance ta WhatsApp" 
                                icon="logo-whatsapp" 
                                color="#25D366" 
                                value={whatsappBotEnabled} 
                                onValueChange={setWhatsappBotEnabled} 
                            />
                            <View style={s.divider} />
                            <InputRow 
                                label="WhatsApp Bot Number" 
                                value={whatsappBotNumber} 
                                onChangeText={setWhatsappBotNumber} 
                                prefix="WA" 
                                keyboardType="phone-pad" 
                                placeholder="2348145853539" 
                            />
                            <InputRow 
                                label="Meta Phone Number ID" 
                                value={whatsappPhoneNumberId} 
                                onChangeText={setWhatsappPhoneNumberId} 
                                placeholder="Daga Meta Developers Console (Misali: 1092837465...)" 
                            />
                            <InputRow 
                                label="Meta Permanent Access Token" 
                                value={whatsappAccessToken} 
                                onChangeText={setWhatsappAccessToken} 
                                placeholder="EAAG..." 
                                secureTextEntry 
                            />
                            <InputRow 
                                label="Webhook Verify Token" 
                                value={whatsappVerifyToken} 
                                onChangeText={setWhatsappVerifyToken} 
                                placeholder="abumafhal_wa_verify_2026" 
                            />
                            <InputRow 
                                label="Admin Escalation & Call Line" 
                                value={whatsappAdminCallPhone} 
                                onChangeText={setWhatsappAdminCallPhone} 
                                prefix="CALL" 
                                keyboardType="phone-pad" 
                                placeholder="Lambar kiran gaggawa na Admin (Misali: 2348145853539)" 
                            />
                            <InputRow 
                                label="Meta Approved OTP Template Name" 
                                value={whatsappOtpTemplateName} 
                                onChangeText={setWhatsappOtpTemplateName} 
                                placeholder="Misali: verification_code (daga Meta WhatsApp Manager)" 
                            />
                            <InputRow 
                                label="OTP Template Language Code" 
                                value={whatsappOtpTemplateLang} 
                                onChangeText={setWhatsappOtpTemplateLang} 
                                placeholder="en_US ko en" 
                            />
                            <View style={{ padding: 12, backgroundColor: '#FFFBEB', borderRadius: 10, marginTop: 8, borderWidth: 1, borderColor: '#FDE68A' }}>
                                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#92400E', marginBottom: 6 }}>
                                    🧪 Test WhatsApp & SMS OTP Delivery Live
                                </Text>
                                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                                    <TextInput
                                        value={otpTestPhone}
                                        onChangeText={setOtpTestPhone}
                                        placeholder="08012345678"
                                        placeholderTextColor="#94A3B8"
                                        keyboardType="phone-pad"
                                        style={{
                                            flex: 1,
                                            height: 38,
                                            backgroundColor: '#FFFFFF',
                                            borderWidth: 1,
                                            borderColor: '#E2E8F0',
                                            borderRadius: 9,
                                            paddingHorizontal: 10,
                                            fontSize: 12.5,
                                            color: '#0F172A',
                                            fontWeight: '700',
                                        }}
                                    />
                                    <TouchableOpacity
                                        disabled={testingOtp}
                                        onPress={async () => {
                                            if (!otpTestPhone.trim()) {
                                                Alert.alert('Test Phone Needed', 'Shigar da lambar waya (misali 08012345678) don gwada OTP.');
                                                return;
                                            }
                                            setTestingOtp(true);
                                            setOtpTestResult(null);
                                            try {
                                                const { data: { session } } = await supabase.auth.getSession();
                                                const { data, error } = await supabase.functions.invoke('send-otp', {
                                                    headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : undefined,
                                                    body: {
                                                        action: 'test_whatsapp_otp',
                                                        identifier: otpTestPhone.trim(),
                                                        templateName: whatsappOtpTemplateName.trim() || undefined,
                                                        templateLang: whatsappOtpTemplateLang.trim() || 'en_US',
                                                    }
                                                });
                                                if (error) {
                                                    let detail = error.message || 'Test failed';
                                                    try {
                                                        const ctx = await (error as any)?.context?.json?.();
                                                        if (ctx?.message) detail = ctx.message;
                                                    } catch {}
                                                    throw new Error(detail);
                                                }
                                                setOtpTestResult(data);
                                            } catch (err: any) {
                                                setOtpTestResult({ success: false, message: err?.message || 'Test failed' });
                                            } finally {
                                                setTestingOtp(false);
                                            }
                                        }}
                                        style={{
                                            height: 38,
                                            paddingHorizontal: 14,
                                            borderRadius: 9,
                                            backgroundColor: '#0F172A',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                        }}
                                    >
                                        {testingOtp ? (
                                            <ActivityIndicator size="small" color="#FDE047" />
                                        ) : (
                                            <Text style={{ color: '#FDE047', fontSize: 11.5, fontWeight: '900' }}>Run Test</Text>
                                        )}
                                    </TouchableOpacity>
                                </View>
                                {otpTestResult && (
                                    <View style={{ marginTop: 8, padding: 8, borderRadius: 8, backgroundColor: otpTestResult.success ? '#ECFDF5' : '#FFF1F2' }}>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: otpTestResult.success ? '#065F46' : '#9F1239' }}>
                                            {otpTestResult.success ? '✅ ' : '⚠️ '}{otpTestResult.message}
                                        </Text>
                                        {otpTestResult.diagnostics && (
                                            <Text style={{ fontSize: 10, color: '#334155', marginTop: 4, lineHeight: 15 }}>
                                                {`• Bot Line: ${otpTestResult.diagnostics.metaConnectedBot || '—'}\n• 24h Window: ${otpTestResult.diagnostics.inside24hWindow ? 'YES' : 'NO'}\n• WhatsApp: ${otpTestResult.diagnostics.whatsapp?.detail || '—'}\n• Termii SMS: ${otpTestResult.diagnostics.termiiSms?.detail || '—'}\n• BigiSub SMS: ${otpTestResult.diagnostics.bigiSms?.detail || '—'}`}
                                            </Text>
                                        )}
                                    </View>
                                )}
                            </View>
                            <View style={{ padding: 12, backgroundColor: '#F0FDF4', borderRadius: 8, marginTop: 8, borderWidth: 1, borderColor: '#DCFCE7' }}>
                                <Text style={{ fontSize: 11, fontWeight: '700', color: '#166534', marginBottom: 4 }}>🔗 Meta Webhook Endpoint URL:</Text>
                                <Text style={{ fontSize: 10, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', color: '#15803D' }}>
                                    https://uagcxrtdqttayulvgpwg.supabase.co/functions/v1/whatsapp-bot
                                </Text>
                            </View>
                        </View>

                        <Text style={s.groupLabel}>Global Announcement</Text>
                        <View style={s.card}>
                            <ToggleRow title="Enable Announcement" subtitle="Show this popup banner to all users on app launch" icon="megaphone" color="#8B5CF6" value={announcementActive} onValueChange={setAnnouncementActive} />
                            <View style={s.divider} />
                            <InputRow label="Announcement Text" value={announcementText} onChangeText={setAnnouncementText} placeholder="Type message displayed to all users..." multiline />
                            
                            <View style={s.inputGroup}>
                                <Text style={s.label}>Banner Media URL or Upload Image</Text>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                    <View style={{ flex: 1 }}>
                                        <TextInput 
                                            value={announcementUrl} 
                                            onChangeText={setAnnouncementUrl} 
                                            style={s.inputMono} 
                                            placeholder="https://... or tap upload ->"
                                            placeholderTextColor="#94a3b8" 
                                        />
                                    </View>
                                    <TouchableOpacity onPress={pickAnnouncementMedia} style={s.uploadBtn} activeOpacity={0.7}>
                                        <Ionicons name="cloud-upload" size={20} color="#fff" />
                                    </TouchableOpacity>
                                    {announcementUrl ? (
                                        <TouchableOpacity 
                                            onPress={() => setAnnouncementUrl('')} 
                                            style={[s.uploadBtn, { backgroundColor: '#EF4444' }]} 
                                            activeOpacity={0.7}
                                        >
                                            <Ionicons name="trash-outline" size={18} color="#fff" />
                                        </TouchableOpacity>
                                    ) : null}
                                </View>
                            </View>
                            
                            <View style={s.inputGroup}>
                                <Text style={s.label}>Media Type</Text>
                                <View style={{ flexDirection: 'row', gap: 10 }}>
                                    <TouchableOpacity onPress={() => setAnnouncementType('image')} style={[s.typeBtn, announcementType === 'image' && s.typeBtnActive]}>
                                        <Ionicons name="image" size={16} color={announcementType === 'image' ? '#fff' : '#64748b'} />
                                        <Text style={[s.typeText, announcementType === 'image' && { color: '#fff' }]}>Image</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity onPress={() => setAnnouncementType('video')} style={[s.typeBtn, announcementType === 'video' && s.typeBtnActive]}>
                                        <Ionicons name="videocam" size={16} color={announcementType === 'video' ? '#fff' : '#64748b'} />
                                        <Text style={[s.typeText, announcementType === 'video' && { color: '#fff' }]}>Video</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>

                            {/* BANNER FIT / SIZING MODE SELECTOR */}
                            <View style={s.inputGroup}>
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                    <Text style={s.label}>Tsarin Fitar Banner (Banner Fit Mode)</Text>
                                    <Text style={{ fontSize: 11, color: '#F59E0B', fontWeight: '700' }}>
                                        {announcementFitMode === 'contain' ? '✓ Cikakke (Ba Crop)' : 'Cover (Fill)'}
                                    </Text>
                                </View>
                                <View style={{ flexDirection: 'row', gap: 10 }}>
                                    <TouchableOpacity 
                                        onPress={() => setAnnouncementFitMode('contain')} 
                                        style={[
                                            s.typeBtn, 
                                            announcementFitMode === 'contain' && { backgroundColor: '#10B981', borderColor: '#10B981' }
                                        ]}
                                        activeOpacity={0.8}
                                    >
                                        <Ionicons name="scan-outline" size={16} color={announcementFitMode === 'contain' ? '#fff' : '#64748b'} />
                                        <Text style={[s.typeText, announcementFitMode === 'contain' && { color: '#fff', fontWeight: '800' }]}>
                                            100% Full (No Crop) ✨
                                        </Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity 
                                        onPress={() => setAnnouncementFitMode('cover')} 
                                        style={[
                                            s.typeBtn, 
                                            announcementFitMode === 'cover' && s.typeBtnActive
                                        ]}
                                        activeOpacity={0.8}
                                    >
                                        <Ionicons name="expand-outline" size={16} color={announcementFitMode === 'cover' ? '#fff' : '#64748b'} />
                                        <Text style={[s.typeText, announcementFitMode === 'cover' && { color: '#fff', fontWeight: '800' }]}>
                                            Fill (Cover)
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                                <Text style={{ fontSize: 11, color: '#94A3B8', marginTop: 4, fontStyle: 'italic' }}>
                                    * With "100% Full (No Crop)", media is displayed in full without cropping or zooming.
                                </Text>
                            </View>

                            {/* RECOMMENDED MEDIA SPECIFICATIONS GUIDE */}
                            <View style={{ marginTop: 8, backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a', padding: 12, borderRadius: 14 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                                    <Ionicons name="information-circle" size={16} color="#d97706" />
                                    <Text style={{ color: '#b45309', fontSize: 12, fontWeight: '800', textTransform: 'uppercase' }}>Media Specifications & Quality</Text>
                                </View>
                                <Text style={{ color: '#78350f', fontSize: 12, lineHeight: 17, fontWeight: '500' }}>
                                    • <Text style={{ fontWeight: '700' }}>Supported Formats:</Text> MP4, MOV, WEBM videos and high-resolution images.{'\n'}
                                    • <Text style={{ fontWeight: '700' }}>Natural Ratio:</Text> Videos and banners display in their original proportions without cropping.{'\n'}
                                    • <Text style={{ fontWeight: '700' }}>Master Quality:</Text> Video files are uploaded in original HD resolution.
                                </Text>
                            </View>

                            {/* LIVE INTERACTIVE BANNER PREVIEW IN ADMIN SETTINGS */}
                            {announcementUrl ? (
                                <View style={{ marginTop: 14, backgroundColor: '#070D1E', borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: '#334155' }}>
                                    <View style={{ width: '100%', aspectRatio: 16 / 9, maxHeight: 260, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                                        {announcementType === 'video' || (announcementUrl && (announcementUrl.toLowerCase().includes('.mp4') || announcementUrl.toLowerCase().includes('.mov') || announcementUrl.toLowerCase().includes('.webm'))) ? (
                                            <Video 
                                                source={{ uri: announcementUrl }} 
                                                style={{ width: '100%', height: '100%', backgroundColor: '#000000' }} 
                                                videoStyle={{ width: '100%', height: '100%', maxWidth: '100%', maxHeight: '100%', ...(Platform.OS === 'web' ? { objectFit: 'contain' as any } : {}) }}
                                                resizeMode={ResizeMode.CONTAIN} // Zero zoom, original full frame
                                                shouldPlay
                                                isLooping
                                                isMuted={true}
                                                useNativeControls
                                            />
                                        ) : (
                                            <Image 
                                                source={{ uri: announcementUrl }} 
                                                style={{ width: '100%', height: '100%' }} 
                                                resizeMode="contain" 
                                            />
                                        )}
                                    </View>
                                    <View style={{ padding: 12, backgroundColor: '#0F172A', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <View style={{ flex: 1, marginRight: 8 }}>
                                            <Text style={{ color: '#F59E0B', fontSize: 11.5, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                                {announcementFitMode === 'contain' ? '✓ 100% Full Media (No Crop) Preview' : 'Cover Fit Mode Preview'}
                                            </Text>
                                            {announcementText ? (
                                                <Text style={{ color: '#E2E8F0', fontSize: 11, fontWeight: '500', marginTop: 2 }} numberOfLines={2}>
                                                    {announcementText}
                                                </Text>
                                            ) : null}
                                        </View>
                                    </View>
                                </View>
                            ) : null}
                        </View>

                        {/* ─── OFFER ALERT & PROMO BANNER ─── */}
                        <Text style={s.groupLabel}>Dashboard Offer Alert (Special Deals & Promo Banner)</Text>
                        <View style={s.card}>
                            <ToggleRow 
                                title="Enable Offer Alert Banner" 
                                subtitle="Display a high-converting small promo banner on the dashboard linking directly to buy" 
                                icon="flame" 
                                color="#F59E0B" 
                                value={offerActive} 
                                onValueChange={setOfferActive} 
                            />
                            <View style={s.divider} />

                            <InputRow 
                                label="Offer Badge / Tag" 
                                value={offerBadge} 
                                onChangeText={setOfferBadge} 
                                placeholder="HOT DEAL 🔥" 
                            />

                            {/* PRESET BADGE CHIPS */}
                            <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
                                <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', marginBottom: 6 }}>
                                    Quick Badge Presets:
                                </Text>
                                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                                    {[
                                        'HOT DEAL 🔥',
                                        'SPECIAL OFFER ⚡',
                                        'FLASH SALE ⏳',
                                        '50% OFF 🏷️',
                                        'WEEKEND PROMO 🎉',
                                        'LIMITED STOCK ⏰',
                                    ].map((badgeText) => (
                                        <TouchableOpacity
                                            key={badgeText}
                                            onPress={() => setOfferBadge(badgeText)}
                                            style={{
                                                backgroundColor: offerBadge === badgeText ? '#FEF3C7' : '#F1F5F9',
                                                borderWidth: 1,
                                                borderColor: offerBadge === badgeText ? '#F59E0B' : '#E2E8F0',
                                                paddingHorizontal: 10,
                                                paddingVertical: 5,
                                                borderRadius: 14,
                                            }}
                                            activeOpacity={0.7}
                                        >
                                            <Text style={{ fontSize: 11, fontWeight: '700', color: offerBadge === badgeText ? '#B45309' : '#475569' }}>
                                                {badgeText}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </ScrollView>
                            </View>

                            <View style={s.divider} />
                            <InputRow 
                                label="Offer Title" 
                                value={offerTitle} 
                                onChangeText={setOfferTitle} 
                                placeholder="Weekend Data Bonanza — MTN 1GB for ₦220!" 
                            />

                            <View style={s.divider} />
                            <InputRow 
                                label="Offer Subtitle / Description" 
                                value={offerDescription} 
                                onChangeText={setOfferDescription} 
                                placeholder="Sayi data mai arha yanzu kafin lokaci ya cika..." 
                                multiline 
                            />

                            <View style={s.divider} />

                            {/* TARGET SERVICE / BUY PAGE */}
                            <View style={s.inputGroup}>
                                <Text style={s.label}>Destination Page (Where User Buys)</Text>
                                <Text style={{ fontSize: 11, color: '#64748B', marginBottom: 8 }}>
                                    Select the service page where the offer will lead users to buy:
                                </Text>
                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                                    {[
                                        { label: '📱 Data Bundles', route: '/data' },
                                        { label: '📞 Airtime', route: '/airtime' },
                                        { label: '🔄 Airtime to Cash', route: '/airtime-to-cash' },
                                        { label: '🎫 Recharge PIN', route: '/recharge-pin' },
                                        { label: '⚡ Bills & Power', route: '/bills' },
                                        { label: '🚀 Social Boost', route: '/social-boost' },
                                        { label: '💳 Virtual Cards', route: '/virtual-cards' },
                                        { label: '🪙 Crypto', route: '/crypto' },
                                        { label: '🏛️ CAC Reg', route: '/cac-services' },
                                    ].map((target) => {
                                        const isSelected = offerTargetPage === target.route && !offerCustomUrl;
                                        return (
                                            <TouchableOpacity
                                                key={target.route}
                                                onPress={() => {
                                                    setOfferTargetPage(target.route);
                                                    setOfferCustomUrl('');
                                                }}
                                                style={{
                                                    backgroundColor: isSelected ? '#10B981' : '#F8FAFC',
                                                    borderWidth: 1,
                                                    borderColor: isSelected ? '#059669' : '#E2E8F0',
                                                    paddingHorizontal: 12,
                                                    paddingVertical: 7,
                                                    borderRadius: 12,
                                                }}
                                                activeOpacity={0.7}
                                            >
                                                <Text style={{ fontSize: 11.5, fontWeight: '700', color: isSelected ? '#FFFFFF' : '#334155' }}>
                                                    {target.label}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>

                            <View style={s.divider} />
                            <InputRow 
                                label="Or Custom Link / External URL (Optional)" 
                                value={offerCustomUrl} 
                                onChangeText={setOfferCustomUrl} 
                                placeholder="https://... or whatsapp://..." 
                                keyboardType="url" 
                            />

                            <View style={s.divider} />
                            <InputRow 
                                label="Action Button Text (CTA)" 
                                value={offerButtonText} 
                                onChangeText={setOfferButtonText} 
                                placeholder="Buy Now ➔" 
                            />

                            {/* PRESET CTA BUTTONS */}
                            <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
                                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                                    {[
                                        'Buy Now ➔',
                                        'Claim Offer ⚡',
                                        'Sayi Yanzu ➔',
                                        'Get Deal 🛒',
                                        'Subscribe Now',
                                        'Order Now ➔',
                                    ].map((c) => (
                                        <TouchableOpacity
                                            key={c}
                                            onPress={() => setOfferButtonText(c)}
                                            style={{
                                                backgroundColor: offerButtonText === c ? '#E0E7FF' : '#F1F5F9',
                                                borderWidth: 1,
                                                borderColor: offerButtonText === c ? '#6366F1' : '#E2E8F0',
                                                paddingHorizontal: 10,
                                                paddingVertical: 4,
                                                borderRadius: 12,
                                            }}
                                            activeOpacity={0.7}
                                        >
                                            <Text style={{ fontSize: 11, fontWeight: '700', color: offerButtonText === c ? '#4338CA' : '#475569' }}>
                                                {c}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </ScrollView>
                            </View>

                            <View style={s.divider} />

                            {/* THEME SELECTOR */}
                            <View style={s.inputGroup}>
                                <Text style={s.label}>Banner Color Theme</Text>
                                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                                    {[
                                        { id: 'amber', label: 'Flame Amber', color: '#F59E0B' },
                                        { id: 'emerald', label: 'Emerald Green', color: '#10B981' },
                                        { id: 'navy', label: 'Royal Navy', color: '#1E293B' },
                                        { id: 'crimson', label: 'Crimson Red', color: '#EF4444' },
                                        { id: 'indigo', label: 'Cyber Indigo', color: '#6366F1' },
                                    ].map((t) => {
                                        const isSelected = offerTheme === t.id;
                                        return (
                                            <TouchableOpacity
                                                key={t.id}
                                                onPress={() => setOfferTheme(t.id as any)}
                                                style={{
                                                    flexDirection: 'row',
                                                    alignItems: 'center',
                                                    gap: 6,
                                                    paddingHorizontal: 12,
                                                    paddingVertical: 7,
                                                    borderRadius: 12,
                                                    backgroundColor: isSelected ? t.color : '#F8FAFC',
                                                    borderWidth: 1.5,
                                                    borderColor: t.color,
                                                }}
                                                activeOpacity={0.75}
                                            >
                                                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: isSelected ? '#FFFFFF' : t.color }} />
                                                <Text style={{ fontSize: 11.5, fontWeight: '800', color: isSelected ? '#FFFFFF' : '#334155' }}>
                                                    {t.label}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>

                            {/* LIVE PREVIEW OF THE OFFER BANNER */}
                            <View style={{ margin: 14, backgroundColor: '#0F172A', padding: 14, borderRadius: 16, borderWidth: 1, borderColor: '#334155' }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                                    <Ionicons name="eye" size={14} color="#F59E0B" />
                                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#F59E0B', textTransform: 'uppercase' }}>
                                        Live Dashboard Preview
                                    </Text>
                                </View>

                                <View style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    padding: 10,
                                    borderRadius: 14,
                                    backgroundColor: offerTheme === 'amber' ? '#78350F' : offerTheme === 'emerald' ? '#064E3B' : offerTheme === 'crimson' ? '#881337' : offerTheme === 'indigo' ? '#312E81' : '#1E293B',
                                    borderWidth: 1.2,
                                    borderColor: offerTheme === 'amber' ? '#F59E0B' : offerTheme === 'emerald' ? '#10B981' : offerTheme === 'crimson' ? '#F43F5E' : offerTheme === 'indigo' ? '#6366F1' : '#F5A623',
                                }}>
                                    <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                                        <Ionicons name="flame" size={18} color="#FFD700" />
                                    </View>
                                    <View style={{ flex: 1, marginRight: 8 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                                            <View style={{ backgroundColor: '#F59E0B', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5 }}>
                                                <Text style={{ fontSize: 8.5, fontWeight: '900', color: '#000' }}>
                                                    {offerBadge || 'HOT DEAL 🔥'}
                                                </Text>
                                            </View>
                                            <Text style={{ fontSize: 12, fontWeight: '800', color: '#FFF' }} numberOfLines={1}>
                                                {offerTitle || 'Special Offer Title Here'}
                                            </Text>
                                        </View>
                                        <Text style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.85)' }} numberOfLines={1}>
                                            {offerDescription || 'Offer details and discount information will appear here...'}
                                        </Text>
                                    </View>
                                    <View style={{ backgroundColor: '#F59E0B', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 16 }}>
                                        <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#0F172A' }}>
                                            {offerButtonText || 'Buy Now ➔'}
                                        </Text>
                                    </View>
                                </View>
                            </View>
                        </View>
                        
                        <TouchableOpacity onPress={handleUpdateSettings} style={s.saveBtn} activeOpacity={0.8}>
                            {loading ? <ActivityIndicator color="#fff" size="small" /> : (
                                <>
                                    <Ionicons name="save-outline" size={18} color="#fff" style={{ marginRight: 8 }} />
                                    <Text style={s.saveBtnText}>Save System Config</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    </View>
                )}

                {activeTab === 'features' && (
                    <View style={s.section}>
                        <Text style={s.groupLabel}>Utility & Bills</Text>
                        <View style={s.card}>
                            <ToggleRow title="Airtime Top-up" subtitle="Toggle airtime recharge feature" icon="phone-portrait" color="#f97316" value={features['feature_airtime'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_airtime: val})} />
                            <View style={s.divider} />
                            <ToggleRow title="Data Bundles" subtitle="Toggle data subscription feature" icon="wifi" color="#22c55e" value={features['feature_data'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_data: val})} />
                            <View style={s.divider} />
                            <ToggleRow title="Buy SIM Cards" subtitle="Toggle SIM cards purchase feature" icon="hardware-chip" color="#dc2626" value={features['feature_sim'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_sim: val})} />
                            <View style={s.divider} />
                            <ToggleRow title="Telecom & SIM Hub" subtitle="Toggle Telecom & SIM Hub slider on dashboard" icon="cellular" color="#0F172A" value={features['feature_telecom_sim'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_telecom_sim: val})} />
                            <View style={s.divider} />
                            <ToggleRow title="Smile Data" subtitle="Toggle Smile internet data" icon="globe" color="#ec4899" value={features['feature_smile'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_smile: val})} />
                            <View style={s.divider} />
                            <ToggleRow title="Cable TV & Bills" subtitle="Toggle DSTV, GOTV, Electricity" icon="tv" color="#8b5cf6" value={features['feature_bills'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_bills: val})} />
                            <View style={s.divider} />
                            <ToggleRow title="Education (WAEC/NECO)" subtitle="Toggle result checker pins" icon="school" color="#06b6d4" value={features['feature_education'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_education: val})} />
                        </View>

                        <Text style={s.groupLabel}>Transfers & Cards</Text>
                        <View style={s.card}>
                            <ToggleRow title="Fund Transfers" subtitle="Toggle bank transfers" icon="swap-horizontal" color="#2563eb" value={features['feature_transfer'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_transfer: val})} />
                            <View style={s.divider} />
                            <ToggleRow title="Virtual Cards" subtitle="Toggle USD/NGN virtual cards" icon="card" color="#14b8a6" value={features['feature_cards'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_cards: val})} />
                        </View>

                        <Text style={s.groupLabel}>Financial & Crypto</Text>
                        <View style={s.card}>
                            <ToggleRow title="Crypto Trading" subtitle="Toggle cryptocurrency exchange" icon="logo-bitcoin" color="#f59e0b" value={features['feature_crypto'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_crypto: val})} />
                        </View>

                        <Text style={s.groupLabel}>Extras & Analytics</Text>
                        <View style={s.card}>
                            <ToggleRow title="Bulk SMS" subtitle="Toggle mass SMS campaigns" icon="chatbubbles" color="#3b82f6" value={features['feature_bulk_sms'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_bulk_sms: val})} />
                            <View style={s.divider} />
                            <ToggleRow title="Social Boost" subtitle="Toggle social media boosting" icon="rocket" color="#ec4899" value={features['feature_social'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_social: val})} />
                            <View style={s.divider} />
                            <ToggleRow title="Analytics" subtitle="Toggle user analytics dashboard" icon="pie-chart" color="#8b5cf6" value={features['feature_analytics'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_analytics: val})} />
                            <View style={s.divider} />
                            <ToggleRow title="Rewards" subtitle="Toggle rewards and points" icon="gift" color="#ec4899" value={features['feature_rewards'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_rewards: val})} />
                            <View style={s.divider} />
                            <ToggleRow title="QR Pay" subtitle="Toggle QR code payments" icon="qr-code" color="#14b8a6" value={features['feature_qr'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_qr: val})} />
                        </View>

                        <Text style={s.groupLabel}>Identity & Verification</Text>
                        <View style={s.card}>
                            <ToggleRow title="BVN Verification" subtitle="Toggle BVN lookup service" icon="finger-print" color="#3b82f6" value={features['feature_bvn'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_bvn: val})} />
                            <View style={s.divider} />
                            <ToggleRow title="NIN Registration" subtitle="Toggle NIN lookup service" icon="person-add" color="#10b981" value={features['feature_nin'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_nin: val})} />
                            <View style={s.divider} />
                            <ToggleRow title="CAC Registration" subtitle="Toggle business registration" icon="briefcase" color="#8b5cf6" value={features['feature_cac'] ?? true} onValueChange={(val: boolean) => setFeatures({...features, feature_cac: val})} />
                        </View>
                        
                        <TouchableOpacity onPress={handleUpdateSettings} style={s.saveBtn} activeOpacity={0.8}>
                            {loading ? <ActivityIndicator color="#fff" size="small" /> : (
                                <>
                                    <Ionicons name="save-outline" size={18} color="#fff" style={{ marginRight: 8 }} />
                                    <Text style={s.saveBtnText}>Save Features</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    </View>
                )}

                {activeTab === 'economics' && (
                    <View style={s.section}>
                        <View style={s.card}>
                            <InputRow label="USD/NGN Exchange Rate" value={usdNgnRate} onChangeText={setUsdNgnRate} prefix="₦" keyboardType="numeric" />
                            <InputRow label="Agent Commission Rate" value={agentCommission} onChangeText={setAgentCommission} prefix="%" keyboardType="numeric" />
                            
                        <Text style={s.groupLabel}>Automated Deposit & Wallet Funding Fees</Text>
                        <View style={s.card}>
                            <InputRow label="Deposit Amount Tier Threshold" value={fundingFeeFixedThreshold} onChangeText={setFundingFeeFixedThreshold} prefix="₦" keyboardType="numeric" placeholder="5000" />
                            <InputRow label="Fixed Fee (For Deposits UNDER Threshold)" value={fundingFeeUnderThreshold} onChangeText={setFundingFeeUnderThreshold} prefix="₦" keyboardType="numeric" placeholder="50" />
                            <InputRow label="Percentage Fee (For Deposits AT OR ABOVE Threshold)" value={fundingFeeAboveThreshold} onChangeText={setFundingFeeAboveThreshold} prefix="%" keyboardType="numeric" placeholder="1" />

                            <View style={{ backgroundColor: '#FEF3C7', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#FDE68A', marginTop: 4 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                                    <Ionicons name="information-circle" size={16} color="#B45309" />
                                    <Text style={{ color: '#B45309', fontSize: 11, fontWeight: '800', textTransform: 'uppercase' }}>Active Deposit Fee Rule Preview</Text>
                                </View>
                                <Text style={{ color: '#78350F', fontSize: 11, lineHeight: 16 }}>
                                    • Deposits under <Text style={{ fontWeight: 'bold' }}>₦{parseFloat(fundingFeeFixedThreshold || '0').toLocaleString()}</Text>: <Text style={{ fontWeight: 'bold', color: '#B45309' }}>₦{fundingFeeUnderThreshold || '0'} Fixed Fee</Text>{'\n'}
                                    • Deposits <Text style={{ fontWeight: 'bold' }}>₦{parseFloat(fundingFeeFixedThreshold || '0').toLocaleString()} and above</Text>: <Text style={{ fontWeight: 'bold', color: '#B45309' }}>{fundingFeeAboveThreshold || '0'}% Percentage Fee</Text>
                                </Text>
                            </View>
                        </View>
                        </View>
                        
                        <Text style={s.groupLabel}>Bank Transfer Gateway & Fee Rates</Text>
                        <View style={s.card}>
                            {/* Gateway Provider Selection */}
                            <View style={{ marginBottom: 16 }}>
                                <Text style={[s.label, { marginBottom: 8 }]}>Live Bank Transfer Provider</Text>
                                <View style={{ flexDirection: 'row', gap: 10 }}>
                                    <TouchableOpacity
                                        onPress={() => {
                                            setTransferProvider('flutterwave');
                                            if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                        }}
                                        style={[
                                            s.typeBtn,
                                            transferProvider === 'flutterwave' && { backgroundColor: '#F59E0B', borderColor: '#D97706' },
                                            { flex: 1, paddingVertical: 10 }
                                        ]}
                                        activeOpacity={0.8}
                                    >
                                        <Ionicons name="flash" size={16} color={transferProvider === 'flutterwave' ? '#FFFFFF' : '#64748B'} />
                                        <Text style={[s.typeText, transferProvider === 'flutterwave' && { color: '#FFFFFF', fontWeight: '800' }]}>
                                            Flutterwave
                                        </Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        onPress={() => {
                                            setTransferProvider('paystack');
                                            if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                        }}
                                        style={[
                                            s.typeBtn,
                                            transferProvider === 'paystack' && { backgroundColor: '#00C3F7', borderColor: '#0099C4' },
                                            { flex: 1, paddingVertical: 10 }
                                        ]}
                                        activeOpacity={0.8}
                                    >
                                        <Ionicons name="card" size={16} color={transferProvider === 'paystack' ? '#FFFFFF' : '#64748B'} />
                                        <Text style={[s.typeText, transferProvider === 'paystack' && { color: '#FFFFFF', fontWeight: '800' }]}>
                                            Paystack
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            </View>

                            {/* Check Flutterwave Merchant Balance Button */}
                            <TouchableOpacity
                                onPress={handleCheckFlwBalance}
                                disabled={checkingFlwBal}
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    backgroundColor: '#0F172A',
                                    paddingVertical: 11,
                                    paddingHorizontal: 14,
                                    borderRadius: 12,
                                    marginBottom: 16,
                                    borderWidth: 1,
                                    borderColor: '#334155',
                                    gap: 8
                                }}
                                activeOpacity={0.8}
                            >
                                {checkingFlwBal ? (
                                    <ActivityIndicator size="small" color="#F59E0B" />
                                ) : (
                                    <Ionicons name="wallet" size={16} color="#F59E0B" />
                                )}
                                <Text style={{ color: '#F8FAFC', fontSize: 13, fontWeight: '700' }}>
                                    {flwBalanceDisplay ? `Flutterwave Bal: ${flwBalanceDisplay}` : 'Check Flutterwave Merchant Balance'}
                                </Text>
                            </TouchableOpacity>

                            <InputRow 
                                label="Transfer Tier Threshold" 
                                value={transferFeeThreshold} 
                                onChangeText={setTransferFeeThreshold} 
                                prefix="₦" 
                                keyboardType="numeric" 
                                placeholder="10000" 
                            />
                            <InputRow 
                                label="Fee for Transfers UNDER Threshold (< ₦10k)" 
                                value={transferFeeBelow10k} 
                                onChangeText={setTransferFeeBelow10k} 
                                prefix="₦" 
                                keyboardType="numeric" 
                                placeholder="22" 
                            />
                            <InputRow 
                                label="Fee for Transfers AT OR ABOVE Threshold (≥ ₦10k)" 
                                value={transferFeeAbove10k} 
                                onChangeText={setTransferFeeAbove10k} 
                                prefix="₦" 
                                keyboardType="numeric" 
                                placeholder="62" 
                            />

                            <View style={{ backgroundColor: '#FEF3C7', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#FDE68A', marginTop: 4 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                                    <Ionicons name="information-circle" size={16} color="#B45309" />
                                    <Text style={{ color: '#B45309', fontSize: 11, fontWeight: '800', textTransform: 'uppercase' }}>Active Transfer Fee Rule Preview</Text>
                                </View>
                                <Text style={{ color: '#78350F', fontSize: 11, lineHeight: 16 }}>
                                    • Transfers under <Text style={{ fontWeight: 'bold' }}>₦{parseFloat(transferFeeThreshold || '0').toLocaleString()}</Text>: <Text style={{ fontWeight: 'bold', color: '#B45309' }}>₦{parseFloat(transferFeeBelow10k || '0').toFixed(2)} Fee</Text>{'\n'}
                                    • Transfers <Text style={{ fontWeight: 'bold' }}>₦{parseFloat(transferFeeThreshold || '0').toLocaleString()} and above</Text>: <Text style={{ fontWeight: 'bold', color: '#B45309' }}>₦{parseFloat(transferFeeAbove10k || '0').toFixed(2)} Fee</Text>
                                </Text>
                            </View>
                        </View>
                        
                        <Text style={s.groupLabel}>Wallet & Withdrawals</Text>
                        <View style={s.card}>
                            <InputRow label="Daily Withdrawal Limit" value={dailyWithdrawalLimit} onChangeText={setDailyWithdrawalLimit} prefix="₦" keyboardType="numeric" />
                            <InputRow label="Minimum Withdrawal" value={minWithdrawal} onChangeText={setMinWithdrawal} prefix="₦" keyboardType="numeric" />
                        </View>

                        <Text style={s.groupLabel}>Bonuses & Services</Text>
                        <View style={s.card}>
                            <InputRow label="Referral Bonus" value={referralBonus} onChangeText={setReferralBonus} prefix="₦" keyboardType="numeric" />
                            <InputRow label="Welcome Bonus (New Users)" value={welcomeBonus} onChangeText={setWelcomeBonus} prefix="₦" keyboardType="numeric" />
                            <InputRow label="Bulk SMS Price (Per Page)" value={userBulkSmsPrice} onChangeText={setUserBulkSmsPrice} prefix="₦" keyboardType="numeric" />
                        </View>
                        
                        <TouchableOpacity onPress={handleUpdateSettings} style={s.saveBtn} activeOpacity={0.8}>
                            {loading ? <ActivityIndicator color="#fff" size="small" /> : (
                                <>
                                    <Ionicons name="save-outline" size={18} color="#fff" style={{ marginRight: 8 }} />
                                    <Text style={s.saveBtnText}>Save Economics</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    </View>
                )}

                {activeTab === 'api' && (
                    <View style={s.section}>
                        
                        {/* VTU & Bills Multi-Provider Setup */}
                        <TouchableOpacity onPress={() => setExpandedApi(expandedApi === 'all' || expandedApi === 'vtu' ? null : 'vtu')} style={[s.accordionHeader, s.accordionHeaderActive]} activeOpacity={0.8}>
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                <Ionicons name="phone-portrait" size={18} color="#fff" style={{ marginRight: 8 }} />
                                <Text style={[s.accordionTitle, { color: '#fff' }]}>⚡ VTU & Data Multi-API Configuration</Text>
                            </View>
                            <Ionicons name={expandedApi === 'all' || expandedApi === 'vtu' ? "chevron-up" : "chevron-down"} size={18} color="#fff" />
                        </TouchableOpacity>
                        {(expandedApi === 'all' || expandedApi === 'vtu') && (
                            <View style={s.accordionBody}>
                                <View style={{ backgroundColor: '#f0f9ff', padding: 14, borderRadius: 14, marginBottom: 16, borderWidth: 1.5, borderColor: '#bae6fd' }}>
                                    <Text style={[s.label, { color: '#0369a1', fontWeight: '800', fontSize: 13 }]}>Choose Active APIs (Select 1, 2, or All 3)</Text>
                                    <Text style={{ fontSize: 12, color: '#0284c7', marginBottom: 12, lineHeight: 16 }}>Select the APIs you want active. If multiple are checked, your app will automatically route and failover between them for 99.9% uptime!</Text>
                                    
                                    <View style={{ gap: 8 }}>
                                        {[
                                            { id: 'bilalsadasub', name: 'Bilalsadasub API', desc: 'Primary Telecom Provider (Data, Airtime, Cable, Bills)' },
                                            { id: 'bigi', name: 'Bigi API', desc: 'SME & Gifting Data Provider' },
                                            { id: 'clubkonnect', name: 'ClubKonnect API', desc: 'Fallback VTU & Bill Payments Provider' }
                                        ].map((item) => {
                                            const checked = isVendorSelected(item.id);
                                            return (
                                                <TouchableOpacity 
                                                    key={item.id}
                                                    onPress={() => toggleVendorSelect(item.id)}
                                                    style={{
                                                        flexDirection: 'row',
                                                        alignItems: 'center',
                                                        backgroundColor: checked ? '#ffffff' : '#f8fafc',
                                                        borderWidth: 1.5,
                                                        borderColor: checked ? '#2563eb' : '#cbd5e1',
                                                        borderRadius: 12,
                                                        padding: 12
                                                    }}
                                                    activeOpacity={0.8}
                                                >
                                                    <View style={{
                                                        width: 22,
                                                        height: 22,
                                                        borderRadius: 6,
                                                        borderWidth: 2,
                                                        borderColor: checked ? '#2563eb' : '#94a3b8',
                                                        backgroundColor: checked ? '#2563eb' : '#ffffff',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        marginRight: 10
                                                    }}>
                                                        {checked && <Ionicons name="checkmark" size={14} color="#ffffff" />}
                                                    </View>
                                                    <View style={{ flex: 1 }}>
                                                        <Text style={{ fontSize: 13, fontWeight: '800', color: checked ? '#1e40af' : '#334155' }}>{item.name}</Text>
                                                        <Text style={{ fontSize: 12.5, color: '#64748b' }}>{item.desc}</Text>
                                                    </View>
                                                    {checked && (
                                                        <View style={{ backgroundColor: '#dbeafe', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                                                            <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#1d4ed8' }}>ENABLED</Text>
                                                        </View>
                                                    )}
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                    
                                    <TouchableOpacity onPress={handleSaveVtuVendor} style={[s.saveBtn, { marginTop: 14, backgroundColor: '#2563eb' }]} activeOpacity={0.8}>
                                        {loading ? <ActivityIndicator color="#fff" size="small" /> : (
                                            <>
                                                <Ionicons name="checkmark-circle" size={16} color="#fff" style={{ marginRight: 6 }} />
                                                <Text style={[s.saveBtnText, { fontSize: 13 }]}>Save Active API Selection</Text>
                                            </>
                                        )}
                                    </TouchableOpacity>
                                </View>

                                <Text style={[s.label, { color: '#0d1b3e', marginBottom: 8, fontWeight: '800' }]}>🔑 Bilalsadasub API Credentials</Text>
                                <ApiInputRow placeholder="Bilalsadasub API Token (from bilalsadasub.com)" value={bilalToken} onChangeText={setBilalToken} isSecret={true} />
                                
                                <View style={s.divider} />
                                <Text style={[s.label, { color: '#0d1b3e', marginBottom: 8, fontWeight: '800' }]}>🔑 Bigi API Credentials</Text>
                                <ApiInputRow placeholder="Bigi API Token" value={bigiToken} onChangeText={setBigiToken} isSecret={true} />
                                <ApiInputRow placeholder="Bigi API PIN" value={bigiPin} onChangeText={setBigiPin} isSecret={true} />
                            </View>
                        )}

                        {/* Identity & Verification Accordion */}
                        <TouchableOpacity onPress={() => setExpandedApi(expandedApi === 'all' || expandedApi === 'identity' ? null : 'identity')} style={[s.accordionHeader, s.accordionHeaderActive]} activeOpacity={0.8}>
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                <Ionicons name="finger-print" size={18} color="#fff" style={{ marginRight: 8 }} />
                                <Text style={[s.accordionTitle, { color: '#fff' }]}>🆔 Identity & Verification Services</Text>
                            </View>
                            <Ionicons name={expandedApi === 'all' || expandedApi === 'identity' ? "chevron-up" : "chevron-down"} size={18} color="#fff" />
                        </TouchableOpacity>
                        {(expandedApi === 'all' || expandedApi === 'identity') && (
                            <View style={s.accordionBody}>

                                <Text style={[s.label, { color: '#0d1b3e', marginBottom: 6, fontWeight: '800' }]}>🔑 Legacy AgentHub API Key (agenthub.ng)</Text>
                                <Text style={{ fontSize: 12, color: '#64748b', marginBottom: 8 }}>Backup key for legacy identity services.</Text>
                                <ApiInputRow placeholder="AgentHub API Key (Bearer Token)" value={agentHubApiKey} onChangeText={setAgentHubApiKey} isSecret={true} />
                                
                                <View style={s.divider} />
                                <Text style={[s.label, { color: '#0d1b3e', marginBottom: 6, fontWeight: '800' }]}>😊 Smile ID Biometrics (SmartSelfie & KYC)</Text>
                                <ApiInputRow placeholder="Smile ID Partner ID" value={smilePartnerId} onChangeText={setSmilePartnerId} />
                                <ApiInputRow placeholder="Smile ID API Key" value={smileIdKey} onChangeText={setSmileIdKey} isSecret={true} />
                                <ApiInputRow placeholder="Environment: sandbox or production" value={smileEnv} onChangeText={setSmileEnv} />
                                
                                <View style={s.divider} />
                                <ApiInputRow placeholder="Termii SMS API Key" value={termiiKey} onChangeText={setTermiiKey} isSecret={true} />
                            </View>
                        )}

                        {/* Payments Accordion */}
                        <TouchableOpacity onPress={() => setExpandedApi(expandedApi === 'all' || expandedApi === 'payments' ? null : 'payments')} style={[s.accordionHeader, s.accordionHeaderActive]} activeOpacity={0.8}>
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                <Ionicons name="card" size={18} color="#fff" style={{ marginRight: 8 }} />
                                <Text style={[s.accordionTitle, { color: '#fff' }]}>💳 Payments & Virtual Accounts</Text>
                            </View>
                            <Ionicons name={expandedApi === 'all' || expandedApi === 'payments' ? "chevron-up" : "chevron-down"} size={18} color="#fff" />
                        </TouchableOpacity>
                        {(expandedApi === 'all' || expandedApi === 'payments') && (
                            <View style={s.accordionBody}>
                                <ApiInputRow placeholder="Payvessel API Key" value={payvesselKey} onChangeText={setPayvesselKey} isSecret={true} />
                                <ApiInputRow placeholder="Payvessel API Secret" value={payvesselSecret} onChangeText={setPayvesselSecret} isSecret={true} />
                                <ApiInputRow placeholder="Payvessel Business ID" value={payvesselBusinessId} onChangeText={setPayvesselBusinessId} />
                                <View style={s.divider} />
                                <ApiInputRow placeholder="Paystack Secret Key" value={paystackKey} onChangeText={setPaystackKey} isSecret={true} />
                                <ApiInputRow placeholder="Flutterwave Secret Key" value={flutterwaveKey} onChangeText={setFlutterwaveKey} isSecret={true} />
                            </View>
                        )}

                        {/* AI & Bulk SMS Accordion */}
                        <TouchableOpacity onPress={() => setExpandedApi(expandedApi === 'cortex' ? null : 'cortex')} style={[s.accordionHeader, expandedApi === 'cortex' && s.accordionHeaderActive]} activeOpacity={0.8}>
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                <Ionicons name="sparkles" size={18} color={expandedApi === 'cortex' ? '#fff' : '#0d1b3e'} style={{ marginRight: 8 }} />
                                <Text style={[s.accordionTitle, expandedApi === 'cortex' && { color: '#fff' }]}>AI & Bulk SMS</Text>
                            </View>
                            <Ionicons name={expandedApi === 'cortex' ? "chevron-up" : "chevron-down"} size={18} color={expandedApi === 'cortex' ? '#fff' : '#64748b'} />
                        </TouchableOpacity>
                        {expandedApi === 'cortex' && (
                            <View style={s.accordionBody}>
                                <ApiInputRow placeholder="OpenAI API Key (Cortex AI)" value={openAiKey} onChangeText={setOpenAiKey} isSecret={true} />
                                <View style={s.divider} />
                                <ApiInputRow placeholder="Bigisub API Token" value={bigiToken} onChangeText={setBigiToken} isSecret={true} />
                                <ApiInputRow placeholder="Bigisub API PIN" value={bigiPin} onChangeText={setBigiPin} isSecret={true} />
                            </View>
                        )}


                        <TouchableOpacity onPress={handleSaveKeys} style={s.saveBtn} activeOpacity={0.8}>
                            {keysLoading ? <ActivityIndicator color="#fff" size="small" /> : (
                                <>
                                    <Ionicons name="lock-closed" size={18} color="#fff" style={{ marginRight: 8 }} />
                                    <Text style={s.saveBtnText}>Encrypt & Save Keys</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    </View>
                )}

            </ScrollView>
        </KeyboardAvoidingView>
    );
}

const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F1F5F9' },
    
    header: {
        borderBottomLeftRadius: 32,
        borderBottomRightRadius: 32,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.15,
        shadowRadius: 20,
        elevation: 10,
        marginBottom: 16,
    },
    headerContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 20 },
    backBtn: { width: 40, height: 40, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
    headerTitle: { fontSize: 18, fontWeight: '900', color: '#ffffff', letterSpacing: 0.5 },
    headerSubtitle: { fontSize: 12, fontWeight: '500', color: '#94a3b8', marginTop: 2 },
    
    tabContainer: { flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.2)', marginHorizontal: 20, marginBottom: 20, borderRadius: 12, padding: 4 },
    tabBtn: { flex: 1, minWidth: 90, flexDirection: 'row', paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
    tabBtnActive: { backgroundColor: '#ffffff', shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 4, elevation: 2 },
    tabText: { fontSize: 12, fontWeight: '700', color: '#94a3b8' },
    tabTextActive: { color: '#0d1b3e' },

    scrollContent: { paddingHorizontal: 16, paddingBottom: 60 },
    section: { paddingBottom: 24 },
    
    groupLabel: { fontSize: 12, fontWeight: '800', color: '#64748b', textTransform: 'uppercase', letterSpacing: 1, marginTop: 16, marginBottom: 8, marginLeft: 4 },
    
    card: { backgroundColor: '#ffffff', borderRadius: 20, padding: 16, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 10, elevation: 2, borderWidth: 1, borderColor: '#e2e8f0' },
    
    toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
    toggleLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
    iconBox: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
    toggleTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A', marginBottom: 2 },
    toggleSubtitle: { fontSize: 12, color: '#64748b', lineHeight: 16 },
    
    divider: { height: 1, backgroundColor: '#f1f5f9', marginVertical: 4 },
    
    inputGroup: { marginBottom: 16 },
    label: { fontSize: 12, fontWeight: '800', color: '#475569', marginBottom: 8, marginLeft: 4 },
    inputWrapper: { backgroundColor: '#f8fafc', borderRadius: 14, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#e2e8f0', overflow: 'hidden' },
    prefixBox: { backgroundColor: '#f1f5f9', paddingHorizontal: 16, height: 48, justifyContent: 'center', alignItems: 'center', borderRightWidth: 1, borderRightColor: '#e2e8f0' },
    inputPrefix: { fontSize: 14, fontWeight: '800', color: '#475569' },
    input: { height: 48, flex: 1, fontSize: 15, fontWeight: '700', color: '#0F172A', paddingHorizontal: 16 },
    
    inputMono: { height: 48, backgroundColor: '#f8fafc', borderRadius: 12, paddingHorizontal: 16, fontSize: 12, fontWeight: '600', color: '#0F172A', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 10 },
    
    accordionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#ffffff', padding: 16, borderRadius: 16, marginBottom: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.03, shadowRadius: 5, elevation: 1 },
    accordionHeaderActive: { backgroundColor: '#0d1b3e', borderBottomLeftRadius: 0, borderBottomRightRadius: 0, marginBottom: 0 },
    accordionTitle: { fontSize: 13, fontWeight: '800', color: '#0d1b3e', letterSpacing: 0.5 },
    accordionBody: { backgroundColor: '#ffffff', padding: 16, borderBottomLeftRadius: 16, borderBottomRightRadius: 16, marginBottom: 12, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.03, shadowRadius: 5, elevation: 1 },

    saveBtn: { backgroundColor: '#060d21', height: 52, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 12, shadowColor: '#060d21', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.2, shadowRadius: 12, elevation: 6 },
    saveBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800', letterSpacing: 0.5 },
    
    typeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f1f5f9', height: 44, borderRadius: 12, gap: 8 },
    typeBtnActive: { backgroundColor: '#060d21' },
    typeText: { fontSize: 13, fontWeight: '700', color: '#64748b' },
    
    uploadBtn: { width: 48, height: 48, backgroundColor: '#8B5CF6', borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginBottom: 10 }
});
