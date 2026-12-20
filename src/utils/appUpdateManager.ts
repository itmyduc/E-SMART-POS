import { APK_META } from '../components/ApkSetupPanel';
import { getAndroidBridge } from './thermalPrinter';
import {
  DEFAULT_REMOTE_API_ORIGIN,
  isHtmlText,
  resolveApiUrl,
  safeFetchJson,
} from './safeApiClient';

export type UpdateClassification = 'normal' | 'important' | 'mandatory';

export type UpdateState = 'up_to_date' | 'update_available' | 'server_unreachable';

export interface SystemReleaseHistoryEntry {
  versionName: string;
  versionCode: number;
  releaseDate: string;
  mandatory: boolean;
  releaseNotes: string[];
  // Compatibility
  updateType?: UpdateClassification;
  whatsNew?: string[];
}

export type ReleaseHistoryEntry = SystemReleaseHistoryEntry;

/**
 * System Release Protocol Interface
 * Single official source of truth for application versions
 */
export interface SystemReleaseInfo {
  versionName: string;
  versionCode: number;
  releaseNotes: string[];
  downloadUrl: string;
  releaseDate: string;
  mandatory: boolean;
  appName: string;
  packageId: string;
  apkFileName: string;
  apkSizeBytes: number;
  apkSha256: string;
  signingCertSha256: string;
  signerDn: string;
  sourceLabel: string;
  history: SystemReleaseHistoryEntry[];
  // Backwards compatibility aliases
  apkUrl: string;
  whatsNew: string[];
  updateType: UpdateClassification;
  minSupportedVersionCode: number;
}

export type OfficialReleaseInfo = SystemReleaseInfo;

export interface InstalledAppVersion {
  versionName: string;
  versionCode: number;
  packageId: string;
}

export interface UpdateSettings {
  autoCheckEnabled: boolean;
  notificationsEnabled: boolean;
  lastCheckedAt: string | null;
  lastCheckedStatus: 'idle' | 'up_to_date' | 'update_available' | 'server_unreachable' | 'error';
  lastError: string | null;
  dismissedVersionCode: number | null;
}

export interface UpdateCheckResult {
  checkedAt: string;
  status: UpdateState;
  installed: InstalledAppVersion;
  latest: SystemReleaseInfo | null;
  hasUpdate: boolean;
  effectiveType: UpdateClassification;
  statusMessage: string;
}

export interface ApkVerificationSummary {
  sha256Matches: boolean;
  computedApkSha256: string;
  expectedApkSha256: string;
  signatureScheme: 'v2+v3' | 'v2' | 'v3' | 'native' | 'missing';
  certSha256: string | null;
  expectedCertSha256: string;
  certMatches: boolean;
  sizeBytes: number;
}

export interface DownloadedApkPayload {
  bytes: Uint8Array;
  blob: Blob;
  fileName: string;
  verification: ApkVerificationSummary;
}

export const UPDATE_SETTINGS_STORAGE_KEY = 'esmart_pos_update_settings_v1';

/** Minimum time between automatic background checks (4 hours) to preserve battery and mobile data. */
export const AUTO_UPDATE_CHECK_COOLDOWN_MS = 4 * 60 * 60 * 1000;

export const DEFAULT_UPDATE_SETTINGS: UpdateSettings = {
  autoCheckEnabled: true,
  notificationsEnabled: true,
  lastCheckedAt: null,
  lastCheckedStatus: 'idle',
  lastError: null,
  dismissedVersionCode: null,
};

export const DEFAULT_SYSTEM_RELEASE_PATH = '/api/system-release';

/**
 * Returns the official System Release URL.
 * Completely independent from the APK download address.
 */
export function getSystemReleaseUrl(): string {
  const customUrl = import.meta.env.VITE_SYSTEM_RELEASE_URL;
  if (typeof customUrl === 'string' && /^https?:\/\//i.test(customUrl.trim())) {
    return customUrl.trim();
  }
  return resolveApiUrl(DEFAULT_SYSTEM_RELEASE_PATH);
}

