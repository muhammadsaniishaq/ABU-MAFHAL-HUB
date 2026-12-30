import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
// @ts-ignore - qrcode is bundled with react-native-qrcode-svg
import QRCode from 'qrcode';
import { ABU_MAFHAL_LOGO_B64 } from '../assets/images/logoB64';

export interface ReceiptData {
  reference: string;
  type: string;
  description: string;
  amount: number | string;
  status: string;
  date: string | Date;
  beneficiary?: string;
  recipientName?: string;
  customerName?: string;
  customerAddress?: string;
  providerName?: string;
  providerLogo?: string;
  bankName?: string;
  accountNumber?: string;
  transferAmount?: number | string;
  fee?: number | string;
  totalDebit?: number | string;
  sessionId?: string;
  senderName?: string;
  paymentMethod?: string;
  customerEmail?: string;
  customerPhone?: string;
  notes?: string;
  token?: string;
  units?: string;
  meterNumber?: string;
  meterType?: string;
  packageName?: string;
}

// 100% offline, CORS-free, REAL scannable inline SVG QR Code (guaranteed to render in PDF & PNG!)
function generateInlineQrSvg(value: string, size = 72): string {
  try {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const quiet = 2;
    const total = count + quiet * 2;
    let paths = '';
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (data[r * count + c]) {
          paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#FFFFFF"/><path d="${paths}" fill="#0B1536"/></svg>`;
  } catch {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24"><rect width="24" height="24" fill="#FFFFFF" stroke="#0B1536" stroke-width="1.5"/><text x="12" y="14" font-size="6" text-anchor="middle" fill="#0B1536" font-weight="bold">QR</text></svg>`;
  }
}

// Clean branded emblem (color + short initials) for Nigerian DISCOs, Banks, Telecoms & TV providers
function resolveEntityBadge(name: string, fallbackType: string): { code: string; bg: string; fg: string } {
  const n = String(name || '').toLowerCase();
  // Electricity DISCOs
  if (n.includes('ikeja') || n.includes('ikedc')) return { code: 'IE', bg: '#EA580C', fg: '#FFFFFF' };
  if (n.includes('eko') || n.includes('ekedc')) return { code: 'EKEDC', bg: '#1D4ED8', fg: '#FFFFFF' };
  if (n.includes('abuja') || n.includes('aedc')) return { code: 'AEDC', bg: '#047857', fg: '#FFFFFF' };
  if (n.includes('kano') || n.includes('kedco')) return { code: 'KEDCO', bg: '#B45309', fg: '#FFFFFF' };
  if (n.includes('kaduna') || n.includes('kaedco')) return { code: 'KAEDCO', bg: '#15803D', fg: '#FFFFFF' };
  if (n.includes('ibadan') || n.includes('ibedc')) return { code: 'IBEDC', bg: '#0369A1', fg: '#FFFFFF' };
  if (n.includes('port') || n.includes('phed')) return { code: 'PHED', bg: '#7C3AED', fg: '#FFFFFF' };
  if (n.includes('jos') || n.includes('jed')) return { code: 'JED', bg: '#0F766E', fg: '#FFFFFF' };
  if (n.includes('benin') || n.includes('bedc')) return { code: 'BEDC', bg: '#DC2626', fg: '#FFFFFF' };
  if (n.includes('yola') || n.includes('yedc')) return { code: 'YEDC', bg: '#0D9488', fg: '#FFFFFF' };
  // Banks
  if (n.includes('opay')) return { code: 'OPay', bg: '#00B875', fg: '#FFFFFF' };
  if (n.includes('palmpay')) return { code: 'PP', bg: '#6C3CE9', fg: '#FFFFFF' };
  if (n.includes('moniepoint')) return { code: 'MP', bg: '#1D4ED8', fg: '#FFFFFF' };
  if (n.includes('kuda')) return { code: 'KUDA', bg: '#40196D', fg: '#FFFFFF' };
  if (n.includes('gtb') || n.includes('guaranty')) return { code: 'GTB', bg: '#DD4F05', fg: '#FFFFFF' };
  if (n.includes('zenith')) return { code: 'ZEN', bg: '#E11D48', fg: '#FFFFFF' };
  if (n.includes('access')) return { code: 'ACC', bg: '#F97316', fg: '#FFFFFF' };
  if (n.includes('uba') || n.includes('united bank')) return { code: 'UBA', bg: '#DC2626', fg: '#FFFFFF' };
  if (n.includes('first bank') || n.includes('firstbank')) return { code: 'FBN', bg: '#0B1F5B', fg: '#FCD34D' };
  if (n.includes('fidelity')) return { code: 'FID', bg: '#15803D', fg: '#FFFFFF' };
  if (n.includes('wema') || n.includes('alat')) return { code: 'WEMA', bg: '#7E22CE', fg: '#FFFFFF' };
  if (n.includes('stanbic')) return { code: 'STBC', bg: '#1D4ED8', fg: '#FFFFFF' };
  if (n.includes('sterling')) return { code: 'STR', bg: '#B91C1C', fg: '#FFFFFF' };
  if (n.includes('fcmb')) return { code: 'FCMB', bg: '#5B21B6', fg: '#FFFFFF' };
  if (n.includes('jaiz')) return { code: 'JAIZ', bg: '#047857', fg: '#FCD34D' };
  if (n.includes('taj')) return { code: 'TAJ', bg: '#B91C1C', fg: '#FFFFFF' };
  if (n.includes('lotus')) return { code: 'LTS', bg: '#0E7490', fg: '#FFFFFF' };
  // Telecoms & Cable TV
  if (n.includes('mtn')) return { code: 'MTN', bg: '#FACC15', fg: '#0B1536' };
  if (n.includes('airtel')) return { code: 'AIR', bg: '#DC2626', fg: '#FFFFFF' };
  if (n.includes('glo')) return { code: 'GLO', bg: '#16A34A', fg: '#FFFFFF' };
  if (n.includes('9mobile') || n.includes('t2')) return { code: '9MOB', bg: '#065F46', fg: '#FFFFFF' };
  if (n.includes('dstv')) return { code: 'DStv', bg: '#0284C7', fg: '#FFFFFF' };
  if (n.includes('gotv')) return { code: 'GOtv', bg: '#16A34A', fg: '#FFFFFF' };
  if (n.includes('startimes')) return { code: 'STAR', bg: '#EA580C', fg: '#FFFFFF' };
  if (n.includes('showmax')) return { code: 'MAX', bg: '#0F172A', fg: '#EC4899' };

  const clean = name.replace(/[^A-Za-z0-9 ]/g, '').trim();
  const initials = clean
    ? clean.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
    : (fallbackType || 'AM').slice(0, 2).toUpperCase();
  return { code: initials || 'AM', bg: '#0B1536', fg: '#FCD34D' };
}

// Lightweight deterministic verification fingerprint
function buildReceiptFingerprint(ref: string, amount: number, dateStr: string): string {
  const src = `${ref}|${amount.toFixed(2)}|${dateStr}|RC8979939`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < src.length; i++) {
    const c = src.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 2246822519) >>> 0;
  }
  return `AMH-${h1.toString(16).toUpperCase().padStart(8, '0').slice(0, 6)}-${h2.toString(16).toUpperCase().padStart(8, '0').slice(0, 4)}`;
}

