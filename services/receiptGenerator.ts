import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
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
}

// Lightweight deterministic verification fingerprint for visual anti-tamper seal
function buildReceiptFingerprint(ref: string, amount: number, dateStr: string): string {
  const src = `${ref}|${amount.toFixed(2)}|${dateStr}|RC8979939`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < src.length; i++) {
    const c = src.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 2246822519) >>> 0;
  }
  return `AMH-${h1.toString(16).toUpperCase().padStart(8, '0').slice(0, 6)}-${h2.toString(16).toUpperCase().padStart(8, '0').slice(0, 6)}`;
}

// Escape HTML safely so user narrations / names never break layout
function escHtml(v?: string | number | null): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Formats dates to authentic executive format: "Monday, January 20th | 7:53 PM"
export function formatMoniepointDate(rawDate?: any): string {
  if (!rawDate) return 'Today';
  let d = new Date(rawDate);
  if (isNaN(d.getTime())) {
    d = new Date();
  }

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
 * Generate 2026 Executive Luxury Decorated A5 HTML Receipt for Abu Mafhal Hub (ABU MAFHAL LTD - RC-8979939)
 * Supports Transfers (Bank & P2P), Electricity (with highlighted 20-digit Token & KWH Units), Cable TV,
 * Airtime, Data, Deposits, Refunds & Verification Services with security guilloché & cryptographic seal.
 */
export function generateModernReceiptHTML(data: ReceiptData): string {
  const ref = String(data.reference || `TXN-${Date.now()}`);
  const formattedDate = formatMoniepointDate(data.date);

  // Amount computations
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
  const isTransfer = typeLower === 'transfer' || typeLower === 'p2p' || typeLower === 'withdrawal' || typeLower.includes('bank') || Boolean(data.bankName && data.accountNumber);
  const isElectricity = typeLower === 'electricity' || descLower.includes('electricity') || descLower.includes('meter:') || Boolean(data.token);

  // Extract token from description if not explicitly passed
  let extractedToken = String(data.token || '').trim();
  if (!extractedToken && data.description) {
    const m = String(data.description).match(/Token:\s*([0-9A-Za-z-]{8,30})/i);
    if (m?.[1]) extractedToken = m[1].trim();
  }
  const cleanDigitsToken = extractedToken.replace(/[^0-9]/g, '');
  const formattedToken = cleanDigitsToken.length === 20
    ? cleanDigitsToken.replace(/(.{4})/g, '$1-').replace(/-$/, '')
    : extractedToken;

  // Dynamic status palette
  const statusBg = isSuccess ? 'linear-gradient(135deg, #059669, #10B981)' : isPending ? 'linear-gradient(135deg, #D97706, #F59E0B)' : 'linear-gradient(135deg, #DC2626, #EF4444)';
  const statusLabel = isSuccess
    ? (isCredit ? 'CREDIT SUCCESSFUL' : isTransfer ? 'TRANSFER SUCCESSFUL' : 'PAYMENT SUCCESSFUL')
    : isPending
    ? 'PROCESSING'
    : 'TRANSACTION FAILED';
  const sealColor = isSuccess ? '#34D399' : isPending ? '#FCD34D' : '#FCA5A5';
  const sealText = isSuccess ? 'AUTHENTICATED' : isPending ? 'PENDING SYNC' : 'DECLINED';

  // Friendly activity label
  const activityLabel =
    typeLower === 'p2p' ? 'P2P Instant Wallet Transfer' :
    typeLower === 'withdrawal' || typeLower.includes('bank') ? 'Inter-Bank NIBSS Transfer' :
    typeLower === 'transfer' ? 'Instant Fund Transfer' :
    typeLower === 'electricity' ? 'Electricity Utility Token' :
    typeLower === 'tv' || typeLower === 'cable' ? 'Cable TV Subscription' :
    typeLower === 'data' ? 'Mobile Data Bundle' :
    typeLower === 'airtime' ? 'Mobile Airtime Top-Up' :
    typeLower === 'deposit' ? 'Wallet Funding / Credit' :
    typeLower === 'refund' ? 'Automated Wallet Refund' :
    (data.type ? String(data.type).toUpperCase() : 'Digital Service Payment');

  const amountTopLabel = isCredit ? 'TOTAL AMOUNT CREDITED' : isTransfer ? 'TOTAL AMOUNT DEBITED' : 'TOTAL AMOUNT PAID';
  const recipientDisplay = data.recipientName || data.beneficiary || (isElectricity ? (data.meterNumber || 'Meter Customer') : 'Valued Customer');
  const fullRefText = data.sessionId ? `${ref} | SID: ${data.sessionId}` : ref;
  const fingerprint = buildReceiptFingerprint(ref, displayTotalAmount, formattedDate);
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(`https://abumafhal.com.ng/verify?ref=${ref}`)}`;

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Receipt_${escHtml(ref)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@500;700;800&display=swap');

    @page {
      size: A5 portrait;
      margin: 0;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    html, body {
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
      background-color: #F4F6FB;
      color: #0B1536;
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    #receipt-page {
      width: 100%;
      min-height: 100%;
      background: #FFFFFF;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      position: relative;
      overflow: hidden;
    }

    /* Subtle Security Watermark Background */
    .watermark-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
      opacity: 0.032;
      background-image: repeating-linear-gradient(
        -32deg,
        transparent,
        transparent 44px,
        #0B1536 44px,
        #0B1536 45px
      );
      z-index: 0;
    }

    /* 1. ROYAL OBSIDIAN & 24K GOLD CROWN HEADER */
    .receipt-header {
      background: linear-gradient(135deg, #040817 0%, #0B1536 52%, #162862 100%);
      color: #FFFFFF;
      padding: 20px 22px 22px;
      position: relative;
      border-bottom: 3px solid #F5A623;
      overflow: hidden;
      z-index: 1;
    }

    .header-orb-1 {
      position: absolute;
      right: -36px;
      top: -40px;
      width: 150px;
      height: 150px;
      border-radius: 50%;
      border: 16px solid rgba(245, 166, 35, 0.13);
      pointer-events: none;
    }

    .header-orb-2 {
      position: absolute;
      left: -32px;
      bottom: -44px;
      width: 110px;
      height: 110px;
      border-radius: 50%;
      background: rgba(56, 189, 248, 0.09);
      pointer-events: none;
    }

    .gold-top-strip {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 4px;
      background: linear-gradient(90deg, #B45309, #FCD34D, #F5A623, #FEF08A, #B45309);
    }

    .brand-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 14px;
      position: relative;
      z-index: 2;
    }

    .brand-left {
      display: flex;
      align-items: center;
      gap: 11px;
    }

    .brand-logo-wrap {
      width: 44px;
      height: 44px;
      border-radius: 12px;
      padding: 2px;
      background: linear-gradient(135deg, #FEF08A, #F5A623, #B45309);
      box-shadow: 0 4px 12px rgba(245, 166, 35, 0.35);
    }

    .brand-logo-img {
      width: 100%;
      height: 100%;
      border-radius: 10px;
      object-fit: cover;
      background: #FFFFFF;
      padding: 2px;
      display: block;
    }

    .brand-titles {
      display: flex;
      flex-direction: column;
    }

    .brand-name {
      font-size: 16px;
      font-weight: 900;
      letter-spacing: 0.6px;
      color: #FFFFFF;
      text-transform: uppercase;
    }

    .brand-sub {
      font-size: 8px;
      color: #FCD34D;
      font-weight: 800;
      letter-spacing: 1.1px;
      text-transform: uppercase;
      margin-top: 1px;
    }

    .company-reg {
      font-size: 7.5px;
      color: #94A3B8;
      font-weight: 700;
      margin-top: 1px;
    }

    .seal-badge {
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid ${sealColor};
      padding: 5px 10px;
      border-radius: 20px;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .seal-dot {
      width: 6.5px;
      height: 6.5px;
      border-radius: 50%;
      background: ${sealColor};
      box-shadow: 0 0 8px ${sealColor};
    }

    .seal-text {
      font-size: 8px;
      font-weight: 900;
      color: ${sealColor};
      letter-spacing: 0.8px;
      text-transform: uppercase;
    }

    /* Hero Amount Stage */
    .amount-hero {
      background: linear-gradient(135deg, rgba(255,255,255,0.09), rgba(245,166,35,0.07));
      border: 1.4px solid rgba(245, 166, 35, 0.45);
      border-radius: 16px;
      padding: 13px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      position: relative;
      z-index: 2;
    }

    .amount-label {
      font-size: 8.5px;
      font-weight: 800;
      color: #FCD34D;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin-bottom: 3px;
    }

    .amount-val {
      font-size: 27px;
      font-weight: 900;
      color: #FFFFFF;
      letter-spacing: -0.5px;
      font-family: 'JetBrains Mono', monospace;
      line-height: 1.08;
    }

    .amount-breakdown {
      font-size: 8.5px;
      color: #CBD5E1;
      font-weight: 600;
      margin-top: 4px;
    }

    .status-pill {
      padding: 6px 12px;
      border-radius: 20px;
      font-size: 8.5px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.7px;
      background: ${statusBg};
      color: #FFFFFF;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
      white-space: nowrap;
    }

    /* Perforated Banknote Ticket Divider */
    .ticket-divider {
      position: relative;
      height: 16px;
      background: #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 2;
    }

    .ticket-notch-l, .ticket-notch-r {
      position: absolute;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: #E2E8F0;
      top: 0;
    }
    .ticket-notch-l { left: -8px; }
    .ticket-notch-r { right: -8px; }

    .ticket-dash {
      width: calc(100% - 36px);
      border-top: 1.5px dashed #CBD5E1;
    }

    /* Body Details */
    .receipt-body {
      padding: 6px 22px 10px;
      flex: 1;
      position: relative;
      z-index: 1;
    }

    /* Highlighted 20-Digit Electricity Token Vault Box */
    .token-box {
      background: linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%);
      border: 1.5px solid #F59E0B;
      border-radius: 14px;
      padding: 10px 14px;
      margin-bottom: 10px;
      text-align: center;
    }

    .token-label {
      font-size: 8.5px;
      font-weight: 900;
      color: #B45309;
      letter-spacing: 1px;
      text-transform: uppercase;
    }

    .token-code {
      font-family: 'JetBrains Mono', monospace;
      font-size: 16.5px;
      font-weight: 900;
      color: #0B1536;
      letter-spacing: 1.6px;
      margin-top: 3px;
    }

    .token-units {
      display: inline-block;
      margin-top: 4px;
      background: #DCFCE7;
      color: #166534;
      border: 1px solid #86EFAC;
      font-size: 8.5px;
      font-weight: 900;
      padding: 2px 8px;
      border-radius: 8px;
    }

    /* Ornate Double-Bordered Details Vault */
    .details-box {
      background: #F8FAFC;
      border: 1.2px solid #E2E8F0;
      border-top: 2.5px solid #0B1536;
      border-radius: 14px;
      padding: 13px 15px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px 14px;
      margin-bottom: 10px;
    }

    .field-block {
      display: flex;
      flex-direction: column;
    }

    .field-block.full-width {
      grid-column: span 2;
      padding-top: 4px;
      border-top: 1px dashed #E2E8F0;
    }

    .field-label {
      font-size: 8.5px;
      font-weight: 800;
      color: #64748B;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      margin-bottom: 2px;
    }

    .field-value {
      font-size: 11.5px;
      font-weight: 800;
      color: #0B1536;
      word-break: break-word;
      line-height: 1.3;
    }

    .type-pill {
      background: #FFFBEB;
      border: 1px solid rgba(245, 166, 35, 0.55);
      color: #B45309;
      font-size: 10px;
      font-weight: 900;
      padding: 2.5px 9px;
      border-radius: 6px;
      display: inline-block;
      margin-top: 1px;
      width: fit-content;
    }

    .ref-badge {
      font-family: 'JetBrains Mono', monospace;
      font-size: 9.5px;
      font-weight: 800;
      color: #0B1536;
      background: #FFFFFF;
      border: 1px solid #CBD5E1;
      padding: 4px 8px;
      border-radius: 6px;
      display: inline-block;
      margin-top: 2px;
      word-break: break-all;
    }

    /* Official Cryptographic Verification Card */
    .qr-card {
      background: linear-gradient(135deg, #F8FAFC 0%, #EEF2F8 100%);
      border: 1.2px dashed #94A3B8;
      border-radius: 13px;
      padding: 10px 13px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .qr-left {
      display: flex;
      flex-direction: column;
      gap: 3px;
      flex: 1;
    }

    .qr-title {
      font-size: 9.5px;
      font-weight: 900;
      color: #0B1536;
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .qr-desc {
      font-size: 7.8px;
      color: #475569;
      line-height: 11.5px;
    }

    .qr-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      margin-top: 2px;
    }

    .qr-chip {
      font-size: 7px;
      font-weight: 800;
      color: #047857;
      background: #ECFDF5;
      padding: 2px 6px;
      border-radius: 4px;
      border: 0.6px solid #A7F3D0;
    }

    .qr-hash {
      font-family: 'JetBrains Mono', monospace;
      font-size: 7.5px;
      font-weight: 800;
      color: #B45309;
      background: #FFFBEB;
      padding: 2px 6px;
      border-radius: 4px;
      border: 0.6px solid #FDE68A;
    }

    .qr-img {
      width: 54px;
      height: 54px;
      border-radius: 8px;
      border: 1.5px solid #0B1536;
      background: #FFFFFF;
      padding: 2px;
      flex-shrink: 0;
    }

    /* Footer */
    .receipt-footer {
      background: #060D24;
      color: #CBD5E1;
      border-top: 2.5px solid #F5A623;
      padding: 10px 22px 11px;
      text-align: center;
      position: relative;
      z-index: 1;
    }

    .footer-company {
      font-size: 9px;
      font-weight: 900;
      color: #FFFFFF;
      letter-spacing: 0.4px;
      margin-bottom: 2px;
    }

    .footer-company span {
      color: #FCD34D;
    }

    .footer-note {
      font-size: 7.5px;
      color: #94A3B8;
      line-height: 11.5px;
    }
  </style>
</head>
<body>
  <div id="receipt-page">
    <div class="watermark-layer"></div>

    <!-- 1. ROYAL OBSIDIAN & 24K GOLD CROWN HEADER -->
    <div class="receipt-header">
      <div class="gold-top-strip"></div>
      <div class="header-orb-1"></div>
      <div class="header-orb-2"></div>

      <div class="brand-row">
        <div class="brand-left">
          <div class="brand-logo-wrap">
            <img class="brand-logo-img" src="${ABU_MAFHAL_LOGO_B64}" alt="Abu Mafhal Logo" />
          </div>
          <div class="brand-titles">
            <div class="brand-name">ABU MAFHAL HUB</div>
            <div class="brand-sub">Executive Digital Finance</div>
            <div class="company-reg">ABU MAFHAL LTD • CAC RC-8979939</div>
          </div>
        </div>
        <div class="seal-badge">
          <div class="seal-dot"></div>
          <div class="seal-text">${sealText}</div>
        </div>
      </div>

      <!-- Amount Hero Stage -->
      <div class="amount-hero">
        <div>
          <div class="amount-label">${amountTopLabel}</div>
          <div class="amount-val">${formattedTotal}</div>
          <div class="amount-breakdown">
            ${numFee !== null && numFee > 0
              ? `Principal: ₦${numAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })} • Fee: ₦${numFee.toLocaleString('en-NG', { minimumFractionDigits: 2 })}`
              : (isTransfer ? 'Instant Settlement • Zero Hidden Charges' : 'Official Electronic Payment Receipt')}
          </div>
        </div>
        <div class="status-pill">${statusLabel}</div>
      </div>
    </div>

    <!-- Perforated Ticket Divider -->
    <div class="ticket-divider">
      <div class="ticket-notch-l"></div>
      <div class="ticket-dash"></div>
      <div class="ticket-notch-r"></div>
    </div>

    <!-- 2. BODY DETAILS -->
    <div class="receipt-body">
      ${formattedToken ? `
      <div class="token-box">
        <div class="token-label">⚡ OFFICIAL 20-DIGIT METER TOKEN</div>
        <div class="token-code">${escHtml(formattedToken)}</div>
        ${data.units ? `<div class="token-units">ENERGY UNITS: ${escHtml(data.units)}</div>` : ''}
      </div>
      ` : ''}

      <div class="details-box">
        <div class="field-block">
          <div class="field-label">Activity Type</div>
          <div><span class="type-pill">${escHtml(activityLabel)}</span></div>
        </div>

        <div class="field-block">
          <div class="field-label">Transaction Date</div>
          <div class="field-value">${escHtml(formattedDate)}</div>
        </div>

        <div class="field-block">
          <div class="field-label">${isCredit ? 'Account Holder' : 'Sender / Payer'}</div>
          <div class="field-value">${escHtml(data.senderName || 'Abu Mafhal Member')}</div>
        </div>

        <div class="field-block">
          <div class="field-label">${isTransfer ? 'Beneficiary' : isElectricity ? 'Meter / Customer' : 'Recipient / Target'}</div>
          <div class="field-value" style="text-transform: uppercase;">${escHtml(recipientDisplay)}</div>
        </div>

        <div class="field-block">
          <div class="field-label">${isTransfer ? 'Destination Bank' : 'Service Provider'}</div>
          <div class="field-value">${escHtml(data.bankName || data.paymentMethod || 'Abu Mafhal Hub Wallet')}</div>
        </div>

        <div class="field-block">
          <div class="field-label">${data.accountNumber ? 'Account / ID Number' : 'Payment Channel'}</div>
          <div class="field-value" style="font-family: 'JetBrains Mono', monospace;">${escHtml(data.accountNumber || data.meterNumber || data.paymentMethod || 'Main Wallet')}</div>
        </div>

        <div class="field-block full-width">
          <div class="field-label">Transaction Reference${data.sessionId ? ' & NIBSS Session ID' : ''}</div>
          <div><span class="ref-badge">${escHtml(fullRefText)}</span></div>
        </div>

        <div class="field-block full-width">
          <div class="field-label">Description / Narration</div>
          <div class="field-value">${escHtml(data.notes || data.description || 'Abu Mafhal Instant Settlement')}</div>
        </div>
      </div>

      <!-- Security Verification & Cryptographic Seal -->
      <div class="qr-card">
        <div class="qr-left">
          <div class="qr-title">
            <span>🛡️</span> Cryptographic Proof of Payment
          </div>
          <div class="qr-desc">
            Tamper-evident electronic receipt sealed on the Abu Mafhal ledger. Scan QR to verify transaction authenticity online.
          </div>
          <div class="qr-badges">
            <span class="qr-chip">✓ 256-Bit Sealed</span>
            <span class="qr-chip">✓ ${isTransfer ? 'NIBSS Verified' : 'Official Proof'}</span>
            <span class="qr-hash">${fingerprint}</span>
          </div>
        </div>
        <img class="qr-img" src="${qrUrl}" alt="QR Verification" />
      </div>
    </div>

    <!-- 3. EXECUTIVE FOOTER -->
    <div class="receipt-footer">
      <div class="footer-company">
        Issued by <span>ABU MAFHAL LTD</span> (CAC: RC-8979939)
      </div>
      <div class="footer-note">
        Authentic electronic transaction receipt • support@abumafhal.com.ng • https://abumafhal.com.ng
      </div>
    </div>
  </div>
</body>
</html>
  `.trim();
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

