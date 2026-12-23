import {
  DriverProfile,
  PaperWidth,
  PassengerEntry,
  ReceiptData,
} from '../types/receipt';
import { sanitizePassengerDirectory } from './passengerDirectory';
import {
  APP_STORAGE_FOLDER,
  BACKUP_DATABASE_SUBFOLDER,
  BACKUP_IMAGES_SUBFOLDER,
  BACKUP_INFO_FILE,
  BACKUP_SUBFOLDER,
  DEFAULT_BACKUP_FOLDER_LABEL,
  LEGACY_STORAGE_FOLDER,
  formatBackupFolderLabel,
  normalizeLegacyBackupFolderLabel,
} from './storagePaths';
import { getAndroidBridge, renderReceiptToCanvas } from './thermalPrinter';
import { PaymentQrProfile } from './vietqr';

export type BackupIntervalDays = 1 | 3 | 7 | 30;
export type BackupRetentionCount = 7 | 15 | 30;
export type BackupTriggerType =
  | 'manual'
  | 'scheduled'
  | 'data_change'
  | 'overdue_resume';

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  type:
    | 'receipt_created'
    | 'receipt_printed'
    | 'profile_updated'
    | 'payment_updated'
    | 'passenger_updated'
    | 'backup_manual'
    | 'backup_auto'
    | 'restore';
  summary: string;
}

export interface BackupSettings {
  enabled: boolean;
  intervalDays: BackupIntervalDays;
  retentionCount: BackupRetentionCount;
  folderLabel: string;
  passwordProtected: boolean;
  lastBackupAt: string | null;
  lastDataChangedAt: string | null;
  lastTrigger: BackupTriggerType | null;
  lastStatus: 'idle' | 'running' | 'success' | 'error';
  lastError: string | null;
}

export const DEFAULT_BACKUP_SETTINGS: BackupSettings = {
  enabled: true,
  intervalDays: 1,
  retentionCount: 15,
  folderLabel: DEFAULT_BACKUP_FOLDER_LABEL,
  passwordProtected: false,
  lastBackupAt: null,
  lastDataChangedAt: null,
  lastTrigger: null,
  lastStatus: 'idle',
  lastError: null,
};

export interface BackupDataBody {
  history: ReceiptData[];
  passengerDirectory?: PassengerEntry[];
  driverProfile: DriverProfile;
  paymentProfile: PaymentQrProfile;
  activityLog: ActivityLogEntry[];
  imageFiles: Record<string, string>;
  extraSettings: {
    paperWidth: PaperWidth;
  };
}

export interface PlainBackupEnvelope {
  app: string;
  schemaVersion: 2;
  backupId: string;
  fileName: string;
  createdAt: string;
  trigger: BackupTriggerType;
  encrypted: false;
  checksumSha256: string;
  data: BackupDataBody;
}

export interface EncryptedBackupEnvelope {
  app: string;
  schemaVersion: 2;
  backupId: string;
  fileName: string;
  createdAt: string;
  trigger: BackupTriggerType;
  encrypted: true;
  algorithm: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  checksumSha256: string;
}

export interface BackupRecord {
  id: string;
  fileName: string;
  createdAt: string;
  trigger: BackupTriggerType;
  receiptCount: number;
  imageCount: number;
  byteSize: number;
  encrypted: boolean;
  checksumSha256: string;
  jsonText: string;
  writtenToDeviceFolder: boolean;
}

export interface StoredImageRecord {
  path: string; // e.g. Images/invoice_xxx.jpg
  receiptId: string;
  mimeType: 'image/jpeg';
  byteSize: number;
  createdAt: string;
  blob: Blob;
}

export interface BackupInfoJson {
  app: string;
  schemaVersion: 2;
  folderPath: string;
  updatedAt: string;
  totalBackups: number;
  totalBytes: number;
  backups: Array<{
    id: string;
    fileName: string;
    relativePath: string;
    createdAt: string;
    trigger: BackupTriggerType;
    receiptCount: number;
    imageCount: number;
    byteSize: number;
    encrypted: boolean;
    checksumSha256: string;
  }>;
}

interface FsHandlePermissionDescriptor {
  mode?: 'read' | 'readwrite';
}

export interface DirectoryHandleLike {
  name: string;
  kind: 'directory';
  getDirectoryHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<DirectoryHandleLike>;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<FileHandleLike>;
  removeEntry: (name: string) => Promise<void>;
  values?: () => AsyncIterable<DirectoryHandleLike | FileHandleLike>;
  queryPermission?: (
    descriptor?: FsHandlePermissionDescriptor
  ) => Promise<PermissionState>;
  requestPermission?: (
    descriptor?: FsHandlePermissionDescriptor
  ) => Promise<PermissionState>;
}