function escHtml(v?: string | number | null): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatMoniepointDate(rawDate?: any): string {
  if (!rawDate) return 'Today';
  let d = new Date(rawDate);
  if (isNaN(d.getTime())) d = new Date();

  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const dayName = days[d.getDay()];
  const monthName = months[d.getMonth()];
  const dateNum = d.getDate();

  const suffix = (n: number) => {
    if (n >= 11 && n <= 13) return `${n}th`;
    switch (n % 10) {
      case 1: return `${n}st`;
      case 2: return `${n}nd`;
      case 3: return `${n}rd`;
      default: return `${n}th`;
    }
  };

  let hours = d.getHours();
  const minutes = d.getMinutes();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  hours = hours ? hours : 12;
  const minStr = minutes < 10 ? `0${minutes}` : `${minutes}`;

  return `${dayName}, ${monthName} ${dateNum}${suffix(dateNum)} | ${hours}:${minStr} ${ampm}`;
}

/**
 * Generate Clean, Minimalist, Executive A5 HTML Receipt for Abu Mafhal Hub (ABU MAFHAL LTD - RC-8979939)
 * - Zero visual noise, crisp Swiss-luxury hierarchy
 * - Guaranteed 100% scannable inline SVG QR code (works offline in PDF & PNG!)
 * - Activity-aware layout: Electricity shows DISCO + logo + Customer/House Name + Address + Meter + Token/Units;
 *   Transfers show Destination Bank + logo + Recipient + Account + Sender + Session ID + Narration.
 */
