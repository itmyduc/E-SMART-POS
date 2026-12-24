import {
  CURRENT_APP_BUILD_NUMBER,
  CURRENT_APP_VERSION_NAME,
} from '../data/changelog';
import { getAndroidBridge } from './thermalPrinter';

export interface GithubRateLimitInfo {
  limit: number | null;
  remaining: number | null;
  used: number | null;
  resetEpochMs: number | null;
  resetAt: string | null;
  retryAfterSeconds?: number | null;
  updatedAt: string | null;
}

export interface GithubRecentReleaseSummary {
  id: number;
  tagName: string;
  releaseName: string;
  versionName: string;
  versionCode: number | null;
  publishedAt: string | null;
  prerelease: boolean;
  apkName: string | null;
  apkSize: number | null;
  directAssetUrl: string | null;
}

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
  recentReleases?: GithubRecentReleaseSummary[];
  rateLimit?: GithubRateLimitInfo;
  tokenConfigured?: boolean;
  fromCache?: boolean;
  syncedAt: string;
}

export interface GithubEnvVariablesStatus {
  GITHUB_REPO: { configured: boolean; valid: boolean; repository: string | null };
  VITE_GITHUB_REPO: { configured: boolean; valid: boolean; repository: string | null };
  GITHUB_REPOSITORY: { configured: boolean; valid: boolean; repository: string | null };
  GITHUB_TOKEN: { configured: boolean; valid: boolean | null };
}

export interface GithubConnectionStatus {
  ok: boolean;
  checkedAt: string;
  repository: string | null;
  repositorySource: string | null;
  isPrivateRepo: boolean | null;
  tokenConfigured: boolean;
  tokenValid: boolean | null;
  tokenMessage: string;
  envVars?: GithubEnvVariablesStatus;
  rateLimit: GithubRateLimitInfo | null;
  releaseCount: number;
  latestTag: string | null;
  latestVersionName: string | null;
  latestVersionCode: number | null;
  latestApkName: string | null;
  errorCode: string | null;
  error: string | null;
  guidance: string | null;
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
  httpStatus?: number;
  guidance?: string;
  rateLimit?: GithubRateLimitInfo;
  tokenConfigured?: boolean;
  cachedFallback?: GithubLatestReleaseInfo | null;

  constructor(
    message: string,
    code = 'SYNC_ERROR',
    repository?: string,
    extra?: {
      httpStatus?: number;
      guidance?: string;
      rateLimit?: GithubRateLimitInfo;
      tokenConfigured?: boolean;
      cachedFallback?: GithubLatestReleaseInfo | null;
    }
  ) {
    super(message);
    this.name = 'GithubReleaseSyncError';
    this.code = code;
    this.repository = repository;
    this.httpStatus = extra?.httpStatus;
    this.guidance = extra?.guidance;
    this.rateLimit = extra?.rateLimit;
    this.tokenConfigured = extra?.tokenConfigured;
    this.cachedFallback = extra?.cachedFallback;
  }
}

const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const CLIENT_RELEASE_CACHE_KEY = 'esmartpos_github_releases_cache_v1';
const BACKEND_API_URL_STORAGE_KEY = 'esmartpos_backend_api_url_v1';
const CLIENT_MEMORY_TTL_MS = 5 * 60 * 1000;
const CLIENT_MAX_RETRY_ATTEMPTS = 2;
const CLIENT_BACKOFF_BASE_MS = 500;

let memoryReleaseCache: { data: GithubLatestReleaseInfo; cachedAtMs: number } | null = null;
let inflightReleasePromise: Promise<GithubLatestReleaseInfo> | null = null;

export function resetClientGithubCachesForTest(): void {
  memoryReleaseCache = null;
  inflightReleasePromise = null;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(CLIENT_RELEASE_CACHE_KEY);
    }
  } catch {
    // Ignore storage unavailability
  }
}

function normalizeBackendUrlCandidate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isLocalDevHost =
      host === 'localhost' || host === '127.0.0.1' || host === '10.0.2.2';
    if (parsed.protocol === 'https:' || (isLocalDevHost && parsed.protocol === 'http:')) {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed URL
  }
  return null;
}

