import {
  CURRENT_APP_BUILD_NUMBER,
  CURRENT_APP_VERSION_NAME,
} from '../data/changelog';
import { getAndroidBridge } from './thermalPrinter';

export interface GithubApkAsset {
  id: number;
  name: string;
  size: number;
  updatedAt: string | null;
  contentType: string;
  directAssetUrl: string | null;
  githubBrowserDownloadUrl: string | null;
  proxyDownloadUrl: string | null;
}

export interface GithubLatestReleaseInfo {
  repository: string;
  repositorySource: string | null;
  isPrivateRepo: boolean;
  tagName: string;
  releaseName: string;
  versionName: string;
  versionCode: number | null;
  publishedAt: string | null;
  releaseNotes: string;
  prerelease: boolean;
  hasAssets: boolean;
  apkAsset: GithubApkAsset | null;
  apkSha256: string | null;
  certSha256: string | null;
  keyAlgorithm: string | null;
  signerDn: string | null;
  syncedAt: string;
}

export type ReleaseComparisonStatus =
  | 'update-available'
  | 'up-to-date'
  | 'missing-apk-asset';

export interface InstalledAppVersion {
  versionName: string;
  versionCode: number;
}

export interface ApkDownloadProgress {
  phase: 'idle' | 'downloading' | 'completed' | 'cancelled' | 'error';
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  message?: string;
  savedFileName?: string;
}

export class GithubReleaseSyncError extends Error {
  code: string;
  repository?: string;

  constructor(message: string, code = 'SYNC_ERROR', repository?: string) {
    super(message);
    this.name = 'GithubReleaseSyncError';
    this.code = code;
    this.repository = repository;
  }
}

const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function normalizeRepoSlug(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let trimmed = raw.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/github\.com[:/]([^/]+\/[^/\s#?]+?)(?:\.git)?\/?$/i);
  if (match?.[1]) {
    trimmed = match[1];
  }
  trimmed = trimmed.replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  return REPO_SLUG_REGEX.test(trimmed) ? trimmed : null;
}

export function getInstalledAppVersion(): InstalledAppVersion {
  try {
    const bridge = getAndroidBridge();
    if (bridge?.getInstalledAppVersionInfo) {
      const raw = bridge.getInstalledAppVersionInfo();
      if (raw) {
        const parsed = JSON.parse(raw) as {
          versionName?: unknown;
          versionCode?: unknown;
        };
        const vn =
          typeof parsed.versionName === 'string' && parsed.versionName.trim()
            ? parsed.versionName.trim()
            : CURRENT_APP_VERSION_NAME;
        const vc =
          typeof parsed.versionCode === 'number' && Number.isFinite(parsed.versionCode)
            ? Math.trunc(parsed.versionCode)
            : CURRENT_APP_BUILD_NUMBER;
        if (vc > 0) {
          return { versionName: vn, versionCode: vc };
        }
      }
    }
  } catch {
    // Fallback to bundled build constants
  }
  return {
    versionName: CURRENT_APP_VERSION_NAME,
    versionCode: CURRENT_APP_BUILD_NUMBER,
  };
}

export function compareSemver(a: string, b: string): number {
  const pa = a
    .replace(/^v/i, '')
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  const pb = b
    .replace(/^v/i, '')
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  const maxLen = Math.max(pa.length, pb.length);
  for (let i = 0; i < maxLen; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da !== db) return da > db ? 1 : -1;
  }
  return 0;
}

export function compareWithInstalledVersion(
  release: GithubLatestReleaseInfo,
  installed: InstalledAppVersion = getInstalledAppVersion()
): ReleaseComparisonStatus {
  if (!release.apkAsset || !release.apkAsset.directAssetUrl) {
    return 'missing-apk-asset';
  }
  if (
    typeof release.versionCode === 'number' &&
    Number.isFinite(release.versionCode) &&
    release.versionCode > 0 &&
    installed.versionCode > 0
  ) {
    if (release.versionCode > installed.versionCode) return 'update-available';
    if (release.versionCode < installed.versionCode) return 'up-to-date';
    return compareSemver(release.versionName, installed.versionName) > 0
      ? 'update-available'
      : 'up-to-date';
  }
  return compareSemver(release.versionName, installed.versionName) > 0
    ? 'update-available'
    : 'up-to-date';
}

function getConfiguredBackendBaseUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const isNativeOrigin =
    window.location.hostname === 'localhost' ||
    window.location.protocol === 'file:' ||
    window.location.protocol === 'capacitor:';

  if (!isNativeOrigin) {
    return '';
  }

  const configured =
    import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_APP_URL;
  if (typeof configured === 'string' && configured.trim()) {
    try {
      const parsed = new URL(configured.trim());
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed URL
    }
  }
  return null;
}