export function generateModernReceiptHTML(data: ReceiptData): string {
  const ref = String(data.reference || `TXN-${Date.now()}`);
  const formattedDate = formatMoniepointDate(data.date);

  const numTotalDebit = typeof data.totalDebit === 'number'
    ? data.totalDebit
    : (data.totalDebit ? parseFloat(String(data.totalDebit).replace(/[^0-9.]/g, '')) : null);
  const numAmount = typeof data.amount === 'number'
    ? data.amount
    : parseFloat(String(data.amount).replace(/[^0-9.]/g, '')) || 0;
  const numFee = typeof data.fee === 'number'
    ? data.fee
    : (data.fee !== undefined && data.fee !== null ? parseFloat(String(data.fee).replace(/[^0-9.]/g, '')) : null);

  const displayTotalAmount = numTotalDebit ?? numAmount;
  const formattedTotal = `₦${displayTotalAmount.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const typeLower = String(data.type || '').toLowerCase();
  const descLower = String(data.description || '').toLowerCase();
  const statusLower = String(data.status || 'success').toLowerCase();

  const isSuccess = statusLower.includes('succ') || statusLower.includes('comp') || statusLower === '00' || statusLower === '200';
  const isPending = !isSuccess && (statusLower.includes('pend') || statusLower.includes('proc'));
  const isCredit = typeLower === 'deposit' || typeLower === 'credit' || typeLower === 'refund' || descLower.includes('deposit') || descLower.includes('refund');
  const isElectricity = typeLower === 'electricity' || descLower.includes('electricity') || descLower.includes('meter:') || Boolean(data.token || data.meterNumber);
  const isCableTv = typeLower === 'tv' || typeLower === 'cable' || descLower.includes('cable tv') || descLower.includes('dstv') || descLower.includes('gotv') || descLower.includes('startimes');
  const isTransfer = !isElectricity && !isCableTv && (typeLower === 'transfer' || typeLower === 'p2p' || typeLower === 'withdrawal' || typeLower.includes('bank') || Boolean(data.bankName && data.accountNumber));

  // Extract token & units if embedded in description
  let extractedToken = String(data.token || '').trim();
  if (!extractedToken && data.description) {
    const m = String(data.description).match(/Token:\s*([0-9A-Za-z-]{8,30})/i);
    if (m?.[1]) extractedToken = m[1].trim();
  }
  const cleanDigitsToken = extractedToken.replace(/[^0-9]/g, '');
  const formattedToken = cleanDigitsToken.length === 20
    ? cleanDigitsToken.replace(/(.{4})/g, '$1-').replace(/-$/, '')
    : extractedToken;

  let extractedUnits = String(data.units || '').trim();
  if (!extractedUnits && data.description) {
    const u = String(data.description).match(/\(([0-9.]+\s*KWH)\)/i);
    if (u?.[1]) extractedUnits = u[1].trim();
  }

  // Status styling
  const statusBg = isSuccess ? '#ECFDF5' : isPending ? '#FFFBEB' : '#FEF2F2';
  const statusBorder = isSuccess ? '#A7F3D0' : isPending ? '#FDE68A' : '#FECACA';
  const statusColor = isSuccess ? '#047857' : isPending ? '#B45309' : '#DC2626';
  const statusText = isSuccess ? 'Successful' : isPending ? 'Processing' : 'Failed';

  // Clean activity title
  const activityTitle =
    isElectricity ? 'Electricity Bill Payment' :
    isCableTv ? 'Cable TV Subscription' :
    typeLower === 'p2p' ? 'P2P Wallet Transfer' :
    isTransfer ? 'Bank Transfer' :
    typeLower === 'data' ? 'Mobile Data Purchase' :
    typeLower === 'airtime' ? 'Airtime Top-Up' :
    typeLower === 'deposit' ? 'Wallet Deposit' :
    typeLower === 'refund' ? 'Wallet Refund' :
    'Transaction Receipt';

  // Primary Entity (Company / Bank / Network) for the clean top spotlight row
  const entityName = isElectricity
    ? (data.providerName || data.bankName || 'Electricity Utility')
    : isTransfer
    ? (data.bankName || (typeLower === 'p2p' ? 'Abu Mafhal Wallet' : 'Bank Institution'))
    : (data.providerName || data.bankName || data.paymentMethod || 'Abu Mafhal Hub');

  const entitySub = isElectricity
    ? `${(data.meterType || 'PREPAID').toUpperCase()} • Meter ${data.meterNumber || data.accountNumber || ''}`.trim()
    : isTransfer
    ? `${data.recipientName || data.beneficiary || 'Recipient'}${data.accountNumber ? ` • ${data.accountNumber}` : ''}`
    : (data.packageName || data.beneficiary || data.recipientName || 'Instant Digital Service');

  const entityBadge = resolveEntityBadge(entityName, data.type);

  // Build ONLY clean, meaningful rows — ZERO filler or irrelevant fields!
  const rows: { label: string; value: string; mono?: boolean; highlight?: boolean }[] = [];

  if (isElectricity) {
    const houseName = data.customerName || data.recipientName || data.beneficiary;
    if (houseName) rows.push({ label: 'Customer / House Name', value: houseName.toUpperCase(), highlight: true });
    if (data.customerAddress) rows.push({ label: 'Service Address', value: data.customerAddress });
    rows.push({ label: 'Distribution Company', value: entityName });
    if (data.meterNumber || data.accountNumber) {
      rows.push({ label: 'Meter Number', value: String(data.meterNumber || data.accountNumber), mono: true });
    }
    if (data.meterType) rows.push({ label: 'Meter Type', value: String(data.meterType).toUpperCase() });
    if (extractedUnits) rows.push({ label: 'Energy Units', value: extractedUnits, highlight: true });
  } else if (isTransfer) {
    const recName = data.recipientName || data.beneficiary;
    if (recName) rows.push({ label: 'Recipient Name', value: recName.toUpperCase(), highlight: true });
    if (data.bankName) rows.push({ label: 'Destination Bank', value: data.bankName });
    if (data.accountNumber) rows.push({ label: 'Account Number', value: data.accountNumber, mono: true });
    if (data.senderName) rows.push({ label: 'Sender', value: data.senderName });
    if (numFee !== null && numFee > 0) {
      rows.push({
        label: 'Amount & Fee',
        value: `₦${numAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })} + ₦${numFee.toLocaleString('en-NG', { minimumFractionDigits: 2 })} fee`,
      });
    }
    if (data.sessionId) rows.push({ label: 'Session ID', value: data.sessionId, mono: true });
    if (data.notes && data.notes.trim()) rows.push({ label: 'Narration', value: data.notes.trim() });
  } else {
    const targetName = data.customerName || data.recipientName || data.beneficiary;
    if (targetName) rows.push({ label: isCableTv ? 'Subscriber Name' : 'Recipient', value: targetName, highlight: true });
    if (data.providerName || data.bankName) rows.push({ label: 'Service Provider', value: String(data.providerName || data.bankName) });
    if (data.accountNumber) rows.push({ label: isCableTv ? 'SmartCard / IUC' : 'Account / Phone', value: data.accountNumber, mono: true });
    if (data.packageName) rows.push({ label: 'Package', value: data.packageName });
    if (data.description && !data.packageName) rows.push({ label: 'Details', value: data.description });
  }

  rows.push({ label: 'Reference', value: ref, mono: true });
  rows.push({ label: 'Date & Time', value: formattedDate });

  const fingerprint = buildReceiptFingerprint(ref, displayTotalAmount, formattedDate);
  const verifyUrl = `https://abumafhal.com.ng/verify?ref=${encodeURIComponent(ref)}`;
  const inlineQrSvg = generateInlineQrSvg(verifyUrl, 74);

  const rowsHtml = rows
    .map(
      (r) => `
      <div class="detail-row">
        <span class="detail-label">${escHtml(r.label)}</span>
        <span class="detail-val${r.mono ? ' mono' : ''}${r.highlight ? ' strong' : ''}">${escHtml(r.value)}</span>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Receipt_${escHtml(ref)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800;900&family=JetBrains+Mono:wght@600;700;800&display=swap');
    @page { size: A5 portrait; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
      background: #FFFFFF;
      color: #0B1536;
      width: 100%;
      height: 100%;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    #receipt-page {
      width: 100%;
      min-height: 100%;
      background: #FFFFFF;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    /* Clean Top Brand Bar */
    .top-bar {
      background: linear-gradient(135deg, #060D24 0%, #0E1D48 100%);
      padding: 18px 22px 16px;
      border-bottom: 3px solid #F5A623;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .brand-group { display: flex; align-items: center; gap: 10px; }
    .brand-logo {
      width: 38px;
      height: 38px;
      border-radius: 10px;
      background: #FFFFFF;
      padding: 2px;
      border: 1.5px solid #F5A623;
      object-fit: cover;
    }
    .brand-name { font-size: 14.5px; font-weight: 900; color: #FFFFFF; letter-spacing: 0.4px; }
    .brand-sub { font-size: 8px; font-weight: 700; color: #FCD34D; letter-spacing: 0.8px; margin-top: 1px; }
    .status-chip {
      background: ${statusBg};
      border: 1px solid ${statusBorder};
      color: ${statusColor};
      padding: 5px 11px;
      border-radius: 20px;
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.3px;
    }

    /* Main Clean Body */
    .body-wrap { padding: 18px 22px 12px; flex: 1; }

    /* Centered Amount Stage */
    .amount-stage {
      text-align: center;
      padding-bottom: 14px;
      border-bottom: 1px dashed #E2E8F0;
      margin-bottom: 14px;
    }
    .activity-lbl {
      font-size: 10px;
      font-weight: 800;
      color: #64748B;
      text-transform: uppercase;
      letter-spacing: 0.9px;
      margin-bottom: 4px;
    }
    .amount-big {
      font-family: 'JetBrains Mono', monospace;
      font-size: 30px;
      font-weight: 900;
      color: #0B1536;
      letter-spacing: -0.6px;
      line-height: 1.1;
    }
    .amount-sign {
      color: ${isCredit ? '#059669' : '#0B1536'};
    }
    .date-sub {
      font-size: 9.5px;
      color: #64748B;
      font-weight: 600;
      margin-top: 4px;
    }

    /* Company / Bank Spotlight Card */
    .entity-card {
      display: flex;
      align-items: center;
      gap: 11px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 13px;
      padding: 10px 12px;
      margin-bottom: 12px;
    }
    .entity-emblem {
      width: 40px;
      height: 40px;
      border-radius: 11px;
      background: ${entityBadge.bg};
      color: ${entityBadge.fg};
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 10.5px;
      font-weight: 900;
      letter-spacing: 0.2px;
      flex-shrink: 0;
      overflow: hidden;
    }
    .entity-emblem img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      background: #FFFFFF;
      padding: 3px;
    }
    .entity-info { flex: 1; min-width: 0; }
    .entity-name { font-size: 13px; font-weight: 900; color: #0B1536; }
    .entity-sub { font-size: 10px; font-weight: 600; color: #64748B; margin-top: 1px; }

    /* Highlighted Electricity Token Card */
    .token-card {
      background: #FFFBEB;
      border: 1.4px solid #F59E0B;
      border-radius: 13px;
      padding: 11px 14px;
      margin-bottom: 12px;
      text-align: center;
    }
    .token-lbl {
      font-size: 8.5px;
      font-weight: 900;
      color: #B45309;
      letter-spacing: 1px;
      text-transform: uppercase;
    }
    .token-num {
      font-family: 'JetBrains Mono', monospace;
      font-size: 17px;
      font-weight: 900;
      color: #0B1536;
      letter-spacing: 1.6px;
      margin-top: 4px;
    }
    .token-units {
      display: inline-block;
      margin-top: 5px;
      background: #DCFCE7;
      color: #166534;
      font-size: 8.5px;
      font-weight: 800;
      padding: 2px 8px;
      border-radius: 8px;
    }

    /* Clean Key-Value Details List */
    .details-list {
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 14px;
      padding: 4px 14px;
      margin-bottom: 14px;
    }
    .detail-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 8.5px 0;
      border-bottom: 1px solid #F1F5F9;
    }
    .detail-row:last-child { border-bottom: none; }
    .detail-label {
      font-size: 10px;
      font-weight: 700;
      color: #64748B;
      flex-shrink: 0;
    }
    .detail-val {
      font-size: 11px;
      font-weight: 700;
      color: #0B1536;
      text-align: right;
      word-break: break-word;
      max-width: 64%;
    }
    .detail-val.strong { font-weight: 900; color: #0B1536; }
    .detail-val.mono { font-family: 'JetBrains Mono', monospace; font-size: 10px; font-weight: 800; }

    /* Clean QR Verification Strip */
    .qr-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 14px;
      padding: 10px 12px;
    }
    .qr-copy { flex: 1; }
    .qr-heading { font-size: 10px; font-weight: 900; color: #0B1536; }
    .qr-text { font-size: 8.5px; color: #64748B; margin-top: 2px; line-height: 12.5px; }
    .qr-seal {
      display: inline-block;
      margin-top: 5px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 8px;
      font-weight: 800;
      color: #B45309;
      background: #FFFBEB;
      border: 1px solid #FDE68A;
      padding: 2px 7px;
      border-radius: 6px;
    }
    .qr-frame {
      width: 78px;
      height: 78px;
      background: #FFFFFF;
      border: 1.2px solid #CBD5E1;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 2px;
      flex-shrink: 0;
    }

    /* Minimal Executive Footer */
    .footer-bar {
      background: #F8FAFC;
      border-top: 1px solid #E2E8F0;
      padding: 10px 22px;
      text-align: center;
      font-size: 8.2px;
      color: #64748B;
      font-weight: 600;
    }
    .footer-bar strong { color: #0B1536; }
  </style>
</head>
<body>
  <div id="receipt-page">
    <div class="top-bar">
      <div class="brand-group">
        <img class="brand-logo" src="${ABU_MAFHAL_LOGO_B64}" alt="Abu Mafhal" />
        <div>
          <div class="brand-name">ABU MAFHAL HUB</div>
          <div class="brand-sub">ABU MAFHAL LTD • RC-8979939</div>
        </div>
      </div>
      <div class="status-chip">● ${statusText}</div>
    </div>

    <div class="body-wrap">
      <div class="amount-stage">
        <div class="activity-lbl">${escHtml(activityTitle)}</div>
        <div class="amount-big"><span class="amount-sign">${isCredit ? '+' : ''}${formattedTotal}</span></div>
        <div class="date-sub">${escHtml(formattedDate)}</div>
      </div>

      <div class="entity-card">
        <div class="entity-emblem">
          ${data.providerLogo && data.providerLogo.startsWith('http')
            ? `<img src="${escHtml(data.providerLogo)}" alt="${escHtml(entityBadge.code)}" />`
            : escHtml(entityBadge.code)}
        </div>
        <div class="entity-info">
          <div class="entity-name">${escHtml(entityName)}</div>
          <div class="entity-sub">${escHtml(entitySub)}</div>
        </div>
      </div>

      ${formattedToken ? `
      <div class="token-card">
        <div class="token-lbl">Prepaid Meter Token</div>
        <div class="token-num">${escHtml(formattedToken)}</div>
        ${extractedUnits ? `<div class="token-units">${escHtml(extractedUnits)}</div>` : ''}
      </div>
      ` : ''}

      <div class="details-list">
        ${rowsHtml}
      </div>

      <div class="qr-strip">
        <div class="qr-copy">
          <div class="qr-heading">Scan to Verify Receipt</div>
          <div class="qr-text">Authentic electronic receipt issued by Abu Mafhal Hub. Scan the QR code to confirm transaction validity.</div>
          <div class="qr-seal">${fingerprint}</div>
        </div>
        <div class="qr-frame">${inlineQrSvg}</div>
      </div>
    </div>

    <div class="footer-bar">
      <strong>ABU MAFHAL LTD (RC-8979939)</strong> • support@abumafhal.com.ng • abumafhal.com.ng
    </div>
  </div>
</body>
</html>`.trim();
}

