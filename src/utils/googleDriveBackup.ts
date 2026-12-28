import {
  BackupRecord,
  StoredImageRecord,
  formatBytes,
} from './backupManager';
import { clearCachedAccessToken } from './googleDriveAuth';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

export const DRIVE_APP_FOLDER_NAME = 'E-SMART POS';
export const DRIVE_IMAGES_SUBFOLDER_NAME = 'Images';
export const ESMART_DRIVE_APP_TAG = 'esmartpos';

export interface DriveBackupFileItem {
  id: string;
  name: string;
  size: number;
  createdTime: string;
  modifiedTime: string;
  receiptCount: number | null;
  imageCount: number | null;
  encrypted: boolean;
  trigger: string | null;
  checksumSha256: string | null;
  parentFolderId: string;
  managedByApp: boolean;
}

export interface DriveUploadProgressInfo {
  percent: number;
  stageLabel: string;
}

export interface DriveUploadResult {
  folderId: string;
  imagesFolderId: string;
  uploadedFile: DriveBackupFileItem;
  syncedImagesCount: number;
  prunedCloudFilesCount: number;
}

export class DriveApiError extends Error {
  statusCode: number;
  errorCode:
    | 'UNAUTHORIZED'
    | 'QUOTA_EXCEEDED'
    | 'INSUFFICIENT_SCOPE'
    | 'NOT_FOUND'
    | 'RATE_LIMIT'
    | 'OFFLINE'
    | 'UNKNOWN';

  constructor(
    message: string,
    statusCode: number,
    errorCode: DriveApiError['errorCode']
  ) {
    super(message);
    this.name = 'DriveApiError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

export function escapeDriveQueryLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function buildDriveFolderQuery(folderName: string, parentId?: string): string {
  const safeName = escapeDriveQueryLiteral(folderName);
  const parts = [
    "mimeType = 'application/vnd.google-apps.folder'",
    `name = '${safeName}'`,
    'trashed = false',
  ];
  if (parentId) {
    parts.push(`'${escapeDriveQueryLiteral(parentId)}' in parents`);
  }
  return parts.join(' and ');
}

export function buildDriveBackupListQuery(folderId: string): string {
  const safeFolder = escapeDriveQueryLiteral(folderId);
  return [
    `'${safeFolder}' in parents`,
    "mimeType != 'application/vnd.google-apps.folder'",
    'trashed = false',
    "name contains '.json'",
  ].join(' and ');
}

export function mapDriveHttpError(
  status: number,
  rawBody?: string
): DriveApiError {
  const lower = (rawBody || '').toLowerCase();

  if (status === 401) {
    clearCachedAccessToken();
    return new DriveApiError(
      'Phiên đăng nhập Google Drive đã hết hạn. Vui lòng nhấn "Kết nối lại Google Drive".',
      401,
      'UNAUTHORIZED'
    );
  }
  if (status === 403) {
    if (lower.includes('storagequotaexceeded')) {
      return new DriveApiError(
        'Dung lượng Google Drive của tài khoản đã đầy. Vui lòng giải phóng dung lượng rồi thử lại.',
        403,
        'QUOTA_EXCEEDED'
      );
    }
    if (
      lower.includes('insufficientpermissions') ||
      lower.includes('accessnotconfigured')
    ) {
      return new DriveApiError(
        'Ứng dụng chưa được cấp đủ quyền Google Drive (drive.file). Vui lòng kết nối lại.',
        403,
        'INSUFFICIENT_SCOPE'
      );
    }
    if (
      lower.includes('ratelimitexceeded') ||
      lower.includes('userratelimitexceeded')
    ) {
      return new DriveApiError(
        'Google Drive đang giới hạn tần suất đồng bộ. Vui lòng thử lại sau ít phút.',
        403,
        'RATE_LIMIT'
      );
    }
  }
  if (status === 404) {
    return new DriveApiError(
      'Không tìm thấy tệp hoặc thư mục "E-SMART POS" trên Google Drive.',
      404,
      'NOT_FOUND'
    );
  }
  if (status === 429) {
    return new DriveApiError(
      'Quá nhiều yêu cầu đồng bộ tới Google Drive. Vui lòng thử lại sau.',
      429,
      'RATE_LIMIT'
    );
  }

  let googleMsg = '';
  try {
    const parsed = JSON.parse(rawBody || '{}') as {
      error?: { message?: string };
    };
    googleMsg = parsed.error?.message || '';
  } catch {
    googleMsg = '';
  }

  return new DriveApiError(
    googleMsg
      ? `Lỗi Google Drive (${status}): ${googleMsg}`
      : `Không thể đồng bộ Google Drive (mã lỗi ${status}).`,
    status,
    'UNKNOWN'
  );
}

async function driveJsonFetch<T>(
  url: string,
  token: string,
  init: RequestInit = {}
): Promise<T> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new DriveApiError(
      'Thiết bị đang ngoại tuyến. Vui lòng kết nối Wi-Fi/4G để đồng bộ Google Drive.',
      0,
      'OFFLINE'
    );
  }

