import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ReceiptData,
  downloadReceiptAsPDF,
  downloadReceiptAsPNG,
  formatMoniepointDate,
} from '../services/receiptGenerator';

interface Props {
  visible: boolean;
  onClose: () => void;
  receiptData: ReceiptData | null;
}

export default function ReceiptExportModal({ visible, onClose, receiptData }: Props) {
  const insets = useSafeAreaInsets();
  const [downloadingType, setDownloadingType] = useState<'pdf' | 'png' | null>(null);
  const scaleAnim = useRef(new Animated.Value(0.93)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      scaleAnim.setValue(0.93);
      fadeAnim.setValue(0);
      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 220, useNativeDriver: Platform.OS !== 'web' }),
        Animated.spring(scaleAnim, { toValue: 1, friction: 8, tension: 85, useNativeDriver: Platform.OS !== 'web' }),
      ]).start();
    }
  }, [visible, scaleAnim, fadeAnim]);

  if (!receiptData) return null;

  const numAmount = typeof receiptData.amount === 'number'
    ? receiptData.amount
    : parseFloat(String(receiptData.amount || '0').replace(/[^0-9.]/g, '')) || 0;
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
  const isTransfer = typeLower.includes('transfer') || typeLower === 'p2p' || typeLower === 'withdrawal' || Boolean(receiptData.bankName && receiptData.accountNumber);
  const isElectricity = typeLower === 'electricity' || Boolean(receiptData.token || receiptData.meterNumber);

  const entityName = receiptData.providerName || receiptData.bankName || receiptData.paymentMethod || 'Digital Services';
  const customerValue = receiptData.customerName || receiptData.recipientName || receiptData.beneficiary || receiptData.description || 'Member';
  const verifyUrl = `https://abumafhal.com.ng/verify?ref=${encodeURIComponent(String(receiptData.reference || ''))}`;

  const handleDownloadPDF = async () => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      setDownloadingType('pdf');
      await downloadReceiptAsPDF(receiptData);
    } catch (e: any) {
      Alert.alert('Download Error', e.message || 'Could not generate PDF receipt.');
    } finally {
      setDownloadingType(null);
    }
  };

  const handleDownloadPNG = async () => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      setDownloadingType('png');
      await downloadReceiptAsPNG(receiptData);
    } catch (e: any) {
      Alert.alert('Download Error', e.message || 'Could not generate PNG image receipt.');
    } finally {
      setDownloadingType(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={s.backdrop} activeOpacity={1} onPress={onClose}>
        <Animated.View
          style={[
            s.navyOuter,
            {
              opacity: fadeAnim,
              transform: [{ scale: scaleAnim }],
              marginBottom: Math.max(insets.bottom, 10),
            },
          ]}
          onStartShouldSetResponder={() => true}
        >
          <LinearGradient colors={['#061C58', '#041238', '#020A24']} style={s.navyGradient}>
            <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
              {/* Top ABUMAFHAL SUB Brand Bar + Close */}
              <View style={s.topBrandRow}>
                <View style={{ width: 28 }} />
                <View style={{ alignItems: 'center' }}>
                  <View style={s.wordmarkRow}>
                    <Text style={s.wordmarkAbu}>ABUMAFHAL</Text>
                    <LinearGradient colors={['#FEF08A', '#F5B82E', '#D97706']} style={s.wordmarkSubPill}>
                      <Text style={s.wordmarkSubTxt}>SUB</Text>
                    </LinearGradient>
                  </View>
                  <Text style={s.digitalSub}>DIGITAL SERVICES</Text>
                </View>
                <TouchableOpacity onPress={onClose} style={s.closeBtn} activeOpacity={0.75}>
                  <Ionicons name="close" size={16} color="#FFFFFF" />
                </TouchableOpacity>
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

                {/* Gold-Bordered Cream Service Banner */}
                <LinearGradient
                  colors={['#FFFFFF', '#FFFBEB']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.serviceBanner}
                >
                  <View style={s.svcIconSq}>
                    <Ionicons
                      name={isElectricity ? 'flash' : isTransfer ? 'business' : 'receipt'}
                      size={18}
                      color={isElectricity ? '#FCD34D' : '#FFFFFF'}
                    />
                  </View>
                  <View style={s.svcDivider} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.svcTitle} numberOfLines={1}>{entityName}</Text>
                    <Text style={s.svcSub} numberOfLines={1}>{customerValue}</Text>
                  </View>
                  <View style={s.qrMiniBox}>
                    <QRCode value={verifyUrl} size={36} color="#071A52" backgroundColor="#FFFFFF" />
                  </View>
                </LinearGradient>

                {/* Compact Clean Key Rows */}
                <View style={s.miniRows}>
                  <View style={s.miniRow}>
                    <Text style={s.miniLbl}>Transaction ID</Text>
                    <Text style={s.miniVal} numberOfLines={1}>{receiptData.reference}</Text>
                  </View>
                  <View style={s.miniRow}>
                    <Text style={s.miniLbl}>Date &amp; Time</Text>
                    <Text style={s.miniVal}>{formatMoniepointDate(receiptData.date)}</Text>
                  </View>
                  {receiptData.accountNumber || receiptData.meterNumber ? (
                    <View style={s.miniRow}>
                      <Text style={s.miniLbl}>{isElectricity ? 'Meter Number' : 'Account Number'}</Text>
                      <View style={s.goldPillVal}>
                        <Text style={s.goldPillTxt}>{receiptData.meterNumber || receiptData.accountNumber}</Text>
                      </View>
                    </View>
                  ) : null}
                  {receiptData.token ? (
                    <View style={s.miniRow}>
                      <Text style={s.miniLbl}>Token / PIN</Text>
                      <View style={s.goldPillVal}>
                        <Text style={s.goldPillTxt}>{receiptData.token}</Text>
                      </View>
                    </View>
                  ) : null}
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

                {/* Export Actions */}
                <View style={s.btnRow}>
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
                    <Text style={s.pngTxt}>PNG Image</Text>
                  </TouchableOpacity>
                </View>

                {/* Signature Footer */}
                <View style={s.footerWrap}>
                  <Text style={s.tagline}>FAST  •  SECURE  •  RELIABLE</Text>
                  <View style={s.poweredPill}>
                    <Text style={s.poweredTxt}>Powered by ABU MAFHAL LTD</Text>
                  </View>
                </View>
              </View>
            </ScrollView>
          </LinearGradient>
        </Animated.View>
      </TouchableOpacity>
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