/**
 * Generate official A5 PDF receipt file on device
 */
export async function generateReceiptPdfFile(data: ReceiptData): Promise<string | null> {
  const html = generateModernReceiptHTML(data);
  const cleanRef = String(data.reference || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `Receipt_${cleanRef}.pdf`;

  try {
    const { uri } = await Print.printToFileAsync({
      html,
      width: 420,  // Exact A5 width in points (148mm)
      height: 595, // Exact A5 height in points (210mm)
      base64: false,
    });

    if (Platform.OS !== 'web') {
      const cacheDir = (FileSystem as any).cacheDirectory || (FileSystem as any).documentDirectory || '';
      if (cacheDir) {
        const targetUri = `${cacheDir}${fileName}`;
        try {
          await FileSystem.copyAsync({ from: uri, to: targetUri });
          return targetUri;
        } catch (_) {
          return uri;
        }
      }
    }
    return uri;
  } catch (error) {
    console.error('Error generating PDF receipt file:', error);
    return null;
  }
}

/**
 * Download PDF Receipt directly to phone / device (A5 Full Bleed)
 */
export async function downloadReceiptAsPDF(data: ReceiptData): Promise<string | null> {
  const fileUri = await generateReceiptPdfFile(data);
  if (!fileUri) return null;

  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const html = generateModernReceiptHTML(data);
      const printWindow = window.open('', '_blank');
      if (printWindow) {
        printWindow.document.write(html);
        printWindow.document.close();
        setTimeout(() => {
          printWindow.print();
        }, 400);
      }
      return fileUri;
    } else {
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          UTI: 'com.adobe.pdf',
          mimeType: 'application/pdf',
          dialogTitle: `Download Receipt - ${data.reference || 'AbuMafhalSub'}`,
        });
      }
      return fileUri;
    }
  } catch (error) {
    console.error('Error downloading PDF receipt:', error);
    return null;
  }
}