  let resp: Response;
  try {
    resp = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new DriveApiError(
      'Không thể kết nối máy chủ Google Drive. Vui lòng kiểm tra kết nối mạng.',
      0,
      'OFFLINE'
    );
  }

  const text = await resp.text();
  if (!resp.ok) {
    throw mapDriveHttpError(resp.status, text);
  }

  if (!text) return {} as T;
  return JSON.parse(text) as T;
}

interface RawDriveFile {
  id: string;
  name: string;
  mimeType?: string;
  size?: string;
  createdTime?: string;
  modifiedTime?: string;
  trashed?: boolean;
  appProperties?: Record<string, string>;
}

function mapRawDriveBackupFile(
  raw: RawDriveFile,
  parentFolderId: string
): DriveBackupFileItem {
  const props = raw.appProperties || {};
  const rc = Number(props.receiptCount);
  const ic = Number(props.imageCount);
  const byteSize = Number(raw.size);

  return {
    id: raw.id,
    name: raw.name,
    size: Number.isFinite(byteSize) ? byteSize : 0,
    createdTime: raw.createdTime || raw.modifiedTime || new Date().toISOString(),
    modifiedTime: raw.modifiedTime || raw.createdTime || new Date().toISOString(),
    receiptCount: Number.isFinite(rc) ? rc : null,
    imageCount: Number.isFinite(ic) ? ic : null,
    encrypted: props.encrypted === '1' || props.encrypted === 'true',
    trigger: props.trigger || null,
    checksumSha256: props.checksumSha256 || null,
    parentFolderId,
    managedByApp: props.esmartApp === ESMART_DRIVE_APP_TAG,
  };
}

export async function findDriveFolderByName(
  token: string,
  folderName: string,
  parentId?: string
): Promise<string | null> {
  const q = encodeURIComponent(buildDriveFolderQuery(folderName, parentId));
  const url = `${DRIVE_FILES_API}?q=${q}&fields=files(id,name,appProperties,trashed)&orderBy=createdTime%20asc&pageSize=10&spaces=drive`;
  const data = await driveJsonFetch<{ files?: RawDriveFile[] }>(url, token);
  const list = (data.files || []).filter((f) => !f.trashed);
  if (list.length === 0) return null;

  const tagged = list.find(
    (f) => f.appProperties?.esmartApp === ESMART_DRIVE_APP_TAG
  );
  return (tagged || list[0]).id;
}

async function verifyFolderExistsById(
  token: string,
  folderId: string
): Promise<boolean> {
  try {
    const url = `${DRIVE_FILES_API}/${encodeURIComponent(
      folderId
    )}?fields=id,name,mimeType,trashed`;
    const file = await driveJsonFetch<RawDriveFile>(url, token);
    return (
      Boolean(file.id) &&
      !file.trashed &&
      file.mimeType === 'application/vnd.google-apps.folder'
    );
  } catch (err) {
    if (err instanceof DriveApiError && err.errorCode === 'UNAUTHORIZED') {
      throw err;
    }
    return false;
  }
}