interface FileHandleLike {
  name: string;
  kind?: 'file' | 'directory';
  getFile: () => Promise<File>;
  createWritable: () => Promise<{
    write: (data: Blob | string) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

const BACKUP_SETTINGS_KEY = 'xanhsm_pos_backup_settings_v1';
const ACTIVITY_LOG_KEY = 'xanhsm_pos_activity_log_v1';
const DB_NAME = 'xanhsm_pos_backup_db';
const DB_VERSION = 1;
const STORE_BACKUPS = 'backups';
const STORE_IMAGES = 'images';
const STORE_HANDLES = 'handles';
const HANDLE_KEY = 'backup_root_dir';

// Keep session encryption password strictly in memory (never in localStorage)
let sessionEncryptionPassword: string | null = null;

export function setSessionBackupPassword(password: string | null): void {
  sessionEncryptionPassword = password && password.length > 0 ? password : null;
}

export function getSessionBackupPassword(): string | null {
  return sessionEncryptionPassword;
}

export function loadBackupSettings(): BackupSettings {
  try {
    const raw = localStorage.getItem(BACKUP_SETTINGS_KEY);
    if (!raw) return DEFAULT_BACKUP_SETTINGS;
    const merged = { ...DEFAULT_BACKUP_SETTINGS, ...JSON.parse(raw) };
    return {
      ...merged,
      folderLabel: normalizeLegacyBackupFolderLabel(merged.folderLabel),
    };
  } catch {
    return DEFAULT_BACKUP_SETTINGS;
  }
}

export function saveBackupSettings(settings: BackupSettings): void {
  try {
    localStorage.setItem(BACKUP_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActivityLog(): ActivityLogEntry[] {
  try {
    const raw = localStorage.getItem(ACTIVITY_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendActivityLog(
  type: ActivityLogEntry['type'],
  summary: string
): ActivityLogEntry[] {
  const entry: ActivityLogEntry = {
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    type,
    summary,
  };
  const next = [entry, ...loadActivityLog()].slice(0, 100);
  try {
    localStorage.setItem(ACTIVITY_LOG_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isDirectoryPickerSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    typeof (window as Window & { showDirectoryPicker?: unknown })
      .showDirectoryPicker === 'function'
  );
}

function openBackupDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Trình duyệt không hỗ trợ IndexedDB để lưu bản sao lưu.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BACKUPS)) {
        db.createObjectStore(STORE_BACKUPS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_IMAGES)) {
        db.createObjectStore(STORE_IMAGES, { keyPath: 'path' });
      }
      if (!db.objectStoreNames.contains(STORE_HANDLES)) {
        db.createObjectStore(STORE_HANDLES);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error || new Error('Không thể mở kho lưu trữ sao lưu nội bộ.'));
  });
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openBackupDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut<T>(
  storeName: string,
  value: T,
  key?: IDBValidKey
): Promise<void> {
  const db = await openBackupDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = key !== undefined ? store.put(value, key) : store.put(value);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(
  storeName: string,
  key: IDBValidKey
): Promise<T | undefined> {
  const db = await openBackupDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbDelete(storeName: string, key: IDBValidKey): Promise<void> {
  const db = await openBackupDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function listBackupRecords(): Promise<BackupRecord[]> {
  try {
    const rows = await idbGetAll<BackupRecord>(STORE_BACKUPS);
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export async function listStoredImages(): Promise<StoredImageRecord[]> {
  try {
    const rows = await idbGetAll<StoredImageRecord>(STORE_IMAGES);
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export async function getSavedDirectoryHandle(): Promise<DirectoryHandleLike | null> {
  try {
    const handle = await idbGet<DirectoryHandleLike>(STORE_HANDLES, HANDLE_KEY);
    return handle || null;
  } catch {
    return null;
  }
}

export async function pickAndSaveBackupDirectory(): Promise<DirectoryHandleLike> {
  const picker = (
    window as Window & {
      showDirectoryPicker?: (opts?: {
        id?: string;
        mode?: 'read' | 'readwrite';
        startIn?: string;
      }) => Promise<DirectoryHandleLike>;
    }
  ).showDirectoryPicker;

  if (!picker) {
    throw new Error(
      'Trình duyệt / WebView này chưa hỗ trợ chọn thư mục trực tiếp (Storage Access Framework).'
    );
  }

  let handle: DirectoryHandleLike;
  try {
    handle = await picker({
      id: 'xanhsm-pos-backup',
      mode: 'readwrite',
      startIn: 'documents',
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Bạn đã hủy thao tác chọn thư mục.');
    }
    if (err instanceof Error && err.name === 'SecurityError') {
      throw new Error(
        'Trình duyệt đang chặn chọn thư mục khi chạy trong khung nhúng (iframe). Hãy mở ứng dụng ở tab trình duyệt riêng hoặc dùng nút Khôi phục dữ liệu / Tải về file JSON.'
      );
    }
    handle = await picker({ mode: 'readwrite' });
  }

  await idbPut(STORE_HANDLES, handle, HANDLE_KEY);
  return handle;
}

async function ensureFolderPermission(
  handle: DirectoryHandleLike,
  allowPrompt: boolean
): Promise<boolean> {
  if (!handle.queryPermission) return true;
  const current = await handle.queryPermission({ mode: 'readwrite' });
  if (current === 'granted') return true;
  if (!allowPrompt || !handle.requestPermission) return false;
  const requested = await handle.requestPermission({ mode: 'readwrite' });
  return requested === 'granted';
}

export interface SystemStoragePermissionState {
  folderLinked: boolean;
  folderName: string | null;
  folderPermission: 'granted' | 'prompt' | 'denied' | 'unsupported';
  androidBridgeAvailable: boolean;
  androidStorageGranted: boolean | null;
}

export async function querySystemStoragePermission(): Promise<SystemStoragePermissionState> {
  const bridge = getAndroidBridge();
  const androidBridgeAvailable = Boolean(bridge);
  const androidStorageGranted = bridge?.hasStoragePermission
    ? bridge.hasStoragePermission()
    : null;

  const handle = await getSavedDirectoryHandle();
  if (!handle) {
    return {
      folderLinked: false,
      folderName: null,
      folderPermission: isDirectoryPickerSupported() ? 'prompt' : 'unsupported',
      androidBridgeAvailable,
      androidStorageGranted,
    };
  }

  let folderPermission: 'granted' | 'prompt' | 'denied' | 'unsupported' =
    'granted';
  if (handle.queryPermission) {
    try {
      folderPermission = await handle.queryPermission({ mode: 'readwrite' });
    } catch {
      folderPermission = 'prompt';
    }
  }

  return {
    folderLinked: true,
    folderName: handle.name,
    folderPermission,
    androidBridgeAvailable,
    androidStorageGranted,
  };
}

export async function requestSystemFolderReadWritePermission(): Promise<{
  granted: boolean;
  folderName?: string;
  message: string;
}> {
  const bridge = getAndroidBridge();
  if (bridge?.requestStoragePermission) {
    const grantedNow = bridge.requestStoragePermission();
    return {
      granted: grantedNow,
      message: grantedNow
        ? 'Ứng dụng Android đã có quyền đọc và ghi tệp vào bộ nhớ máy.'
        : 'Đã gửi hộp thoại xin quyền bộ nhớ Android. Vui lòng chọn "Cho phép" rồi nhấn kiểm tra lại.',
    };
  }

  const existing = await getSavedDirectoryHandle();
  if (existing && existing.requestPermission) {
    try {
      const state = await existing.requestPermission({ mode: 'readwrite' });
      if (state === 'granted') {
        return {
          granted: true,
          folderName: existing.name,
          message: `Đã cấp quyền đọc & ghi cho thư mục "${existing.name}".`,
        };
      }
    } catch {
      // Fall through to directory picker
    }
  }

  if (!isDirectoryPickerSupported()) {
    return {
      granted: false,
      message:
        'Trình duyệt / WebView hiện tại không hỗ trợ chọn thư mục SAF trực tiếp; ứng dụng vẫn cho phép tải về và nhập file JSON bình thường.',
    };
  }

  const handle = await pickAndSaveBackupDirectory();
  const ok = await ensureFolderPermission(handle, true);
  return {
    granted: ok,
    folderName: handle.name,
    message: ok
      ? `Đã cấp quyền đọc & ghi cho thư mục "${formatBackupFolderLabel(handle.name)}".`
      : 'Bạn chưa cấp quyền ghi cho thư mục vừa chọn.',
  };
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function sha256Hex(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', toArrayBuffer(encoded));
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback FNV-1a hex if subtle crypto unavailable
  let hash = 0x811c9dc5;
  for (let i = 0; i < encoded.length; i++) {
    hash ^= encoded[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

async function deriveAesKey(
  password: string,
  salt: Uint8Array,
  iterations = 100000
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(enc.encode(password)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptTextAesGcm(
  plainText: string,
  password: string
): Promise<{
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  iterations: number;
}> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Thiết bị không hỗ trợ mã hóa AES-GCM (Web Crypto API).');
  }
  const iterations = 100000;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt, iterations);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(new TextEncoder().encode(plainText))
  );
  return {
    saltBase64: toBase64(salt),
    ivBase64: toBase64(iv),
    ciphertextBase64: toBase64(new Uint8Array(cipherBuffer)),
    iterations,
  };
}

async function decryptTextAesGcm(
  envelope: EncryptedBackupEnvelope,
  password: string
): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Thiết bị không hỗ trợ giải mã AES-GCM (Web Crypto API).');
  }
  const salt = fromBase64(envelope.saltBase64);
  const iv = fromBase64(envelope.ivBase64);
  const ciphertext = fromBase64(envelope.ciphertextBase64);
  const key = await deriveAesKey(password, salt, envelope.iterations || 100000);
  try {
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext)
    );
    return new TextDecoder().decode(plainBuffer);
  } catch {
    throw new Error('Mật khẩu giải mã không đúng hoặc tệp sao lưu đã bị hỏng.');
  }
}

function makeReceiptImagePath(receipt: ReceiptData, index: number): string {
  const safeToken = (receipt.order_id || receipt.id || `00${index + 1}`)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 32);
  const suffix = receipt.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(-6);
  return `Images/invoice_${safeToken || 'item'}_${suffix || index}.jpg`;
}

async function renderReceiptToJpegBlob(
  receipt: ReceiptData,
  profile: DriverProfile,
  paperWidth: PaperWidth,
  paymentProfile: PaymentQrProfile
): Promise<Blob> {
  const canvas = await renderReceiptToCanvas(
    receipt,
    profile,
    paperWidth,
    paymentProfile,
    'logo_thermal'
  );
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Không thể tạo tệp ảnh hóa đơn JPEG.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      0.88
    );
  });
}

function formatBackupFileName(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `backup_${y}-${m}-${d}_${hh}-${mm}-${ss}.json`;
}

export async function buildBackupInfoJson(
  records: BackupRecord[],
  folderPath: string
): Promise<BackupInfoJson> {
  const totalBytes = records.reduce((sum, r) => sum + r.byteSize, 0);
  return {
    app: 'E-SMART POS',
    schemaVersion: 2,
    folderPath,
    updatedAt: new Date().toISOString(),
    totalBackups: records.length,
    totalBytes,
    backups: records.map((r) => ({
      id: r.id,
      fileName: r.fileName,
      relativePath: `Database/${r.fileName}`,
      createdAt: r.createdAt,
      trigger: r.trigger,
      receiptCount: r.receiptCount,
      imageCount: r.imageCount,
      byteSize: r.byteSize,
      encrypted: r.encrypted,
      checksumSha256: r.checksumSha256,
    })),
  };
}

interface ResolvedBackupDirs {
  backupDir: DirectoryHandleLike;
  databaseDir: DirectoryHandleLike;
  imagesDir: DirectoryHandleLike;
}

async function resolveBackupSubdirs(
  rootHandle: DirectoryHandleLike,
  options: { create?: boolean } = {}
): Promise<ResolvedBackupDirs> {
  const create = options.create ?? true;
  if (rootHandle.name === LEGACY_STORAGE_FOLDER) {
    throw new Error(
      `Thư mục đang liên kết là thư mục cũ "${LEGACY_STORAGE_FOLDER}". Vui lòng chọn thư mục cha (như Documents) hoặc "${APP_STORAGE_FOLDER}" để lưu dữ liệu mới.`
    );
  }

  let backupDir = rootHandle;
  if (rootHandle.name !== BACKUP_SUBFOLDER) {
    if (rootHandle.name === APP_STORAGE_FOLDER) {
      backupDir = await rootHandle.getDirectoryHandle(BACKUP_SUBFOLDER, {
        create,
      });
    } else {
      const appDir = await rootHandle.getDirectoryHandle(APP_STORAGE_FOLDER, {
        create,
      });
      backupDir = await appDir.getDirectoryHandle(BACKUP_SUBFOLDER, { create });
    }
  }
  const databaseDir = await backupDir.getDirectoryHandle(
    BACKUP_DATABASE_SUBFOLDER,
    { create }
  );
  const imagesDir = await backupDir.getDirectoryHandle(
    BACKUP_IMAGES_SUBFOLDER,
    { create }
  );
  return { backupDir, databaseDir, imagesDir };
}

/**
 * Strictly read-only lookup for legacy XanhSM_POS/Backup/{Database,Images}.
 * Never creates, moves, overwrites, or deletes any legacy file or folder.
 */
async function resolveLegacyBackupSubdirs(
  rootHandle: DirectoryHandleLike
): Promise<{
  backupDir: DirectoryHandleLike;
  databaseDir: DirectoryHandleLike | null;
  imagesDir: DirectoryHandleLike | null;
} | null> {
  try {
    let legacyAppDir: DirectoryHandleLike;
    if (rootHandle.name === LEGACY_STORAGE_FOLDER) {
      legacyAppDir = rootHandle;
    } else {
      legacyAppDir = await rootHandle.getDirectoryHandle(
        LEGACY_STORAGE_FOLDER,
        { create: false }
      );
    }
    const backupDir = await legacyAppDir.getDirectoryHandle(BACKUP_SUBFOLDER, {
      create: false,
    });
    let databaseDir: DirectoryHandleLike | null = null;
    let imagesDir: DirectoryHandleLike | null = null;
    try {
      databaseDir = await backupDir.getDirectoryHandle(
        BACKUP_DATABASE_SUBFOLDER,
        { create: false }
      );
    } catch {
      databaseDir = null;
    }
    try {
      imagesDir = await backupDir.getDirectoryHandle(BACKUP_IMAGES_SUBFOLDER, {
        create: false,
      });
    } catch {
      imagesDir = null;
    }
    return { backupDir, databaseDir, imagesDir };
  } catch {
    return null;
  }
}

async function writeTextFile(
  dir: DirectoryHandleLike,
  fileName: string,
  content: string
): Promise<void> {
  const fh = await dir.getFileHandle(fileName, { create: true });
  const writable = await fh.createWritable();
  await writable.write(content);
  await writable.close();
}

async function writeBlobFileIfMissing(
  dir: DirectoryHandleLike,
  fileName: string,
  blob: Blob
): Promise<void> {
  try {
    await dir.getFileHandle(fileName, { create: false });
    return; // Image file already exists; avoid redundant writes
  } catch {
    const fh = await dir.getFileHandle(fileName, { create: true });
    const writable = await fh.createWritable();
    await writable.write(blob);
    await writable.close();
  }
}

export async function createBackupSnapshot(params: {
  history: ReceiptData[];
  passengerDirectory?: PassengerEntry[];
  driverProfile: DriverProfile;
  paymentProfile: PaymentQrProfile;
  paperWidth: PaperWidth;
  settings: BackupSettings;
  trigger: BackupTriggerType;
  allowFolderPermissionPrompt?: boolean;
}): Promise<{
  record: BackupRecord;
  writtenToDeviceFolder: boolean;
  prunedIds: string[];
}> {
  const {
    history,
    passengerDirectory,
    driverProfile,
    paymentProfile,
    paperWidth,
    settings,
    trigger,
    allowFolderPermissionPrompt = false,
  } = params;

  const now = new Date();
  const createdAt = now.toISOString();
  const backupId = `bkp_${now.getTime()}`;
  const fileName = formatBackupFileName(now);

  // 1. Render and store separate JPEG receipt images into IndexedDB Images store (only if missing)
  const existingImages = await listStoredImages();
  const existingImageMap = new Map(existingImages.map((img) => [img.path, img]));
  const imageFiles: Record<string, string> = {};
  const newlyRenderedImages: StoredImageRecord[] = [];

  for (let i = 0; i < history.length; i++) {
    const item = history[i];
    const relPath = makeReceiptImagePath(item, i);
    imageFiles[item.id] = relPath;

    if (!existingImageMap.has(relPath)) {
      try {
        const jpegBlob = await renderReceiptToJpegBlob(
          item,
          driverProfile,
          paperWidth,
          paymentProfile
        );
        const rec: StoredImageRecord = {
          path: relPath,
          receiptId: item.id,
          mimeType: 'image/jpeg',
          byteSize: jpegBlob.size,
          createdAt,
          blob: jpegBlob,
        };
        await idbPut(STORE_IMAGES, rec);
        existingImageMap.set(relPath, rec);
        newlyRenderedImages.push(rec);
      } catch {
        // Keep metadata even if an individual canvas render fails
      }
    }
  }

  // 2. Append activity log entry for this backup
  const logSummary =
    trigger === 'manual'
      ? `Sao lưu thủ công ${history.length} biên lai (${fileName})`
      : `Sao lưu tự động ${history.length} biên lai (${fileName})`;
  const activityLog = appendActivityLog(
    trigger === 'manual' ? 'backup_manual' : 'backup_auto',
    logSummary
  );

  // 3. Assemble JSON data body (NO base64 images inside JSON!)
  const dataBody: BackupDataBody = {
    history,
    ...(Array.isArray(passengerDirectory) && passengerDirectory.length > 0
      ? { passengerDirectory }
      : {}),
    driverProfile,
    paymentProfile,
    activityLog,
    imageFiles,
    extraSettings: {
      paperWidth,
    },
  };

  const canonicalDataJson = JSON.stringify(dataBody);
  const checksumSha256 = await sha256Hex(canonicalDataJson);

  let jsonText = '';
  let isEncrypted = false;
  const activePassword = settings.passwordProtected
    ? getSessionBackupPassword()
    : null;

  if (settings.passwordProtected && !activePassword) {
    throw new Error(
      'Chế độ bảo vệ bằng mật khẩu đang bật. Vui lòng nhập mật khẩu trong mục Sao lưu để mã hóa tệp.'
    );
  }

  if (settings.passwordProtected && activePassword) {
    const enc = await encryptTextAesGcm(canonicalDataJson, activePassword);
    const envelope: EncryptedBackupEnvelope = {
      app: 'E-SMART POS',
      schemaVersion: 2,
      backupId,
      fileName,
      createdAt,
      trigger,
      encrypted: true,
      algorithm: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations: enc.iterations,
      saltBase64: enc.saltBase64,
      ivBase64: enc.ivBase64,
      ciphertextBase64: enc.ciphertextBase64,
      checksumSha256,
    };
    jsonText = JSON.stringify(envelope, null, 2);
    isEncrypted = true;
  } else {
    const envelope: PlainBackupEnvelope = {
      app: 'E-SMART POS',
      schemaVersion: 2,
      backupId,
      fileName,
      createdAt,
      trigger,
      encrypted: false,
      checksumSha256,
      data: dataBody,
    };
    jsonText = JSON.stringify(envelope, null, 2);
  }

  const byteSize = new TextEncoder().encode(jsonText).byteLength;

  // 4. Write to device folder (if user granted SAF / showDirectoryPicker handle)
  let writtenToDeviceFolder = false;
  const dirHandle = await getSavedDirectoryHandle();
  if (dirHandle) {
    try {
      const granted = await ensureFolderPermission(
        dirHandle,
        allowFolderPermissionPrompt
      );
      if (granted) {
        const { backupDir, databaseDir, imagesDir } =
          await resolveBackupSubdirs(dirHandle);
        await writeTextFile(databaseDir, fileName, jsonText);

        for (const rec of existingImageMap.values()) {
          const shortName = rec.path.replace(/^Images\//, '');
          await writeBlobFileIfMissing(imagesDir, shortName, rec.blob);
        }

        const existingRecords = await listBackupRecords();
        const combinedForInfo = [
          {
            id: backupId,
            fileName,
            createdAt,
            trigger,
            receiptCount: history.length,
            imageCount: Object.keys(imageFiles).length,
            byteSize,
            encrypted: isEncrypted,
            checksumSha256,
            jsonText,
            writtenToDeviceFolder: true,
          },
          ...existingRecords,
        ].slice(0, settings.retentionCount);

        const infoObj = await buildBackupInfoJson(
          combinedForInfo,
          normalizeLegacyBackupFolderLabel(settings.folderLabel)
        );
        await writeTextFile(
          backupDir,
          BACKUP_INFO_FILE,
          JSON.stringify(infoObj, null, 2)
        );
        writtenToDeviceFolder = true;
      }
    } catch {
      writtenToDeviceFolder = false;
    }
  }

  const record: BackupRecord = {
    id: backupId,
    fileName,
    createdAt,
    trigger,
    receiptCount: history.length,
    imageCount: Object.keys(imageFiles).length,
    byteSize,
    encrypted: isEncrypted,
    checksumSha256,
    jsonText,
    writtenToDeviceFolder,
  };

  await idbPut(STORE_BACKUPS, record);

  // 5. Retention cleanup (keep latest 7 / 15 / 30 backups)
  const allAfter = await listBackupRecords();
  const prunedIds: string[] = [];
  if (allAfter.length > settings.retentionCount) {
    const toRemove = allAfter.slice(settings.retentionCount);
    for (const old of toRemove) {
      await idbDelete(STORE_BACKUPS, old.id);
      prunedIds.push(old.id);
      if (writtenToDeviceFolder && dirHandle) {
        try {
          const { databaseDir } = await resolveBackupSubdirs(dirHandle, {
            create: false,
          });
          await databaseDir.removeEntry(old.fileName);
        } catch {
          // Ignore missing files on disk
        }
      }
    }
  }

  return { record, writtenToDeviceFolder, prunedIds };
}

export async function deleteBackupRecord(record: BackupRecord): Promise<void> {
  await deleteBackupRecords([record]);
}

export async function deleteBackupRecords(
  recordsToDelete: BackupRecord[]
): Promise<void> {
  if (recordsToDelete.length === 0) return;

  for (const record of recordsToDelete) {
    await idbDelete(STORE_BACKUPS, record.id);
  }

  const dirHandle = await getSavedDirectoryHandle();
  if (dirHandle) {
    try {
      const granted = await ensureFolderPermission(dirHandle, false);
      if (granted) {
        const { backupDir, databaseDir } = await resolveBackupSubdirs(
          dirHandle,
          { create: false }
        );
        for (const record of recordsToDelete) {
          try {
            await databaseDir.removeEntry(record.fileName);
          } catch {
            // Ignore if already deleted
          }
        }
        const remaining = await listBackupRecords();
        const infoObj = await buildBackupInfoJson(
          remaining,
          formatBackupFolderLabel(dirHandle.name)
        );
        await writeTextFile(
          backupDir,
          BACKUP_INFO_FILE,
          JSON.stringify(infoObj, null, 2)
        );
      }
    } catch {
      // Ignore folder access errors
    }
  }
}

export interface DeleteBackupImagesResult {
  deletedPaths: string[];
  deletedCount: number;
  freedBytes: number;
  diskDeletedCount: number;
  permissionWarning: string | null;
  errors: string[];
}

function extractManagedImageFileName(relPath: string): string | null {
  if (typeof relPath !== 'string') return null;
  const prefix = `${BACKUP_IMAGES_SUBFOLDER}/`;
  if (!relPath.startsWith(prefix)) return null;
  const fileName = relPath.slice(prefix.length).trim();
  if (
    !fileName ||
    fileName.includes('/') ||
    fileName.includes('\\') ||
    fileName === '.' ||
    fileName === '..' ||
    fileName.includes('..')
  ) {
    return null;
  }
  return fileName;
}

/**
 * Deletes selected receipt image files strictly inside the app-managed backup Images folder.
 * Never modifies receipt history, JSON backup snapshots, or files outside Backup/Images.
 */
export async function deleteBackupImages(
  imagesToDelete: StoredImageRecord[],
  options: { requestFolderPermissionIfNeeded?: boolean } = {}
): Promise<DeleteBackupImagesResult> {
  const result: DeleteBackupImagesResult = {
    deletedPaths: [],
    deletedCount: 0,
    freedBytes: 0,
    diskDeletedCount: 0,
    permissionWarning: null,
    errors: [],
  };

  if (imagesToDelete.length === 0) return result;

  // Deduplicate by exact path and validate each entry belongs strictly to Images/
  const uniqueTargets = new Map<
    string,
    { record: StoredImageRecord; fileName: string }
  >();
  for (const img of imagesToDelete) {
    const fileName = extractManagedImageFileName(img.path);
    if (!fileName) {
      result.errors.push(`Bỏ qua đường dẫn ngoài thư mục ảnh sao lưu: ${img.path}`);
      continue;
    }
    if (!uniqueTargets.has(img.path)) {
      uniqueTargets.set(img.path, { record: img, fileName });
    }
  }

  if (uniqueTargets.size === 0) {
    return result;
  }

  // 1. Check Android storage permission & linked SAF / directory handle permission before touching disk
  const bridge = getAndroidBridge();
  let androidStoragePermitted = true;
  if (bridge?.hasStoragePermission) {
    androidStoragePermitted = Boolean(bridge.hasStoragePermission());
    if (
      !androidStoragePermitted &&
      options.requestFolderPermissionIfNeeded &&
      bridge.requestStoragePermission
    ) {
      androidStoragePermitted = Boolean(bridge.requestStoragePermission());
    }
    if (!androidStoragePermitted) {
      result.permissionWarning =
        'Ứng dụng Android chưa có quyền truy cập bộ nhớ để xóa bản sao trên thẻ nhớ; ảnh chỉ được xóa khỏi kho nội bộ của ứng dụng.';
    }
  }

  let imagesDir: DirectoryHandleLike | null = null;
  const dirHandle = await getSavedDirectoryHandle();
  if (dirHandle) {
    try {
      const granted = await ensureFolderPermission(
        dirHandle,
        Boolean(options.requestFolderPermissionIfNeeded)
      );
      if (granted) {
        try {
          const resolved = await resolveBackupSubdirs(dirHandle, {
            create: false,
          });
          imagesDir = resolved.imagesDir;
        } catch {
          // Backup/Images directory does not exist on disk yet — safe to skip disk delete
          imagesDir = null;
        }
      } else {
        result.permissionWarning = `Chưa có quyền ghi/xóa trên thư mục "${formatBackupFolderLabel(
          dirHandle.name
        )}". Ảnh đã được xóa khỏi kho ứng dụng; hãy cấp lại quyền thư mục nếu muốn đồng bộ xóa tệp trên máy.`;
      }
    } catch {
      result.permissionWarning = `Không thể kiểm tra quyền thư mục "${formatBackupFolderLabel(
        dirHandle.name
      )}". Ảnh đã được xóa khỏi kho nội bộ.`;
    }
  }

  // 2. Delete from IndexedDB STORE_IMAGES and, if permitted, from managed Backup/Images on disk
  for (const [imgPath, { record, fileName }] of uniqueTargets.entries()) {
    try {
      await idbDelete(STORE_IMAGES, imgPath);
      result.deletedPaths.push(imgPath);
      result.deletedCount += 1;
      result.freedBytes += Number.isFinite(record.byteSize) ? record.byteSize : 0;
    } catch {
      result.errors.push(`Không thể xóa ảnh ${fileName} khỏi kho sao lưu nội bộ.`);
      continue;
    }

    if (imagesDir) {
      try {
        await imagesDir.removeEntry(fileName);
        result.diskDeletedCount += 1;
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'NotFoundError')) {
          result.permissionWarning =
            result.permissionWarning ||
            `Một số tệp ảnh trong thư mục "${formatBackupFolderLabel(
              dirHandle?.name || ''
            )}" không thể xóa do thay đổi quyền truy cập.`;
        }
      }
    } else if (bridge?.deleteSafImage && androidStoragePermitted) {
      try {
        const deletedNative = await Promise.resolve(
          bridge.deleteSafImage(fileName)
        );
        if (deletedNative) {
          result.diskDeletedCount += 1;
        }
      } catch {
        // Keep internal deletion intact even if native SAF bridge reports missing file
      }
    }
  }

  return result;
}

export class BackupNeedsPasswordError extends Error {
  constructor() {
    super('Tệp sao lưu này được bảo vệ bằng mật khẩu. Vui lòng nhập mật khẩu để khôi phục.');
    this.name = 'BackupNeedsPasswordError';
  }
}

export interface ValidatedRestoreResult {
  schemaVersion: number;
  createdAt?: string;
  history: ReceiptData[];
  passengerDirectory?: PassengerEntry[];
  driverProfile?: DriverProfile;
  paymentProfile?: PaymentQrProfile;
  paperWidth?: PaperWidth;
  activityLog?: ActivityLogEntry[];
  imageFiles?: Record<string, string>;
}

export async function parseAndValidateBackupJson(
  rawText: string,
  password?: string
): Promise<ValidatedRestoreResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Tệp không đúng định dạng JSON hợp lệ (lỗi cú pháp).');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Cấu trúc dữ liệu bên trong tệp JSON không hợp lệ.');
  }

  // Case A: Schema v2 (Encrypted or Plain with SHA-256 checksum verification)
  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion === 2) {
    if (obj.encrypted === true) {
      if (!password) {
        throw new BackupNeedsPasswordError();
      }
      const encEnvelope = parsed as EncryptedBackupEnvelope;
      const decryptedJson = await decryptTextAesGcm(encEnvelope, password);
      const actualHash = await sha256Hex(decryptedJson);
      if (
        encEnvelope.checksumSha256 &&
        actualHash !== encEnvelope.checksumSha256
      ) {
        throw new Error(
          'Kiểm tra toàn vẹn SHA-256 thất bại: tệp sao lưu đã bị thay đổi hoặc hỏng.'
        );
      }
      const body = JSON.parse(decryptedJson) as BackupDataBody;
      return validateDataBody(2, encEnvelope.createdAt, body);
    }

    const plainEnvelope = parsed as PlainBackupEnvelope;
    if (!plainEnvelope.data || typeof plainEnvelope.data !== 'object') {
      throw new Error('Tệp sao lưu v2 thiếu khối dữ liệu chính.');
    }
    const canonical = JSON.stringify(plainEnvelope.data);
    const actualHash = await sha256Hex(canonical);
    if (
      plainEnvelope.checksumSha256 &&
      actualHash !== plainEnvelope.checksumSha256
    ) {
      throw new Error(
        'Kiểm tra toàn vẹn SHA-256 thất bại: dữ liệu trong tệp JSON không khớp mã kiểm tra.'
      );
    }
    return validateDataBody(2, plainEnvelope.createdAt, plainEnvelope.data);
  }

  // Case B: Schema v1 bundle ({ history, profile, paymentProfile })
  if (Array.isArray(obj.history)) {
    const validHistory = sanitizeReceiptArray(obj.history);
    return {
      schemaVersion: Number(obj.version) || 1,
      createdAt:
        typeof obj.exportedAt === 'string' ? obj.exportedAt : undefined,
      history: validHistory,
      driverProfile:
        obj.profile && typeof obj.profile === 'object'
          ? (obj.profile as DriverProfile)
          : undefined,
      paymentProfile:
        obj.paymentProfile && typeof obj.paymentProfile === 'object'
          ? (obj.paymentProfile as PaymentQrProfile)
          : undefined,
    };
  }

  // Case C: Raw ReceiptData[] array
  if (Array.isArray(parsed)) {
    return {
      schemaVersion: 1,
      history: sanitizeReceiptArray(parsed),
    };
  }

  throw new Error(
    'Tệp JSON không phải bản sao lưu hợp lệ của ứng dụng E-SMART POS.'
  );
}

function sanitizeReceiptArray(rawItems: unknown[]): ReceiptData[] {
  const valid = rawItems.filter(
    (item): item is ReceiptData =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as ReceiptData).id === 'string' &&
      typeof (item as ReceiptData).total_pay_display === 'string'
  );
  if (valid.length === 0 && rawItems.length > 0) {
    throw new Error('Không có bản ghi biên lai hợp lệ nào trong tệp sao lưu.');
  }
  return valid;
}

function validateDataBody(
  schemaVersion: number,
  createdAt: string,
  body: BackupDataBody
): ValidatedRestoreResult {
  if (!Array.isArray(body.history)) {
    throw new Error('Danh sách lịch sử hóa đơn trong bản sao lưu không hợp lệ.');
  }
  return {
    schemaVersion,
    createdAt,
    history: sanitizeReceiptArray(body.history),
    passengerDirectory: Array.isArray(body.passengerDirectory)
      ? sanitizePassengerDirectory(body.passengerDirectory)
      : undefined,
    driverProfile: body.driverProfile,
    paymentProfile: body.paymentProfile,
    paperWidth: body.extraSettings?.paperWidth,
    activityLog: Array.isArray(body.activityLog) ? body.activityLog : undefined,
    imageFiles: body.imageFiles,
  };
}

async function scanBackupDatabaseDir(
  databaseDir: DirectoryHandleLike,
  existingNames: Set<string>,
  existingIds: Set<string>
): Promise<{ foundCount: number; importedCount: number }> {
  let foundCount = 0;
  let importedCount = 0;
  if (!databaseDir.values) return { foundCount, importedCount };

  for await (const entry of databaseDir.values()) {
    if (
      entry.kind === 'directory' ||
      !entry.name.toLowerCase().endsWith('.json')
    ) {
      continue;
    }
    if (entry.name === BACKUP_INFO_FILE) continue;

    foundCount += 1;
    if (existingNames.has(entry.name)) continue;

    try {
      const fileHandle = entry as FileHandleLike;
      const file = await fileHandle.getFile();
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const recordId =
        typeof parsed.backupId === 'string'
          ? parsed.backupId
          : `disk_${file.lastModified}_${entry.name}`;
      if (existingIds.has(recordId)) continue;

      let receiptCount = 0;
      let imageCount = 0;
      let encrypted = false;
      let checksumSha256 = '';
      let createdAt = new Date(file.lastModified || Date.now()).toISOString();
      let trigger: BackupTriggerType = 'manual';

      if (parsed.schemaVersion === 2 && parsed.encrypted === true) {
        encrypted = true;
        checksumSha256 =
          typeof parsed.checksumSha256 === 'string'
            ? parsed.checksumSha256
            : await sha256Hex(rawText);
        if (typeof parsed.createdAt === 'string') createdAt = parsed.createdAt;
        if (typeof parsed.trigger === 'string') {
          trigger = parsed.trigger as BackupTriggerType;
        }
      } else {
        const validated = await parseAndValidateBackupJson(rawText);
        receiptCount = validated.history.length;
        imageCount = validated.imageFiles
          ? Object.keys(validated.imageFiles).length
          : 0;
        checksumSha256 =
          typeof parsed.checksumSha256 === 'string'
            ? parsed.checksumSha256
            : await sha256Hex(rawText);
        if (validated.createdAt) createdAt = validated.createdAt;
        if (typeof parsed.trigger === 'string') {
          trigger = parsed.trigger as BackupTriggerType;
        }
      }

      const record: BackupRecord = {
        id: recordId,
        fileName: entry.name,
        createdAt,
        trigger,
        receiptCount,
        imageCount,
        byteSize: new TextEncoder().encode(rawText).byteLength,
        encrypted,
        checksumSha256,
        jsonText: rawText,
        writtenToDeviceFolder: true,
      };

      await idbPut(STORE_BACKUPS, record);
      existingIds.add(recordId);
      existingNames.add(entry.name);
      importedCount += 1;
    } catch {
      // Skip malformed or unrelated JSON files on disk
    }
  }

  return { foundCount, importedCount };
}

async function countFilesInDir(dir: DirectoryHandleLike | null): Promise<number> {
  if (!dir?.values) return 0;
  let count = 0;
  try {
    for await (const entry of dir.values()) {
      if (entry.kind !== 'directory') {
        count += 1;
      }
    }
  } catch {
    // Ignore folder iteration errors
  }
  return count;
}

export async function readBackupFilesFromSystemFolder(): Promise<{
  totalFoundOnDisk: number;
  importedCount: number;
  imageCountOnDisk: number;
  legacyFoundCount: number;
  legacyImportedCount: number;
  legacyImageCount: number;
}> {
  const dirHandle = await getSavedDirectoryHandle();
  if (!dirHandle) {
    throw new Error(
      'Chưa liên kết thư mục hệ thống. Vui lòng bấm "Cấp quyền đọc/ghi" hoặc "Chọn thư mục lưu trữ" trước.'
    );
  }

  const granted = await ensureFolderPermission(dirHandle, true);
  if (!granted) {
    throw new Error(
      'Chưa được cấp quyền đọc và ghi cho thư mục đã chọn.'
    );
  }

  const existingRecords = await listBackupRecords();
  const existingNames = new Set(existingRecords.map((r) => r.fileName));
  const existingIds = new Set(existingRecords.map((r) => r.id));

  let totalFoundOnDisk = 0;
  let importedCount = 0;
  let imageCountOnDisk = 0;

  // 1. Read from the primary E-SMART_POS/Backup directory (read-only; do not fail if missing yet)
  try {
    const sub = await resolveBackupSubdirs(dirHandle, { create: false });
    const primaryScan = await scanBackupDatabaseDir(
      sub.databaseDir,
      existingNames,
      existingIds
    );
    totalFoundOnDisk += primaryScan.foundCount;
    importedCount += primaryScan.importedCount;
    imageCountOnDisk += await countFilesInDir(sub.imagesDir);
  } catch {
    // New folder may not exist yet or linked handle may be legacy XanhSM_POS
  }

  // 2. Strictly read-only scan of legacy XanhSM_POS/Backup directory (never delete/overwrite/move)
  let legacyFoundCount = 0;
  let legacyImportedCount = 0;
  let legacyImageCount = 0;
  const legacySub = await resolveLegacyBackupSubdirs(dirHandle);
  if (legacySub) {
    if (legacySub.databaseDir) {
      const legacyScan = await scanBackupDatabaseDir(
        legacySub.databaseDir,
        existingNames,
        existingIds
      );
      legacyFoundCount = legacyScan.foundCount;
      legacyImportedCount = legacyScan.importedCount;
      totalFoundOnDisk += legacyScan.foundCount;
      importedCount += legacyScan.importedCount;
    }
    legacyImageCount = await countFilesInDir(legacySub.imagesDir);
    imageCountOnDisk += legacyImageCount;
  }

  return {
    totalFoundOnDisk,
    importedCount,
    imageCountOnDisk,
    legacyFoundCount,
    legacyImportedCount,
    legacyImageCount,
  };
}

/**
 * Non-destructive copy migration from legacy XanhSM_POS/Backup to E-SMART_POS/Backup.
 * Must only be invoked after explicit user confirmation.
 * Never deletes, modifies, or overwrites files in the legacy folder or existing target files.
 */
export async function migrateLegacyBackupFolderToNew(): Promise<{
  copiedBackups: number;
  skippedBackups: number;
  copiedImages: number;
  skippedImages: number;
}> {
  const dirHandle = await getSavedDirectoryHandle();
  if (!dirHandle) {
    throw new Error('Chưa liên kết thư mục hệ thống để thực hiện sao chép.');
  }
  if (dirHandle.name === LEGACY_STORAGE_FOLDER) {
    throw new Error(
      `Thư mục đang liên kết là "${LEGACY_STORAGE_FOLDER}". Hãy chọn thư mục cha (ví dụ: Documents) rồi thực hiện chuyển dữ liệu sang "${APP_STORAGE_FOLDER}".`
    );
  }

  const granted = await ensureFolderPermission(dirHandle, true);
  if (!granted) {
    throw new Error('Chưa được cấp quyền đọc và ghi cho thư mục đã chọn.');
  }

  const legacySub = await resolveLegacyBackupSubdirs(dirHandle);
  if (!legacySub) {
    return {
      copiedBackups: 0,
      skippedBackups: 0,
      copiedImages: 0,
      skippedImages: 0,
    };
  }

  const targetSub = await resolveBackupSubdirs(dirHandle, { create: true });

  let copiedBackups = 0;
  let skippedBackups = 0;
  let copiedImages = 0;
  let skippedImages = 0;

  if (legacySub.databaseDir?.values) {
    for await (const entry of legacySub.databaseDir.values()) {
      if (
        entry.kind === 'directory' ||
        !entry.name.toLowerCase().endsWith('.json') ||
        entry.name === BACKUP_INFO_FILE
      ) {
        continue;
      }
      try {
        await targetSub.databaseDir.getFileHandle(entry.name, { create: false });
        skippedBackups += 1;
        continue;
      } catch {
        // Target file does not exist yet — safe to copy
      }
      try {
        const srcFile = await (entry as FileHandleLike).getFile();
        const text = await srcFile.text();
        await writeTextFile(targetSub.databaseDir, entry.name, text);
        copiedBackups += 1;
      } catch {
        skippedBackups += 1;
      }
    }
  }

  if (legacySub.imagesDir?.values) {
    for await (const entry of legacySub.imagesDir.values()) {
      if (entry.kind === 'directory') continue;
      try {
        await targetSub.imagesDir.getFileHandle(entry.name, { create: false });
        skippedImages += 1;
        continue;
      } catch {
        // Target image does not exist yet — safe to copy
      }
      try {
        const srcFile = await (entry as FileHandleLike).getFile();
        await writeBlobFileIfMissing(targetSub.imagesDir, entry.name, srcFile);
        copiedImages += 1;
      } catch {
        skippedImages += 1;
      }
    }
  }

  if (copiedBackups > 0) {
    const records = await listBackupRecords();
    const infoObj = await buildBackupInfoJson(
      records,
      formatBackupFolderLabel(dirHandle.name)
    );
    await writeTextFile(
      targetSub.backupDir,
      BACKUP_INFO_FILE,
      JSON.stringify(infoObj, null, 2)
    );
  }

  return { copiedBackups, skippedBackups, copiedImages, skippedImages };
}

function triggerDomBlobDownload(jsonText: string, fileName: string): void {
  const blob = new Blob([jsonText], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    if (a.parentNode) a.parentNode.removeChild(a);
  }, 1500);
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function downloadBackupJsonToDevice(
  jsonText: string,
  fileName: string
): Promise<{ cancelled?: boolean; message: string }> {
  const bridge = getAndroidBridge();

  // 1. Try native OS Save File Picker on browsers that support it (not inside restricted iframes)
  const savePicker = (
    window as Window & {
      showSaveFilePicker?: (opts?: {
        suggestedName?: string;
        types?: Array<{
          description?: string;
          accept: Record<string, string[]>;
        }>;
      }) => Promise<FileHandleLike>;
    }
  ).showSaveFilePicker;

  if (!bridge && typeof savePicker === 'function') {
    try {
      const fh = await savePicker({
        suggestedName: fileName,
        types: [
          {
            description: 'Tệp sao lưu JSON',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      const writable = await fh.createWritable();
      await writable.write(jsonText);
      await writable.close();
      return {
        message: `Đã lưu tệp sao lưu "${fh.name || fileName}" trực tiếp vào thư mục bạn chọn.`,
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { cancelled: true, message: 'Đã hủy lưu tệp.' };
      }
      // Fall through if SecurityError (cross-origin iframe) or unsupported
    }
  }

  // 2. Android APK WebView: <a href="blob:..."> fails silently in Android DownloadManager.
  // Save directly via MediaStore.Downloads (or legacy public Downloads) through AndroidPosBridge, preserving filename and JSON content.
  if (bridge) {
    let savedToSaf = false;
    const dirHandle = await getSavedDirectoryHandle();
    if (dirHandle) {
      try {
        const granted = await ensureFolderPermission(dirHandle, false);
        if (granted) {
          const { databaseDir } = await resolveBackupSubdirs(dirHandle);
          await writeTextFile(databaseDir, fileName, jsonText);
          savedToSaf = true;
        }
      } catch {
        // Ignore SAF fallback error
      }
    }

    const utf8Bytes = new TextEncoder().encode(jsonText);
    const base64 = toBase64(utf8Bytes);

    if (bridge.saveFileToDevice) {
      const saveResult =
        bridge.saveFileToDevice(
          base64,
          fileName,
          'application/json',
          'E-SMART_POS/Backup'
        ) || '';
      if (saveResult.startsWith('OK:')) {
        const savedPath = saveResult.slice(3).trim();
        return {
          message: savedToSaf
            ? `Đã tải tệp "${fileName}" vào "${savedPath}" và đồng bộ vào thư mục liên kết.`
            : `Đã tải tệp sao lưu "${fileName}" vào bộ nhớ máy (${savedPath}).`,
        };
      }
      if (saveResult === 'PERMISSION_REQUIRED') {
        throw new Error(
          'Ứng dụng vừa gửi yêu cầu cấp quyền bộ nhớ Android. Vui lòng chọn "Cho phép" rồi nhấn Tải về lại.'
        );
      }
      // If MediaStore write reported ERR:, fall back to native Android file save chooser if possible
      if (bridge.shareFileWithStatus) {
        const shareStatus = bridge.shareFileWithStatus(
          base64,
          fileName,
          'application/json',
          'file',
          `Lưu tệp sao lưu ${fileName}`,
          `Bản sao lưu dữ liệu E-SMART POS (${fileName})`
        );
        if (shareStatus === 'OK') {
          return {
            message: `Đã mở trình lưu / chia sẻ tệp Android cho "${fileName}" — chọn Tệp, Download hoặc Google Drive để lưu.`,
          };
        }
      }
      if (saveResult.startsWith('ERR:')) {
        throw new Error(
          `Không thể lưu tệp sao lưu "${fileName}": ${saveResult.slice(4)}`
        );
      }
    }

    if (bridge.savePngToDevice) {
      const legacyResult = bridge.savePngToDevice(base64, fileName) || '';
      if (legacyResult.startsWith('OK:')) {
        return {
          message: `Đã tải tệp sao lưu "${fileName}" vào bộ nhớ máy (${legacyResult.slice(3).trim()}).`,
        };
      }
    }

    if (bridge.sharePngBase64) {
      const ok = bridge.sharePngBase64(
        base64,
        fileName,
        'file',
        `Tệp sao lưu ${fileName}`,
        `Bản sao lưu dữ liệu E-SMART POS (${fileName})`
      );
      if (ok) {
        return {
          message: savedToSaf
            ? `Đã ghi "${fileName}" vào thư mục liên kết và mở hộp thoại Lưu tệp Android (chọn Tệp / Tải xuống / Drive).`
            : `Đã mở trình lưu tệp Android cho "${fileName}" — hãy chọn "Tệp / Files", "Lưu vào Drive" hoặc ứng dụng quản lý tệp để lưu về máy.`,
        };
      }
    }

    throw new Error(
      `Không thể tải tệp "${fileName}" trên thiết bị Android. Hãy kiểm tra quyền bộ nhớ trong Cài đặt.`
    );
  }

  // 3. If running online on a real HTTP(S) server (non-Capacitor localhost), prefer HTTP attachment endpoint on restrictive mobile WebViews (iOS/in-app)
  const isCapacitorLocalhost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.protocol === 'file:');
  const isMobileWebKit =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod|Android/i.test(navigator.userAgent);

  if (!bridge && !isCapacitorLocalhost && navigator.onLine && isMobileWebKit) {
    try {
      const resp = await fetch('/api/backup-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName, content: jsonText }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          downloadUrl?: string;
          fileName?: string;
        };
        if (data.downloadUrl) {
          const a = document.createElement('a');
          a.href = data.downloadUrl;
          a.download = data.fileName || fileName;
          a.rel = 'noopener';
          a.style.display = 'none';
          document.body.appendChild(a);
          a.click();
          window.setTimeout(() => {
            if (a.parentNode) a.parentNode.removeChild(a);
          }, 1500);
          return {
            message: `Đang tải tệp "${fileName}" về thư mục Tải xuống (Downloads) của máy.`,
          };
        }
      }
    } catch {
      // Fall back to standard Blob download
    }
  }

  // 4. Standard Blob download fallback (Desktop browsers, Chrome, Firefox, Edge)
  triggerDomBlobDownload(jsonText, fileName);
  return {
    message: `Đã tải tệp "${fileName}" về thư mục Tải xuống (Downloads) trên máy.`,
  };
}

function blobToBase64Data(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () =>
      reject(new Error('Không thể đọc dữ liệu tệp ảnh gốc để lưu.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Downloads the exact original backup receipt image Blob without re-encoding or quality loss.
 * Prioritizes Android native bridge storage (Downloads) and falls back to browser Downloads.
 */
export async function downloadBackupImageToDevice(
  imageRecord: StoredImageRecord
): Promise<{ message: string }> {
  if (!(imageRecord.blob instanceof Blob) || imageRecord.blob.size <= 0) {
    throw new Error('Tệp ảnh không hợp lệ hoặc không còn tồn tại để tải xuống.');
  }

  const safeFileName =
    extractManagedImageFileName(imageRecord.path) ||
    `invoice_${Date.now()}.jpg`;

  const bridge = getAndroidBridge();
  if (bridge) {
    const base64 = await blobToBase64Data(imageRecord.blob);

    if (bridge.saveFileToDevice) {
      const result =
        bridge.saveFileToDevice(
          base64,
          safeFileName,
          imageRecord.mimeType || 'image/jpeg',
          'E-SMART_POS/Images'
        ) || '';
      if (result.startsWith('OK:')) {
        const savedLocation = result.slice(3).trim();
        return {
          message: `Đã lưu ảnh "${safeFileName}" vào thiết bị (${savedLocation}).`,
        };
      }
      if (result === 'PERMISSION_REQUIRED') {
        throw new Error(
          'Đã gửi yêu cầu cấp quyền bộ nhớ Android. Vui lòng chọn "Cho phép" rồi nhấn tải ảnh lại.'
        );
      }
      if (result.startsWith('ERR:')) {
        throw new Error(`Không thể lưu ảnh vào bộ nhớ máy: ${result.slice(4)}`);
      }
    }

    if (bridge.savePngToDevice) {
      const result = bridge.savePngToDevice(base64, safeFileName) || '';
      if (result.startsWith('OK:')) {
        const savedLocation = result.slice(3).trim();
        return {
          message: `Đã lưu ảnh "${safeFileName}" vào thiết bị (${savedLocation}).`,
        };
      }
      if (result === 'PERMISSION_REQUIRED') {
        throw new Error(
          'Đã gửi yêu cầu cấp quyền bộ nhớ Android. Vui lòng chọn "Cho phép" rồi nhấn tải ảnh lại.'
        );
      }
      if (result.startsWith('ERR:')) {
        throw new Error(`Không thể lưu ảnh vào bộ nhớ máy: ${result.slice(4)}`);
      }
    }

    if (bridge.savePngBase64 && bridge.savePngBase64(base64, safeFileName)) {
      return {
        message: `Đã lưu ảnh "${safeFileName}" vào thư mục Download trên máy.`,
      };
    }

    if (bridge.shareFileWithStatus) {
      const status = bridge.shareFileWithStatus(
        base64,
        safeFileName,
        imageRecord.mimeType || 'image/jpeg',
        'file',
        `Tải ảnh ${safeFileName}`,
        `Ảnh hóa đơn sao lưu E-SMART POS (${safeFileName})`
      );
      if (status === 'OK') {
        return {
          message: `Đã mở hộp thoại lưu ảnh Android cho "${safeFileName}" — chọn Tệp / Download để lưu.`,
        };
      }
    }

    if (bridge.sharePngBase64) {
      const shared = bridge.sharePngBase64(
        base64,
        safeFileName,
        'file',
        `Tải ảnh ${safeFileName}`,
        `Ảnh hóa đơn sao lưu E-SMART POS (${safeFileName})`
      );
      if (shared) {
        return {
          message: `Đã mở hộp thoại lưu ảnh Android cho "${safeFileName}" — chọn Tệp / Download để lưu.`,
        };
      }
    }

    throw new Error(
      `Không thể lưu ảnh "${safeFileName}" trên thiết bị Android.`
    );
  }

  // Standard browser / Chrome Android direct download into Downloads folder using original lossless Blob
  const url = URL.createObjectURL(imageRecord.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    if (a.parentNode) a.parentNode.removeChild(a);
  }, 1500);
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);

  return {
    message: `Đã tải ảnh "${safeFileName}" vào thư mục Download của thiết bị.`,
  };
}