/**
 * Download PNG Image Receipt directly to phone / device (A5 Full Bleed)
 */
export async function downloadReceiptAsPNG(data: ReceiptData): Promise<string | null> {
  const html = generateModernReceiptHTML(data);
  const cleanRef = String(data.reference || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `Receipt_${cleanRef}.png`;

  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      return new Promise((resolve) => {
        const generatePng = () => {
          const container = document.createElement('div');
          container.style.position = 'fixed';
          container.style.left = '-9999px';
          container.style.top = '0';
          container.style.width = '420px';
          container.innerHTML = html;
          const element = (container.querySelector('#receipt-page') || container.querySelector('#receipt-card') || container) as HTMLElement;
          document.body.appendChild(container);

          (window as any).html2canvas(element, {
            scale: 2.5,
            useCORS: true,
            logging: false,
            width: 420,
            windowWidth: 420,
            backgroundColor: '#FFFFFF'
          }).then((canvas: HTMLCanvasElement) => {
            const imgData = canvas.toDataURL('image/png');
            const link = document.createElement('a');
            link.download = fileName;
            link.href = imgData;
            link.click();
            document.body.removeChild(container);
            resolve(fileName);
          }).catch((err: any) => {
            console.error('html2canvas error:', err);
            document.body.removeChild(container);
            resolve(null);
          });
        };

        if ((window as any).html2canvas) {
          generatePng();
        } else {
          const script = document.createElement('script');
          script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
          script.onload = generatePng;
          script.onerror = () => resolve(null);
          document.head.appendChild(script);
        }
      });
    } else {
      // For native image export fallback
      const fileUri = await generateReceiptPdfFile(data);
      if (fileUri && await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          UTI: 'com.adobe.pdf',
          mimeType: 'application/pdf',
          dialogTitle: `Official Receipt - ${data.reference || 'AbuMafhalSub'}`,
        });
      }
      return fileUri;
    }
  } catch (error) {
    console.error('Error downloading PNG receipt:', error);
    return null;
  }
}

