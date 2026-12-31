import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
// @ts-ignore - qrcode is bundled with react-native-qrcode-svg
import QRCode from 'qrcode';
import { ABU_MAFHAL_LOGO_B64 } from '../assets/images/logoB64';
import { ABU_MAFHAL_WORDMARK_B64 } from '../assets/images/abumafhalWordmarkB64';
import { NETWORK_LOGOS_B64 } from '../assets/images/networkLogosB64';
import { BRAND_LOGOS_B64 } from '../assets/images/brandLogosB64';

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
  iccid?: string;
  country?: string;
  platform?: string;
  quantity?: string | number;
  cardType?: string;
  cardLast4?: string;
  serviceName?: string;
  businessType?: string;
}

// 100% offline, CORS-free, REAL scannable inline SVG QR Code (guaranteed to render in PDF & PNG!)
function generateInlineQrSvg(value: string, size = 68): string {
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
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#FFFFFF"/><path d="${paths}" fill="#071A52"/></svg>`;
  } catch {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24"><rect width="24" height="24" fill="#FFFFFF" stroke="#071A52" stroke-width="1.5"/><text x="12" y="14" font-size="6" text-anchor="middle" fill="#071A52" font-weight="bold">QR</text></svg>`;
  }
}

// Crisp inline SVG row icons matching the exact uploaded ABUMAFHAL SUB receipt style
function rowIconSvg(kind: string, color = '#071A52'): string {
  switch (kind) {
    case 'id':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="12" r="2"/><path d="M14 10h4M14 14h3"/></svg>`;
    case 'date':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`;
    case 'phone':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
    case 'bank':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3"/></svg>`;
    case 'user':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
    case 'card':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>`;
    case 'tv':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><polyline points="17 2 12 7 7 2"/></svg>`;
    case 'signal':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.2 19.1 19.1"/></svg>`;
    case 'sim':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><rect x="8" y="8" width="8" height="8" rx="1" fill="#FDE68A" stroke="${color}" stroke-width="1.5"/></svg>`;
    case 'meter':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>`;
    case 'plan':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`;
    case 'swap':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`;
    case 'shield':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>`;
    case 'amount':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.66 3.13 3 7 3s7-1.34 7-3V6"/><path d="M5 12v6c0 1.66 3.13 3 7 3s7-1.34 7-3v-6"/></svg>`;
    case 'fee':
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>`;
    default:
      return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`;
  }
}

// Large white SVG icon for the Navy Squircle inside the Gold-Bordered Service Banner
function serviceHeroIconSvg(cat: string): string {
  switch (cat) {
    case 'airtime':
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>`;
    case 'data':
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 12v7c0 1.66 3.58 3 8 3s8-1.34 8-3v-7"/></svg>`;
    case 'transfer':
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M3 10h18M5 6l7-3 7 3M5 10v11M19 10v11M9 14v3M15 14v3"/></svg>`;
    case 'electricity':
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FCD34D" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`;
    case 'tv':
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><polyline points="17 2 12 7 7 2"/><polygon points="10 11 15 14 10 17 10 11" fill="#FFFFFF"/></svg>`;
    case 'nin':
    case 'bvn':
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.01"/><path d="M21.8 16c.2-2 .131-5.354 0-6"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/></svg>`;
    case 'education':
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`;
    case 'card':
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>`;
    case 'social':
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>`;
    case 'recharge_pin':
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M7 12h.01M12 12h.01M17 12h.01"/></svg>`;
    case 'sim':
    case 'esim':
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/><rect x="8" y="11" width="8" height="7" rx="1"/></svg>`;
    case 'cac':
    case 'tin':
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M4 10h16M6 6l6-3 6 3M6 10v11M18 10v11M10 10v11M14 10v11"/></svg>`;
    case 'airtime_cash':
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`;
    default:
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16l3-2 3 2 3-2 3 2 3-2V8z"/><line x1="8" y1="10" x2="16" y2="10"/><line x1="8" y1="14" x2="14" y2="14"/></svg>`;
  }
}