export async function ensureEsmartPosDriveFolder(
  token: string,
  knownFolderId?: string | null
): Promise<string> {
  if (knownFolderId) {
    const ok = await verifyFolderExistsById(token, knownFolderId);
    if (ok) return knownFolderId;
  }

  const existingId = await findDriveFolderByName(token, DRIVE_APP_FOLDER_NAME);
  if (existingId) {
    return existingId;
  }

  const created = await driveJsonFetch<{ id: string }>(DRIVE_FILES_API, token, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      name: DRIVE_APP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
      appProperties: {
        esmartApp: ESMART_DRIVE_APP_TAG,
        folderRole: 'root',
      },
    }),
  });

  if (!created.id) {
    throw new Error('Không thể khởi tạo thư mục E-SMART POS trên Google Drive.');
  }
  return created.id;
}

async function ensureDriveImagesSubfolder(
  token: string,
  rootFolderId: string
): Promise<string> {
  const existingId = await findDriveFolderByName(
    token,
    DRIVE_IMAGES_SUBFOLDER_NAME,
    rootFolderId
  );
  if (existingId) return existingId;

  const created = await driveJsonFetch<{ id: string }>(DRIVE_FILES_API, token, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      name: DRIVE_IMAGES_SUBFOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [rootFolderId],
      appProperties: {
        esmartApp: ESMART_DRIVE_APP_TAG,
        folderRole: 'images',
      },
    }),
  });

  if (!created.id) {
    throw new Error('Không thể khởi tạo thư mục ảnh trên Google Drive.');
  }
  return created.id;
}

export async function listDriveBackupFiles(
  token: string,
  knownFolderId?: string | null,
  options?: { createFolderIfMissing?: boolean }
): Promise<{ folderId: string | null; files: DriveBackupFileItem[] }> {
  let folderId: string | null = null;
  if (options?.createFolderIfMissing) {
    folderId = await ensureEsmartPosDriveFolder(token, knownFolderId);
  } else {
    if (knownFolderId && (await verifyFolderExistsById(token, knownFolderId))) {
      folderId = knownFolderId;
    } else {
      folderId = await findDriveFolderByName(token, DRIVE_APP_FOLDER_NAME);
    }
  }

  if (!folderId) {
    return { folderId: null, files: [] };
  }

  const q = encodeURIComponent(buildDriveBackupListQuery(folderId));
  const url = `${DRIVE_FILES_API}?q=${q}&fields=files(id,name,size,createdTime,modifiedTime,appProperties,trashed)&orderBy=createdTime%20desc&pageSize=100&spaces=drive`;
  const data = await driveJsonFetch<{ files?: RawDriveFile[] }>(url, token);
  const files = (data.files || [])
    .filter((f) => !f.trashed)
    .map((f) => mapRawDriveBackupFile(f, folderId));

  return { folderId, files };
}