/**
 * Share Receipt directly as File to WhatsApp / Native Apps (PDF or PNG)
 * Guaranteed to send the actual binary file (NEVER plaintext)
 */
export async function shareReceiptFile(
  data: ReceiptData,
  format: 'pdf' | 'png' = 'pdf',
  customPngUri?: string
): Promise<boolean> {
  try {
    if (format === 'png' && customPngUri) {
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(customPngUri, {
          UTI: 'public.png',
          mimeType: 'image/png',
          dialogTitle: `Share Receipt via WhatsApp - ${data.reference || 'AbuMafhalSub'}`,
        });
        return true;
      }
    }

    // Default to official A5 PDF Document
    const pdfUri = await generateReceiptPdfFile(data);
    if (pdfUri && await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(pdfUri, {
        UTI: 'com.adobe.pdf',
        mimeType: 'application/pdf',
        dialogTitle: `Share Receipt via WhatsApp - ${data.reference || 'AbuMafhalSub'}`,
      });
      return true;
    }
    return false;
  } catch (error) {
    console.error('Error sharing receipt file to WhatsApp:', error);
    return false;
  }
}

// ─── CRYPTO GAS & ASSET RECEIPTS (100% PDF EXPORT & SHARING) ─────────────────
export interface CryptoReceiptData {
  reference: string;
  type: string;
  symbol: string;
  networkName: string;
  amountSent: string;
  amountPaid: string;
  paidFrom: string;
  recipient: string;
  status: string;
  date: string | Date;
  networkFee: string;
  txHash?: string;
  explorerUrl?: string;
  txId: string;
}