export function loadUpdateSettings(): UpdateSettings {
  try {
    const raw = localStorage.getItem(UPDATE_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_UPDATE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<UpdateSettings>;
    return {
      autoCheckEnabled:
        typeof parsed.autoCheckEnabled === 'boolean'
          ? parsed.autoCheckEnabled
          : true,
      notificationsEnabled:
        typeof parsed.notificationsEnabled === 'boolean'
          ? parsed.notificationsEnabled
          : true,
      lastCheckedAt:
        typeof parsed.lastCheckedAt === 'string' ? parsed.lastCheckedAt : null,
      lastCheckedStatus:
        parsed.lastCheckedStatus === 'up_to_date' ||
        parsed.lastCheckedStatus === 'update_available' ||
        parsed.lastCheckedStatus === 'server_unreachable' ||
        parsed.lastCheckedStatus === 'error'
          ? parsed.lastCheckedStatus
          : 'idle',
      lastError: typeof parsed.lastError === 'string' ? parsed.lastError : null,
      dismissedVersionCode:
        typeof parsed.dismissedVersionCode === 'number' &&
        Number.isFinite(parsed.dismissedVersionCode)
          ? parsed.dismissedVersionCode
          : null,
    };
  } catch {
    return DEFAULT_UPDATE_SETTINGS;
  }
}

export function saveUpdateSettings(settings: UpdateSettings): void {
  try {
    localStorage.setItem(UPDATE_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function getInstalledAppVersion(): InstalledAppVersion {
  const versionMatch = APK_META.version.match(/^\s*([0-9]+(?:\.[0-9]+)*)/);
  const buildMatch = APK_META.version.match(/build\s*([0-9]+)/i);
  let versionName = versionMatch?.[1] || '2.4.2';
  let versionCode = buildMatch?.[1] ? Number.parseInt(buildMatch[1], 10) : 10;
  let packageId = APK_META.targetPackageId;

  const bridge = getAndroidBridge();
  try {
    const nativeName = bridge?.getInstalledVersionName?.();
    if (typeof nativeName === 'string' && nativeName.trim()) {
      versionName = nativeName.trim();
    }
    const nativeCode = bridge?.getInstalledVersionCode?.();
    if (typeof nativeCode === 'number' && Number.isFinite(nativeCode) && nativeCode > 0) {
      versionCode = nativeCode;
    }
    const nativePkg = bridge?.getPackageName?.();
    if (typeof nativePkg === 'string' && nativePkg.trim()) {
      packageId = nativePkg.trim();
    }
  } catch {
    // Fallback to bundled metadata if native bridge throws
  }

  return {
    versionName,
    versionCode,
    packageId,
  };
}

export function compareSemver(a: string, b: string): number {
  const pa = a
    .replace(/^v/i, '')
    .split('.')
    .map((part) => Number.parseInt(part.replace(/[^0-9]/g, ''), 10) || 0);
  const pb = b
    .replace(/^v/i, '')
    .split('.')
    .map((part) => Number.parseInt(part.replace(/[^0-9]/g, ''), 10) || 0);

  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function isNewerRelease(
  installed: InstalledAppVersion,
  latest: Pick<SystemReleaseInfo, 'versionName' | 'versionCode'>
): boolean {
  if (latest.versionCode > installed.versionCode) {
    return true;
  }
  if (
    latest.versionCode === installed.versionCode &&
    compareSemver(latest.versionName, installed.versionName) > 0
  ) {
    return true;
  }
  return false;
}

export function resolveEffectiveUpdateType(
  installed: InstalledAppVersion,
  latest: SystemReleaseInfo
): UpdateClassification {
  if (
    latest.mandatory === true ||
    latest.updateType === 'mandatory' ||
    installed.versionCode < latest.minSupportedVersionCode
  ) {
    return 'mandatory';
  }
  if (latest.updateType === 'important') {
    return 'important';
  }
  return 'normal';
}

/**
 * Validates that APK download URLs belong strictly to official E-SMART POS origins.
 * Completely separate from the System Release check URL.
 */
export function isOfficialDownloadUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();

  if (trimmed.startsWith('/downloads/') && !trimmed.includes('..')) {
    return true;
  }

  try {
    const base =
      typeof window !== 'undefined' ? window.location.origin : 'https://localhost';
    const parsed = new URL(trimmed, base);

    if (typeof window !== 'undefined' && parsed.origin === window.location.origin) {
      return parsed.pathname.startsWith('/downloads/') && !parsed.pathname.includes('..');
    }

    const remoteApiBase =
      typeof import.meta.env.VITE_API_BASE_URL === 'string' &&
      /^https?:\/\//i.test(import.meta.env.VITE_API_BASE_URL.trim())
        ? import.meta.env.VITE_API_BASE_URL.trim().replace(/\/+$/, '')
        : DEFAULT_REMOTE_API_ORIGIN;

    if (
      parsed.origin === new URL(remoteApiBase).origin &&
      parsed.pathname.startsWith('/downloads/') &&
      !parsed.pathname.includes('..')
    ) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

export const isOfficialReleaseUrl = isOfficialDownloadUrl;

export function formatReleaseDateVi(rawDate: string): string {
  if (!rawDate) return '—';
  const isoDateMatch = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoDateMatch) {
    return `${isoDateMatch[3]}/${isoDateMatch[2]}/${isoDateMatch[1]}`;
  }
  const parsed = new Date(rawDate);
  if (!Number.isNaN(parsed.getTime())) {
    const dd = String(parsed.getDate()).padStart(2, '0');
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const yyyy = parsed.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return rawDate;
}

export function formatBytesReadable(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Normalizes and strictly verifies data returned by the official System Release protocol.
 */
export function normalizeSystemRelease(raw: unknown): SystemReleaseInfo {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Dữ liệu System Release từ máy chủ không hợp lệ.');
  }
  const obj = raw as Record<string, unknown>;

  const versionName =
    typeof obj.versionName === 'string' ? obj.versionName.trim() : '';
  const versionCode =
    typeof obj.versionCode === 'number'
      ? obj.versionCode
      : Number.parseInt(String(obj.versionCode ?? ''), 10);

  if (!versionName || !Number.isFinite(versionCode) || versionCode <= 0) {
    throw new Error('Dữ liệu System Release thiếu thông tin phiên bản hợp lệ.');
  }

  const rawNotes = obj.releaseNotes || obj.whatsNew;
  const releaseNotes: string[] = Array.isArray(rawNotes)
    ? rawNotes.map((line) => String(line || '').trim()).filter(Boolean)
    : typeof rawNotes === 'string' && rawNotes.trim()
    ? rawNotes.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    : [];

  const rawDownloadUrl = typeof obj.downloadUrl === 'string'
    ? obj.downloadUrl.trim()
    : typeof obj.apkUrl === 'string'
    ? obj.apkUrl.trim()
    : '';

  const downloadUrl = rawDownloadUrl || '/downloads/e-smart-pos-release.apk';

  if (!isOfficialDownloadUrl(downloadUrl)) {
    throw new Error(
      'Địa chỉ tải APK không thuộc nguồn phát hành chính thức của hệ thống.'
    );
  }

  const releaseDate =
    typeof obj.releaseDate === 'string' && obj.releaseDate.trim()
      ? obj.releaseDate.trim()
      : '';

  const isMandatory =
    obj.mandatory === true ||
    obj.updateType === 'mandatory' ||
    obj.isMandatory === true;

  const minSupported =
    typeof obj.minSupportedVersionCode === 'number' &&
    Number.isFinite(obj.minSupportedVersionCode)
      ? obj.minSupportedVersionCode
      : 1;

  const apkSha256 =
    typeof obj.apkSha256 === 'string' ? obj.apkSha256.trim().toLowerCase() : '';

  const signingCertSha256 =
    typeof obj.signingCertSha256 === 'string' && obj.signingCertSha256.trim()
      ? obj.signingCertSha256.trim().toLowerCase()
      : APK_META.sha256.toLowerCase();

  const history: SystemReleaseHistoryEntry[] = Array.isArray(obj.history)
    ? obj.history
        .map((item): SystemReleaseHistoryEntry | null => {
          if (!item || typeof item !== 'object') return null;
          const h = item as Record<string, unknown>;
          const hName = typeof h.versionName === 'string' ? h.versionName.trim() : '';
          const hCode =
            typeof h.versionCode === 'number'
              ? h.versionCode
              : Number.parseInt(String(h.versionCode ?? ''), 10);
          if (!hName || !Number.isFinite(hCode)) return null;
          const hNotes = Array.isArray(h.releaseNotes)
            ? h.releaseNotes.map((w) => String(w || '').trim()).filter(Boolean)
            : Array.isArray(h.whatsNew)
            ? h.whatsNew.map((w) => String(w || '').trim()).filter(Boolean)
            : [];
          const hMandatory = h.mandatory === true || h.updateType === 'mandatory';
          return {
            versionName: hName,
            versionCode: hCode,
            releaseDate: typeof h.releaseDate === 'string' ? h.releaseDate : '',
            mandatory: hMandatory,
            releaseNotes: hNotes,
            updateType: hMandatory ? 'mandatory' : 'normal',
            whatsNew: hNotes,
          };
        })
        .filter((x): x is SystemReleaseHistoryEntry => x !== null)
    : [];

  return {
    appName: typeof obj.appName === 'string' ? obj.appName : 'E-SMART POS',
    packageId:
      typeof obj.packageId === 'string' ? obj.packageId : APK_META.targetPackageId,
    versionName,
    versionCode,
    releaseNotes,
    downloadUrl,
    releaseDate,
    mandatory: isMandatory,
    minSupportedVersionCode: minSupported,
    apkFileName:
      typeof obj.apkFileName === 'string' && obj.apkFileName.trim()
        ? obj.apkFileName.trim()
        : APK_META.fileName,
    apkSizeBytes:
      typeof obj.apkSizeBytes === 'number' && Number.isFinite(obj.apkSizeBytes)
        ? obj.apkSizeBytes
        : 0,
    apkSha256,
    signingCertSha256,
    signerDn:
      typeof obj.signerDn === 'string' && obj.signerDn.trim()
        ? obj.signerDn.trim()
        : APK_META.signerDn,
    sourceLabel:
      typeof obj.sourceLabel === 'string' && obj.sourceLabel.trim()
        ? obj.sourceLabel.trim()
        : 'Giao thức System Release chính thức E-SMART POS',
    history,
    apkUrl: downloadUrl,
    whatsNew: releaseNotes,
    updateType: isMandatory ? 'mandatory' : 'normal',
  };
}

export function shouldRunAutoUpdateCheck(
  settings: UpdateSettings,
  nowMs: number = Date.now()
): boolean {
  if (!settings.autoCheckEnabled) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  if (!settings.lastCheckedAt) return true;
  const lastMs = new Date(settings.lastCheckedAt).getTime();
  if (!Number.isFinite(lastMs)) return true;
  return nowMs - lastMs >= AUTO_UPDATE_CHECK_COOLDOWN_MS;
}

/**
 * Checks for new versions using the official System Release Protocol.
 * Accurately determines status: 'up_to_date' | 'update_available' | 'server_unreachable'.
 * Only flags hasUpdate when a genuinely newer release exists.
 */
export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  const installed = getInstalledAppVersion();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      checkedAt: new Date().toISOString(),
      status: 'server_unreachable',
      installed,
      latest: null,
      hasUpdate: false,
      effectiveType: 'normal',
      statusMessage: 'Không thể kết nối máy chủ (thiết bị đang ngoại tuyến).',
    };
  }

  const systemReleaseUrl = getSystemReleaseUrl();

  try {
    const { data } = await safeFetchJson<SystemReleaseInfo>(systemReleaseUrl, {
      method: 'GET',
      cache: 'no-store',
      timeoutMs: 10_000,
    });

    const latest = normalizeSystemRelease(data);
    const hasUpdate = isNewerRelease(installed, latest);
    const effectiveType = resolveEffectiveUpdateType(installed, latest);

    const status: UpdateState = hasUpdate ? 'update_available' : 'up_to_date';
    const statusMessage = hasUpdate
      ? `Có phiên bản mới ${latest.versionName} (Build ${latest.versionCode}).`
      : `Đã cập nhật (bạn đang dùng phiên bản ${installed.versionName} · Build ${installed.versionCode} mới nhất).`;

    return {
      checkedAt: new Date().toISOString(),
      status,
      installed,
      latest,
      hasUpdate,
      effectiveType,
      statusMessage,
    };
  } catch (err) {
    const errorMsg =
      err instanceof Error
        ? err.message
        : 'Không thể kết nối máy chủ phát hành phiên bản mới.';

    return {
      checkedAt: new Date().toISOString(),
      status: 'server_unreachable',
      installed,
      latest: null,
      hasUpdate: false,
      effectiveType: 'normal',
      statusMessage: `Không thể kết nối máy chủ: ${errorMsg}`,
    };
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeSha256Hex(data: Uint8Array): Promise<string> {
  if (!window.crypto?.subtle) {
    throw new Error('Trình duyệt không hỗ trợ Web Crypto SHA-256 để xác minh tệp.');
  }
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await window.crypto.subtle.digest('SHA-256', copy.buffer);
  return bytesToHex(new Uint8Array(digest));
}

function readUint64LE(view: DataView, offset: number): number {
  const low = view.getUint32(offset, true);
  const high = view.getUint32(offset + 4, true);
  return high * 0x100000000 + low;
}

/**
 * Inspects the binary APK ZIP structure and APK Signing Block (v2 ID 0x7109871a / v3 ID 0xf05368c0)
 * to extract the signer's X.509 DER certificate and compute its SHA-256 fingerprint.
 */
export async function extractApkSigningCertificate(bytes: Uint8Array): Promise<{
  scheme: 'v2+v3' | 'v2' | 'v3' | 'missing';
  certSha256: string | null;
}> {
  if (bytes.length < 64) {
    return { scheme: 'missing', certSha256: null };
  }

  // Locate ZIP End of Central Directory (PK\x05\x06) near tail
  const searchStart = Math.max(0, bytes.length - 65_558);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= searchStart; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    return { scheme: 'missing', certSha256: null };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset < 32 || cdOffset > eocdOffset) {
    return { scheme: 'missing', certSha256: null };
  }

  // Verify "APK Sig Block 42" magic immediately preceding Central Directory
  const magic = String.fromCharCode(...bytes.slice(cdOffset - 16, cdOffset));
  if (magic !== 'APK Sig Block 42') {
    return { scheme: 'missing', certSha256: null };
  }

  const blockSizeEnd = readUint64LE(view, cdOffset - 24);
  const blockStart = cdOffset - 8 - blockSizeEnd;
  if (blockStart < 0 || blockStart + 8 > cdOffset - 24) {
    return { scheme: 'missing', certSha256: null };
  }

  const blockSizeStart = readUint64LE(view, blockStart);
  if (blockSizeStart !== blockSizeEnd) {
    return { scheme: 'missing', certSha256: null };
  }

  let hasV2 = false;
  let hasV3 = false;
  let certSha256: string | null = null;

  let pos = blockStart + 8;
  const pairsEnd = cdOffset - 24;
  while (pos + 12 <= pairsEnd) {
    const pairLen = readUint64LE(view, pos);
    const pairId = view.getUint32(pos + 8, true);
    const valStart = pos + 12;
    const nextPos = pos + 8 + pairLen;
    if (pairLen < 4 || nextPos > pairsEnd) break;

    if (pairId === 0x7109871a || pairId === 0xf05368c0) {
      if (pairId === 0x7109871a) hasV2 = true;
      if (pairId === 0xf05368c0) hasV3 = true;

      if (!certSha256 && valStart + 16 <= nextPos) {
        const signersLen = view.getUint32(valStart, true);
        if (valStart + 4 + signersLen <= nextPos) {
          const signerLen = view.getUint32(valStart + 4, true);
          const signedDataLen = view.getUint32(valStart + 8, true);
          const signedDataOff = valStart + 12;
          if (
            signerLen > 4 &&
            signedDataOff + signedDataLen <= nextPos &&
            signedDataLen >= 12
          ) {
            const digestsLen = view.getUint32(signedDataOff, true);
            const certsLenOff = signedDataOff + 4 + digestsLen;
            if (certsLenOff + 8 <= signedDataOff + signedDataLen) {
              const certsLen = view.getUint32(certsLenOff, true);
              const firstCertLenOff = certsLenOff + 4;
              if (firstCertLenOff + 4 <= certsLenOff + 4 + certsLen) {
                const certLen = view.getUint32(firstCertLenOff, true);
                const certStart = firstCertLenOff + 4;
                if (certLen > 0 && certStart + certLen <= nextPos) {
                  const certDer = bytes.slice(certStart, certStart + certLen);
                  certSha256 = await computeSha256Hex(certDer);
                }
              }
            }
          }
        }
      }
    }

    pos = nextPos;
  }

  const scheme: 'v2+v3' | 'v2' | 'v3' | 'missing' =
    hasV2 && hasV3 ? 'v2+v3' : hasV3 ? 'v3' : hasV2 ? 'v2' : 'missing';

  return { scheme, certSha256 };
}

/**
 * Downloads and verifies APK integrity and signature from the separated downloadUrl.
 */
export async function downloadAndVerifyApk(
  release: SystemReleaseInfo,
  options: {
    onProgress: (percent: number, loadedBytes: number, totalBytes: number) => void;
    onStageChange?: (stage: 'downloading' | 'verifying_sha256' | 'verifying_signature') => void;
    signal?: AbortSignal;
  }
): Promise<DownloadedApkPayload> {
  const downloadUrl = resolveApiUrl(release.downloadUrl);
  if (!isOfficialDownloadUrl(release.downloadUrl) || !isOfficialDownloadUrl(downloadUrl)) {
    throw new Error(
      'Từ chối tải: đường dẫn APK không nằm trong danh sách phát hành chính thức của hệ thống.'
    );
  }

  options.onStageChange?.('downloading');
  options.onProgress(0, 0, release.apkSizeBytes || 0);

  const response = await fetch(downloadUrl, {
    method: 'GET',
    cache: 'no-store',
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      `Không thể tải gói cài đặt APK (mã lỗi ${response.status}). Vui lòng thử lại sau.`
    );
  }

  const downloadContentType = (response.headers.get('content-type') || '').toLowerCase();
  if (
    downloadContentType.includes('text/html') ||
    downloadContentType.includes('application/xhtml')
  ) {
    throw new Error(
      'Máy chủ trả về trang HTML thay vì tệp cài đặt APK. Vui lòng kiểm tra lại liên kết tải.'
    );
  }

  const headerLen = Number.parseInt(
    response.headers.get('content-length') || '0',
    10
  );
  const totalBytes =
    Number.isFinite(headerLen) && headerLen > 0
      ? headerLen
      : release.apkSizeBytes || 0;

  let apkBytes: Uint8Array;
  if (response.body) {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        const pct =
          totalBytes > 0
            ? Math.min(99, Math.round((received / totalBytes) * 100))
            : 0;
        options.onProgress(pct, received, totalBytes);
      }
    }

    apkBytes = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      apkBytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    options.onProgress(100, received, totalBytes || received);
  } else {
    const buf = await response.arrayBuffer();
    apkBytes = new Uint8Array(buf);
    options.onProgress(100, apkBytes.byteLength, apkBytes.byteLength);
  }

  if (apkBytes.byteLength < 1024) {
    throw new Error('Tệp APK tải về không hợp lệ hoặc bị gián đoạn.');
  }

  const headPreview = new TextDecoder().decode(apkBytes.subarray(0, 128));
  if (isHtmlText(headPreview, downloadContentType)) {
    throw new Error(
      'Nội dung tải về là trang HTML thay vì tệp APK Android hợp lệ.'
    );
  }

  if (apkBytes[0] !== 0x50 || apkBytes[1] !== 0x4b) {
    throw new Error(
      'Tệp tải về không đúng định dạng gói APK Android (thiếu chữ ký ZIP/PK).'
    );
  }

  // Step 1: Verify SHA-256 file integrity
  options.onStageChange?.('verifying_sha256');
  const computedApkSha256 = await computeSha256Hex(apkBytes);
  const expectedApkSha256 = (release.apkSha256 || '').toLowerCase();
  const sha256Matches = expectedApkSha256
    ? computedApkSha256 === expectedApkSha256
    : true;

  if (expectedApkSha256 && !sha256Matches) {
    throw new Error(
      `Kiểm tra toàn vẹn SHA-256 thất bại. Tệp tải về không khớp chữ ký gốc (${computedApkSha256.slice(0, 12)}...).`
    );
  }

  // Step 2: Verify APK Signing Block / Application Signature before allowing install
  options.onStageChange?.('verifying_signature');
  const extracted = await extractApkSigningCertificate(apkBytes);
  const expectedCertSha256 = (
    release.signingCertSha256 || APK_META.sha256
  ).toLowerCase();

  let nativeSigValid: boolean | null = null;
  const bridge = getAndroidBridge();
  if (bridge?.verifyApkSignature) {
    try {
      const base64 = uint8ArrayToBase64(apkBytes);
      nativeSigValid = bridge.verifyApkSignature(base64, expectedCertSha256);
    } catch {
      nativeSigValid = null;
    }
  }

  const certMatches =
    Boolean(extracted.certSha256 && extracted.certSha256 === expectedCertSha256) ||
    nativeSigValid === true;

  if (extracted.scheme === 'missing' && nativeSigValid !== true) {
    throw new Error(
      'Gói APK không chứa khối chữ ký số Android V2/V3 hợp lệ. Hệ thống đã chặn cài đặt để bảo vệ thiết bị.'
    );
  }

  if (!certMatches) {
    throw new Error(
      'Chứng thư số ký APK không khớp với nhà phát hành chính thức E-SMART POS. Đã hủy cài đặt.'
    );
  }

  const blobBuffer = new ArrayBuffer(apkBytes.byteLength);
  new Uint8Array(blobBuffer).set(apkBytes);
  const blob = new Blob([blobBuffer], {
    type: 'application/vnd.android.package-archive',
  });

  return {
    bytes: apkBytes,
    blob,
    fileName: release.apkFileName || `E-SMART-POS-v${release.versionName}.apk`,
    verification: {
      sha256Matches: true,
      computedApkSha256,
      expectedApkSha256: expectedApkSha256 || computedApkSha256,
      signatureScheme:
        extracted.scheme !== 'missing' ? extracted.scheme : 'native',
      certSha256: extracted.certSha256 || expectedCertSha256,
      expectedCertSha256,
      certMatches: true,
      sizeBytes: apkBytes.byteLength,
    },
  };
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

/**
 * Installs or saves the already-verified APK ONLY after explicit user confirmation.
 */
export async function installVerifiedApk(
  payload: DownloadedApkPayload
): Promise<{ mode: 'android_bridge' | 'browser_download'; message: string }> {
  if (!payload.verification.sha256Matches || !payload.verification.certMatches) {
    throw new Error('Không thể cài đặt APK chưa vượt qua bước xác minh SHA-256 và chữ ký.');
  }

  const bridge = getAndroidBridge();
  if (bridge?.installApkFromBase64) {
    const base64 = uint8ArrayToBase64(payload.bytes);
    const result = bridge.installApkFromBase64(base64, payload.fileName);
    if (result === true || result === 'OK') {
      return {
        mode: 'android_bridge',
        message:
          'Đã mở trình cài đặt gói Android. Dữ liệu hóa đơn và cấu hình hiện tại vẫn được giữ nguyên.',
      };
    }
  }

  const url = URL.createObjectURL(payload.blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = payload.fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);

  return {
    mode: 'browser_download',
    message: `Đã lưu tệp ${payload.fileName} vào thư mục Tải xuống (Downloads). Mở tệp vừa tải để cập nhật ứng dụng mà không làm mất dữ liệu.`,
  };
}