export function buildMultipartUploadPayload(
  metadata: Record<string, unknown>,
  content: Blob | string,
  contentType: string
): { body: Blob; multipartContentType: string } {
  const boundary = `-------esmartpos_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 10)}`;

  const metaPart =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${contentType}\r\n\r\n`;
  const closePart = `\r\n--${boundary}--`;

  const body = new Blob([metaPart, content, closePart], {
    type: `multipart/related; boundary=${boundary}`,
  });

  return {
    body,
    multipartContentType: `multipart/related; boundary=${boundary}`,
  };
}

function xhrUploadMultipart(
  token: string,
  body: Blob,
  multipartContentType: string,
  onProgress?: (loadedRatio: number) => void
): Promise<RawDriveFile> {
  return new Promise((resolve, reject) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      reject(
        new DriveApiError(
          'Thiết bị đang ngoại tuyến. Không thể tải bản sao lưu lên Google Drive.',
          0,
          'OFFLINE'
        )
      );
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open(
      'POST',
      `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,size,createdTime,modifiedTime,appProperties,trashed`,
      true
    );
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', multipartContentType);

    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          onProgress(Math.min(1, evt.loaded / evt.total));
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText || '{}') as RawDriveFile);
        } catch {
          reject(new Error('Phản hồi tải lên Google Drive không hợp lệ.'));
        }
        return;
      }
      reject(mapDriveHttpError(xhr.status, xhr.responseText));
    };

    xhr.onerror = () => {
      reject(
        new DriveApiError(
          'Kết nối mạng bị gián đoạn khi tải bản sao lưu lên Google Drive.',
          0,
          'OFFLINE'
        )
      );
    };

    xhr.onabort = () => {
      reject(new Error('Đã hủy tải bản sao lưu lên Google Drive.'));
    };

    xhr.send(body);
  });
}

async function listDriveFolderFileNames(
  token: string,
  folderId: string
): Promise<Map<string, RawDriveFile>> {
  const safeFolder = escapeDriveQueryLiteral(folderId);
  const q = encodeURIComponent(
    `'${safeFolder}' in parents and mimeType != 'application/vnd.google-apps.folder' and trashed = false`
  );
  const url = `${DRIVE_FILES_API}?q=${q}&fields=files(id,name,size,mimeType)&pageSize=200&spaces=drive`;
  const data = await driveJsonFetch<{ files?: RawDriveFile[] }>(url, token);
  const map = new Map<string, RawDriveFile>();
  for (const f of data.files || []) {
    if (f.name) map.set(f.name, f);
  }
  return map;
}

export async function uploadBackupToDrive(params: {
  token: string;
  record: BackupRecord;
  images?: StoredImageRecord[];
  knownFolderId?: string | null;
  retentionCount?: number;
  onProgress?: (info: DriveUploadProgressInfo) => void;
}): Promise<DriveUploadResult> {
  const {
    token,
    record,
    images = [],
    knownFolderId,
    retentionCount,
    onProgress,
  } = params;

  onProgress?.({
    percent: 5,
    stageLabel: 'Đang kiểm tra thư mục E-SMART POS trên Google Drive...',
  });

  const folderId = await ensureEsmartPosDriveFolder(token, knownFolderId);
  const imagesFolderId = await ensureDriveImagesSubfolder(token, folderId);

  onProgress?.({
    percent: 15,
    stageLabel: `Đang tải ${record.fileName} (${formatBytes(record.byteSize)})...`,
  });

  const metadata = {
    name: record.fileName,
    parents: [folderId],
    mimeType: 'application/json',
    description: `E-SMART POS backup (${record.receiptCount} receipts, ${record.imageCount} images)`,
    appProperties: {
      esmartApp: ESMART_DRIVE_APP_TAG,
      backupId: record.id.slice(0, 64),
      receiptCount: String(record.receiptCount),
      imageCount: String(record.imageCount),
      encrypted: record.encrypted ? '1' : '0',
      trigger: String(record.trigger).slice(0, 32),
      checksumSha256: (record.checksumSha256 || '').slice(0, 64),
    },
  };

  const { body, multipartContentType } = buildMultipartUploadPayload(
    metadata,
    record.jsonText,
    'application/json; charset=UTF-8'
  );

  const uploadedRaw = await xhrUploadMultipart(
    token,
    body,
    multipartContentType,
    (ratio) => {
      onProgress?.({
        percent: Math.round(15 + ratio * 65),
        stageLabel: `Đang tải dữ liệu JSON (${Math.round(ratio * 100)}%)...`,
      });
    }
  );

  let syncedImagesCount = 0;
  if (images.length > 0) {
    try {
      const existingDriveImages = await listDriveFolderFileNames(
        token,
        imagesFolderId
      );
      const missingImages = images.filter((img) => {
        const shortName = img.path.replace(/^Images\//, '');
        return shortName && !existingDriveImages.has(shortName);
      });

      const batch = missingImages.slice(0, 25);
      for (let i = 0; i < batch.length; i++) {
        const img = batch[i];
        const shortName = img.path.replace(/^Images\//, '');
        if (!(img.blob instanceof Blob) || !shortName) continue;
        onProgress?.({
          percent: Math.round(80 + ((i + 1) / batch.length) * 15),
          stageLabel: `Đồng bộ ảnh biên lai (${i + 1}/${batch.length})...`,
        });
        const imgMeta = {
          name: shortName,
          parents: [imagesFolderId],
          mimeType: img.mimeType || 'image/jpeg',
          appProperties: {
            esmartApp: ESMART_DRIVE_APP_TAG,
            receiptId: (img.receiptId || '').slice(0, 64),
          },
        };
        const imgMultipart = buildMultipartUploadPayload(
          imgMeta,
          img.blob,
          img.mimeType || 'image/jpeg'
        );
        await xhrUploadMultipart(
          token,
          imgMultipart.body,
          imgMultipart.multipartContentType
        );
        syncedImagesCount += 1;
      }
    } catch {
      // Do not fail JSON cloud backup if optional receipt JPEG sync has transient errors
    }
  }

  let prunedCloudFilesCount = 0;
  if (retentionCount && retentionCount > 0) {
    try {
      const { files } = await listDriveBackupFiles(token, folderId);
      const managedFiles = files.filter((f) => f.managedByApp);
      if (managedFiles.length > retentionCount) {
        const excess = managedFiles.slice(retentionCount);
        for (const old of excess) {
          await deleteDriveBackupFile(token, old.id);
          prunedCloudFilesCount += 1;
        }
      }
    } catch {
      // Best-effort retention cleanup on Drive
    }
  }

  onProgress?.({
    percent: 100,
    stageLabel: 'Đã sao lưu lên Google Drive thành công!',
  });

  return {
    folderId,
    imagesFolderId,
    uploadedFile: mapRawDriveBackupFile(uploadedRaw, folderId),
    syncedImagesCount,
    prunedCloudFilesCount,
  };
}

export function downloadDriveBackupContent(
  token: string,
  fileId: string,
  onProgress?: (percent: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      reject(
        new DriveApiError(
          'Thiết bị đang ngoại tuyến. Không thể tải tệp từ Google Drive.',
          0,
          'OFFLINE'
        )
      );
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open(
      'GET',
      `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`,
      true
    );
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.responseType = 'text';

    xhr.onprogress = (evt) => {
      if (onProgress && evt.lengthComputable && evt.total > 0) {
        onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(xhr.responseText || '');
        return;
      }
      reject(mapDriveHttpError(xhr.status, xhr.responseText));
    };

    xhr.onerror = () => {
      reject(
        new DriveApiError(
          'Mất kết nối khi tải bản sao lưu từ Google Drive.',
          0,
          'OFFLINE'
        )
      );
    };

    xhr.send();
  });
}

async function downloadDriveBlob(token: string, fileId: string): Promise<Blob> {
  const resp = await fetch(
    `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
  if (!resp.ok) {
    throw mapDriveHttpError(resp.status, await resp.text());
  }
  return await resp.blob();
}