export function generateCryptoReceiptHTML(data: CryptoReceiptData): string {
  const ref = data.reference || data.txId || `GAS-${Date.now()}`;
  const formattedDate = formatMoniepointDate(data.date);
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(data.explorerUrl || `https://abumafhal.com/crypto?ref=${ref}`)}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Crypto_Receipt_${ref}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
    body { background-color: #F8FAFC; padding: 24px; color: #0F172A; }
    .receipt-card { max-width: 500px; margin: 0 auto; background: #FFFFFF; border-radius: 20px; border: 1px solid #E2E8F0; padding: 28px 24px; box-shadow: 0 10px 25px rgba(0,0,0,0.05); }
    .brand-header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #F1F5F9; padding-bottom: 16px; margin-bottom: 20px; }
    .brand-name { font-size: 18px; font-weight: 900; color: #0D1B3E; letter-spacing: -0.5px; }
    .brand-sub { font-size: 10px; color: #64748B; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; }
    .receipt-tag { background: #ECFDF5; color: #059669; padding: 5px 10px; border-radius: 8px; font-size: 11px; font-weight: 800; border: 1px solid #A7F3D0; }
    .hero { text-align: center; margin-bottom: 24px; padding: 16px 0; }
    .hero-type { font-size: 12px; color: #64748B; font-weight: 700; text-transform: uppercase; margin-bottom: 6px; }
    .hero-amount { font-size: 30px; font-weight: 900; color: #0F172A; letter-spacing: -0.5px; margin-bottom: 8px; }
    .hero-status { display: inline-flex; align-items: center; background: #ECFDF5; color: #059669; padding: 6px 14px; border-radius: 20px; font-size: 12px; font-weight: 800; border: 1px solid #A7F3D0; }
    .divider { height: 1px; border-top: 1px dashed #CBD5E1; margin: 20px 0; }
    .section-title { font-size: 10.5px; font-weight: 800; color: #94A3B8; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 10px; }
    .data-row { display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid #F8FAFC; }
    .data-label { font-size: 12.5px; color: #64748B; font-weight: 500; }
    .data-value { font-size: 13px; color: #0F172A; font-weight: 700; text-align: right; max-width: 65%; word-break: break-all; }
    .data-value-mono { font-family: monospace; font-size: 12px; color: #1E293B; background: #F1F5F9; padding: 2px 6px; border-radius: 4px; }
    .footer { text-align: center; margin-top: 24px; padding-top: 16px; border-top: 1px solid #F1F5F9; font-size: 11px; color: #94A3B8; }
    .qr-box { text-align: center; margin-top: 16px; }
    .qr-box img { width: 90px; height: 90px; border-radius: 8px; border: 1px solid #E2E8F0; padding: 4px; }
  </style>
</head>
<body>
  <div class="receipt-card">
    <div class="brand-header">
      <div>
        <div class="brand-name">ABU MAFHAL HUB</div>
        <div class="brand-sub">Digital Assets & Crypto Hub</div>
      </div>
      <div class="receipt-tag">OFFICIAL RECEIPT</div>
    </div>

    <div class="hero">
      <div class="hero-type">${data.symbol} GAS REFILL</div>
      <div class="hero-amount">- ${data.amountSent}</div>
      <div class="hero-status">✓ ${data.status}</div>
    </div>

    <div class="divider"></div>

    <div class="section-title">TRANSACTION DETAILS</div>
    <div class="data-row">
      <span class="data-label">Transaction Type</span>
      <span class="data-value">${data.type}</span>
    </div>
    <div class="data-row">
      <span class="data-label">Network</span>
      <span class="data-value">${data.networkName}</span>
    </div>
    <div class="data-row">
      <span class="data-label">Recipient Wallet</span>
      <span class="data-value-mono">${data.recipient}</span>
    </div>
    <div class="data-row">
      <span class="data-label">Date & Time</span>
      <span class="data-value">${formattedDate}</span>
    </div>

    <div class="divider"></div>

    <div class="section-title">PAYMENT AMOUNTS</div>
    <div class="data-row">
      <span class="data-label">Amount Sent</span>
      <span class="data-value" style="color: #059669; font-weight: 900;">${data.amountSent}</span>
    </div>
    <div class="data-row">
      <span class="data-label">Amount Paid</span>
      <span class="data-value">${data.amountPaid}</span>
    </div>
    <div class="data-row">
      <span class="data-label">Paid From</span>
      <span class="data-value">${data.paidFrom}</span>
    </div>
    <div class="data-row">
      <span class="data-label">Network Fee</span>
      <span class="data-value">${data.networkFee}</span>
    </div>

    <div class="divider"></div>

    <div class="section-title">VERIFICATION & REFERENCES</div>
    <div class="data-row">
      <span class="data-label">Transaction ID</span>
      <span class="data-value-mono">${data.txId}</span>
    </div>
    ${data.txHash ? `
    <div class="data-row">
      <span class="data-label">Blockchain Hash</span>
      <span class="data-value-mono">${data.txHash}</span>
    </div>` : ''}

    <div class="qr-box">
      <img src="${qrUrl}" alt="Verification QR Code" />
      <div style="font-size: 10px; color: #94A3B8; margin-top: 6px;">Scan to inspect on Blockchain Explorer</div>
    </div>

    <div class="footer">
      <div>Abu Mafhal Limited (RC-8979939) • support@abumafhal.com</div>
      <div style="margin-top: 4px;">Thank you for using Abu Mafhal Crypto Gas Station.</div>
    </div>
  </div>
</body>
</html>`;
}

export async function shareCryptoReceiptPdf(data: CryptoReceiptData): Promise<boolean> {
  try {
    const html = generateCryptoReceiptHTML(data);
    const { uri } = await Print.printToFileAsync({ html, base64: false });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        UTI: 'com.adobe.pdf',
        mimeType: 'application/pdf',
        dialogTitle: `Abu Mafhal Crypto Receipt - ${data.reference || data.txId}`,
      });
      return true;
    }
    return false;
  } catch (error) {
    console.error('Error sharing crypto receipt PDF:', error);
    return false;
  }
}

export async function saveCryptoReceiptPdf(data: CryptoReceiptData): Promise<string | null> {
  try {
    const html = generateCryptoReceiptHTML(data);
    const { uri } = await Print.printToFileAsync({ html, base64: false });
    if (Platform.OS === 'web') {
      await Print.printAsync({ html });
      return uri;
    }
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        UTI: 'com.adobe.pdf',
        mimeType: 'application/pdf',
        dialogTitle: `Save Crypto Receipt - ${data.reference || data.txId}`,
      });
    }
    return uri;
  } catch (error) {
    console.error('Error saving crypto receipt PDF:', error);
    return null;
  }
}

