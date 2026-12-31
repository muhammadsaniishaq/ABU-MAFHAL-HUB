import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Platform,
  Alert,
  Animated,
  ScrollView,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import QRCode from 'react-native-qrcode-svg';
import * as Haptics from 'expo-haptics';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ReceiptData,
  downloadReceiptAsPDFDirect,
  downloadReceiptAsPNGDirect,
  formatMoniepointDate,
  resolveOfficialBrandLogoUri,
  extractPhoneFromReceipt,
  extractMeterOrAccountFromReceipt,
  detectSocialPlatform,
  extractSocialQuantity,
} from '../services/receiptGenerator';

interface Props {
  visible: boolean;
  onClose: () => void;
  receiptData: ReceiptData | null;
}

export default function ReceiptExportModal({ visible, onClose, receiptData }: Props) {
  const insets = useSafeAreaInsets();
  const [downloadingType, setDownloadingType] = useState<'pdf' | 'png' | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const receiptCaptureRef = useRef<View>(null);
  const scaleAnim = useRef(new Animated.Value(0.93)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setSavedNotice(null);
      scaleAnim.setValue(0.93);
      fadeAnim.setValue(0);
      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 220, useNativeDriver: Platform.OS !== 'web' }),
        Animated.spring(scaleAnim, { toValue: 1, friction: 8, tension: 85, useNativeDriver: Platform.OS !== 'web' }),
      ]).start();
    }
  }, [visible, scaleAnim, fadeAnim]);

  if (!receiptData) return null;

  const numTransferAmt = typeof receiptData.transferAmount === 'number'
    ? receiptData.transferAmount
    : (receiptData.transferAmount ? parseFloat(String(receiptData.transferAmount).replace(/[^0-9.]/g, '')) : null);
  const numAmount = numTransferAmt ?? (typeof receiptData.amount === 'number'
    ? receiptData.amount
    : parseFloat(String(receiptData.amount || '0').replace(/[^0-9.]/g, '')) || 0);
  const numFee = typeof receiptData.fee === 'number'
    ? receiptData.fee
    : (receiptData.fee !== undefined && receiptData.fee !== null ? parseFloat(String(receiptData.fee).replace(/[^0-9.]/g, '')) : 0);
  const numTotal = typeof receiptData.totalDebit === 'number'
    ? receiptData.totalDebit
    : (receiptData.totalDebit ? parseFloat(String(receiptData.totalDebit).replace(/[^0-9.]/g, '')) : numAmount + (numFee > 0 ? numFee : 0));

  const statusLower = String(receiptData.status || 'success').toLowerCase();
  const isSuccess = statusLower.includes('succ') || statusLower.includes('comp') || statusLower === '00';
  const isPending = !isSuccess && (statusLower.includes('pend') || statusLower.includes('proc'));
  const typeLower = String(receiptData.type || '').toLowerCase();
  const descLower = String(receiptData.description || '').toLowerCase();
  const isTransfer = typeLower.includes('transfer') || typeLower === 'p2p' || typeLower === 'withdrawal' || Boolean(receiptData.bankName && receiptData.accountNumber);
  const isElectricity = typeLower === 'electricity' || descLower.includes('electricity') || Boolean(receiptData.token || receiptData.meterNumber);
  const isTv = typeLower === 'tv' || typeLower === 'cable' || descLower.includes('dstv') || descLower.includes('gotv') || descLower.includes('startimes');
  const isCac = typeLower.includes('cac') || descLower.includes('cac ');
  const isNin = typeLower.includes('nin') || descLower.includes('nin ');
  const isBvn = typeLower.includes('bvn') || descLower.includes('bvn ');
  const isTin = typeLower.includes('tin') || descLower.includes('firs');
  const isData = typeLower === 'data' || descLower.includes('data');
  const isAirtime = typeLower === 'airtime' || descLower.includes('airtime');
  const isSocial = typeLower.includes('social') || typeLower.includes('boost') || typeLower.includes('smm') || descLower.includes('boost') || descLower.includes('followers') || descLower.includes('tiktok') || descLower.includes('instagram') || descLower.includes('youtube');
  const socialPlatform = isSocial
    ? detectSocialPlatform([receiptData.platform, receiptData.providerName, receiptData.serviceName, receiptData.packageName, receiptData.description].filter(Boolean).join(' '))
    : null;
  const socialQty = isSocial ? extractSocialQuantity(receiptData) : null;
  const socialIconName: keyof typeof Ionicons.glyphMap =
    socialPlatform?.id === 'tiktok' ? 'logo-tiktok' :
    socialPlatform?.id === 'instagram' ? 'logo-instagram' :
    socialPlatform?.id === 'facebook' ? 'logo-facebook' :
    socialPlatform?.id === 'youtube' ? 'logo-youtube' :
    socialPlatform?.id === 'x' ? 'logo-twitter' :
    socialPlatform?.id === 'whatsapp' ? 'logo-whatsapp' :
    socialPlatform?.id === 'snapchat' ? 'logo-snapchat' :
    socialPlatform?.id === 'linkedin' ? 'logo-linkedin' :
    socialPlatform?.id === 'telegram' ? 'paper-plane' : 'rocket';

  const entityName = isData
    ? 'Data Purchase'
    : isAirtime
    ? 'Airtime Purchase'
    : isSocial
    ? (socialPlatform ? `${socialPlatform.label} Boost` : 'Social Boost')
    : isTransfer
    ? (typeLower === 'p2p' ? 'Wallet Transfer' : 'Bank Transfer')
    : (receiptData.providerName || receiptData.bankName || receiptData.paymentMethod || (isCac ? 'CAC Registration' : isNin ? 'NIN Verification' : isBvn ? 'BVN Verification' : isTin ? 'TIN Registration' : 'Digital Services'));
  const brandLookupName = isTransfer
    ? String(receiptData.bankName || '')
    : [receiptData.providerName, receiptData.bankName, receiptData.packageName, receiptData.description, receiptData.type].filter(Boolean).join(' ');
  const officialBrandLogoUri = resolveOfficialBrandLogoUri(brandLookupName, isTransfer ? 'transfer' : typeLower, receiptData.providerLogo);
  const bankLogoUri = receiptData.bankName ? resolveOfficialBrandLogoUri(receiptData.bankName, 'bank', receiptData.providerLogo) : null;
  const resolvedPhone = extractPhoneFromReceipt(receiptData);
  const resolvedMeterOrAcct = extractMeterOrAccountFromReceipt(receiptData);
  const resolvedCustomerName = receiptData.customerName || receiptData.recipientName || ((!isData && !isAirtime && receiptData.beneficiary && receiptData.beneficiary !== resolvedMeterOrAcct) ? receiptData.beneficiary : undefined);
  const cleanDataSub = (() => {
    const s = brandLookupName.toLowerCase();
    if (s.includes('mtn')) return 'MTN Nigeria';
    if (s.includes('airtel')) return 'Airtel Nigeria';
    if (s.includes('glo')) return 'Glo Nigeria';
    if (s.includes('9mobile') || s.includes('etisalat')) return '9mobile Nigeria';
    if (s.includes('smile')) return 'Smile Nigeria';
    return isData ? 'Mobile Data Bundle' : 'Mobile Airtime Top-Up';
  })();
  const customerValue = (isData || isAirtime)
    ? cleanDataSub
    : (receiptData.customerName || receiptData.recipientName || resolvedPhone || receiptData.beneficiary || receiptData.description || 'Member');
  const verifyUrl = `https://abumafhal.com.ng/verify?ref=${encodeURIComponent(String(receiptData.reference || ''))}`;

  const notifySaved = (fileName: string, mimeType: 'application/pdf' | 'image/png', cacheUri?: string | null) => {
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setSavedNotice(`Saved ${fileName} directly to your phone!`);
    if (Platform.OS === 'android') {
      Alert.alert(
        'Receipt Saved to Phone ✓',
        `${fileName} has been saved directly to your phone storage.`,
        [
          ...(cacheUri
            ? [
                {
                  text: 'Share',
                  onPress: () => {
                    Sharing.shareAsync(cacheUri, {
                      UTI: mimeType === 'image/png' ? 'public.png' : 'com.adobe.pdf',
                      mimeType,
                      dialogTitle: `Share ${fileName}`,
                    }).catch(() => {});
                  },
                },
              ]
            : []),
          { text: 'OK', style: 'default' as const },
        ]
      );
    }
  };

  const handleDownloadPDF = async () => {
    if (downloadingType !== null) return;
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      setDownloadingType('pdf');
      setSavedNotice(null);
      const res = await downloadReceiptAsPDFDirect(receiptData);
      if (res.savedDirect) {
        notifySaved(res.fileName, 'application/pdf', res.cacheUri);
      } else if (!res.uri) {
        Alert.alert('Download Error', 'Could not save PDF receipt. Please try again.');
      }
    } catch (e: any) {
      Alert.alert('Download Error', e?.message || 'Could not generate PDF receipt.');
    } finally {
      setDownloadingType(null);
    }
  };

  const handleDownloadPNG = async () => {
    if (downloadingType !== null) return;
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      setDownloadingType('png');
      setSavedNotice(null);
      let pngBase64: string | undefined;
      if (Platform.OS !== 'web' && receiptCaptureRef.current) {
        pngBase64 = await captureRef(receiptCaptureRef, {
          format: 'png',
          quality: 1,
          result: 'base64',
        });
      }
      const res = await downloadReceiptAsPNGDirect(receiptData, pngBase64);
      if (res.savedDirect) {
        notifySaved(res.fileName, 'image/png', res.cacheUri);
      } else if (!res.uri) {
        Alert.alert('Download Error', 'Could not save PNG image receipt. Please try again.');
      }
    } catch (e: any) {
      Alert.alert('Download Error', e?.message || 'Could not generate PNG image receipt.');
    } finally {
      setDownloadingType(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <Animated.View
          style={[
            s.navyOuter,
            {
              opacity: fadeAnim,
              transform: [{ scale: scaleAnim }],
              marginBottom: Math.max(insets.bottom, 10),
            },
          ]}
        >
          <LinearGradient colors={['#061C58', '#041238', '#020A24']} style={s.navyGradient}>
            {/* Top Close Button (outside PNG capture area) */}
            <TouchableOpacity
              onPress={onClose}
              style={[s.closeBtn, { position: 'absolute', top: 12, right: 12, zIndex: 20 }]}
              activeOpacity={0.75}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={16} color="#FFFFFF" />
            </TouchableOpacity>

            <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
              {/* Capturable Official PNG Receipt Card */}
              <View ref={receiptCaptureRef} collapsable={false} style={{ backgroundColor: '#041238', borderRadius: 18, padding: 8 }}>
                {/* Top 3D ABU MAFHAL SUB Logo Bar */}
                <View style={[s.topBrandRow, { justifyContent: 'center' }]}>
                  <View style={{ alignItems: 'center' }}>
                    <Image
                      source={require('../assets/images/abumafhal_sub_3d.png')}
                      style={{ width: 175, height: 44 }}
                      resizeMode="contain"
                    />
                    <Text style={s.digitalSub}>DIGITAL SERVICES</Text>
                  </View>
                </View>

              {/* Overlapping Gold "Transaction Receipt" Ribbon Tab */}
              <LinearGradient colors={['#FDE047', '#F5B82E', '#D97706']} style={s.goldTab}>
                <Ionicons name="receipt" size={12} color="#071A52" />
                <Text style={s.goldTabTxt}>Transaction Receipt</Text>
              </LinearGradient>

              {/* White Receipt Paper Card */}
              <View style={s.paperCard}>
                {/* Green Checkmark Seal & Title */}
                <View style={{ alignItems: 'center', marginBottom: 10 }}>
                  <View
                    style={[
                      s.statusCircle,
                      { backgroundColor: isSuccess ? '#12A71E' : isPending ? '#D97706' : '#DC2626' },
                    ]}
                  >
                    <Ionicons
                      name={isSuccess ? 'checkmark' : isPending ? 'time' : 'close'}
                      size={26}
                      color="#FFFFFF"
                    />
                  </View>
                  <Text style={s.statusTitle}>
                    {isSuccess ? 'Transaction Successful' : isPending ? 'Transaction Processing' : 'Transaction Failed'}
                  </Text>
                </View>

                {/* Gold-Bordered Cream Service Banner with REAL Official Brand Logo */}
                <LinearGradient
                  colors={['#FFFFFF', '#FFFBEB']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.serviceBanner}
                >
                  {isSocial && socialPlatform ? (
                    <View style={{ width: 50, height: 50, borderRadius: 12, backgroundColor: socialPlatform.bg, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={socialIconName} size={26} color={socialPlatform.color} />
                    </View>
                  ) : officialBrandLogoUri ? (
                    <View style={{ width: 50, height: 50, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1.2, borderColor: '#E2E8F0', padding: 4, alignItems: 'center', justifyContent: 'center' }}>
                      <Image source={{ uri: officialBrandLogoUri }} style={{ width: 42, height: 42 }} resizeMode="contain" />
                    </View>
                  ) : (
                    <View style={s.svcIconSq}>
                      <Ionicons
                        name={isElectricity ? 'flash' : isTransfer ? 'business' : isTv ? 'tv' : isCac ? 'business' : isNin || isBvn ? 'finger-print' : isData ? 'wifi' : isAirtime ? 'call' : 'receipt'}
                        size={18}
                        color={isElectricity ? '#FCD34D' : '#FFFFFF'}
                      />
                    </View>
                  )}
                  <View style={s.svcDivider} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.svcTitle} numberOfLines={1}>{entityName}</Text>
                    <Text style={s.svcSub} numberOfLines={1}>{customerValue}</Text>
                  </View>
                  <View style={s.qrMiniBox}>
                    <QRCode value={verifyUrl} size={36} color="#071A52" backgroundColor="#FFFFFF" />
                  </View>
                </LinearGradient>

                {/* Complete Verified Receipt Rows */}
                <View style={s.miniRows}>
                  <View style={s.miniRow}>
                    <Text style={s.miniLbl}>Transaction ID</Text>
                    <Text style={s.miniVal} numberOfLines={1}>{receiptData.reference}</Text>
                  </View>
                  <View style={s.miniRow}>
                    <Text style={s.miniLbl}>Date &amp; Time</Text>
                    <Text style={s.miniVal}>{formatMoniepointDate(receiptData.date)}</Text>
                  </View>

                  {isTransfer && receiptData.bankName ? (
                    <View style={s.miniRow}>
                      <Text style={s.miniLbl}>Bank Name</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '62%' }}>
                        {bankLogoUri ? (
                          <Image source={{ uri: bankLogoUri }} style={{ width: 16, height: 16, borderRadius: 4 }} resizeMode="contain" />
                        ) : null}
                        <Text style={s.miniVal} numberOfLines={1}>{receiptData.bankName}</Text>
                      </View>
                    </View>
                  ) : null}

                  {isElectricity && receiptData.providerName ? (
                    <View style={s.miniRow}>
                      <Text style={s.miniLbl}>Company</Text>
                      <Text style={s.miniVal} numberOfLines={1}>{receiptData.providerName}</Text>
                    </View>
                  ) : null}

                  {resolvedCustomerName ? (
                    <View style={s.miniRow}>
                      <Text style={s.miniLbl}>{isTransfer ? 'Account Name' : isElectricity ? 'Customer / House' : 'Customer Name'}</Text>
                      <Text style={s.miniVal} numberOfLines={1}>{resolvedCustomerName}</Text>
                    </View>
                  ) : null}

                  {receiptData.customerAddress ? (
                    <View style={s.miniRow}>
                      <Text style={s.miniLbl}>Address</Text>
                      <Text style={s.miniVal} numberOfLines={2}>{receiptData.customerAddress}</Text>
                    </View>
                  ) : null}

                  {resolvedPhone ? (
                    <View style={s.miniRow}>
                      <Text style={s.miniLbl}>Phone Number</Text>
                      <View style={s.goldPillVal}>
                        <Text style={s.goldPillTxt}>{resolvedPhone}</Text>
                      </View>
                    </View>
                  ) : null}

                  {isSocial && (receiptData.platform || socialPlatform?.label) ? (
                    <View style={s.miniRow}>
                      <Text style={s.miniLbl}>Platform</Text>
                      <Text style={s.miniVal} numberOfLines={1}>{receiptData.platform || socialPlatform?.label}</Text>
                    </View>
                  ) : null}

                  {isSocial && socialQty ? (
                    <View style={s.miniRow}>
                      <Text style={s.miniLbl}>Quantity</Text>
                      <View style={s.goldPillVal}>
                        <Text style={s.goldPillTxt}>{socialQty}</Text>
                      </View>
                    </View>
                  ) : null}

                  {receiptData.packageName ? (
                    <View style={s.miniRow}>
                      <Text style={s.miniLbl}>{isData ? 'Data Plan' : isTv ? 'Bouquet' : 'Package'}</Text>
                      <Text style={s.miniVal} numberOfLines={1}>{receiptData.packageName}</Text>
                    </View>
                  ) : null}

                  {isCac && receiptData.businessType ? (
                    <View style={s.miniRow}>
                      <Text style={s.miniLbl}>Business Type</Text>
                      <Text style={s.miniVal} numberOfLines={1}>{receiptData.businessType}</Text>
                    </View>
                  ) : null}

                  {resolvedMeterOrAcct ? (
                    <View style={s.miniRow}>
                      <Text style={s.miniLbl}>{isElectricity ? 'Account / Meter No.' : isTv ? 'SmartCard No.' : 'Account Number'}</Text>
                      <View style={s.goldPillVal}>
                        <Text style={s.goldPillTxt}>{resolvedMeterOrAcct}</Text>
                      </View>
                    </View>
                  ) : null}

                  {receiptData.units ? (
                    <View style={s.miniRow}>
                      <Text style={s.miniLbl}>Energy Units</Text>
                      <Text style={[s.miniVal, { color: '#15803D' }]}>{receiptData.units}</Text>
                    </View>
                  ) : null}

                  {receiptData.token ? (
                    <View style={s.miniRow}>
                      <Text style={s.miniLbl}>{isElectricity ? 'Meter Token' : 'PIN'}</Text>
                      <View style={s.goldPillVal}>
                        <Text style={s.goldPillTxt}>{receiptData.token}</Text>
                      </View>
                    </View>
                  ) : null}

                  <View style={s.miniRow}>
                    <Text style={s.miniLbl}>Amount</Text>
                    <Text style={s.miniVal}>
                      ₦{numAmount.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </Text>
                  </View>
                  <View style={s.miniRow}>
                    <Text style={s.miniLbl}>{isTransfer ? 'Transfer Fee' : 'Service Fee'}</Text>
                    <Text style={s.miniVal}>
                      ₦{(numFee > 0 ? numFee : 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </Text>
                  </View>
                </View>

                {/* Signature Navy & Gold Total Capsule */}
                <LinearGradient
                  colors={['#041238', '#0B2262', '#041238']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.totalCapsule}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="wallet-outline" size={16} color="#FCD34D" />
                    <Text style={s.totalLbl}>{isTransfer ? 'Total Sent' : 'Total Paid'}</Text>
                  </View>
                  <View style={s.totalSep} />
                  <Text style={s.totalVal}>
                    ₦{numTotal.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </Text>
                </LinearGradient>

                {/* Signature Footer (included in PNG capture) */}
                <View style={s.footerWrap}>
                  <Text style={s.tagline}>FAST  •  SECURE  •  RELIABLE</Text>
                  <View style={s.poweredPill}>
                    <Text style={s.poweredTxt}>Powered by ABU MAFHAL LTD</Text>
                  </View>
                </View>
              </View>
              </View>

              {/* Inline Saved Confirmation Banner */}
              {savedNotice && (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#DCFCE7', borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12, marginTop: 10, borderWidth: 1, borderColor: '#86EFAC' }}>
                  <Ionicons name="checkmark-circle" size={16} color="#15803D" />
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#166534' }} numberOfLines={1}>{savedNotice}</Text>
                </View>
              )}

              {/* Export Actions (Outside PNG capture so buttons never appear in saved image!) */}
              <View style={[s.btnRow, { marginTop: 10, marginBottom: 4 }]}>
                <TouchableOpacity
                  style={[s.pdfBtn, downloadingType === 'pdf' && { opacity: 0.7 }]}
                  onPress={handleDownloadPDF}
                  disabled={downloadingType !== null}
                  activeOpacity={0.85}
                >
                  <LinearGradient colors={['#FDE047', '#F5B82E']} style={s.pdfGrad}>
                    {downloadingType === 'pdf' ? (
                      <ActivityIndicator size="small" color="#071A52" />
                    ) : (
                      <Ionicons name="document-text" size={16} color="#071A52" />
                    )}
                    <Text style={s.pdfTxt}>Download PDF</Text>
                  </LinearGradient>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[s.pngBtn, downloadingType === 'png' && { opacity: 0.7 }]}
                  onPress={handleDownloadPNG}
                  disabled={downloadingType !== null}
                  activeOpacity={0.85}
                >
                  {downloadingType === 'png' ? (
                    <ActivityIndicator size="small" color="#071A52" />
                  ) : (
                    <Ionicons name="image-outline" size={16} color="#071A52" />
                  )}
                  <Text style={s.pngTxt}>Download PNG</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </LinearGradient>
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 10, 36, 0.74)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  navyOuter: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 184, 46, 0.55)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.35,
    shadowRadius: 24,
    elevation: 16,
  },
  navyGradient: {
    padding: 14,
    paddingTop: 14,
  },
  topBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  wordmarkAbu: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    fontStyle: 'italic',
    letterSpacing: 0.4,
  },
  wordmarkSubPill: {
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 7,
  },
  wordmarkSubTxt: {
    color: '#041238',
    fontSize: 13,
    fontWeight: '900',
    fontStyle: 'italic',
  },
  digitalSub: {
    color: '#CBD5E1',
    fontSize: 7.5,
    fontWeight: '800',
    letterSpacing: 2.2,
    marginTop: 2,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goldTab: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 16,
    paddingVertical: 5,
    borderRadius: 10,
    marginBottom: -12,
    zIndex: 5,
  },
  goldTabTxt: {
    color: '#071A52',
    fontSize: 11,
    fontWeight: '900',
  },
  paperCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingTop: 20,
    paddingHorizontal: 14,
    paddingBottom: 14,
  },
  statusCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#DCFCE7',
    marginBottom: 6,
  },
  statusTitle: {
    color: '#071A52',
    fontSize: 16.5,
    fontWeight: '900',
  },
  serviceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderRadius: 14,
    padding: 9,
    borderWidth: 1.3,
    borderColor: '#F3C24C',
    marginBottom: 10,
  },
  svcIconSq: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#071A52',
    alignItems: 'center',
    justifyContent: 'center',
  },
  svcDivider: {
    width: 1.2,
    height: 24,
    backgroundColor: 'rgba(245, 184, 46, 0.55)',
  },
  svcTitle: {
    color: '#071A52',
    fontSize: 12.5,
    fontWeight: '900',
  },
  svcSub: {
    color: '#475569',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 1,
  },
  qrMiniBox: {
    padding: 2,
    backgroundColor: '#FFFFFF',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  miniRows: {
    marginBottom: 10,
  },
  miniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  miniLbl: {
    color: '#475569',
    fontSize: 10.5,
    fontWeight: '700',
  },
  miniVal: {
    color: '#071A52',
    fontSize: 11,
    fontWeight: '800',
    flex: 1,
    textAlign: 'right',
  },
  goldPillVal: {
    backgroundColor: '#FDE68A',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  goldPillTxt: {
    color: '#071A52',
    fontSize: 10.5,
    fontWeight: '900',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  totalCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderWidth: 1.8,
    borderColor: '#F5B82E',
    marginBottom: 11,
  },
  totalLbl: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  totalSep: {
    width: 1.2,
    height: 16,
    backgroundColor: 'rgba(245, 184, 46, 0.65)',
  },
  totalVal: {
    color: '#FCD34D',
    fontSize: 16,
    fontWeight: '900',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  pdfBtn: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  pdfGrad: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
  },
  pdfTxt: {
    color: '#071A52',
    fontSize: 12,
    fontWeight: '900',
  },
  pngBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  pngTxt: {
    color: '#071A52',
    fontSize: 12,
    fontWeight: '900',
  },
  footerWrap: {
    alignItems: 'center',
  },
  tagline: {
    color: '#071A52',
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 1.6,
    marginBottom: 5,
  },
  poweredPill: {
    backgroundColor: '#E8EEF7',
    paddingHorizontal: 14,
    paddingVertical: 3,
    borderRadius: 999,
  },
  poweredTxt: {
    color: '#071A52',
    fontSize: 9,
    fontWeight: '800',
  },
});
