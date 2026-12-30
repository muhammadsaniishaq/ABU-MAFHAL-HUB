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
  const scaleAnim = useRef(new Animated.Value(0.94)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      scaleAnim.setValue(0.94);
      fadeAnim.setValue(0);
      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 200, useNativeDriver: Platform.OS !== 'web' }),
        Animated.spring(scaleAnim, { toValue: 1, friction: 8, tension: 90, useNativeDriver: Platform.OS !== 'web' }),
      ]).start();
    }
  }, [visible, scaleAnim, fadeAnim]);

  if (!receiptData) return null;

  const numTotal = typeof receiptData.totalDebit === 'number'
    ? receiptData.totalDebit
    : typeof receiptData.amount === 'number'
    ? receiptData.amount
    : parseFloat(String(receiptData.totalDebit || receiptData.amount || '0').replace(/[^0-9.]/g, '')) || 0;

  const statusLower = String(receiptData.status || 'success').toLowerCase();
  const isSuccess = statusLower.includes('succ') || statusLower.includes('comp') || statusLower === '00';
  const isPending = !isSuccess && (statusLower.includes('pend') || statusLower.includes('proc'));
  const statusColor = isSuccess ? '#059669' : isPending ? '#D97706' : '#DC2626';
  const statusBg = isSuccess ? '#ECFDF5' : isPending ? '#FFFBEB' : '#FEF2F2';
  const statusLabel = isSuccess ? 'Successful' : isPending ? 'Processing' : 'Failed';

  const typeLower = String(receiptData.type || '').toLowerCase();
  const isElectricity = typeLower === 'electricity' || Boolean(receiptData.token || receiptData.meterNumber);
  const entityName = receiptData.providerName || receiptData.bankName || receiptData.paymentMethod || 'Abu Mafhal Hub';
  const customerLabel = isElectricity ? 'Customer / House' : 'Recipient';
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
            s.shell,
            {
              opacity: fadeAnim,
              transform: [{ scale: scaleAnim }],
              marginBottom: Math.max(insets.bottom, 10),
            },
          ]}
          onStartShouldSetResponder={() => true}
        >
          <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
            {/* Clean Top Header */}
            <View style={s.headerRow}>
              <View style={s.headerLeft}>
                <LinearGradient colors={['#060D24', '#162862']} style={s.iconOrb}>
                  <Ionicons name="receipt-outline" size={18} color="#FCD34D" />
                </LinearGradient>
                <View>
                  <Text style={s.title}>Official Receipt</Text>
                  <Text style={s.subtitle}>ABU MAFHAL LTD • RC-8979939</Text>
                </View>
              </View>
              <TouchableOpacity onPress={onClose} style={s.closeBtn} activeOpacity={0.75}>
                <Ionicons name="close" size={18} color="#475569" />
              </TouchableOpacity>
            </View>

            {/* Clean Swiss-Modern Mini Receipt Preview (with Live Scannable QR!) */}
            <View style={s.previewBox}>
              <View style={s.previewTop}>
                <View style={{ flex: 1 }}>
                  <Text style={s.previewAmount}>
                    ₦{numTotal.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </Text>
                  <Text style={s.previewDate}>{formatMoniepointDate(receiptData.date)}</Text>
                </View>
                <View style={[s.statusPill, { backgroundColor: statusBg }]}>
                  <View style={[s.statusDot, { backgroundColor: statusColor }]} />
                  <Text style={[s.statusTxt, { color: statusColor }]}>{statusLabel}</Text>
                </View>
              </View>

              {/* Provider / Bank Row */}
              <View style={s.entityRow}>
                <View style={s.entityBadge}>
                  {receiptData.providerLogo && receiptData.providerLogo.startsWith('http') ? (
                    <Image source={{ uri: receiptData.providerLogo }} style={{ width: 26, height: 26 }} resizeMode="contain" />
                  ) : (
                    <Ionicons name={isElectricity ? 'flash' : 'business'} size={15} color="#0B1536" />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.entityName} numberOfLines={1}>{entityName}</Text>
                  <Text style={s.entitySub} numberOfLines={1}>
                    {customerLabel}: {customerValue}
                  </Text>
                </View>
                <View style={s.qrMiniFrame}>
                  <QRCode value={verifyUrl} size={42} color="#0B1536" backgroundColor="#FFFFFF" />
                </View>
              </View>

              {receiptData.token ? (
                <View style={s.tokenMini}>
                  <Text style={s.tokenMiniLbl}>TOKEN</Text>
                  <Text style={s.tokenMiniVal} numberOfLines={1}>{receiptData.token}</Text>
                </View>
              ) : null}
            </View>

            {/* Clean Export Buttons */}
            <View style={s.btnRow}>
              <TouchableOpacity
                style={[s.exportBtn, downloadingType === 'pdf' && s.exportBtnActive]}
                onPress={handleDownloadPDF}
                disabled={downloadingType !== null}
                activeOpacity={0.85}
              >
                <LinearGradient colors={['#060D24', '#162862']} style={s.exportGrad}>
                  {downloadingType === 'pdf' ? (
                    <ActivityIndicator size="small" color="#FCD34D" />
                  ) : (
                    <Ionicons name="document-text-outline" size={17} color="#FCD34D" />
                  )}
                  <Text style={s.exportPrimaryTxt}>PDF Receipt</Text>
                </LinearGradient>
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.exportBtnOutline, downloadingType === 'png' && s.exportBtnActive]}
                onPress={handleDownloadPNG}
                disabled={downloadingType !== null}
                activeOpacity={0.85}
              >
                {downloadingType === 'png' ? (
                  <ActivityIndicator size="small" color="#0B1536" />
                ) : (
                  <Ionicons name="image-outline" size={17} color="#0B1536" />
                )}
                <Text style={s.exportSecondaryTxt}>PNG Image</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </Animated.View>
      </TouchableOpacity>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  shell: {
    backgroundColor: '#FFFFFF',
    width: '100%',
    maxWidth: 400,
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#060D24',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconOrb: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: '#0B1536',
    fontSize: 15.5,
    fontWeight: '900',
  },
  subtitle: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 1,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  previewTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  previewAmount: {
    color: '#0B1536',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  previewDate: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusTxt: {
    fontSize: 10,
    fontWeight: '800',
  },
  entityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 13,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  entityBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: 'rgba(245,166,35,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  entityName: {
    color: '#0B1536',
    fontSize: 12.5,
    fontWeight: '900',
  },
  entitySub: {
    color: '#64748B',
    fontSize: 10.5,
    fontWeight: '600',
    marginTop: 2,
  },
  qrMiniFrame: {
    padding: 3,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tokenMini: {
    marginTop: 10,
    backgroundColor: '#FFFBEB',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#FDE68A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  tokenMiniLbl: {
    color: '#B45309',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  tokenMiniVal: {
    color: '#0B1536',
    fontSize: 11.5,
    fontWeight: '900',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    flex: 1,
    textAlign: 'right',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  exportBtn: {
    flex: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  exportBtnActive: {
    opacity: 0.75,
  },
  exportGrad: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
    borderRadius: 14,
  },
  exportPrimaryTxt: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
  exportBtnOutline: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.2,
    borderColor: '#CBD5E1',
  },
  exportSecondaryTxt: {
    color: '#0B1536',
    fontSize: 13,
    fontWeight: '900',
  },
});
