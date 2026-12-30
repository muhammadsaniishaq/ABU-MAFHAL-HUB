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
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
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
  const scaleAnim = useRef(new Animated.Value(0.92)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      scaleAnim.setValue(0.92);
      fadeAnim.setValue(0);
      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 220, useNativeDriver: Platform.OS !== 'web' }),
        Animated.spring(scaleAnim, { toValue: 1, friction: 7, tension: 85, useNativeDriver: Platform.OS !== 'web' }),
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
  const statusColor = isSuccess ? '#10B981' : isPending ? '#F59E0B' : '#EF4444';
  const statusLabel = isSuccess ? 'VERIFIED SUCCESS' : isPending ? 'PROCESSING' : 'FAILED';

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
            {/* Top 24K Gold Ribbon */}
            <LinearGradient
              colors={['#B45309', '#FCD34D', '#F5A623', '#B45309']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={s.goldTopRibbon}
            />

            {/* Header */}
            <View style={s.headerRow}>
              <LinearGradient colors={['#FEF08A', '#F5A623', '#B45309']} style={s.iconOrb}>
                <Ionicons name="receipt" size={18} color="#060D24" />
              </LinearGradient>
              <View style={{ flex: 1, marginLeft: 11 }}>
                <Text style={s.title}>Official Luxury Receipt</Text>
                <Text style={s.subtitle}>ABU MAFHAL LTD • CAC RC-8979939</Text>
              </View>
              <TouchableOpacity onPress={onClose} style={s.closeBtn} activeOpacity={0.75}>
                <Ionicons name="close" size={17} color="#CBD5E1" />
              </TouchableOpacity>
            </View>

            {/* Live Decorated Mini Receipt Preview */}
            <LinearGradient
              colors={['#040817', '#0B1536', '#162862']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.previewCard}
            >
              <View pointerEvents="none" style={s.previewOrb} />
              <View style={s.previewTopRow}>
                <View style={[s.previewStatusPill, { borderColor: statusColor, backgroundColor: statusColor + '22' }]}>
                  <View style={[s.previewStatusDot, { backgroundColor: statusColor }]} />
                  <Text style={[s.previewStatusTxt, { color: statusColor }]}>{statusLabel}</Text>
                </View>
                <Text style={s.previewTypeTxt} numberOfLines={1}>
                  {String(receiptData.type || 'PAYMENT').toUpperCase()}
                </Text>
              </View>

              <Text style={s.previewAmount}>
                ₦{numTotal.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </Text>

              <View style={s.previewMetaDivider} />

              <View style={s.previewMetaRow}>
                <Text style={s.previewMetaLbl}>Recipient</Text>
                <Text style={s.previewMetaVal} numberOfLines={1}>
                  {receiptData.recipientName || receiptData.beneficiary || receiptData.description || 'Member'}
                </Text>
              </View>
              <View style={s.previewMetaRow}>
                <Text style={s.previewMetaLbl}>Reference</Text>
                <Text style={s.previewMetaMono} numberOfLines={1}>
                  {receiptData.reference}
                </Text>
              </View>
              <View style={s.previewMetaRow}>
                <Text style={s.previewMetaLbl}>Date</Text>
                <Text style={s.previewMetaVal} numberOfLines={1}>
                  {formatMoniepointDate(receiptData.date)}
                </Text>
              </View>
            </LinearGradient>

            <Text style={s.promptText}>
              Export your decorated A5 cryptographic receipt with QR verification seal:
            </Text>

            {/* Option 1: PDF Document */}
            <TouchableOpacity
              style={[s.optionBtn, downloadingType === 'pdf' && s.optionBtnActive]}
              onPress={handleDownloadPDF}
              disabled={downloadingType !== null}
              activeOpacity={0.84}
            >
              <LinearGradient colors={['#EF4444', '#B91C1C']} style={s.optionIconOrb}>
                <Ionicons name="document-text" size={20} color="#FFFFFF" />
              </LinearGradient>
              <View style={{ flex: 1 }}>
                <Text style={s.optionTitle}>Official PDF Document (.pdf)</Text>
                <Text style={s.optionSub}>Full A5 decorated vector proof for banking &amp; print</Text>
              </View>
              {downloadingType === 'pdf' ? (
                <ActivityIndicator size="small" color="#F5A623" />
              ) : (
                <View style={s.dlPill}>
                  <Ionicons name="download" size={14} color="#060D24" />
                </View>
              )}
            </TouchableOpacity>

            {/* Option 2: High-Res PNG Image */}
            <TouchableOpacity
              style={[s.optionBtn, downloadingType === 'png' && s.optionBtnActive]}
              onPress={handleDownloadPNG}
              disabled={downloadingType !== null}
              activeOpacity={0.84}
            >
              <LinearGradient colors={['#10B981', '#047857']} style={s.optionIconOrb}>
                <Ionicons name="image" size={20} color="#FFFFFF" />
              </LinearGradient>
              <View style={{ flex: 1 }}>
                <Text style={s.optionTitle}>High-Res Image Receipt (.png)</Text>
                <Text style={s.optionSub}>Crisp decorated card ready for WhatsApp &amp; Gallery</Text>
              </View>
              {downloadingType === 'png' ? (
                <ActivityIndicator size="small" color="#F5A623" />
              ) : (
                <View style={s.dlPill}>
                  <Ionicons name="share-social" size={14} color="#060D24" />
                </View>
              )}
            </TouchableOpacity>

            {/* Footer Cryptographic Seal */}
            <View style={s.footerBox}>
              <Ionicons name="shield-checkmark" size={14} color="#10B981" />
              <Text style={s.footerText}>
                256-Bit Sealed Proof • <Text style={{ color: '#B45309', fontWeight: '900' }}>ABU MAFHAL LTD</Text> (RC-8979939)
              </Text>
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
    backgroundColor: 'rgba(6, 13, 36, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  shell: {
    backgroundColor: '#FFFFFF',
    width: '100%',
    maxWidth: 400,
    borderRadius: 26,
    padding: 18,
    paddingTop: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(245, 166, 35, 0.55)',
    shadowColor: '#060D24',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 24,
    elevation: 16,
    overflow: 'hidden',
  },
  goldTopRibbon: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  iconOrb: {
    width: 40,
    height: 40,
    borderRadius: 13,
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
    fontWeight: '800',
    marginTop: 1,
    letterSpacing: 0.4,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#0B1536',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCard: {
    borderRadius: 18,
    padding: 14,
    borderWidth: 1.2,
    borderColor: 'rgba(245, 166, 35, 0.5)',
    marginBottom: 14,
    overflow: 'hidden',
    position: 'relative',
  },
  previewOrb: {
    position: 'absolute',
    right: -24,
    top: -26,
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 12,
    borderColor: 'rgba(245, 166, 35, 0.14)',
  },
  previewTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  previewStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
  },
  previewStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  previewStatusTxt: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  previewTypeTxt: {
    color: '#FCD34D',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
    maxWidth: 120,
  },
  previewAmount: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.4,
    marginBottom: 8,
  },
  previewMetaDivider: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 255, 255, 0.18)',
    marginBottom: 8,
  },
  previewMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
    gap: 10,
  },
  previewMetaLbl: {
    color: '#94A3B8',
    fontSize: 10,
    fontWeight: '700',
  },
  previewMetaVal: {
    color: '#F8FAFC',
    fontSize: 10.5,
    fontWeight: '800',
    flex: 1,
    textAlign: 'right',
  },
  previewMetaMono: {
    color: '#FCD34D',
    fontSize: 10,
    fontWeight: '800',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    flex: 1,
    textAlign: 'right',
  },
  promptText: {
    color: '#475569',
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 16,
    marginBottom: 12,
  },
  optionBtn: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.2,
    borderBottomWidth: 3,
    borderColor: '#CBD5E1',
    borderRadius: 16,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  optionBtnActive: {
    borderColor: '#F5A623',
    backgroundColor: '#FFFBEB',
  },
  optionIconOrb: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTitle: {
    color: '#0B1536',
    fontSize: 13,
    fontWeight: '900',
  },
  optionSub: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
  dlPill: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: '#F5A623',
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    marginTop: 4,
  },
  footerText: {
    color: '#64748B',
    fontSize: 10,
    fontWeight: '700',
  },
});