export function isRunningInNativeShell(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.hostname === 'localhost' ||
    window.location.protocol === 'file:' ||
    window.location.protocol === 'capacitor:'
  );
}

export function getSavedBackendApiBaseUrl(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(BACKEND_API_URL_STORAGE_KEY);
    return normalizeBackendUrlCandidate(raw);
  } catch {
    return null;
  }
}

export function saveBackendApiBaseUrl(rawUrl: string): {
  ok: boolean;
  origin: string | null;
  error?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(BACKEND_API_URL_STORAGE_KEY);
      }
      memoryReleaseCache = null;
    } catch {
      // Ignore storage error
    }
    return { ok: true, origin: null };
  }

  const normalized = normalizeBackendUrlCandidate(trimmed);
  if (!normalized) {
    return {
      ok: false,
      origin: null,
      error: 'Địa chỉ máy chủ phải bắt đầu bằng https:// hợp lệ (VD: https://api.example.com).',
    };
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BACKEND_API_URL_STORAGE_KEY, normalized);
    }
    memoryReleaseCache = null;
  } catch {
    return {
      ok: false,
      origin: null,
      error: 'Không thể lưu địa chỉ máy chủ vào bộ nhớ ứng dụng.',
    };
  }
  return { ok: true, origin: normalized };
}

function resolveBackendRelativeUrl(
  rawUrl: string | null | undefined,
  apiBase: string | null
): string | null {
  if (!rawUrl) return null;
  if (!rawUrl.startsWith('/')) return rawUrl;
  if (apiBase) return `${apiBase}${rawUrl}`;
  if (apiBase === '') return rawUrl;
  return null;
}

function normalizeReleaseUrlsForClient(
  release: GithubLatestReleaseInfo,
  apiBase = getConfiguredBackendBaseUrl()
): GithubLatestReleaseInfo {
  const clone: GithubLatestReleaseInfo = {
    ...release,
    apkAsset: release.apkAsset ? { ...release.apkAsset } : null,
    recentReleases: release.recentReleases
      ? release.recentReleases.map((item) => ({ ...item }))
      : undefined,
  };

  if (apiBase && clone.apkAsset) {
    if (clone.apkAsset.proxyDownloadUrl?.startsWith('/')) {
      clone.apkAsset.proxyDownloadUrl = `${apiBase}${clone.apkAsset.proxyDownloadUrl}`;
    }
    if (clone.isPrivateRepo && clone.apkAsset.proxyDownloadUrl) {
      clone.apkAsset.directAssetUrl = clone.apkAsset.proxyDownloadUrl;
    } else if (clone.apkAsset.directAssetUrl?.startsWith('/')) {
      clone.apkAsset.directAssetUrl = `${apiBase}${clone.apkAsset.directAssetUrl}`;
    }
  }

  if (apiBase && clone.recentReleases) {
    clone.recentReleases = clone.recentReleases.map((item) => ({
      ...item,
      directAssetUrl:
        resolveBackendRelativeUrl(item.directAssetUrl, apiBase) || item.directAssetUrl,
    }));
  }

  return clone;
}

export function getFreshCachedGithubRelease(): GithubLatestReleaseInfo | null {
  const now = Date.now();
  if (
    memoryReleaseCache?.data &&
    now - memoryReleaseCache.cachedAtMs < CLIENT_MEMORY_TTL_MS
  ) {
    return normalizeReleaseUrlsForClient({
      ...memoryReleaseCache.data,
      fromCache: true,
    });
  }
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(CLIENT_RELEASE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      data?: GithubLatestReleaseInfo;
      savedAtMs?: number;
    } | null;
    if (
      parsed?.data &&
      typeof parsed.data.tagName === 'string' &&
      typeof parsed.savedAtMs === 'number' &&
      now - parsed.savedAtMs < CLIENT_MEMORY_TTL_MS
    ) {
      const normalized = normalizeReleaseUrlsForClient(parsed.data);
      memoryReleaseCache = { data: normalized, cachedAtMs: parsed.savedAtMs };
      return {
        ...normalized,
        fromCache: true,
      };
    }
  } catch {
    // Ignore corrupted local cache
  }
  return null;
}