// Real official Nigerian Bank logo URLs (same verified registry used in Transfer Hub)
const OFFICIAL_BANK_LOGO_MAP: Array<[string[], string]> = [
  [['opay', 'paycom'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/paycom.png'],
  [['palmpay'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/palmpay.png'],
  [['moniepoint'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/moniepoint-mfb-ng.png'],
  [['kuda'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/kuda-bank.png'],
  [['guaranty', 'gtbank', 'gtb'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/guaranty-trust-bank.png'],
  [['zenith'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/zenith-bank.png'],
  [['diamond'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/access-bank-diamond.png'],
  [['access'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/access-bank.png'],
  [['first bank', 'firstbank', 'fbn'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/first-bank-of-nigeria.png'],
  [['united bank', 'uba'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/united-bank-for-africa.png'],
  [['sterling'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/sterling-bank.png'],
  [['alat'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/alat-by-wema.png'],
  [['wema'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/wema-bank.png'],
  [['fidelity'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/fidelity-bank.png'],
  [['fcmb', 'first city'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/first-city-monument-bank.png'],
  [['union bank', 'union'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/union-bank-of-nigeria.png'],
  [['stanbic'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/stanbic-ibtc-bank.png'],
  [['polaris'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/polaris-bank.png'],
  [['taj'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/taj-bank.png'],
  [['ecobank'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/ecobank-nigeria.png'],
  [['keystone'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/keystone-bank.png'],
  [['lotus'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/lotus-bank.png'],
  [['jaiz'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/jaiz-bank.png'],
  [['globus'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/globus-bank.png'],
  [['paga'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/paga.png'],
  [['unity'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/unity-bank.png'],
  [['providus'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/providus-bank.png'],
  [['heritage'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/heritage-bank.png'],
  [['standard chartered'], 'https://raw.githubusercontent.com/ichtrojan/nigerian-banks/master/logos/standard-chartered-bank.png'],
];

/**
 * Detects the exact single Social Boost platform ordered (TikTok, Instagram, Facebook, YouTube, X, Telegram, WhatsApp, etc.)
 */
export function detectSocialPlatform(raw?: string): { id: string; label: string; color: string; bg: string } | null {
  const s = String(raw || '').toLowerCase();
  if (s.includes('tiktok') || s.includes('tik tok')) return { id: 'tiktok', label: 'TikTok', color: '#22D3EE', bg: '#0F172A' };
  if (s.includes('instagram') || /\big\b/.test(s)) return { id: 'instagram', label: 'Instagram', color: '#FFFFFF', bg: '#E1306C' };
  if (s.includes('facebook') || /\bfb\b/.test(s)) return { id: 'facebook', label: 'Facebook', color: '#FFFFFF', bg: '#1877F2' };
  if (s.includes('youtube') || /\byt\b/.test(s)) return { id: 'youtube', label: 'YouTube', color: '#FFFFFF', bg: '#FF0000' };
  if (s.includes('twitter') || /\bx\b/.test(s) || s.includes('x.com')) return { id: 'x', label: 'X (Twitter)', color: '#FFFFFF', bg: '#0F172A' };
  if (s.includes('telegram') || s.includes('t.me')) return { id: 'telegram', label: 'Telegram', color: '#FFFFFF', bg: '#229ED9' };
  if (s.includes('whatsapp')) return { id: 'whatsapp', label: 'WhatsApp', color: '#FFFFFF', bg: '#25D366' };
  if (s.includes('snapchat')) return { id: 'snapchat', label: 'Snapchat', color: '#0F172A', bg: '#FFFC00' };
  if (s.includes('spotify')) return { id: 'spotify', label: 'Spotify', color: '#FFFFFF', bg: '#1DB954' };
  if (s.includes('linkedin')) return { id: 'linkedin', label: 'LinkedIn', color: '#FFFFFF', bg: '#0A66C2' };
  if (s.includes('threads')) return { id: 'threads', label: 'Threads', color: '#FFFFFF', bg: '#0F172A' };
  return null;
}

/**
 * Extracts & formats Social Boost order quantity (from quantity field or description fallback)
 */
export function extractSocialQuantity(data?: Partial<ReceiptData> | null): string | null {
  if (!data) return null;
  if (data.quantity !== undefined && data.quantity !== null && String(data.quantity).trim() !== '') {
    const raw = String(data.quantity).trim();
    const num = Number(raw.replace(/[^0-9]/g, ''));
    return !isNaN(num) && num > 0 && /^\d[\d,]*$/.test(raw) ? num.toLocaleString() : raw;
  }
  const text = `${data.description || ''} ${data.serviceName || ''} ${data.packageName || ''}`;
  const qtyLabelMatch = text.match(/(?:qty|quantity|count)[:\s=]+([\d,]+)/i);
  if (qtyLabelMatch?.[1]) {
    const n = Number(qtyLabelMatch[1].replace(/,/g, ''));
    return !isNaN(n) && n > 0 ? n.toLocaleString() : qtyLabelMatch[1];
  }
  const unitMatch = text.match(/\b([\d,]+)\s*(followers?|likes?|views?|comments?|subscribers?|members?|shares?|retweets?|plays?|streams?)\b/i);
  if (unitMatch?.[1] && unitMatch?.[2]) {
    const n = Number(unitMatch[1].replace(/,/g, ''));
    const unit = unitMatch[2].charAt(0).toUpperCase() + unitMatch[2].slice(1).toLowerCase();
    return `${!isNaN(n) && n > 0 ? n.toLocaleString() : unitMatch[1]} ${unit}`;
  }
  const multMatch = text.match(/[×x]\s*([\d,]+)/i);
  if (multMatch?.[1]) {
    const n = Number(multMatch[1].replace(/,/g, ''));
    return !isNaN(n) && n > 0 ? n.toLocaleString() : multMatch[1];
  }
  return null;
}

/**
 * Reliably extracts Meter / Account / SmartCard number from ReceiptData
 * (checks meterNumber, accountNumber, and falls back to regex inside description)
 */
export function extractMeterOrAccountFromReceipt(data?: Partial<ReceiptData> | null): string | null {
  if (!data) return null;
  const direct = String(data.meterNumber || data.accountNumber || '').trim();
  if (direct) return direct;
  if (data.description) {
    const m = String(data.description).match(/(?:Meter|Account|IUC|SmartCard|Meter No\.?)[:\s#]+([0-9A-Za-z/-]{6,22})/i);
    if (m?.[1]) return m[1].trim();
  }
  return null;
}

/**
 * Reliably extracts & formats recipient phone number from ReceiptData
 * (checks customerPhone, beneficiary, accountNumber, and falls back to regex inside description/notes)
 */
export function extractPhoneFromReceipt(data?: Partial<ReceiptData> | null): string | null {
  if (!data) return null;
  const phoneRegex = /(?:\+?234|0)[789][01]\d{8}/;
  const direct = String(data.customerPhone || '').trim();
  if (direct) {
    const dig = direct.replace(/\D/g, '');
    return dig.length === 11 ? `${dig.slice(0, 4)} ${dig.slice(4, 7)} ${dig.slice(7)}` : direct;
  }
  const candidates = [data.beneficiary, data.accountNumber, data.description, data.notes];
  for (const c of candidates) {
    if (!c) continue;
    const match = String(c).replace(/[\s-]/g, '').match(phoneRegex);
    if (match?.[0]) {
      const dig = match[0].replace(/\D/g, '');
      const local11 = dig.startsWith('234') && dig.length === 13 ? `0${dig.slice(3)}` : dig;
      return local11.length === 11 ? `${local11.slice(0, 4)} ${local11.slice(4, 7)} ${local11.slice(7)}` : match[0];
    }
  }
  return null;
}

/**
 * Resolves the REAL official image logo (offline base64 PNG or verified CDN PNG)
 * for Telecoms (MTN, Airtel, Glo, 9mobile), all 10 Electricity DISCOs, Cable TV, Exams, and Nigerian Banks.
 */
export function resolveOfficialBrandLogoUri(name?: string, cat?: string, explicitLogo?: string): string | null {
  if (explicitLogo && (explicitLogo.startsWith('http') || explicitLogo.startsWith('data:image'))) {
    return explicitLogo;
  }
  const n = String(name || '').toLowerCase();
  const c = String(cat || '').toLowerCase();

  // For Bank Transfers / Banks: ONLY match Nigerian Banks (NEVER fall into Electricity DISCOs/PHEDC!)
  if (c === 'transfer' || c === 'bank' || c === 'withdrawal') {
    for (const [keywords, url] of OFFICIAL_BANK_LOGO_MAP) {
      if (keywords.some((kw) => n.includes(kw))) return url;
    }
    return null;
  }

  // 1. Telecom Networks (Airtime, Data, Recharge PIN, Airtime to Cash, Buy SIM)
  if (n.includes('mtn')) return NETWORK_LOGOS_B64.mtn || null;
  if (n.includes('airtel')) return NETWORK_LOGOS_B64.airtel || null;
  if (n.includes('glo')) return NETWORK_LOGOS_B64.glo || null;
  if (n.includes('9mobile') || n.includes('etisalat') || /\bt2\b/.test(n)) return NETWORK_LOGOS_B64['9mobile'] || null;
  if (n.includes('smile')) return BRAND_LOGOS_B64.smile || null;

  // 2. All 10 Nigerian Electricity DISCOs (strict keywords so unrelated words never match PHEDC/JED/EKO!)
  if (n.includes('ikeja') || n.includes('ikedc')) return BRAND_LOGOS_B64.ikeja || null;
  if (/\beko\b/.test(n) || n.includes('ekedc')) return BRAND_LOGOS_B64.eko || null;
  if (n.includes('abuja') || n.includes('aedc')) return BRAND_LOGOS_B64.abuja || null;
  if (n.includes('kano') || n.includes('kedco')) return BRAND_LOGOS_B64.kano || null;
  if (n.includes('kaduna') || n.includes('kaedco')) return BRAND_LOGOS_B64.kaduna || null;
  if (n.includes('ibadan') || n.includes('ibedc')) return BRAND_LOGOS_B64.ibadan || null;
  if (/\bjos\b/.test(n) || n.includes('joss') || n.includes('jedc') || /\bjed\b/.test(n)) return BRAND_LOGOS_B64.jos || null;
  if (n.includes('port harcourt') || n.includes('phed')) return BRAND_LOGOS_B64.phed || null;
  if (n.includes('benin') || n.includes('bedc')) return BRAND_LOGOS_B64.benin || null;
  if (n.includes('yola') || n.includes('yedc')) return BRAND_LOGOS_B64.yola || null;

  // 3. Cable TV
  if (n.includes('dstv')) return BRAND_LOGOS_B64.dstv || null;
  if (n.includes('gotv')) return BRAND_LOGOS_B64.gotv || null;
  if (n.includes('startimes')) return BRAND_LOGOS_B64.startimes || null;
  if (n.includes('showmax')) return BRAND_LOGOS_B64.showmax || null;

  // 4. Examination Bodies
  if (n.includes('jamb')) return BRAND_LOGOS_B64.jamb || null;
  if (n.includes('waec')) return BRAND_LOGOS_B64.waec || null;
  if (n.includes('neco')) return BRAND_LOGOS_B64.neco || null;
  if (n.includes('nabteb')) return BRAND_LOGOS_B64.nabteb || null;

  // 5. Nigerian Banks (fallback)
  for (const [keywords, url] of OFFICIAL_BANK_LOGO_MAP) {
    if (keywords.some((kw) => n.includes(kw))) return url;
  }

  return null;
}

// Authentic official image logos (with crisp SVG agency/fallback emblems) for ABUMAFHAL SUB receipts
function renderBrandLogoHtml(name: string, cat: string, providerLogo?: string): string {
  const realLogoUri = resolveOfficialBrandLogoUri(name, cat, providerLogo);
  if (realLogoUri) {
    return `<div class="svc-brand-img-wrap"><img src="${escHtml(realLogoUri)}" alt="${escHtml(name)}" /></div>`;
  }
  const n = String(name || '').toLowerCase();
  if (n.includes('mtn')) {
    return `<svg width="68" height="34" viewBox="0 0 68 34" xmlns="http://www.w3.org/2000/svg"><rect width="68" height="34" rx="7" fill="#FFCC00"/><ellipse cx="34" cy="17" rx="26" ry="11" fill="none" stroke="#071A52" stroke-width="2"/><text x="34" y="21.5" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="12.5" fill="#071A52">MTN</text></svg>`;
  }
  if (n.includes('airtel')) {
    return `<svg width="68" height="34" viewBox="0 0 68 34" xmlns="http://www.w3.org/2000/svg"><rect width="68" height="34" rx="7" fill="#FEF2F2" stroke="#FECACA" stroke-width="1"/><text x="34" y="22" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="13.5" fill="#E11D48">airtel</text></svg>`;
  }
  if (n.includes('glo')) {
    return `<svg width="36" height="36" viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg"><circle cx="18" cy="18" r="17" fill="#16A34A"/><text x="18" y="22.5" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="13" fill="#FFFFFF">glo</text></svg>`;
  }
  if (n.includes('9mobile') || n.includes('t2')) {
    return `<svg width="68" height="34" viewBox="0 0 68 34" xmlns="http://www.w3.org/2000/svg"><rect width="68" height="34" rx="7" fill="#065F46"/><text x="34" y="21.5" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="11" fill="#A7F3D0">9mobile</text></svg>`;
  }
  if (n.includes('dstv')) {
    return `<svg width="92" height="36" viewBox="0 0 92 36" xmlns="http://www.w3.org/2000/svg"><path d="M26 32C11 29 4 21 7 13C10 6 24 2 45 3C60 4 72 7 78 10C65 7 49 6 34 7C19 9 13 14 14 20C15 26 20 29 26 32Z" fill="#0082CA"/><text x="53" y="24" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="16" letter-spacing="-0.5" fill="#0082CA">DStv</text><text x="80" y="15" font-family="Poppins,sans-serif" font-weight="700" font-size="6.5" fill="#0082CA">®</text></svg>`;
  }
  if (n.includes('gotv')) {
    return `<svg width="68" height="34" viewBox="0 0 68 34" xmlns="http://www.w3.org/2000/svg"><rect width="68" height="34" rx="7" fill="#16A34A"/><text x="34" y="22" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="13.5" fill="#FFFFFF">GOtv</text></svg>`;
  }
  if (n.includes('startimes')) {
    return `<svg width="72" height="34" viewBox="0 0 72 34" xmlns="http://www.w3.org/2000/svg"><rect width="72" height="34" rx="7" fill="#EA580C"/><text x="36" y="21.5" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="11" fill="#FFFFFF">StarTimes</text></svg>`;
  }
  if (cat === 'nin' || n.includes('nimc')) {
    return `<svg width="96" height="36" viewBox="0 0 96 36" xmlns="http://www.w3.org/2000/svg"><circle cx="48" cy="6.5" r="4.5" fill="#ECFDF5" stroke="#15803D" stroke-width="1"/><path d="M45.5 7L48 4.5L50.5 7" fill="none" stroke="#B91C1C" stroke-width="1.2" stroke-linecap="round"/><text x="48" y="21.5" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-weight="900" font-size="16" fill="#15803D">Nimc</text><text x="48" y="28.5" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="700" font-size="5.5" fill="#065F46">National Identity</text><text x="48" y="34" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="700" font-size="5.2" fill="#065F46">Management Commission</text></svg>`;
  }
  if (cat === 'bvn' || n.includes('nibss')) {
    return `<svg width="96" height="36" viewBox="0 0 96 36" xmlns="http://www.w3.org/2000/svg"><path d="M10 21L18 4H66" fill="none" stroke="#B4831D" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><line x1="10" y1="21" x2="62" y2="21" stroke="#B4831D" stroke-width="2.2" stroke-linecap="round"/><text x="44" y="17.5" text-anchor="middle" font-family="Poppins,sans-serif" font-style="italic" font-weight="900" font-size="14" fill="#166534">NIBSS</text><text x="72" y="10" font-family="Poppins,sans-serif" font-weight="700" font-size="6" fill="#0F172A">®</text><text x="48" y="28.5" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="700" font-size="5.6" fill="#0F172A">Nigeria Inter-Bank</text><text x="48" y="34.2" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="700" font-size="5.4" fill="#0F172A">Settlement System</text></svg>`;
  }
  if (cat === 'cac' || n.includes('cac')) {
    return `<svg width="112" height="36" viewBox="0 0 112 36" xmlns="http://www.w3.org/2000/svg"><circle cx="18" cy="18" r="15.5" fill="#FFFFFF" stroke="#15803D" stroke-width="1.8"/><path d="M9 21.5h18c-1.8 4.2-5 6.8-9 6.8s-7.2-2.6-9-6.8z" fill="#15803D"/><circle cx="18" cy="13.5" r="4.5" fill="#FDE68A" stroke="#15803D" stroke-width="1"/><text x="18" y="25.8" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="6.5" fill="#FFFFFF">CAC</text><text x="38" y="13" font-family="Poppins,sans-serif" font-weight="800" font-size="6.5" fill="#065F46">CORPORATE</text><text x="38" y="20.5" font-family="Poppins,sans-serif" font-weight="800" font-size="6.5" fill="#065F46">AFFAIRS</text><text x="38" y="28" font-family="Poppins,sans-serif" font-weight="800" font-size="6.2" fill="#15803D">COMMISSION</text></svg>`;
  }
  if (cat === 'tin' || n.includes('firs')) {
    return `<svg width="96" height="36" viewBox="0 0 96 36" xmlns="http://www.w3.org/2000/svg"><circle cx="48" cy="7" r="4.5" fill="#FEF2F2" stroke="#15803D" stroke-width="1"/><path d="M45.5 7.5L48 5L50.5 7.5" fill="none" stroke="#B91C1C" stroke-width="1.2" stroke-linecap="round"/><text x="45" y="23.5" text-anchor="middle" font-family="Poppins,sans-serif" font-style="italic" font-weight="900" font-size="16" letter-spacing="0.5" fill="#1E293B">FIRS</text><path d="M74 6A13 13 0 0 1 74 30" fill="none" stroke="#DC2626" stroke-width="2" stroke-linecap="round"/><text x="48" y="33" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="700" font-size="5.2" fill="#B91C1C">FEDERAL INLAND REVENUE</text></svg>`;
  }
  if (cat === 'esim') {
    return `<svg width="96" height="34" viewBox="0 0 96 34" xmlns="http://www.w3.org/2000/svg"><circle cx="18" cy="17" r="12.5" fill="none" stroke="#071A52" stroke-width="1.8"/><ellipse cx="18" cy="17" rx="6" ry="12.5" fill="none" stroke="#071A52" stroke-width="1.4"/><line x1="6" y1="13" x2="30" y2="13" stroke="#071A52" stroke-width="1.3"/><line x1="6" y1="21" x2="30" y2="21" stroke="#071A52" stroke-width="1.3"/><path d="M5 24C14 27 25 22 33 11" fill="none" stroke="#F59E0B" stroke-width="2" stroke-linecap="round"/><text x="64" y="21" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="14" fill="#071A52">eSIM</text><path d="M44 26Q64 29 84 25" fill="none" stroke="#F59E0B" stroke-width="2" stroke-linecap="round"/></svg>`;
  }
  if (cat === 'social') {
    const sp = detectSocialPlatform(name);
    if (sp?.id === 'tiktok') {
      return `<svg width="88" height="34" viewBox="0 0 88 34" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="4" width="26" height="26" rx="7" fill="#0F172A"/><text x="15" y="22.5" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="15" fill="#22D3EE">♪</text><text x="34" y="21.5" font-family="Poppins,sans-serif" font-weight="900" font-size="12.5" fill="#0F172A">TikTok</text></svg>`;
    }
    if (sp?.id === 'instagram') {
      return `<svg width="102" height="34" viewBox="0 0 102 34" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="4" width="26" height="26" rx="7" fill="#E1306C"/><circle cx="15" cy="17" r="5.5" fill="none" stroke="#FFFFFF" stroke-width="2"/><circle cx="21" cy="11" r="1.4" fill="#FFFFFF"/><text x="33" y="21.5" font-family="Poppins,sans-serif" font-weight="900" font-size="11.5" fill="#BE185D">Instagram</text></svg>`;
    }
    if (sp?.id === 'facebook') {
      return `<svg width="100" height="34" viewBox="0 0 100 34" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="4" width="26" height="26" rx="7" fill="#1877F2"/><text x="15" y="23.5" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="17" fill="#FFFFFF">f</text><text x="33" y="21.5" font-family="Poppins,sans-serif" font-weight="900" font-size="11.5" fill="#1D4ED8">Facebook</text></svg>`;
    }
    if (sp?.id === 'youtube') {
      return `<svg width="96" height="34" viewBox="0 0 96 34" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="6" width="28" height="22" rx="6" fill="#FF0000"/><polygon points="13,12 13,22 21,17" fill="#FFFFFF"/><text x="35" y="21.5" font-family="Poppins,sans-serif" font-weight="900" font-size="11.5" fill="#DC2626">YouTube</text></svg>`;
    }
    if (sp?.id === 'x') {
      return `<svg width="78" height="34" viewBox="0 0 78 34" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="4" width="26" height="26" rx="7" fill="#0F172A"/><text x="15" y="22.5" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="14" fill="#FFFFFF">𝕏</text><text x="34" y="21.5" font-family="Poppins,sans-serif" font-weight="900" font-size="11" fill="#0F172A">Twitter</text></svg>`;
    }
    if (sp?.id === 'telegram') {
      return `<svg width="98" height="34" viewBox="0 0 98 34" xmlns="http://www.w3.org/2000/svg"><circle cx="15" cy="17" r="13" fill="#229ED9"/><polygon points="9,17 21,11 18,23 14,19" fill="#FFFFFF"/><text x="33" y="21.5" font-family="Poppins,sans-serif" font-weight="900" font-size="11.5" fill="#0284C7">Telegram</text></svg>`;
    }
    if (sp?.id === 'whatsapp') {
      return `<svg width="102" height="34" viewBox="0 0 102 34" xmlns="http://www.w3.org/2000/svg"><circle cx="15" cy="17" r="13" fill="#25D366"/><text x="15" y="21.5" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="12" fill="#FFFFFF">WA</text><text x="33" y="21.5" font-family="Poppins,sans-serif" font-weight="900" font-size="11.5" fill="#15803D">WhatsApp</text></svg>`;
    }
    if (sp) {
      return `<div class="svc-brand-badge" style="background:${sp.bg};color:${sp.color};border-radius:8px;">${escHtml(sp.label)}</div>`;
    }
    return `<div class="svc-brand-badge" style="background:#DB2777;color:#FFFFFF;border-radius:8px;">BOOST</div>`;
  }
  if (cat === 'education') {
    return `<svg width="98" height="36" viewBox="0 0 98 36" xmlns="http://www.w3.org/2000/svg"><circle cx="17" cy="18" r="14" fill="#166534" stroke="#BBF7D0" stroke-width="1.5"/><text x="17" y="21" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="6.8" fill="#FFFFFF">JAMB</text><circle cx="49" cy="18" r="14" fill="#1E3A8A" stroke="#FACC15" stroke-width="2"/><text x="49" y="21" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="6.8" fill="#FDE047">WAEC</text><circle cx="81" cy="18" r="14" fill="#15803D" stroke="#FFFFFF" stroke-width="1.5"/><text x="81" y="21" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="900" font-size="6.8" fill="#FFFFFF">NECO</text></svg>`;
  }
  if (cat === 'card') {
    return `<svg width="102" height="34" viewBox="0 0 102 34" xmlns="http://www.w3.org/2000/svg"><text x="18" y="22" text-anchor="middle" font-family="Poppins,sans-serif" font-style="italic" font-weight="900" font-size="12" fill="#1D4ED8">VISA</text><circle cx="48" cy="17" r="8" fill="#EB001B" opacity="0.92"/><circle cx="57" cy="17" r="8" fill="#F79E1B" opacity="0.9"/><rect x="70" y="9" width="30" height="16" rx="4" fill="#DC2626"/><text x="85" y="20" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="800" font-size="7.5" fill="#FFFFFF">Verve</text></svg>`;
  }
  if (cat === 'transfer') {
    return `<svg width="64" height="36" viewBox="0 0 64 36" xmlns="http://www.w3.org/2000/svg"><path d="M18 14H6M6 14L10 10M6 14L10 18" fill="none" stroke="#EAB308" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 24H18M18 24L14 20M18 24L14 28" fill="none" stroke="#071A52" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 14L42 5L60 14H24Z" fill="#071A52"/><circle cx="42" cy="10.5" r="2" fill="#FFFFFF"/><rect x="29" y="16" width="4" height="11" rx="1" fill="#071A52"/><rect x="40" y="16" width="4" height="11" rx="1" fill="#071A52"/><rect x="51" y="16" width="4" height="11" rx="1" fill="#071A52"/><rect x="25" y="28" width="34" height="3.5" rx="1.5" fill="#071A52"/></svg>`;
  }
  if (cat === 'bill') {
    return `<svg width="46" height="38" viewBox="0 0 46 38" xmlns="http://www.w3.org/2000/svg"><rect x="3" y="7" width="22" height="25" rx="3.5" fill="#F1F5F9" stroke="#071A52" stroke-width="1.8" transform="rotate(-7 14 19)"/><rect x="9" y="4" width="23" height="26" rx="3.5" fill="#FFFFFF" stroke="#071A52" stroke-width="1.8" transform="rotate(-3 20 17)"/><line x1="14" y1="12" x2="26" y2="11.5" stroke="#071A52" stroke-width="1.8" stroke-linecap="round"/><line x1="14.5" y1="17" x2="25" y2="16.5" stroke="#071A52" stroke-width="1.6" stroke-linecap="round"/><line x1="15" y1="22" x2="21" y2="21.7" stroke="#071A52" stroke-width="1.6" stroke-linecap="round"/><circle cx="34" cy="25" r="9" fill="#16A34A" stroke="#FFFFFF" stroke-width="2"/><path d="M30.2 25.2L32.8 27.8L38 22.4" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  const badge = resolveEntityBadge(name, cat);
  return `<div class="svc-brand-badge" style="background:${badge.bg};color:${badge.fg};${badge.pill ? 'border-radius:999px;' : ''}">${escHtml(badge.code)}</div>`;
}

// Branded Right-Side Emblem for DISCOs, Banks, Telecoms, Agencies & Cable TV
function resolveEntityBadge(name: string, fallbackType: string): { code: string; bg: string; fg: string; pill?: boolean } {
  const n = String(name || '').toLowerCase();
  if (n.includes('mtn')) return { code: 'MTN', bg: '#FFCC00', fg: '#071A52', pill: true };
  if (n.includes('airtel')) return { code: 'airtel', bg: '#E11D48', fg: '#FFFFFF', pill: true };
  if (n.includes('glo')) return { code: 'glo', bg: '#16A34A', fg: '#FFFFFF', pill: true };
  if (n.includes('9mobile') || n.includes('t2')) return { code: '9mobile', bg: '#065F46', fg: '#FFFFFF', pill: true };
  if (n.includes('dstv')) return { code: 'DStv', bg: '#0284C7', fg: '#FFFFFF', pill: true };
  if (n.includes('gotv')) return { code: 'GOtv', bg: '#16A34A', fg: '#FFFFFF', pill: true };
  if (n.includes('startimes')) return { code: 'StarTimes', bg: '#EA580C', fg: '#FFFFFF', pill: true };
  if (n.includes('showmax')) return { code: 'Showmax', bg: '#0F172A', fg: '#EC4899', pill: true };
  // Electricity DISCOs
  if (n.includes('ikeja') || n.includes('ikedc')) return { code: 'IKEDC', bg: '#EA580C', fg: '#FFFFFF' };
  if (n.includes('eko') || n.includes('ekedc')) return { code: 'EKEDC', bg: '#1D4ED8', fg: '#FFFFFF' };
  if (n.includes('abuja') || n.includes('aedc')) return { code: 'AEDC', bg: '#047857', fg: '#FFFFFF' };
  if (n.includes('kano') || n.includes('kedco')) return { code: 'KEDCO', bg: '#B45309', fg: '#FFFFFF' };
  if (n.includes('kaduna') || n.includes('kaedco')) return { code: 'KAEDCO', bg: '#15803D', fg: '#FFFFFF' };
  if (n.includes('ibadan') || n.includes('ibedc')) return { code: 'IBEDC', bg: '#0369A1', fg: '#FFFFFF' };
  if (n.includes('port') || n.includes('phed')) return { code: 'PHED', bg: '#7C3AED', fg: '#FFFFFF' };
  if (n.includes('jos') || n.includes('jed')) return { code: 'JED', bg: '#0F766E', fg: '#FFFFFF' };
  if (n.includes('benin') || n.includes('bedc')) return { code: 'BEDC', bg: '#DC2626', fg: '#FFFFFF' };
  if (n.includes('yola') || n.includes('yedc')) return { code: 'YEDC', bg: '#0D9488', fg: '#FFFFFF' };
  // Agencies
  if (n.includes('cac') || fallbackType === 'cac') return { code: 'CAC', bg: '#15803D', fg: '#FFFFFF' };
  if (n.includes('nimc') || fallbackType === 'nin') return { code: 'NIMC', bg: '#15803D', fg: '#FFFFFF' };
  if (n.includes('nibss') || fallbackType === 'bvn') return { code: 'NIBSS', bg: '#166534', fg: '#FCD34D' };
  if (n.includes('firs') || fallbackType === 'tin') return { code: 'FIRS', bg: '#B91C1C', fg: '#FFFFFF' };
  // Banks
  if (n.includes('opay')) return { code: 'OPay', bg: '#00B875', fg: '#FFFFFF' };
  if (n.includes('palmpay')) return { code: 'PalmPay', bg: '#6C3CE9', fg: '#FFFFFF' };
  if (n.includes('moniepoint')) return { code: 'Monie', bg: '#1D4ED8', fg: '#FFFFFF' };
  if (n.includes('kuda')) return { code: 'KUDA', bg: '#40196D', fg: '#FFFFFF' };
  if (n.includes('gtb') || n.includes('guaranty')) return { code: 'GTB', bg: '#DD4F05', fg: '#FFFFFF' };
  if (n.includes('zenith')) return { code: 'ZENITH', bg: '#E11D48', fg: '#FFFFFF' };
  if (n.includes('access')) return { code: 'ACCESS', bg: '#F97316', fg: '#FFFFFF' };
  if (n.includes('uba') || n.includes('united bank')) return { code: 'UBA', bg: '#DC2626', fg: '#FFFFFF' };
  if (n.includes('first bank') || n.includes('firstbank')) return { code: 'FBN', bg: '#0B1F5B', fg: '#FCD34D' };
  if (n.includes('fcmb')) return { code: 'FCMB', bg: '#5B21B6', fg: '#FCD34D' };
  if (n.includes('fidelity')) return { code: 'FID', bg: '#15803D', fg: '#FFFFFF' };
  if (n.includes('wema') || n.includes('alat')) return { code: 'WEMA', bg: '#7E22CE', fg: '#FFFFFF' };
  if (n.includes('stanbic')) return { code: 'STANBIC', bg: '#1D4ED8', fg: '#FFFFFF' };
  if (n.includes('sterling')) return { code: 'STERL', bg: '#B91C1C', fg: '#FFFFFF' };
  if (n.includes('jaiz')) return { code: 'JAIZ', bg: '#047857', fg: '#FCD34D' };
  if (n.includes('taj')) return { code: 'TAJ', bg: '#B91C1C', fg: '#FFFFFF' };

  const clean = name.replace(/[^A-Za-z0-9 ]/g, '').trim();
  const initials = clean
    ? clean.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
    : (fallbackType || 'AM').slice(0, 3).toUpperCase();
  return { code: initials || 'AMH', bg: '#071A52', fg: '#FCD34D' };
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
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = d.getDate() < 10 ? `0${d.getDate()}` : `${d.getDate()}`;
  const month = months[d.getMonth()];
  const year = d.getFullYear();
  let hours = d.getHours();
  const mins = d.getMinutes() < 10 ? `0${d.getMinutes()}` : `${d.getMinutes()}`;
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  const hStr = hours < 10 ? `0${hours}` : `${hours}`;
  return `${day} ${month} ${year}, ${hStr}:${mins} ${ampm}`;
}

/**
 * Generates the signature ABUMAFHAL SUB • DIGITAL SERVICES Luxury Scalloped Receipt
 * Matching the exact Royal Navy + 24K Gold Ribbon + Floating Scalloped Paper Card + Gold Service Banner + Navy Total Pill layout.
 */
export function generateModernReceiptHTML(data: ReceiptData): string {
  const ref = String(data.reference || `AMSUB-${Date.now().toString().slice(-10)}`);
  const formattedDate = formatMoniepointDate(data.date);

  const numTotalDebit = typeof data.totalDebit === 'number'
    ? data.totalDebit
    : (data.totalDebit ? parseFloat(String(data.totalDebit).replace(/[^0-9.]/g, '')) : null);
  const numTransferAmt = typeof data.transferAmount === 'number'
    ? data.transferAmount
    : (data.transferAmount ? parseFloat(String(data.transferAmount).replace(/[^0-9.]/g, '')) : null);
  const numAmount = numTransferAmt ?? (typeof data.amount === 'number'
    ? data.amount
    : parseFloat(String(data.amount).replace(/[^0-9.]/g, '')) || 0);
  const numFee = typeof data.fee === 'number'
    ? data.fee
    : (data.fee !== undefined && data.fee !== null ? parseFloat(String(data.fee).replace(/[^0-9.]/g, '')) : 0);

  const fmtNaira = (n: number) => `₦${n.toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const typeLower = String(data.type || '').toLowerCase();
  const descLower = String(data.description || '').toLowerCase();
  const statusLower = String(data.status || 'success').toLowerCase();

  const isSuccess = statusLower.includes('succ') || statusLower.includes('comp') || statusLower === '00' || statusLower === '200';
  const isPending = !isSuccess && (statusLower.includes('pend') || statusLower.includes('proc'));

  // Detect exact service category
  let cat: string = 'bill';
  if (typeLower.includes('airtime_cash') || descLower.includes('airtime to cash')) cat = 'airtime_cash';
  else if (typeLower.includes('recharge') || descLower.includes('recharge pin')) cat = 'recharge_pin';
  else if (typeLower === 'esim' || descLower.includes('esim')) cat = 'esim';
  else if (typeLower === 'sim' || descLower.includes('buy sim') || descLower.includes('sim card')) cat = 'sim';
  else if (typeLower.includes('nin') || descLower.includes('nin ')) cat = 'nin';
  else if (typeLower.includes('bvn') || descLower.includes('bvn ')) cat = 'bvn';
  else if (typeLower.includes('cac') || descLower.includes('cac ')) cat = 'cac';
  else if (typeLower.includes('tin') || descLower.includes('tax id') || descLower.includes('firs')) cat = 'tin';
  else if (typeLower.includes('edu') || descLower.includes('jamb') || descLower.includes('waec') || descLower.includes('neco') || descLower.includes('school')) cat = 'education';
  else if (typeLower.includes('social') || typeLower.includes('boost') || typeLower.includes('smm') || descLower.includes('followers')) cat = 'social';
  else if (typeLower.includes('card') || descLower.includes('virtual card') || Boolean(data.cardLast4)) cat = 'card';
  else if (typeLower === 'electricity' || descLower.includes('electricity') || descLower.includes('meter:') || Boolean(data.token || data.meterNumber)) cat = 'electricity';
  else if (typeLower === 'tv' || typeLower === 'cable' || descLower.includes('dstv') || descLower.includes('gotv') || descLower.includes('startimes')) cat = 'tv';
  else if (typeLower === 'transfer' || typeLower === 'p2p' || typeLower === 'withdrawal' || typeLower.includes('bank') || Boolean(data.bankName && data.accountNumber)) cat = 'transfer';
  else if (typeLower === 'data' || descLower.includes('data')) cat = 'data';
  else if (typeLower === 'airtime' || descLower.includes('airtime')) cat = 'airtime';
  else if (typeLower === 'deposit' || typeLower === 'credit' || typeLower === 'refund') cat = 'deposit';

  const displayTotalAmount = cat === 'airtime_cash'
    ? (numTotalDebit ?? Math.max(0, numAmount - (numFee > 0 ? numFee : 0)))
    : (numTotalDebit ?? (numAmount + (numFee > 0 ? numFee : 0)));

  // Extract token & units if embedded in description
  let extractedToken = String(data.token || '').trim();
  if (!extractedToken && data.description) {
    const m = String(data.description).match(/(?:Token|PIN):\s*([0-9A-Za-z-]{8,30})/i);
    if (m?.[1]) extractedToken = m[1].trim();
  }
  const cleanDigitsToken = extractedToken.replace(/[^0-9]/g, '');
  const formattedToken = cleanDigitsToken.length === 20 || cleanDigitsToken.length === 16
    ? cleanDigitsToken.replace(/(.{4})/g, '$1 ').trim()
    : extractedToken;

  let extractedUnits = String(data.units || '').trim();
  if (!extractedUnits && data.description) {
    const u = String(data.description).match(/\(([0-9.]+\s*KWH)\)/i);
    if (u?.[1]) extractedUnits = u[1].trim();
  }

  // Helper: returns ONLY clean public telecom network name (never leaks internal VTU provider names on Data/Airtime receipts)
  const cleanTelcoNetworkLabel = (raw?: string, fallback = 'Mobile Data Bundle'): string => {
    const s = String(raw || '').toLowerCase();
    if (s.includes('mtn')) return 'MTN Nigeria';
    if (s.includes('airtel')) return 'Airtel Nigeria';
    if (s.includes('glo')) return 'Glo Nigeria';
    if (s.includes('9mobile') || s.includes('etisalat') || /\bt2\b/.test(s)) return '9mobile Nigeria';
    if (s.includes('smile')) return 'Smile Nigeria';
    return fallback;
  };

  // Service metadata matching the exact 17 reference templates
  const serviceMeta: Record<string, { title: string; sub: string; doneMsg: string; totalLabel: string }> = {
    airtime: { title: 'Airtime Purchase', sub: cleanTelcoNetworkLabel(`${data.providerName || ''} ${data.description || ''}`, 'Mobile Airtime Top-Up'), doneMsg: 'Your airtime purchase has been completed successfully.', totalLabel: 'Total Paid' },
    data: { title: 'Data Purchase', sub: cleanTelcoNetworkLabel(`${data.providerName || ''} ${data.description || ''}`, 'Mobile Data Bundle'), doneMsg: 'Your data purchase has been completed successfully.', totalLabel: 'Total Paid' },
    transfer: { title: typeLower === 'p2p' ? 'Wallet Transfer' : 'Bank Transfer', sub: typeLower === 'p2p' ? 'Instant Member Transfer' : 'Transfer Money to Bank', doneMsg: 'Your money transfer to bank has been completed successfully.', totalLabel: 'Total Sent' },
    electricity: { title: 'Electricity Bill', sub: data.providerName || 'Utility / DISCO Payment', doneMsg: 'Your electricity bill payment has been completed successfully.', totalLabel: 'Total Paid' },
    tv: { title: 'Cable TV Payment', sub: 'Subscription / Renewal', doneMsg: 'Your Cable TV subscription has been paid successfully.', totalLabel: 'Total Paid' },
    nin: { title: 'NIN Verification', sub: 'National Identification Number', doneMsg: 'Your NIN verification has been completed successfully.', totalLabel: 'Total Paid' },
    bvn: { title: 'BVN Verification', sub: 'Bank Verification Number', doneMsg: 'Your BVN verification has been completed successfully.', totalLabel: 'Total Paid' },
    cac: { title: 'CAC Registration', sub: 'Corporate Affairs Commission', doneMsg: 'Your CAC service payment has been completed successfully.', totalLabel: 'Total Paid' },
    tin: { title: 'TIN / Tax ID Registration', sub: 'Tax Identification Number (FIRS)', doneMsg: 'Your TIN (Tax Identification Number) has been generated successfully.', totalLabel: 'Total Paid' },
    education: { title: 'Education PIN', sub: 'Examination / Registration PIN', doneMsg: 'Your education payment has been completed successfully.', totalLabel: 'Total Paid' },
    recharge_pin: { title: 'Recharge PIN', sub: 'Airtime / Top-Up Voucher', doneMsg: 'Your recharge PIN has been purchased successfully.', totalLabel: 'Total Paid' },
    airtime_cash: { title: 'Airtime to Cash', sub: 'Convert Airtime to Wallet Balance', doneMsg: 'Your airtime to cash has been completed successfully.', totalLabel: 'Total Credited to Wallet' },
    sim: { title: 'Buy SIM Card', sub: 'SIM Registration & Activation', doneMsg: 'Your SIM card purchase has been completed successfully.', totalLabel: 'Total Paid' },
    esim: { title: 'eSIM Purchase', sub: 'International & Regional Data', doneMsg: 'Your eSIM has been purchased successfully.', totalLabel: 'Total Paid' },
    card: { title: 'Card Transaction', sub: 'Payment with Virtual / Bank Card', doneMsg: 'Your card payment has been processed successfully.', totalLabel: 'Total Paid' },
    social: { title: 'Social Boost', sub: 'Followers • Likes • Views • Comments', doneMsg: 'Your social boost order has been placed successfully.', totalLabel: 'Total Paid' },
    deposit: { title: typeLower === 'refund' ? 'Wallet Refund' : 'Wallet Funding', sub: 'Instant Wallet Credit', doneMsg: 'Your wallet credit has been completed successfully.', totalLabel: 'Total Credited' },
    bill: { title: 'Bill Payment', sub: data.providerName || 'Utility / External Bill', doneMsg: 'Your bill payment has been completed successfully.', totalLabel: 'Total Paid' },
  };
  const meta = serviceMeta[cat] || serviceMeta.bill;

  const statusHeadline = isSuccess ? 'Transaction Successful' : isPending ? 'Transaction Processing' : 'Transaction Failed';
  const statusSubtitle = isSuccess
    ? meta.doneMsg
    : isPending
      ? 'Your transaction is currently being processed.'
      : 'This transaction could not be completed.';

  const entityName = data.providerName || data.bankName || data.paymentMethod || meta.sub;
  const entityBadge = resolveEntityBadge(entityName, cat);

  // Build exact clean rows per service type
  type RowItem = { icon: string; warm?: boolean; label: string; value: string; pill?: 'gold' | 'green'; bankChip?: { code: string; bg: string; fg: string }; bankLogoUri?: string | null };
  const rows: RowItem[] = [
    { icon: 'id', label: 'Transaction ID', value: ref },
    { icon: 'date', label: 'Date & Time', value: formattedDate },
  ];

  if (cat === 'transfer') {
    if (data.bankName) {
      const bankLogoUri = resolveOfficialBrandLogoUri(data.bankName, 'bank', data.providerLogo);
      rows.push({ icon: 'bank', label: 'Bank Name', value: data.bankName, bankChip: resolveEntityBadge(data.bankName, 'bank'), bankLogoUri });
    }
    const rec = data.recipientName || data.beneficiary;
    if (rec) rows.push({ icon: 'user', label: 'Account Name', value: rec });
    if (data.accountNumber) {
      const rawAcct = String(data.accountNumber).trim();
      const acctDigits = rawAcct.replace(/\D/g, '');
      const fmtAcct = acctDigits.length >= 10 && acctDigits.length <= 12
        ? acctDigits.replace(/(.{4})/g, '$1 ').trim()
        : rawAcct;
      rows.push({ icon: 'card', label: 'Account Number', value: fmtAcct, pill: 'gold' });
    }
    rows.push({ icon: 'swap', label: 'Transfer Type', value: typeLower === 'p2p' ? 'Wallet to Wallet (P2P)' : 'Wallet to Bank Transfer' });
    if (data.senderName) rows.push({ icon: 'user', label: 'Sender', value: data.senderName });
    if (data.sessionId) rows.push({ icon: 'id', label: 'Session ID', value: data.sessionId });
    if (data.notes && data.notes.trim()) rows.push({ icon: 'doc', label: 'Narration', value: data.notes.trim() });
  } else if (cat === 'electricity') {
    const discoName = data.providerName || data.bankName || (data.description ? String(data.description).match(/Electricity[^:]*:\s*([^•]+)/i)?.[1]?.trim() : '');
    if (discoName) rows.push({ icon: 'bank', label: 'Distribution Company', value: String(discoName) });
    const resolvedMeter = extractMeterOrAccountFromReceipt(data);
    if (resolvedMeter) rows.push({ icon: 'meter', warm: true, label: 'Account / Meter Number', value: resolvedMeter, pill: 'gold' });
    const house = data.customerName || data.recipientName || data.beneficiary;
    if (house) rows.push({ icon: 'user', label: 'Customer / House Name', value: house });
    if (data.customerAddress) rows.push({ icon: 'doc', label: 'Service Address', value: data.customerAddress });
    if (data.meterType) rows.push({ icon: 'plan', label: 'Meter Type', value: String(data.meterType).toUpperCase() });
    if (extractedUnits) rows.push({ icon: 'meter', warm: true, label: 'Energy Units', value: extractedUnits, pill: 'green' });
  } else if (cat === 'tv') {
    if (data.providerName || data.bankName) rows.push({ icon: 'tv', label: 'Provider', value: String(data.providerName || data.bankName) });
    if (data.meterNumber || data.accountNumber) {
      const rawCard = String(data.meterNumber || data.accountNumber).trim();
      const cardDigits = rawCard.replace(/\D/g, '');
      const fmtCard = cardDigits.length >= 10 && cardDigits.length <= 16
        ? cardDigits.replace(/(.{4})/g, '$1 ').trim()
        : rawCard;
      rows.push({ icon: 'card', label: 'Smart Card Number', value: fmtCard, pill: 'gold' });
    }
    const subName = data.customerName || data.recipientName || data.beneficiary;
    if (subName) rows.push({ icon: 'user', label: 'Customer Name', value: subName });
    if (data.packageName) rows.push({ icon: 'plan', label: 'Plan / Bouquet', value: data.packageName });
  } else if (cat === 'airtime' || cat === 'data') {
    const resolvedPhone = extractPhoneFromReceipt(data) || data.beneficiary || data.accountNumber;
    if (resolvedPhone) {
      rows.push({ icon: 'phone', label: 'Phone Number', value: String(resolvedPhone), pill: 'gold' });
    }
    if (cat === 'data' && (data.packageName || data.description)) {
      const cleanPlan = String(data.packageName || data.description)
        .replace(/\b(bilalsadasub|bilal|bigi|clubkonnect|n3tdata|alrahuz|gsubz|vtpass)\b/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
      if (cleanPlan) {
        rows.push({ icon: 'plan', label: 'Data Plan', value: cleanPlan, pill: 'gold' });
      }
    }
  } else if (cat === 'cac') {
    rows.push({ icon: 'user', label: 'Service', value: String(data.serviceName || 'CAC Business Registration') });
    rows.push({ icon: 'bank', label: 'Business Type', value: String(data.businessType || data.description || 'Limited Liability Company (LTD)') });
    rows.push({ icon: 'doc', label: 'Package', value: String(data.packageName || 'CAC Registration & Documents') });
    const applicant = data.customerName || data.recipientName;
    if (applicant) rows.push({ icon: 'user', label: 'Customer Name', value: String(applicant) });
  } else if (cat === 'nin' || cat === 'bvn' || cat === 'tin') {
    if (cat === 'tin') {
      rows.push({ icon: 'plan', label: 'Service', value: String(data.serviceName || 'TIN / Tax ID Registration') });
    }
    const holder = data.customerName || data.recipientName || data.senderName;
    if (holder) rows.push({ icon: 'user', label: 'Full Name', value: holder });
    if (data.accountNumber || data.beneficiary) {
      const rawId = String(data.accountNumber || data.beneficiary).trim();
      const digitsOnly = rawId.replace(/\D/g, '');
      const displayId = cat === 'bvn' && digitsOnly.length >= 4
        ? `*******${digitsOnly.slice(-4)}`
        : cat === 'nin' && digitsOnly.length >= 11
          ? `${digitsOnly.slice(0, 4)} ${digitsOnly.slice(4, 8)} ${digitsOnly.slice(8)}`
          : rawId;
      rows.push({ icon: 'id', warm: cat === 'nin', label: cat === 'nin' ? 'NIN Number' : cat === 'bvn' ? 'BVN' : 'TIN (Tax ID) Number', value: displayId, pill: 'gold' });
    }
    rows.push({ icon: 'shield', label: cat === 'tin' ? 'Status' : 'Verification Status', value: isSuccess ? (cat === 'tin' ? '✓ Generated' : '✓ Verified') : statusHeadline, pill: isSuccess ? 'green' : undefined });
  } else if (cat === 'sim') {
    if (data.providerName) rows.push({ icon: 'signal', label: 'Network / Operator', value: data.providerName });
    if (data.iccid || data.accountNumber) {
      rows.push({ icon: 'sim', label: 'SIM Serial Number (ICCID)', value: String(data.iccid || data.accountNumber), pill: 'gold' });
    }
    if (data.customerPhone || data.beneficiary) {
      const rawP = String(data.customerPhone || data.beneficiary).trim();
      const pDig = rawP.replace(/\D/g, '');
      const fmtP = pDig.length === 11 ? `${pDig.slice(0, 4)} ${pDig.slice(4, 7)} ${pDig.slice(7)}` : rawP;
      rows.push({ icon: 'phone', label: 'SIM Phone Number', value: fmtP, pill: 'gold' });
    }
    if (data.customerName || data.recipientName) rows.push({ icon: 'user', label: 'Customer Name', value: String(data.customerName || data.recipientName) });
    rows.push({ icon: 'plan', label: 'Service', value: String(data.serviceName || data.packageName || 'Buy SIM Card (New Line)') });
  } else if (cat === 'esim') {
    if (data.providerName) rows.push({ icon: 'plan', label: 'Provider', value: data.providerName });
    if (data.country) rows.push({ icon: 'doc', label: 'Country / Region', value: data.country });
    if (data.packageName) rows.push({ icon: 'plan', label: 'Data Plan', value: data.packageName, pill: 'gold' });
    if (data.iccid || data.accountNumber) rows.push({ icon: 'card', label: 'eSIM (ICCID)', value: String(data.iccid || data.accountNumber), pill: 'gold' });
    if (data.customerName || data.recipientName) rows.push({ icon: 'user', label: 'Customer Name', value: String(data.customerName || data.recipientName) });
  } else if (cat === 'recharge_pin') {
    if (data.providerName) rows.push({ icon: 'signal', label: 'Network / Operator', value: data.providerName });
    rows.push({ icon: 'plan', label: 'Voucher Type', value: String(data.packageName || 'Airtime Recharge PIN') });
    if (formattedToken) rows.push({ icon: 'card', label: 'Recharge PIN', value: formattedToken, pill: 'gold' });
    if (data.customerName || data.recipientName) rows.push({ icon: 'user', label: 'Customer Name', value: String(data.customerName || data.recipientName) });
  } else if (cat === 'airtime_cash') {
    if (data.providerName) rows.push({ icon: 'signal', label: 'Airtime Network', value: data.providerName });
    if (data.customerPhone || data.beneficiary) {
      const rawP = String(data.customerPhone || data.beneficiary).trim();
      const pDig = rawP.replace(/\D/g, '');
      const fmtP = pDig.length === 11 ? `${pDig.slice(0, 4)} ${pDig.slice(4, 7)} ${pDig.slice(7)}` : rawP;
      rows.push({ icon: 'phone', label: 'Airtime Phone Number', value: fmtP, pill: 'gold' });
    }
    rows.push({ icon: 'swap', label: 'Service', value: 'Airtime to Cash' });
  } else if (cat === 'education') {
    rows.push({ icon: 'plan', label: 'PIN Type / Exam', value: String(data.packageName || data.serviceName || data.description || 'Education PIN') });
    const stu = data.customerName || data.recipientName || data.beneficiary;
    if (stu) rows.push({ icon: 'user', label: 'Customer Name', value: String(stu) });
    if (data.accountNumber) rows.push({ icon: 'id', label: 'Matric / Registration No.', value: String(data.accountNumber), pill: 'gold' });
  } else if (cat === 'social') {
    const detectedSocial = detectSocialPlatform([data.platform, data.providerName, data.serviceName, data.packageName, data.description].filter(Boolean).join(' '));
    const platLabel = data.platform || detectedSocial?.label || data.providerName;
    if (platLabel) rows.push({ icon: 'signal', label: 'Platform', value: String(platLabel) });
    rows.push({ icon: 'plan', label: 'Service', value: String(data.serviceName || data.packageName || data.description || 'Social Boost Order') });
    const qtyLabel = extractSocialQuantity(data);
    if (qtyLabel) {
      rows.push({ icon: 'user', label: 'Quantity', value: qtyLabel, pill: 'gold' });
    }
    const handle = data.beneficiary || data.accountNumber || data.customerName;
    if (handle) rows.push({ icon: 'user', label: 'Account / Username', value: String(handle) });
  } else if (cat === 'card') {
    rows.push({ icon: 'doc', label: 'Payment For', value: String(data.serviceName || data.description || 'Card Transaction') });
    if (data.cardType) rows.push({ icon: 'card', label: 'Card Type', value: data.cardType });
    if (data.cardLast4) rows.push({ icon: 'card', label: 'Card Number', value: `•••• •••• •••• ${data.cardLast4}` });
    const holder = data.customerName || data.recipientName;
    if (holder) rows.push({ icon: 'user', label: 'Cardholder Name', value: String(holder) });
  } else if (cat === 'bill') {
    const biller = data.providerName || data.serviceName || data.packageName || data.description;
    if (biller) rows.push({ icon: 'doc', label: 'Biller / Service', value: String(biller) });
    const resolvedAcct = extractMeterOrAccountFromReceipt(data);
    if (resolvedAcct) {
      rows.push({ icon: 'meter', warm: true, label: 'Account / Meter Number', value: resolvedAcct, pill: 'gold' });
    }
    const cust = data.customerName || data.recipientName || data.beneficiary;
    if (cust) rows.push({ icon: 'user', label: 'Customer Name', value: String(cust) });
  } else {
    const target = data.customerName || data.recipientName || data.beneficiary;
    if (target) rows.push({ icon: 'user', label: 'Customer Name', value: target });
    if (data.accountNumber || data.meterNumber) rows.push({ icon: 'card', warm: true, label: 'Account / ID Number', value: String(data.accountNumber || data.meterNumber), pill: 'gold' });
    if (data.packageName) rows.push({ icon: 'plan', label: 'Package / Service', value: data.packageName });
    else if (data.description) rows.push({ icon: 'doc', label: 'Details', value: data.description });
  }

  const amountLabel = cat === 'recharge_pin' ? 'Denomination' : cat === 'airtime_cash' ? 'Airtime Value' : 'Amount';
  const feeLabel = cat === 'transfer' ? 'Transfer Fee' : cat === 'airtime_cash' ? 'Conversion Fee' : cat === 'card' ? 'Processing Fee' : 'Service Fee';
  rows.push({ icon: 'amount', warm: true, label: amountLabel, value: fmtNaira(numAmount), pill: cat === 'recharge_pin' ? 'gold' : undefined });
  if (cat === 'airtime_cash') {
    rows.push({ icon: 'card', label: 'Cash Received (to Wallet)', value: fmtNaira(displayTotalAmount), pill: 'gold' });
  }
  rows.push({ icon: 'fee', warm: true, label: feeLabel, value: fmtNaira(numFee > 0 ? numFee : 0) });

  const verifyUrl = `https://abumafhal.com.ng/verify?ref=${encodeURIComponent(ref)}`;
  const inlineQrSvg = generateInlineQrSvg(verifyUrl, 66);

  const statusSealSvg = isSuccess
    ? `<svg width="64" height="64" viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
        <line x1="12" y1="24" x2="4" y2="18" stroke="#16A34A" stroke-width="3.2" stroke-linecap="round"/>
        <line x1="10" y1="40" x2="2" y2="40" stroke="#16A34A" stroke-width="3.2" stroke-linecap="round"/>
        <line x1="12" y1="56" x2="4" y2="62" stroke="#16A34A" stroke-width="3.2" stroke-linecap="round"/>
        <line x1="68" y1="24" x2="76" y2="18" stroke="#16A34A" stroke-width="3.2" stroke-linecap="round"/>
        <line x1="70" y1="40" x2="78" y2="40" stroke="#16A34A" stroke-width="3.2" stroke-linecap="round"/>
        <line x1="68" y1="56" x2="76" y2="62" stroke="#16A34A" stroke-width="3.2" stroke-linecap="round"/>
        <circle cx="40" cy="40" r="24" fill="#12A71E"/>
        <circle cx="40" cy="40" r="27" stroke="#DCFCE7" stroke-width="4" opacity="0.7"/>
        <path d="M29 40.5L36.5 48L52 32" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`
    : isPending
      ? `<svg width="60" height="60" viewBox="0 0 80 80" fill="none"><circle cx="40" cy="40" r="24" fill="#D97706"/><path d="M40 28v13l8 5" stroke="#FFFFFF" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`
      : `<svg width="60" height="60" viewBox="0 0 80 80" fill="none"><circle cx="40" cy="40" r="24" fill="#DC2626"/><path d="M31 31l18 18M49 31L31 49" stroke="#FFFFFF" stroke-width="4.5" stroke-linecap="round"/></svg>`;

  const rowsHtml = rows
    .map(
      (r) => `
      <div class="info-row">
        <div class="row-left">
          <div class="row-ico${r.warm ? ' warm' : ''}">${rowIconSvg(r.icon, r.warm ? '#92400E' : '#071A52')}</div>
          <span class="row-lbl">${escHtml(r.label)}</span>
        </div>
        <div class="row-right">
          ${r.bankLogoUri ? `<img src="${escHtml(r.bankLogoUri)}" alt="" style="width:18px;height:18px;border-radius:5px;object-fit:contain;background:#FFFFFF;border:1px solid #E2E8F0;padding:1px;" />` : (r.bankChip ? `<span class="bank-mini" style="background:${r.bankChip.bg};color:${r.bankChip.fg};">${escHtml(r.bankChip.code)}</span>` : '')}
          <span class="row-val${r.pill === 'gold' ? ' pill-gold' : r.pill === 'green' ? ' pill-green' : ''}">${escHtml(r.value)}</span>
        </div>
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
    @import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@600;700;800&display=swap');
    @page { size: A5 portrait; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      font-family: 'Poppins', -apple-system, BlinkMacSystemFont, sans-serif;
      background: #04133D;
      color: #071A52;
      width: 100%;
      height: 100%;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    #receipt-page {
      width: 100%;
      min-height: 100%;
      background: linear-gradient(165deg, #061C58 0%, #041238 55%, #020A24 100%);
      padding: 16px 14px 18px;
      position: relative;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    /* Sweeping 24K Gold Corner Ribbons */
    .ribbon-tr {
      position: absolute;
      top: 0;
      right: 0;
      width: 140px;
      height: 80px;
      pointer-events: none;
    }
    .ribbon-tl {
      position: absolute;
      top: 48px;
      left: 0;
      width: 120px;
      height: 55px;
      pointer-events: none;
    }
    .ribbon-br {
      position: absolute;
      bottom: 0;
      right: 0;
      width: 160px;
      height: 52px;
      pointer-events: none;
    }

    /* Top Brand Stage */
    .brand-header {
      text-align: center;
      margin-bottom: 12px;
      position: relative;
      z-index: 2;
    }
    .brand-wordmark {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
    }
    .brand-logo-img {
      width: 30px;
      height: 30px;
      border-radius: 8px;
      border: 1.5px solid #F5B82E;
      background: #FFFFFF;
      padding: 1.5px;
      object-fit: cover;
    }
    .brand-abu {
      font-size: 20px;
      font-weight: 900;
      font-style: italic;
      letter-spacing: 0.4px;
      color: #FFFFFF;
      text-shadow: 0 2px 6px rgba(0,0,0,0.45);
    }
    .brand-sub-pill {
      background: linear-gradient(135deg, #FEF08A 0%, #F5B82E 55%, #D97706 100%);
      color: #041238;
      font-size: 16px;
      font-weight: 900;
      font-style: italic;
      padding: 1px 9px;
      border-radius: 8px;
      border: 1.5px solid #FEF08A;
      letter-spacing: 0.4px;
    }
    .brand-wordmark-img {
      height: 44px;
      width: auto;
      max-width: 240px;
      object-fit: contain;
      display: block;
      margin: 0 auto;
    }
    .svc-brand-img-wrap {
      min-width: 54px;
      max-width: 86px;
      height: 44px;
      background: #FFFFFF;
      border: 1.2px solid #E2E8F0;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 4px 6px;
      flex-shrink: 0;
      overflow: hidden;
    }
    .svc-brand-img-wrap img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
    }
    .digital-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      margin-top: 4px;
    }
    .digital-line {
      width: 28px;
      height: 1.5px;
      background: linear-gradient(90deg, transparent, #F5B82E);
    }
    .digital-line.r { background: linear-gradient(90deg, #F5B82E, transparent); }
    .digital-txt {
      font-size: 8.5px;
      font-weight: 800;
      color: #E2E8F0;
      letter-spacing: 2.8px;
    }

    /* Floating White Scalloped Receipt Sheet */
    .paper-wrap {
      position: relative;
      z-index: 2;
      flex: 1;
      display: flex;
      flex-direction: column;
    }
    .gold-tab {
      align-self: center;
      background: linear-gradient(180deg, #FDE047 0%, #F5B82E 52%, #D97706 100%);
      color: #071A52;
      font-size: 11px;
      font-weight: 900;
      padding: 5px 18px 6px;
      border-radius: 10px 10px 12px 12px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      box-shadow: 0 4px 10px rgba(0,0,0,0.22);
      margin-bottom: -14px;
      position: relative;
      z-index: 4;
    }
    .paper-card {
      background: #FFFFFF;
      border-radius: 20px 20px 0 0;
      padding: 20px 16px 10px;
      flex: 1;
      box-shadow: 0 10px 28px rgba(0,0,0,0.35);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .status-hero {
      text-align: center;
      margin-bottom: 10px;
    }
    .status-title {
      font-size: 18px;
      font-weight: 900;
      color: #071A52;
      letter-spacing: -0.2px;
      margin-top: 2px;
    }
    .status-sub {
      font-size: 9.5px;
      font-weight: 600;
      color: #475569;
      margin-top: 2px;
    }

    /* Gold-Bordered Cream Service Banner */
    .service-banner {
      background: linear-gradient(90deg, #FFFFFF 0%, #FFFBEB 100%);
      border: 1.4px solid #F3C24C;
      border-radius: 14px;
      padding: 9px 11px;
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 10px;
    }
    .svc-icon-sq {
      width: 40px;
      height: 40px;
      border-radius: 11px;
      background: linear-gradient(135deg, #071A52, #0F2D7A);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .svc-divider {
      width: 1.2px;
      height: 28px;
      background: rgba(245, 184, 46, 0.55);
      flex-shrink: 0;
    }
    .svc-text { flex: 1; min-width: 0; }
    .svc-title { font-size: 13px; font-weight: 900; color: #071A52; }
    .svc-sub { font-size: 9.5px; font-weight: 600; color: #475569; margin-top: 1px; }
    .svc-brand-badge {
      padding: 5px 10px;
      border-radius: 9px;
      font-size: 10px;
      font-weight: 900;
      letter-spacing: 0.3px;
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 52px;
      flex-shrink: 0;
      overflow: hidden;
    }
    .svc-brand-badge img {
      max-width: 54px;
      max-height: 26px;
      object-fit: contain;
    }

    /* Clean Icon-Led Details Rows */
    .rows-wrap {
      margin-bottom: 10px;
    }
    .info-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 5.5px 0;
      border-bottom: 1px solid #F1F5F9;
    }
    .info-row:last-child { border-bottom: none; }
    .row-left {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .row-ico {
      width: 24px;
      height: 24px;
      border-radius: 7px;
      background: #EBF1FA;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .row-ico.warm { background: #FEF0B8; }
    .row-lbl {
      font-size: 10px;
      font-weight: 700;
      color: #334155;
    }
    .row-right {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
      max-width: 60%;
    }
    .bank-mini {
      font-size: 7.5px;
      font-weight: 900;
      padding: 2px 5px;
      border-radius: 4px;
      flex-shrink: 0;
    }
    .row-val {
      font-size: 10.5px;
      font-weight: 800;
      color: #071A52;
      text-align: right;
      word-break: break-word;
    }
    .row-val.pill-gold {
      background: #FDE68A;
      color: #071A52;
      padding: 2px 9px;
      border-radius: 999px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 10px;
      font-weight: 900;
    }
    .row-val.pill-green {
      background: #16A34A;
      color: #FFFFFF;
      padding: 2px 10px;
      border-radius: 999px;
      font-size: 9.5px;
      font-weight: 900;
    }

    /* Special Navy & Gold PIN / Meter Token Capsule */
    .pin-capsule {
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: linear-gradient(90deg, #041238 0%, #0A205C 42%, #FEF3C7 42%, #FEF3C7 100%);
      border: 1.8px solid #F5B82E;
      border-radius: 999px;
      padding: 5px 12px;
      margin-bottom: 8px;
    }
    .pin-cap-left {
      font-size: 10px;
      font-weight: 900;
      color: #FFFFFF;
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .pin-cap-val {
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      font-weight: 900;
      color: #071A52;
      letter-spacing: 0.8px;
    }

    /* Inline QR Verification Box (eSIM / Official Proof) */
    .qr-box {
      background: #FFFDF2;
      border: 1.2px solid #F3C24C;
      border-radius: 12px;
      padding: 7px 11px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 9px;
    }
    .qr-info { flex: 1; }
    .qr-title { font-size: 9.5px; font-weight: 900; color: #071A52; }
    .qr-desc { font-size: 8px; color: #475569; margin-top: 2px; line-height: 11.5px; }
    .qr-svg-wrap {
      width: 68px;
      height: 68px;
      background: #FFFFFF;
      border: 1.2px solid #CBD5E1;
      border-radius: 8px;
      padding: 2px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    /* Iconic Deep Navy & 24K Gold Total Capsule */
    .total-capsule {
      background: linear-gradient(90deg, #041238 0%, #0B2262 50%, #041238 100%);
      border: 2px solid #F5B82E;
      border-radius: 999px;
      padding: 9px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      box-shadow: 0 4px 12px rgba(4, 18, 56, 0.25);
      margin-bottom: 10px;
    }
    .total-left {
      display: flex;
      align-items: center;
      gap: 8px;
      color: #FFFFFF;
      font-size: 12px;
      font-weight: 900;
    }
    .total-sep {
      width: 1.5px;
      height: 18px;
      background: rgba(245, 184, 46, 0.65);
    }
    .total-val {
      font-family: 'JetBrains Mono', monospace;
      font-size: 17px;
      font-weight: 900;
      color: #FCD34D;
      letter-spacing: -0.2px;
    }

    /* Signature Footer inside Paper */
    .card-footer {
      text-align: center;
      padding-top: 2px;
    }
    .shield-divider {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      margin-bottom: 4px;
    }
    .gold-hr {
      flex: 1;
      height: 1px;
      background: linear-gradient(90deg, transparent, #F5B82E, transparent);
    }
    .tagline {
      font-size: 8.5px;
      font-weight: 900;
      color: #071A52;
      letter-spacing: 1.8px;
      margin-bottom: 5px;
    }
    .powered-pill {
      display: inline-block;
      background: #E8EEF7;
      color: #071A52;
      font-size: 9px;
      font-weight: 800;
      padding: 3px 16px;
      border-radius: 999px;
    }

    /* Wavy Gold-Trimmed Scalloped Paper Bottom Edge */
    .scallop-svg {
      display: block;
      width: 100%;
      height: 14px;
      margin-top: -1px;
    }
  </style>
</head>
<body>
  <div id="receipt-page">
    <!-- Sweeping Gold Corner Ribbons -->
    <svg class="ribbon-tr" viewBox="0 0 140 80" fill="none"><path d="M140 0C105 32 65 56 10 68C62 66 108 50 140 24V0Z" fill="url(#g1)"/><defs><linearGradient id="g1" x1="10" y1="68" x2="140" y2="0"><stop stop-color="#D97706"/><stop offset="0.5" stop-color="#FEF08A"/><stop offset="1" stop-color="#F59E0B"/></linearGradient></defs></svg>
    <svg class="ribbon-tl" viewBox="0 0 120 55" fill="none"><path d="M0 16C34 2 76 4 115 22C72 14 34 18 0 36V16Z" fill="url(#g2)"/><defs><linearGradient id="g2" x1="0" y1="20" x2="115" y2="20"><stop stop-color="#F59E0B"/><stop offset="0.5" stop-color="#FEF08A"/><stop offset="1" stop-color="#B45309"/></linearGradient></defs></svg>
    <svg class="ribbon-br" viewBox="0 0 160 52" fill="none"><path d="M160 12C112 30 62 42 12 52H160V12Z" fill="url(#g3)"/><defs><linearGradient id="g3" x1="12" y1="52" x2="160" y2="12"><stop stop-color="#B45309"/><stop offset="0.5" stop-color="#FEF08A"/><stop offset="1" stop-color="#F59E0B"/></linearGradient></defs></svg>

    <!-- 1. TOP BRAND HEADER (Exact 3D ABU MAFHAL SUB Logo) -->
    <div class="brand-header">
      <img class="brand-wordmark-img" src="${ABU_MAFHAL_WORDMARK_B64}" alt="ABU MAFHAL SUB" />
      <div class="digital-row">
        <span class="digital-line"></span>
        <span class="digital-txt">DIGITAL SERVICES</span>
        <span class="digital-line r"></span>
      </div>
    </div>

    <!-- 2. FLOATING SCALLOPED PAPER RECEIPT -->
    <div class="paper-wrap">
      <div class="gold-tab">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#071A52" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l3-2 3 2 2-2 2 2 3-2 3 2V2H4z"/><line x1="8" y1="7" x2="16" y2="7"/><line x1="8" y1="11" x2="16" y2="11"/><line x1="8" y1="15" x2="13" y2="15"/></svg>
        <span>Transaction Receipt</span>
      </div>

      <div class="paper-card">
        <div>
          <!-- Status Seal & Title -->
          <div class="status-hero">
            ${statusSealSvg}
            <div class="status-title">${escHtml(statusHeadline)}</div>
            <div class="status-sub">${escHtml(statusSubtitle)}</div>
          </div>

          <!-- Gold-Bordered Service Banner -->
          <div class="service-banner">
            <div class="svc-icon-sq">${serviceHeroIconSvg(cat)}</div>
            <div class="svc-divider"></div>
            <div class="svc-text">
              <div class="svc-title">${escHtml(meta.title)}</div>
              <div class="svc-sub">${escHtml(meta.sub)}</div>
            </div>
            <div class="svc-divider"></div>
            ${renderBrandLogoHtml(cat === 'transfer' ? String(data.bankName || '') : [data.platform, data.providerName, data.bankName, data.packageName, data.serviceName, data.description, entityName].filter(Boolean).join(' '), cat, data.providerLogo)}
          </div>

          <!-- Icon-Led Details Table -->
          <div class="rows-wrap">
            ${rowsHtml}
          </div>

          ${formattedToken ? `
          <div class="pin-capsule">
            <span class="pin-cap-left">🔑 ${cat === 'electricity' ? 'Your Token' : 'Your PIN'}</span>
            <span class="pin-cap-val">${escHtml(formattedToken)}</span>
          </div>
          ` : ''}

          <!-- Guaranteed Inline SVG QR Code -->
          <div class="qr-box">
            <div class="qr-info">
              <div class="qr-title">${cat === 'esim' ? 'Your eSIM QR Code' : 'Official Verification QR'}</div>
              <div class="qr-desc">${cat === 'esim' ? 'Scan this QR code to download and activate your eSIM.' : 'Scan this QR code to verify this receipt directly on abumafhal.com.ng.'}</div>
            </div>
            <div class="qr-svg-wrap">${inlineQrSvg}</div>
          </div>
        </div>

        <div>
          <!-- Signature Navy & Gold Total Capsule -->
          <div class="total-capsule">
            <div class="total-left">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FCD34D" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z"/><path d="M16 14h.01"/><path d="M4 7V5a2 2 0 0 1 2-2h11v4"/></svg>
              <span>${escHtml(meta.totalLabel)}</span>
            </div>
            <div class="total-sep"></div>
            <div class="total-val">${escHtml(fmtNaira(displayTotalAmount))}</div>
          </div>

          <!-- Signature Footer -->
          <div class="card-footer">
            <div class="shield-divider">
              <span class="gold-hr"></span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#D97706" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>
              <span class="gold-hr"></span>
            </div>
            <div class="tagline">FAST &nbsp;•&nbsp; SECURE &nbsp;•&nbsp; RELIABLE</div>
            <div class="powered-pill">Powered by <strong>ABU MAFHAL LTD</strong></div>
          </div>
        </div>
      </div>

      <!-- Wavy Scalloped Bottom Edge with Gold Trim -->
      <svg class="scallop-svg" viewBox="0 0 360 14" preserveAspectRatio="none">
        <path d="M0,0 H360 V6 Q348,14 336,6 Q324,0 312,6 Q300,14 288,6 Q276,0 264,6 Q252,14 240,6 Q228,0 216,6 Q204,14 192,6 Q180,0 168,6 Q156,14 144,6 Q132,0 120,6 Q108,14 96,6 Q84,0 72,6 Q60,14 48,6 Q36,0 24,6 Q12,14 0,6 Z" fill="#FFFFFF"/>
        <path d="M0,6 Q12,14 24,6 Q36,0 48,6 Q60,14 72,6 Q84,0 96,6 Q108,14 120,6 Q132,0 144,6 Q156,14 168,6 Q180,0 192,6 Q204,14 216,6 Q228,0 240,6 Q252,14 264,6 Q276,0 288,6 Q300,14 312,6 Q324,0 336,6 Q348,14 360,6" fill="none" stroke="#F5B82E" stroke-width="2"/>
      </svg>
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

const DOWNLOAD_DIR_KEY = '@abumafhal_download_dir_uri_v1';

export interface DirectSaveResult {
  savedDirect: boolean;
  uri: string | null;
  fileName: string;
  cacheUri?: string | null;
}

/**
 * Play-Store compliant direct-to-phone saver using Android Storage Access Framework (SAF).
 * Zero WRITE_EXTERNAL_STORAGE / READ_MEDIA_IMAGES permissions needed (Android 10-15 compliant).
 * Remembers the user's chosen Downloads/Pictures folder so future downloads save in 1 tap!
 */
export async function saveBase64DirectlyToPhone(
  base64Data: string,
  fileName: string,
  mimeType: 'application/pdf' | 'image/png',
  cacheFallbackUri?: string | null
): Promise<DirectSaveResult> {
  const cleanB64 = base64Data.replace(/^data:[^;]+;base64,/, '');

  // Ensure we have a local cache copy (for iOS / Share button / fallback)
  let localCacheUri = cacheFallbackUri || null;
  if (!localCacheUri && Platform.OS !== 'web') {
    const baseDir = (FileSystem as any).cacheDirectory || (FileSystem as any).documentDirectory || '';
    if (baseDir) {
      localCacheUri = `${baseDir}${fileName}`;
      await FileSystem.writeAsStringAsync(localCacheUri, cleanB64, {
        encoding: FileSystem.EncodingType.Base64,
      });
    }
  }

  if (Platform.OS === 'android') {
    const SAF = (FileSystem as any).StorageAccessFramework;
    const writeToSafDir = async (dirUri: string): Promise<string> => {
      const createdUri = await SAF.createFileAsync(dirUri, fileName, mimeType);
      await FileSystem.writeAsStringAsync(createdUri, cleanB64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      return createdUri;
    };

    if (SAF?.createFileAsync && SAF?.requestDirectoryPermissionsAsync) {
      try {
        const cachedDir = await AsyncStorage.getItem(DOWNLOAD_DIR_KEY);
        if (cachedDir) {
          try {
            const savedUri = await writeToSafDir(cachedDir);
            return { savedDirect: true, uri: savedUri, fileName, cacheUri: localCacheUri };
          } catch {
            // Permission may have been revoked; prompt once below
            await AsyncStorage.removeItem(DOWNLOAD_DIR_KEY).catch(() => { });
          }
        }

        const permissions = await SAF.requestDirectoryPermissionsAsync();
        if (permissions?.granted && permissions?.directoryUri) {
          await AsyncStorage.setItem(DOWNLOAD_DIR_KEY, permissions.directoryUri).catch(() => { });
          const savedUri = await writeToSafDir(permissions.directoryUri);
          return { savedDirect: true, uri: savedUri, fileName, cacheUri: localCacheUri };
        }
      } catch (safErr) {
        console.warn('SAF direct save note:', safErr);
      }
    }

    // Graceful fallback if user cancelled folder picker
    if (localCacheUri && (await Sharing.isAvailableAsync())) {
      await Sharing.shareAsync(localCacheUri, {
        UTI: mimeType === 'image/png' ? 'public.png' : 'com.adobe.pdf',
        mimeType,
        dialogTitle: `Save ${fileName}`,
      });
    }
    return { savedDirect: false, uri: localCacheUri, fileName, cacheUri: localCacheUri };
  }

  // iOS: save into app Documents (Files app) + open native Save Image / Save to Files sheet
  if (Platform.OS === 'ios') {
    const docDir = (FileSystem as any).documentDirectory || '';
    const targetUri = docDir ? `${docDir}${fileName}` : localCacheUri;
    if (docDir && targetUri) {
      await FileSystem.writeAsStringAsync(targetUri, cleanB64, {
        encoding: FileSystem.EncodingType.Base64,
      });
    }
    if (targetUri && (await Sharing.isAvailableAsync())) {
      await Sharing.shareAsync(targetUri, {
        UTI: mimeType === 'image/png' ? 'public.png' : 'com.adobe.pdf',
        mimeType,
        dialogTitle: `Save ${fileName}`,
      });
    }
    return { savedDirect: true, uri: targetUri, fileName, cacheUri: targetUri };
  }

  return { savedDirect: false, uri: localCacheUri, fileName, cacheUri: localCacheUri };
}

/**
 * Download PDF Receipt directly to phone Downloads folder (Play Store compliant SAF on Android)
 */
export async function downloadReceiptAsPDFDirect(data: ReceiptData): Promise<DirectSaveResult> {
  const cleanRef = String(data.reference || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `Receipt_${cleanRef}.pdf`;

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
      return { savedDirect: true, uri: fileName, fileName };
    }

    const fileUri = await generateReceiptPdfFile(data);
    if (!fileUri) return { savedDirect: false, uri: null, fileName };

    const pdfBase64 = await FileSystem.readAsStringAsync(fileUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return await saveBase64DirectlyToPhone(pdfBase64, fileName, 'application/pdf', fileUri);
  } catch (error) {
    console.error('Error downloading PDF receipt:', error);
    return { savedDirect: false, uri: null, fileName };
  }
}

export async function downloadReceiptAsPDF(data: ReceiptData): Promise<string | null> {
  const res = await downloadReceiptAsPDFDirect(data);
  return res.uri;
}

/**
 * Download REAL PNG Image Receipt directly to phone (ViewShot Base64 on Android/iOS, html2canvas on Web)
 */
export async function downloadReceiptAsPNGDirect(
  data: ReceiptData,
  capturedPngBase64?: string
): Promise<DirectSaveResult> {
  const html = generateModernReceiptHTML(data);
  const cleanRef = String(data.reference || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `Receipt_${cleanRef}.png`;

  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const webFile = await new Promise<string | null>((resolve) => {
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
            backgroundColor: '#04133D',
          }).then((canvas: HTMLCanvasElement) => {
            const imgData = canvas.toDataURL('image/png');
            const link = document.createElement('a');
            link.download = fileName;
            link.href = imgData;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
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
      return { savedDirect: Boolean(webFile), uri: webFile, fileName };
    }

    // Native Android / iOS: save the REAL captured PNG image directly to phone!
    if (capturedPngBase64) {
      return await saveBase64DirectlyToPhone(capturedPngBase64, fileName, 'image/png');
    }

    // Fallback if called without a captured view ref
    return await downloadReceiptAsPDFDirect(data);
  } catch (error) {
    console.error('Error downloading PNG receipt:', error);
    return { savedDirect: false, uri: null, fileName };
  }
}

export async function downloadReceiptAsPNG(
  data: ReceiptData,
  capturedPngBase64?: string
): Promise<string | null> {
  const res = await downloadReceiptAsPNGDirect(data, capturedPngBase64);
  return res.uri;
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

