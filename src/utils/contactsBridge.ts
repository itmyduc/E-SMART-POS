import { getAndroidBridge } from './thermalPrinter';

export interface DeviceContact {
  id: string;
  name: string;
  phone?: string;
}

export type ContactsPermissionState =
  | 'granted'
  | 'denied'
  | 'prompt'
  | 'web_picker'
  | 'unsupported';

interface NavigatorContactsApi {
  select: (
    properties: Array<'name' | 'tel'>,
    options?: { multiple?: boolean }
  ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
  getProperties?: () => Promise<string[]>;
}

const CONTACTS_DENIED_FLAG_KEY = 'esmart_pos_contacts_denied_v1';

export const UNASSIGNED_PASSENGER_KEY = '__unassigned__';
export const UNASSIGNED_PASSENGER_LABEL = 'Chưa gán tên';
export const UNASSIGNED_COMPANY_KEY = '__no_company__';
export const UNASSIGNED_COMPANY_LABEL = 'Chưa gán công ty';

function getWebContactsApi(): NavigatorContactsApi | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { contacts?: NavigatorContactsApi };
  return typeof nav.contacts?.select === 'function' ? nav.contacts : null;
}

function readDeniedFlag(): boolean {
  try {
    return localStorage.getItem(CONTACTS_DENIED_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDeniedFlag(denied: boolean): void {
  try {
    if (denied) {
      localStorage.setItem(CONTACTS_DENIED_FLAG_KEY, '1');
    } else {
      localStorage.removeItem(CONTACTS_DENIED_FLAG_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * Checks Contacts permission state WITHOUT prompting the user.
 */
export function getContactsPermissionState(): ContactsPermissionState {
  const bridge = getAndroidBridge();
  if (bridge?.hasContactsPermission) {
    try {
      if (bridge.hasContactsPermission()) {
        writeDeniedFlag(false);
        return 'granted';
      }
      return readDeniedFlag() ? 'denied' : 'prompt';
    } catch {
      return readDeniedFlag() ? 'denied' : 'prompt';
    }
  }

  if (bridge?.requestContactsPermission) {
    return readDeniedFlag() ? 'denied' : 'prompt';
  }

  if (getWebContactsApi()) {
    return 'web_picker';
  }

  return 'unsupported';
}

/**
 * Requests Android READ_CONTACTS permission strictly after explicit user action.
 * Never edits, adds, or deletes contacts.
 */
export function requestContactsPermission(): {
  state: ContactsPermissionState;
  granted: boolean;
  message: string;
} {
  const bridge = getAndroidBridge();
  if (!bridge?.requestContactsPermission) {
    const fallbackState = getWebContactsApi() ? 'web_picker' : 'unsupported';
    return {
      state: fallbackState,
      granted: false,
      message:
        fallbackState === 'web_picker'
          ? 'Thiết bị hỗ trợ chọn danh bạ trực tiếp qua trình duyệt. Hãy bấm "Mở danh bạ trình duyệt" khi chọn người đi.'
          : 'Thiết bị / trình duyệt hiện tại chưa hỗ trợ đọc danh bạ tự động. Bạn vẫn có thể nhập tên người đi thủ công.',
    };
  }

  try {
    const grantedNow = Boolean(bridge.requestContactsPermission());
    if (grantedNow) {
      writeDeniedFlag(false);
      return {
        state: 'granted',
        granted: true,
        message: 'Đã cấp quyền đọc danh bạ (chỉ đọc) thành công.',
      };
    }

    const verifiedAfter = bridge.hasContactsPermission
      ? Boolean(bridge.hasContactsPermission())
      : false;

    if (verifiedAfter) {
      writeDeniedFlag(false);
      return {
        state: 'granted',
        granted: true,
        message: 'Đã cấp quyền đọc danh bạ (chỉ đọc) thành công.',
      };
    }

    writeDeniedFlag(true);
    return {
      state: 'denied',
      granted: false,
      message:
        'Chưa được cấp quyền danh bạ. Nếu bạn đã từ chối trước đó, hãy bật lại trong Cài đặt → Ứng dụng → E-SMART POS → Quyền → Danh bạ.',
    };
  } catch {
    return {
      state: 'denied',
      granted: false,
      message:
        'Không thể mở hộp thoại xin quyền danh bạ. Bạn vẫn có thể nhập tên người đi thủ công.',
    };
  }
}

export function clearContactsDeniedFlag(): void {
  writeDeniedFlag(false);
}

/**
 * Loads contacts read-only from the Android native bridge when READ_CONTACTS is granted.
 * Returns an empty list safely if permission is not granted or unavailable.
 */
export function loadAndroidContacts(): DeviceContact[] {
  const bridge = getAndroidBridge();
  if (!bridge?.getContacts) return [];
  if (bridge.hasContactsPermission) {
    try {
      if (!bridge.hasContactsPermission()) return [];
    } catch {
      return [];
    }
  }

  try {
    const raw = bridge.getContacts();
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const seen = new Set<string>();
    const results: DeviceContact[] = [];

    for (let i = 0; i < parsed.length; i++) {
      const entry = parsed[i] as Record<string, unknown> | null;
      if (!entry || typeof entry !== 'object') continue;
      const name = String(entry.name || '').trim();
      if (!name) continue;
      const phoneRaw = entry.phone ? String(entry.phone).trim() : '';
      const id = String(entry.id || `c_${i}_${name}`).trim();
      const dedupKey = `${name.toLowerCase()}|${phoneRaw.replace(/\s+/g, '')}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      results.push({
        id,
        name,
        phone: phoneRaw || undefined,
      });
    }

    return results.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  } catch {
    return [];
  }
}

/**
 * Opens the browser Contact Picker API (Android Chrome) strictly on explicit user tap.
 */
export async function pickContactFromWebApi(): Promise<DeviceContact | null> {
  const api = getWebContactsApi();
  if (!api) return null;
  try {
    const picked = await api.select(['name', 'tel'], { multiple: false });
    if (!Array.isArray(picked) || picked.length === 0) return null;
    const first = picked[0];
    const name = (first.name?.[0] || '').trim();
    const phone = (first.tel?.[0] || '').trim();
    if (!name && !phone) return null;
    return {
      id: `web_${Date.now()}`,
      name: name || phone,
      phone: phone || undefined,
    };
  } catch {
    return null;
  }
}

export function canOpenAndroidAppSettings(): boolean {
  const bridge = getAndroidBridge();
  return typeof bridge?.openAppSettings === 'function';
}

export function openDeviceAppSettings(): boolean {
  const bridge = getAndroidBridge();
  if (!bridge?.openAppSettings) return false;
  try {
    return Boolean(bridge.openAppSettings());
  } catch {
    return false;
  }
}

/**
 * Normalizes passenger display name for case-insensitive Vietnamese grouping.
 * Empty/missing names map to UNASSIGNED_PASSENGER_KEY.
 */
export function normalizePassengerKey(name?: string): string {
  const trimmed = (name || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return UNASSIGNED_PASSENGER_KEY;
  return trimmed.toLocaleLowerCase('vi');
}

export function cleanPassengerName(name?: string): string | undefined {
  const trimmed = (name || '').trim().replace(/\s+/g, ' ');
  return trimmed.length > 0 ? trimmed.slice(0, 80) : undefined;
}

export function getPassengerInitials(name?: string): string {
  const cleaned = cleanPassengerName(name);
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Normalizes company display name for case-insensitive Vietnamese grouping.
 * Empty/missing names map to UNASSIGNED_COMPANY_KEY.
 */
export function normalizeCompanyKey(name?: string): string {
  const trimmed = (name || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return UNASSIGNED_COMPANY_KEY;
  return trimmed.toLocaleLowerCase('vi');
}

export function cleanCompanyName(name?: string): string | undefined {
  const trimmed = (name || '').trim().replace(/\s+/g, ' ');
  return trimmed.length > 0 ? trimmed.slice(0, 120) : undefined;
}

export function getCompanyInitials(name?: string): string {
  const cleaned = cleanCompanyName(name);
  if (!cleaned) return 'CT';
  const skip = new Set(['công', 'ty', 'tnhh', 'cp', 'cổ', 'phần', 'mtv', 'tm', 'dv']);
  const parts = cleaned
    .split(/\s+/)
    .filter(Boolean)
    .filter((p) => !skip.has(p.toLocaleLowerCase('vi')));
  const pool = parts.length > 0 ? parts : cleaned.split(/\s+/).filter(Boolean);
  if (pool.length === 1) return pool[0].slice(0, 2).toUpperCase();
  return `${pool[0][0]}${pool[pool.length - 1][0]}`.toUpperCase();
}