export async function fetchMissingDriveReceiptImages(params: {
  token: string;
  rootFolderId: string;
  imageFiles: Record<string, string>;
  existingPaths: Set<string>;
}): Promise<StoredImageRecord[]> {
  const { token, rootFolderId, imageFiles, existingPaths } = params;
  const entries = Object.entries(imageFiles).filter(
    ([, relPath]) => relPath && !existingPaths.has(relPath)
  );
  if (entries.length === 0) return [];

  const imagesFolderId = await findDriveFolderByName(
    token,
    DRIVE_IMAGES_SUBFOLDER_NAME,
    rootFolderId
  );
  if (!imagesFolderId) return [];

  const driveFilesMap = await listDriveFolderFileNames(token, imagesFolderId);
  const restored: StoredImageRecord[] = [];

  for (const [receiptId, relPath] of entries.slice(0, 30)) {
    const shortName = relPath.replace(/^Images\//, '');
    const remote = driveFilesMap.get(shortName);
    if (!remote) continue;
    try {
      const blob = await downloadDriveBlob(token, remote.id);
      if (blob.size > 0) {
        restored.push({
          path: relPath,
          receiptId,
          mimeType: 'image/jpeg',
          byteSize: blob.size,
          createdAt: new Date().toISOString(),
          blob,
        });
      }
    } catch {
      // Skip individual missing/corrupted image cleanly
    }
  }

  return restored;
}

export async function deleteDriveBackupFile(
  token: string,
  fileId: string
): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new DriveApiError(
      'Thiết bị đang ngoại tuyến. Không thể xóa tệp trên Google Drive.',
      0,
      'OFFLINE'
    );
  }

  let resp: Response;
  try {
    resp = await fetch(
      `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
  } catch {
    throw new DriveApiError(
      'Không thể kết nối Google Drive để xóa tệp.',
      0,
      'OFFLINE'
    );
  }

  if (!resp.ok && resp.status !== 204) {
    throw mapDriveHttpError(resp.status, await resp.text());
  }
}