export function getCachedGithubRelease(): GithubLatestReleaseInfo | null {
  if (memoryReleaseCache?.data) {
    return normalizeReleaseUrlsForClient(memoryReleaseCache.data);
  }
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(CLIENT_RELEASE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      data?: GithubLatestReleaseInfo;
    } | null;
    if (parsed?.data && typeof parsed.data.tagName === 'string') {
      return normalizeReleaseUrlsForClient(parsed.data);
    }
  } catch {
    // Ignore corrupted local cache
  }
  return null;
}

function saveCachedGithubRelease(data: GithubLatestReleaseInfo): void {
  const normalized = normalizeReleaseUrlsForClient(data);
  memoryReleaseCache = { data: normalized, cachedAtMs: Date.now() };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        CLIENT_RELEASE_CACHE_KEY,
        JSON.stringify({ data: normalized, savedAtMs: Date.now() })
      );
    }
  } catch {
    // Ignore quota errors
  }
}

// Stored ETag helpers removed: all GitHub API requests go through server-side middleware cache & ETag.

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

export function getConfiguredBackendBaseUrl(): string | null {
  if (typeof window === 'undefined') return null;
  if (!isRunningInNativeShell()) {
    return '';
  }

  const savedOverride = getSavedBackendApiBaseUrl();
  if (savedOverride) {
    return savedOverride;
  }

  const configured =
    import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_APP_URL;
  return normalizeBackendUrlCandidate(configured);
}

