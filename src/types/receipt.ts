import { isHtmlText } from '../utils/safeApiClient';

export type PaperWidth = '58mm' | '80mm';

export type ReceiptSource = 'qr-image' | 'qr-camera' | 'json' | 'ai-scan' | 'manual' | 'sample';

export interface ReceiptData {
  id: string;
  driver_name: string;
  vehicle_license_plate: string;
  order_id: string;
  pickup: string;
  dropoff: string;
  distance_display: string;
  base_fee_display: string;
  addons_fee_display: string;
  surcharge_fee_display: string;
  discount_display: string;
  total_pay_display: string;
  printed_at: string; // DD/MM/YYYY HH:mm
  source: ReceiptSource;
  created_at_iso: string;
}

export interface DriverProfile {
  driverName: string;
  vehicleLicensePlate: string;
  defaultPaperWidth: PaperWidth;
  companyName: string;
  hotline: string;
  email: string;
}

export const DEFAULT_DRIVER_PROFILE: DriverProfile = {
  driverName: '',
  vehicleLicensePlate: '',
  defaultPaperWidth: '58mm',
  companyName: 'CÔNG TY CỔ PHẦN DI CHUYỂN XANH VÀ THÔNG MINH GSM',
  hotline: '1900 2088',
  email: 'cskh@xanhsm.com',
};

export function formatVietnamDateTime(date: Date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

export function createEmptyReceipt(profile?: DriverProfile): ReceiptData {
  return {
    id: `rcp_${Date.now()}`,
    driver_name: profile?.driverName || '',
    vehicle_license_plate: profile?.vehicleLicensePlate || '',
    order_id: '',
    pickup: '',
    dropoff: '',
    distance_display: '0km',
    base_fee_display: '0đ',
    addons_fee_display: '0đ',
    surcharge_fee_display: '0đ',
    discount_display: '0đ',
    total_pay_display: '0đ',
    printed_at: formatVietnamDateTime(),
    source: 'manual',
    created_at_iso: new Date().toISOString(),
  };
}

interface RawPathItem {
  type?: string;
  address?: string;
}

export interface RawXanhSMPayload {
  driver_name?: string;
  vehicle_license_plate?: string;
  order_id?: string;
  paths?: RawPathItem[];
  pickup?: string;
  dropoff?: string;
  distance_display?: string;
  base_fee_display?: string;
  addons_fee_display?: string;
  surcharge_fee_display?: string;
  discount_display?: string;
  total_pay_display?: string;
}

const REGEX_TRAILING_VN = /,\s*Việt\s*Nam\s*$/i;

export function stripVietnamSuffix(address?: string): string {
  if (!address) return '---';
  const cleaned = address.replace(REGEX_TRAILING_VN, '').trim();
  return cleaned || '---';
}

export function parseXanhSMJson(
  rawText: string,
  source: ReceiptSource = 'json',
  fallbackProfile?: DriverProfile
): ReceiptData {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Nội dung JSON đang trống.');
  }

  if (isHtmlText(trimmed)) {
    throw new Error(
      'Nội dung là trang HTML (<!doctype html>) thay vì dữ liệu JSON cuốc xe.'
    );
  }

  let data: RawXanhSMPayload;
  try {
    data = JSON.parse(trimmed) as RawXanhSMPayload;
  } catch {
    throw new Error('Nội dung không đúng định dạng JSON cuốc xe.');
  }

  if (!data || typeof data !== 'object') {
    throw new Error('Dữ liệu JSON không hợp lệ.');
  }

  let pickupAddress = data.pickup ? stripVietnamSuffix(data.pickup) : '---';
  let dropoffAddress = data.dropoff ? stripVietnamSuffix(data.dropoff) : '---';

  if (Array.isArray(data.paths)) {
    const pickupObj = data.paths.find((p) => p.type === 'PICK UP');
    if (pickupObj?.address) {
      pickupAddress = stripVietnamSuffix(pickupObj.address);
    }
    const dropoffObj = data.paths.find((p) => p.type === 'DROP OFF');
    if (dropoffObj?.address) {
      dropoffAddress = stripVietnamSuffix(dropoffObj.address);
    }
  }

  return {
    id: `rcp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    driver_name: data.driver_name || fallbackProfile?.driverName || '---',
    vehicle_license_plate:
      data.vehicle_license_plate || fallbackProfile?.vehicleLicensePlate || '---',
    order_id: data.order_id || '---',
    pickup: pickupAddress,
    dropoff: dropoffAddress,
    distance_display: data.distance_display || '0km',
    base_fee_display: data.base_fee_display || '0đ',
    addons_fee_display: data.addons_fee_display || '0đ',
    surcharge_fee_display: data.surcharge_fee_display || '0đ',
    discount_display: data.discount_display || '0đ',
    total_pay_display: data.total_pay_display || '0đ',
    printed_at: formatVietnamDateTime(),
    source,
    created_at_iso: new Date().toISOString(),
  };
}

export const SAMPLE_XANH_SM_JSON = JSON.stringify(
  {
    driver_name: 'Nguyễn Minh Tuấn',
    vehicle_license_plate: '30K-682.19',
    order_id: 'GSM-261215-8849201',
    paths: [
      {
        type: 'PICK UP',
        address: 'Sảnh T1, Ga đến Quốc nội Sân bay Nội Bài, Sóc Sơn, Hà Nội, Việt Nam',
      },
      {
        type: 'DROP OFF',
        address: '72 Lê Thánh Tôn, Bến Nghé, Quận 1, Hà Nội, Việt Nam',
      },
    ],
    distance_display: '26.4km',
    base_fee_display: '312.000đ',
    addons_fee_display: '15.000đ',
    surcharge_fee_display: '10.000đ',
    discount_display: '-20.000đ',
    total_pay_display: '317.000đ',
  },
  null,
  2
);