async function resolveFrontendPublicGithubRepo(): Promise<string | null> {
  const envRepo = normalizeRepoSlug(import.meta.env.VITE_GITHUB_REPOSITORY);
  if (envRepo) return envRepo;

  try {
    const resp = await fetch(`/release-info.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (resp.ok) {
      const payload = (await resp.json()) as {
        githubRepo?: unknown;
        releaseUrl?: unknown;
      };
      const slug =
        normalizeRepoSlug(payload?.githubRepo) ||
        normalizeRepoSlug(payload?.releaseUrl);
      if (slug) return slug;
    }
  } catch {
    // Ignore local metadata error
  }
  return null;
}

function parseVersionFromGithubPayload(
  tagName: string,
  releaseName: string,
  body: string
): { versionName: string; versionCode: number | null } {
  const tagMatch = tagName.match(/^v?(\d+\.\d+(?:\.\d+)?)(?:-b(\d+))?/i);
  const titleMatch = releaseName.match(/v?(\d+\.\d+(?:\.\d+)?)/i);
  const versionName =
    tagMatch?.[1] || titleMatch?.[1] || tagName.replace(/^v/i, '');

  let versionCode: number | null = tagMatch?.[2]
    ? Number.parseInt(tagMatch[2], 10)
    : null;
  if (versionCode === null) {
    const mTitle = releaseName.match(/Build\s+(\d+)/i);
    if (mTitle?.[1]) versionCode = Number.parseInt(mTitle[1], 10);
  }
  if (versionCode === null) {
    const mBody = body.match(/Build\s+(\d+)/i);
    if (mBody?.[1]) versionCode = Number.parseInt(mBody[1], 10);
  }
  return {
    versionName,
    versionCode: Number.isFinite(versionCode as number) ? versionCode : null,
  };
}

interface RawGithubAsset {
  id: number;
  name: string;
  size: number;
  content_type?: string;
  updated_at?: string;
  browser_download_url?: string;
}

interface RawGithubRelease {
  tag_name: string;
  name?: string;
  body?: string;
  draft?: boolean;
  prerelease?: boolean;
  published_at?: string;
  created_at?: string;
  assets?: RawGithubAsset[];
}

function pickApkAssetFromRaw(assets: RawGithubAsset[]): RawGithubAsset | null {
  const apks = assets.filter(
    (a) =>
      typeof a?.name === 'string' &&
      a.name.toLowerCase().endsWith('.apk') &&
      Boolean(a.browser_download_url)
  );
  if (apks.length === 0) return null;
  return (
    apks.find((a) => a.name.toLowerCase() === 'e-smart-pos-release.apk') ||
    apks.find(
      (a) =>
        a.name.toLowerCase().includes('release') &&
        !a.name.toLowerCase().includes('unsigned') &&
        !a.name.toLowerCase().includes('debug')
    ) ||
    apks[0]
  );
}

async function fetchPublicGithubReleaseDirect(
  repo: string
): Promise<GithubLatestReleaseInfo> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);
  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
    };
    let release: RawGithubRelease | null = null;
    const resp = await fetch(
      `https://api.github.com/repos/${repo}/releases/latest`,
      { headers, signal: controller.signal }
    );
    if (resp.ok) {
      release = (await resp.json()) as RawGithubRelease;
    } else if (resp.status === 404) {
      const listResp = await fetch(
        `https://api.github.com/repos/${repo}/releases?per_page=10`,
        { headers, signal: controller.signal }
      );
      if (listResp.ok) {
        const list = (await listResp.json()) as RawGithubRelease[];
        if (Array.isArray(list)) {
          release = list.find((r) => r && !r.draft) || null;
        }
      }
    } else if (resp.status === 403 || resp.status === 401) {
      throw new GithubReleaseSyncError(
        'GitHub API giới hạn truy cập hoặc repository ở chế độ Private.',
        'AUTH_REQUIRED',
        repo
      );
    } else {
      throw new GithubReleaseSyncError(
        `GitHub API trả về mã lỗi HTTP ${resp.status}.`,
        'UPSTREAM_ERROR',
        repo
      );
    }

    if (!release) {
      throw new GithubReleaseSyncError(
        `Repository "${repo}" chưa có bản phát hành GitHub Release nào.`,
        'NO_RELEASE_FOUND',
        repo
      );
    }

    const assets = Array.isArray(release.assets) ? release.assets : [];
    const apk = pickApkAssetFromRaw(assets);
    const { versionName, versionCode } = parseVersionFromGithubPayload(
      release.tag_name || '',
      release.name || '',
      release.body || ''
    );

    return {
      repository: repo,
      repositorySource: 'build-env',
      isPrivateRepo: false,
      tagName: release.tag_name,
      releaseName: release.name || release.tag_name,
      versionName,
      versionCode,
      publishedAt: release.published_at || release.created_at || null,
      releaseNotes: release.body || '',
      prerelease: Boolean(release.prerelease),
      hasAssets: assets.length > 0,
      apkAsset: apk
        ? {
            id: apk.id,
            name: apk.name,
            size: apk.size,
            updatedAt: apk.updated_at || null,
            contentType:
              apk.content_type || 'application/vnd.android.package-archive',
            directAssetUrl: apk.browser_download_url || null,
            githubBrowserDownloadUrl: apk.browser_download_url || null,
            proxyDownloadUrl: null,
          }
        : null,
      apkSha256: null,
      certSha256: null,
      keyAlgorithm: null,
      signerDn: null,
      syncedAt: new Date().toISOString(),
    };
  } catch (err) {
    if (err instanceof GithubReleaseSyncError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new GithubReleaseSyncError(
        'Quá thời gian kết nối tới GitHub Releases.',
        'TIMEOUT',
        repo
      );
    }
    throw new GithubReleaseSyncError(
      'Không thể kết nối tới GitHub API để kiểm tra cập nhật.',
      'NETWORK_ERROR',
      repo
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchLatestGithubRelease(): Promise<GithubLatestReleaseInfo> {
  const apiBase = getConfiguredBackendBaseUrl();

  if (apiBase !== null) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    try {
      const resp = await fetch(
        `${apiBase}/api/github/releases/latest?t=${Date.now()}`,
        {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
          signal: controller.signal,
        }
      );
      const data = (await resp.json().catch(() => null)) as
        | (GithubLatestReleaseInfo & { error?: string; errorCode?: string; repository?: string })
        | null;

      if (!resp.ok || !data || data.error) {
        throw new GithubReleaseSyncError(
          data?.error || `Không thể kiểm tra GitHub Releases (HTTP ${resp.status}).`,
          data?.errorCode || `HTTP_${resp.status}`,
          data?.repository
        );
      }

      // Normalize proxyDownloadUrl to absolute when backend base is external
      if (apiBase && data.apkAsset?.proxyDownloadUrl?.startsWith('/')) {
        data.apkAsset.proxyDownloadUrl = `${apiBase}${data.apkAsset.proxyDownloadUrl}`;
        if (data.isPrivateRepo) {
          data.apkAsset.directAssetUrl = data.apkAsset.proxyDownloadUrl;
        }
      }
      return data;
    } catch (err) {
      if (err instanceof GithubReleaseSyncError) throw err;
      // On Android Capacitor with configured backend unreachable, try public GitHub API fallback
      const publicRepo = await resolveFrontendPublicGithubRepo();
      if (publicRepo) {
        return fetchPublicGithubReleaseDirect(publicRepo);
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new GithubReleaseSyncError(
          'Quá thời gian kết nối tới máy chủ kiểm tra cập nhật.',
          'TIMEOUT'
        );
      }
      throw new GithubReleaseSyncError(
        'Không thể kết nối tới máy chủ kiểm tra cập nhật GitHub Releases.',
        'NETWORK_ERROR'
      );
    } finally {
      window.clearTimeout(timer);
    }
  }

  // Standalone native APK without external backend URL: query public GitHub API directly
  const repo = await resolveFrontendPublicGithubRepo();
  if (!repo) {
    throw new GithubReleaseSyncError(
      'Chưa cấu hình repository GitHub trong bản dựng APK (VITE_GITHUB_REPOSITORY / release-info.json).',
      'REPO_NOT_CONFIGURED'
    );
  }
  return fetchPublicGithubReleaseDirect(repo);
}

export function getEffectiveApkDownloadUrl(
  release: GithubLatestReleaseInfo | null
): string | null {
  if (!release?.apkAsset) return null;
  if (release.isPrivateRepo && release.apkAsset.proxyDownloadUrl) {
    return release.apkAsset.proxyDownloadUrl;
  }
  return (
    release.apkAsset.githubBrowserDownloadUrl ||
    release.apkAsset.directAssetUrl ||
    release.apkAsset.proxyDownloadUrl ||
    null
  );
}

export function getShareableApkDownloadUrl(
  release: GithubLatestReleaseInfo | null
): string | null {
  const raw = getEffectiveApkDownloadUrl(release);
  if (!raw) return null;
  if (raw.startsWith('/') && typeof window !== 'undefined') {
    return `${window.location.origin}${raw}`;
  }
  return raw;
}

export function formatBytesCompact(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  const kb = bytes / 1024;
  return `${Math.max(1, Math.round(kb))} KB`;
}

export function formatReleaseDateVi(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const dt = new Date(isoDate);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function downloadReleaseApkWithProgress(params: {
  release: GithubLatestReleaseInfo;
  onProgress: (progress: ApkDownloadProgress) => void;
  abortController?: AbortController;
}): Promise<{ mode: 'android-native' | 'browser'; savedFileName?: string }> {
  const { release, onProgress, abortController } = params;
  const asset = release.apkAsset;
  if (!asset) {
    throw new GithubReleaseSyncError(
      'Bản phát hành mới nhất chưa có tệp APK trong mục Assets.',
      'NO_APK_ASSET',
      release.repository
    );
  }

  const fileName = asset.name || 'e-smart-pos-release.apk';
  const bridge = getAndroidBridge();

  // Path 1: Native Android APK WebView via AndroidPosBridge (supports redirects, progress & FileProvider installer)
  if (bridge?.startApkDownload) {
    const startApkDownload = bridge.startApkDownload.bind(bridge);
    const directUrl = getEffectiveApkDownloadUrl(release);
    if (!directUrl) {
      throw new GithubReleaseSyncError(
        'Không có đường dẫn tải APK hợp lệ từ GitHub Releases Assets.',
        'NO_APK_ASSET',
        release.repository
      );
    }

    const resolvedUrl =
      directUrl.startsWith('/') && typeof window !== 'undefined'
        ? `${window.location.origin}${directUrl}`
        : directUrl;

    return await new Promise((resolve, reject) => {
      const win = window as Window & {
        __esmartApkDownloadProgress?: (
          percent: number,
          loadedBytes: number,
          totalBytes: number,
          status: string,
          message?: string,
          savedName?: string
        ) => void;
      };

      const cleanup = () => {
        if (win.__esmartApkDownloadProgress) {
          delete win.__esmartApkDownloadProgress;
        }
      };

      if (abortController) {
        abortController.signal.addEventListener(
          'abort',
          () => {
            bridge.cancelApkDownload?.();
          },
          { once: true }
        );
      }

      win.__esmartApkDownloadProgress = (
        percent,
        loadedBytes,
        totalBytes,
        status,
        message,
        savedName
      ) => {
        if (status === 'downloading') {
          onProgress({
            phase: 'downloading',
            percent: Math.max(0, Math.min(100, percent)),
            loadedBytes,
            totalBytes: totalBytes > 0 ? totalBytes : asset.size,
            message,
          });
        } else if (status === 'completed') {
          cleanup();
          const finalName = savedName || fileName;
          onProgress({
            phase: 'completed',
            percent: 100,
            loadedBytes: loadedBytes || asset.size,
            totalBytes: totalBytes || asset.size,
            message: message || 'Đã tải xong tệp APK.',
            savedFileName: finalName,
          });
          resolve({ mode: 'android-native', savedFileName: finalName });
        } else if (status === 'cancelled') {
          cleanup();
          onProgress({
            phase: 'cancelled',
            percent: 0,
            loadedBytes: 0,
            totalBytes: asset.size,
            message: 'Đã hủy tải bản cập nhật.',
          });
          reject(new GithubReleaseSyncError('Đã hủy tải bản cập nhật.', 'CANCELLED'));
        } else if (status === 'error') {
          cleanup();
          const errMsg = message || 'Không thể tải APK từ GitHub Releases.';
          onProgress({
            phase: 'error',
            percent: 0,
            loadedBytes: 0,
            totalBytes: asset.size,
            message: errMsg,
          });
          reject(new GithubReleaseSyncError(errMsg, 'DOWNLOAD_ERROR'));
        }
      };

      const startResult = startApkDownload(resolvedUrl, fileName);
      if (startResult && startResult.startsWith('ERR:')) {
        cleanup();
        const errMsg = startResult.slice(4) || 'Không thể bắt đầu tải APK.';
        onProgress({
          phase: 'error',
          percent: 0,
          loadedBytes: 0,
          totalBytes: asset.size,
          message: errMsg,
        });
        reject(new GithubReleaseSyncError(errMsg, 'DOWNLOAD_ERROR'));
      }
    });
  }

  // Path 2: Browser / PWA — use backend Asset stream proxy (gives real progress & supports private/public repos without CORS issues)
  const streamUrl = asset.proxyDownloadUrl || asset.directAssetUrl;
  if (!streamUrl) {
    throw new GithubReleaseSyncError(
      'Không tìm thấy đường dẫn tải APK trong GitHub Release Assets.',
      'NO_APK_ASSET',
      release.repository
    );
  }

  try {
    onProgress({
      phase: 'downloading',
      percent: 0,
      loadedBytes: 0,
      totalBytes: asset.size || 0,
      message: `Đang kết nối tới GitHub Release Assets (${fileName})...`,
    });

    const resp = await fetch(streamUrl, {
      cache: 'no-store',
      signal: abortController?.signal,
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }

    const headerLen = Number.parseInt(
      resp.headers.get('content-length') || '0',
      10
    );
    const totalBytes = headerLen > 0 ? headerLen : asset.size || 0;

    if (!resp.body) {
      const blob = await resp.blob();
      triggerBrowserApkSave(blob, fileName);
      onProgress({
        phase: 'completed',
        percent: 100,
        loadedBytes: blob.size,
        totalBytes: blob.size,
        message: 'Đã tải xuống tệp APK từ GitHub Releases.',
        savedFileName: fileName,
      });
      return { mode: 'browser', savedFileName: fileName };
    }

    const reader = resp.body.getReader();
    const chunks: Uint8Array[] = [];
    let loadedBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loadedBytes += value.byteLength;
        const percent =
          totalBytes > 0
            ? Math.min(99, Math.round((loadedBytes / totalBytes) * 100))
            : 0;
        onProgress({
          phase: 'downloading',
          percent,
          loadedBytes,
          totalBytes,
          message: `Đang tải ${fileName}...`,
        });
      }
    }

    const blobParts: BlobPart[] = chunks.map((chunk) => {
      const copy = new Uint8Array(chunk.byteLength);
      copy.set(chunk);
      return copy.buffer;
    });
    const apkBlob = new Blob(blobParts, {
      type: 'application/vnd.android.package-archive',
    });
    triggerBrowserApkSave(apkBlob, fileName);

    onProgress({
      phase: 'completed',
      percent: 100,
      loadedBytes: apkBlob.size,
      totalBytes: apkBlob.size,
      message: 'Đã tải xuống tệp APK từ GitHub Releases.',
      savedFileName: fileName,
    });
    return { mode: 'browser', savedFileName: fileName };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      onProgress({
        phase: 'cancelled',
        percent: 0,
        loadedBytes: 0,
        totalBytes: asset.size || 0,
        message: 'Đã hủy tải xuống.',
      });
      throw new GithubReleaseSyncError('Đã hủy tải xuống.', 'CANCELLED');
    }

    // Fallback: direct GitHub browser_download_url anchor if proxy stream unavailable
    if (asset.githubBrowserDownloadUrl) {
      const anchor = document.createElement('a');
      anchor.href = asset.githubBrowserDownloadUrl;
      anchor.download = fileName;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      onProgress({
        phase: 'completed',
        percent: 100,
        loadedBytes: asset.size || 0,
        totalBytes: asset.size || 0,
        message: 'Đã mở tải xuống trực tiếp từ GitHub Releases Assets.',
        savedFileName: fileName,
      });
      return { mode: 'browser', savedFileName: fileName };
    }

    const errMsg =
      err instanceof Error
        ? `Không thể tải APK (${err.message}).`
        : 'Không thể tải APK từ GitHub Releases.';
    onProgress({
      phase: 'error',
      percent: 0,
      loadedBytes: 0,
      totalBytes: asset.size || 0,
      message: errMsg,
    });
    throw new GithubReleaseSyncError(errMsg, 'DOWNLOAD_ERROR');
  }
}

function triggerBrowserApkSave(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