async function resolveFrontendPublicGithubRepo(): Promise<string | null> {
  const envCandidates = [
    import.meta.env.VITE_GITHUB_REPO,
    import.meta.env.VITE_GITHUB_REPOSITORY,
  ];
  for (const candidate of envCandidates) {
    const slug = normalizeRepoSlug(candidate);
    if (slug) return slug;
  }

  if (typeof __ESMART_BUILD_INFO__ !== 'undefined' && __ESMART_BUILD_INFO__?.githubRepo) {
    const bundledSlug = normalizeRepoSlug(__ESMART_BUILD_INFO__.githubRepo);
    if (bundledSlug) return bundledSlug;
  }

  for (const metaPath of ['/version.json', '/release-info.json']) {
    try {
      const resp = await fetch(`${metaPath}?t=${Date.now()}`, {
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
  }
  return null;
}

export function formatRateLimitResetLabel(
  rateLimit?: GithubRateLimitInfo | null
): string | null {
  if (!rateLimit) return null;
  const effectiveEpoch =
    rateLimit.resetEpochMs && Number.isFinite(rateLimit.resetEpochMs)
      ? rateLimit.resetEpochMs
      : rateLimit.retryAfterSeconds && rateLimit.retryAfterSeconds > 0
        ? Date.now() + rateLimit.retryAfterSeconds * 1000
        : null;
  if (!effectiveEpoch) return null;
  const diffSec = Math.max(0, Math.ceil((effectiveEpoch - Date.now()) / 1000));
  const timeStr = new Date(effectiveEpoch).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  if (diffSec <= 0) return timeStr;
  if (diffSec < 60) return `${timeStr} (còn ${diffSec} giây)`;
  const diffMin = Math.ceil(diffSec / 60);
  return `${timeStr} (còn khoảng ${diffMin} phút)`;
}

export async function fetchLatestGithubRelease(options?: {
  force?: boolean;
}): Promise<GithubLatestReleaseInfo> {
  const force = Boolean(options?.force);

  if (!force) {
    const freshCached = getFreshCachedGithubRelease();
    if (freshCached) {
      return freshCached;
    }
    if (inflightReleasePromise) {
      return inflightReleasePromise;
    }
  }

  const runSync = async (): Promise<GithubLatestReleaseInfo> => {
    const cachedFallback = getCachedGithubRelease();
    const apiBase = getConfiguredBackendBaseUrl();

    if (apiBase !== null) {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 14000);
      try {
        let resp: Response | null = null;
        let lastNetErr: unknown = null;

        for (let attempt = 0; attempt <= CLIENT_MAX_RETRY_ATTEMPTS; attempt++) {
          try {
            const query = force ? `?force=1&t=${Date.now()}` : `?t=${Date.now()}`;
            resp = await fetch(`${apiBase}/api/github/releases/latest${query}`, {
              cache: 'no-store',
              headers: { 'Cache-Control': 'no-cache' },
              signal: controller.signal,
            });
            // Only retry transient gateway/backend availability responses on the client
            if (
              attempt < CLIENT_MAX_RETRY_ATTEMPTS &&
              (resp.status === 502 || resp.status === 503 || resp.status === 504)
            ) {
              await new Promise((r) =>
                window.setTimeout(r, CLIENT_BACKOFF_BASE_MS * Math.pow(2, attempt))
              );
              continue;
            }
            break;
          } catch (netErr) {
            if (netErr instanceof Error && netErr.name === 'AbortError') {
              throw netErr;
            }
            lastNetErr = netErr;
            if (attempt < CLIENT_MAX_RETRY_ATTEMPTS) {
              await new Promise((r) =>
                window.setTimeout(r, CLIENT_BACKOFF_BASE_MS * Math.pow(2, attempt))
              );
              continue;
            }
            throw lastNetErr;
          }
        }

        if (!resp) {
          throw lastNetErr || new Error('Network error');
        }

        const data = (await resp.json().catch(() => null)) as
          | (GithubLatestReleaseInfo & {
              error?: string;
              errorCode?: string;
              guidance?: string;
              repository?: string;
              tokenConfigured?: boolean;
              cachedFallback?: GithubLatestReleaseInfo | null;
            })
          | null;

        if (!resp.ok || !data || data.error) {
          const fallbackCandidate = data?.cachedFallback || cachedFallback;
          if (data?.cachedFallback) {
            saveCachedGithubRelease(data.cachedFallback);
          }
          throw new GithubReleaseSyncError(
            data?.error || `Không thể kiểm tra GitHub Releases (HTTP ${resp.status}).`,
            data?.errorCode || `HTTP_${resp.status}`,
            data?.repository,
            {
              httpStatus: resp.status,
              guidance: data?.guidance,
              rateLimit: data?.rateLimit,
              tokenConfigured: data?.tokenConfigured,
              cachedFallback: fallbackCandidate,
            }
          );
        }

        const normalizedData = normalizeReleaseUrlsForClient(data, apiBase);
        saveCachedGithubRelease(normalizedData);
        return normalizedData;
      } catch (err) {
        if (err instanceof GithubReleaseSyncError) throw err;
        if (err instanceof Error && err.name === 'AbortError') {
          throw new GithubReleaseSyncError(
            'Không thể kết nối máy chủ đồng bộ GitHub (quá thời gian phản hồi).',
            'TIMEOUT',
            undefined,
            {
              httpStatus: 504,
              guidance: 'Kiểm tra kết nối mạng rồi nhấn Thử lại đồng bộ.',
              cachedFallback,
            }
          );
        }
        throw new GithubReleaseSyncError(
          'Không thể kết nối tới máy chủ đồng bộ GitHub.',
          'NETWORK_ERROR',
          undefined,
          {
            httpStatus: 502,
            guidance: 'Kiểm tra kết nối mạng hoặc địa chỉ máy chủ HTTPS rồi nhấn Thử lại đồng bộ.',
            cachedFallback,
          }
        );
      } finally {
        window.clearTimeout(timer);
      }
    }

    // Native Android APK without a configured HTTPS backend URL: report clearly, never bypass server auth
    const repo = await resolveFrontendPublicGithubRepo();
    throw new GithubReleaseSyncError(
      'Máy chủ chưa được cấu hình cho ứng dụng APK.',
      'BACKEND_NOT_CONFIGURED',
      repo || undefined,
      {
        httpStatus: 503,
        guidance:
          'Ứng dụng APK cần kết nối qua máy chủ HTTPS trung gian (có GITHUB_REPO và GITHUB_TOKEN) để đồng bộ Repository Private. Hãy thiết lập VITE_API_BASE_URL khi đóng gói APK hoặc nhập địa chỉ máy chủ HTTPS.',
        tokenConfigured: false,
        cachedFallback,
      }
    );
  };

  inflightReleasePromise = runSync().finally(() => {
    inflightReleasePromise = null;
  });
  return inflightReleasePromise;
}

export async function checkGithubConnectionStatus(options?: {
  force?: boolean;
}): Promise<GithubConnectionStatus> {
  const force = options?.force !== false;
  const apiBase = getConfiguredBackendBaseUrl();

  if (apiBase !== null) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 14000);
    try {
      for (let attempt = 0; attempt <= 1; attempt++) {
        try {
          const resp = await fetch(
            `${apiBase}/api/github/status?force=${force ? '1' : '0'}&t=${Date.now()}`,
            {
              cache: 'no-store',
              headers: { 'Cache-Control': 'no-cache' },
              signal: controller.signal,
            }
          );
          const data = (await resp.json().catch(() => null)) as GithubConnectionStatus | null;
          if (data && typeof data.ok === 'boolean') {
            return data;
          }
          if (attempt === 0 && resp.status >= 502 && resp.status <= 504) {
            await new Promise((r) => window.setTimeout(r, CLIENT_BACKOFF_BASE_MS));
            continue;
          }
          throw new Error(`HTTP ${resp.status}`);
        } catch (innerErr) {
          if (attempt === 0 && !(innerErr instanceof Error && innerErr.name === 'AbortError')) {
            await new Promise((r) => window.setTimeout(r, CLIENT_BACKOFF_BASE_MS));
            continue;
          }
          throw innerErr;
        }
      }
    } catch {
      const configuredRepo = await resolveFrontendPublicGithubRepo();
      return {
        ok: false,
        checkedAt: new Date().toISOString(),
        repository: configuredRepo,
        repositorySource: null,
        isPrivateRepo: null,
        tokenConfigured: false,
        tokenValid: null,
        tokenMessage: 'Không thể kết nối tới máy chủ để kiểm tra trạng thái GITHUB_TOKEN.',
        rateLimit: null,
        releaseCount: 0,
        latestTag: null,
        latestVersionName: null,
        latestVersionCode: null,
        latestApkName: null,
        errorCode: 'NETWORK_ERROR',
        error: 'Không thể kết nối tới máy chủ kiểm tra GitHub.',
        guidance: 'Kiểm tra kết nối mạng hoặc địa chỉ máy chủ HTTPS rồi nhấn Kiểm tra lại.',
      };
    } finally {
      window.clearTimeout(timer);
    }
  }

  // Native Android APK without a configured HTTPS backend URL
  const repo = await resolveFrontendPublicGithubRepo();
  return {
    ok: false,
    checkedAt: new Date().toISOString(),
    repository: repo,
    repositorySource: repo ? 'build-env' : null,
    isPrivateRepo: null,
    tokenConfigured: false,
    tokenValid: null,
    tokenMessage:
      'Ứng dụng APK chưa cấu hình địa chỉ máy chủ HTTPS trung gian (không lưu GITHUB_TOKEN trong APK).',
    rateLimit: null,
    releaseCount: 0,
    latestTag: null,
    latestVersionName: null,
    latestVersionCode: null,
    latestApkName: null,
    errorCode: 'BACKEND_NOT_CONFIGURED',
    error: 'Máy chủ chưa được cấu hình.',
    guidance:
      'Cấu hình biến VITE_API_BASE_URL (địa chỉ HTTPS máy chủ chạy E-SMART POS với GITHUB_REPO và GITHUB_TOKEN) khi build APK hoặc nhập địa chỉ máy chủ HTTPS.',
  };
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
  if (raw.startsWith('/')) {
    const apiBase = getConfiguredBackendBaseUrl();
    if (apiBase) return `${apiBase}${raw}`;
    if (apiBase === '' && typeof window !== 'undefined') {
      return `${window.location.origin}${raw}`;
    }
    return null;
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

    let resolvedUrl = directUrl;
    if (directUrl.startsWith('/')) {
      const apiBase = getConfiguredBackendBaseUrl();
      if (apiBase) {
        resolvedUrl = `${apiBase}${directUrl}`;
      } else if (apiBase === '' && typeof window !== 'undefined') {
        resolvedUrl = `${window.location.origin}${directUrl}`;
      } else {
        throw new GithubReleaseSyncError(
          'Máy chủ chưa được cấu hình địa chỉ HTTPS để tải tệp APK.',
          'BACKEND_NOT_CONFIGURED',
          release.repository
        );
      }
    }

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
