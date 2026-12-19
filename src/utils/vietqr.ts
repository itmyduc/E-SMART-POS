import QRCode from 'qrcode';

export interface PaymentQrProfile {
  bankName: string;
  bankBin: string;
  accountNumber: string;
  accountHolder: string;
  customQrImageUrl: string;
  includeQrOnReceipt: boolean;
}

export const DEFAULT_PAYMENT_QR_IMAGE =
  '/assets/aistudio/TCB-QR-PHAM_VAN_THONG-20261111103716_e38b530d.jpg';

export const DEFAULT_PAYMENT_PROFILE: PaymentQrProfile = {
  bankName: 'Techcombank',
  bankBin: '970407',
  accountNumber: '8888855455',
  accountHolder: 'PHAM VAN THONG',
  customQrImageUrl: DEFAULT_PAYMENT_QR_IMAGE,
  includeQrOnReceipt: false,
};

export const VIETNAM_BANKS: Array<{ name: string; bin: string }> = [
  { name: 'Techcombank', bin: '970407' },
  { name: 'Vietcombank', bin: '970436' },
  { name: 'MB Bank', bin: '970422' },
  { name: 'BIDV', bin: '970418' },
  { name: 'VietinBank', bin: '970415' },
  { name: 'ACB', bin: '970416' },
  { name: 'VPBank', bin: '970432' },
  { name: 'TPBank', bin: '970423' },
  { name: 'Sacombank', bin: '970403' },
  { name: 'Agribank', bin: '970405' },
];

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

function crc16CcittFalse(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function sanitizeVietnameseNote(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9\s\-_]/g, '')
    .trim()
    .slice(0, 50);
}

export function parseVndAmount(display: string): number {
  const digits = (display || '').replace(/[^\d]/g, '');
  const n = Number(digits);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function formatAccountDisplay(account: string): string {
  const clean = account.replace(/\s+/g, '');
  if (clean === '8888855455') return '8888 8554 55';
  return clean.replace(/(.{4})/g, '$1 ').trim();
}

export function buildVietQRPayload(params: {
  bankBin: string;
  accountNumber: string;
  amount?: number;
  note?: string;
}): string {
  const bin = params.bankBin.replace(/\D/g, '');
  const acc = params.accountNumber.replace(/\s+/g, '');
  const amountNum = params.amount && params.amount > 0 ? Math.round(params.amount) : 0;
  const cleanNote = params.note ? sanitizeVietnameseNote(params.note) : '';

  const bankBeneficiary = tlv('00', bin) + tlv('01', acc);
  const merchantAccountInfo =
    tlv('00', 'A000000727') +
    tlv('01', bankBeneficiary) +
    tlv('02', 'QRIBFTTA');

  let payload =
    tlv('00', '01') +
    tlv('01', amountNum > 0 ? '12' : '11') +
    tlv('38', merchantAccountInfo) +
    tlv('53', '704');

  if (amountNum > 0) {
    payload += tlv('54', String(amountNum));
  }

  payload += tlv('58', 'VN');

  if (cleanNote) {
    payload += tlv('62', tlv('08', cleanNote));
  }

  const withCrcPrefix = `${payload}6304`;
  return `${withCrcPrefix}${crc16CcittFalse(withCrcPrefix)}`;
}

export async function generateVietQRDataUrl(
  params: {
    bankBin: string;
    accountNumber: string;
    amount?: number;
    note?: string;
  },
  width = 320
): Promise<string> {
  const payload = buildVietQRPayload(params);
  return QRCode.toDataURL(payload, {
    width,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}

export async function generateVietQRCanvas(
  params: {
    bankBin: string;
    accountNumber: string;
    amount?: number;
    note?: string;
  },
  width = 240
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  const payload = buildVietQRPayload(params);
  await QRCode.toCanvas(canvas, payload, {
    width,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
  return canvas;
}
