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
  fromCache?: boolean;
  syncedAt: string;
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
  cachedFallback?: GithubLatestReleaseInfo | null;

  constructor(
    message: string,
    code = 'SYNC_ERROR',
    repository?: string,
    extra?: {
      httpStatus?: number;
      guidance?: string;
      rateLimit?: GithubRateLimitInfo;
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
    this.cachedFallback = extra?.cachedFallback;
  }
}

const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const CLIENT_RELEASE_CACHE_KEY = 'esmartpos_github_releases_cache_v1';
const CLIENT_ETAG_CACHE_KEY = 'esmartpos_github_etag_v1';
const CLIENT_MEMORY_TTL_MS = 60 * 1000;

let memoryReleaseCache: { data: GithubLatestReleaseInfo; cachedAtMs: number } | null = null;
let inflightReleasePromise: Promise<GithubLatestReleaseInfo> | null = null;

export function resetClientGithubCachesForTest(): void {
  memoryReleaseCache = null;
  inflightReleasePromise = null;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(CLIENT_RELEASE_CACHE_KEY);
      localStorage.removeItem(CLIENT_ETAG_CACHE_KEY);
    }
  } catch {
    // Ignore storage unavailability
  }
}

export function getCachedGithubRelease(): GithubLatestReleaseInfo | null {
  if (memoryReleaseCache?.data) {
    return memoryReleaseCache.data;
  }
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(CLIENT_RELEASE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      data?: GithubLatestReleaseInfo;
    } | null;
    if (parsed?.data && typeof parsed.data.tagName === 'string') {
      return parsed.data;
    }
  } catch {
    // Ignore corrupted local cache
  }
  return null;
}

function saveCachedGithubRelease(data: GithubLatestReleaseInfo): void {
  memoryReleaseCache = { data, cachedAtMs: Date.now() };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        CLIENT_RELEASE_CACHE_KEY,
        JSON.stringify({ data, savedAtMs: Date.now() })
      );
    }
  } catch {
    // Ignore quota errors
  }
}

function getStoredGithubEtag(repo: string): { etag: string; release: GithubLatestReleaseInfo } | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(CLIENT_ETAG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      repo?: string;
      etag?: string;
      release?: GithubLatestReleaseInfo;
    } | null;
    if (parsed?.repo === repo && parsed.etag && parsed.release) {
      return { etag: parsed.etag, release: parsed.release };
    }
  } catch {
    // Ignore malformed etag cache
  }
  return null;
}

function saveStoredGithubEtag(
  repo: string,
  etag: string | null,
  release: GithubLatestReleaseInfo
): void {
  if (!etag) return;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        CLIENT_ETAG_CACHE_KEY,
        JSON.stringify({ repo, etag, release, savedAtMs: Date.now() })
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}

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
  const envCandidates = [
    import.meta.env.VITE_GITHUB_REPOSITORY,
    import.meta.env.VITE_GITHUB_REPO,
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
  id?: number;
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

function extractRateLimitFromHeaders(headers: Headers): GithubRateLimitInfo {
  const limit = Number.parseInt(headers.get('x-ratelimit-limit') || '', 10);
  const remaining = Number.parseInt(headers.get('x-ratelimit-remaining') || '', 10);
  const used = Number.parseInt(headers.get('x-ratelimit-used') || '', 10);
  const resetSec = Number.parseInt(headers.get('x-ratelimit-reset') || '', 10);
  const resetEpochMs = Number.isFinite(resetSec) && resetSec > 0 ? resetSec * 1000 : null;
  return {
    limit: Number.isFinite(limit) ? limit : null,
    remaining: Number.isFinite(remaining) ? remaining : null,
    used: Number.isFinite(used) ? used : null,
    resetEpochMs,
    resetAt: resetEpochMs ? new Date(resetEpochMs).toISOString() : null,
    updatedAt: new Date().toISOString(),
  };
}

function mapDirectClientGithubError(
  status: number,
  headers: Headers,
  bodyText: string,
  repo: string,
  cachedFallback: GithubLatestReleaseInfo | null
): GithubReleaseSyncError {
  const rateLimit = extractRateLimitFromHeaders(headers);
  const lower = bodyText.toLowerCase();
  const rem = headers.get('x-ratelimit-remaining');
  const isRateLimit =
    status === 429 ||
    rem === '0' ||
    lower.includes('rate limit') ||
    lower.includes('secondary rate limit');

  if (status === 401) {
    return new GithubReleaseSyncError(
      'GitHub Token không hợp lệ hoặc đã hết hạn.',
      'GITHUB_TOKEN_INVALID',
      repo,
      {
        httpStatus: 401,
        guidance:
          'Kiểm tra GITHUB_TOKEN trên máy chủ (hoặc kết nối qua địa chỉ web máy chủ đối với repository Private).',
        rateLimit,
        cachedFallback,
      }
    );
  }

  if (status === 429 || (status === 403 && isRateLimit)) {
    return new GithubReleaseSyncError(
      status === 429
        ? 'GitHub đang giới hạn số lượng yêu cầu.'
        : 'GitHub API vượt giới hạn truy cập (Rate Limit).',
      'GITHUB_RATE_LIMITED',
      repo,
      {
        httpStatus: status,
        guidance:
          'Kết nối công khai không dùng Token giới hạn 60 lượt/giờ. Hãy đợi ít phút rồi thử lại hoặc cấu hình GITHUB_TOKEN trên máy chủ.',
        rateLimit,
        cachedFallback,
      }
    );
  }

  if (status === 403) {
    return new GithubReleaseSyncError(
      'Không đủ quyền truy cập repository hoặc vượt giới hạn API.',
      'GITHUB_FORBIDDEN',
      repo,
      {
        httpStatus: 403,
        guidance:
          'Repository đang giới hạn quyền hoặc ở chế độ Private. Cần máy chủ có GITHUB_TOKEN (Metadata: Read-only, Contents: Read-only).',
        rateLimit,
        cachedFallback,
      }
    );
  }

  if (status === 404) {
    return new GithubReleaseSyncError(
      'Không tìm thấy Repository hoặc Release.',
      'REPO_OR_RELEASE_NOT_FOUND',
      repo,
      {
        httpStatus: 404,
        guidance: `Kiểm tra tên repository "${repo}" đúng định dạng OWNER/REPOSITORY. Nếu repository là Private, cần đồng bộ qua máy chủ có GITHUB_TOKEN.`,
        rateLimit,
        cachedFallback,
      }
    );
  }

  return new GithubReleaseSyncError(
    `GitHub API trả về mã lỗi HTTP ${status}.`,
    `GITHUB_HTTP_${status}`,
    repo,
    { httpStatus: status, rateLimit, cachedFallback }
  );
}

async function fetchPublicGithubReleaseDirect(
  repo: string
): Promise<GithubLatestReleaseInfo> {
  const cachedFallback = getCachedGithubRelease();
  const etagEntry = getStoredGithubEtag(repo);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
    };
    if (etagEntry?.etag) {
      headers['If-None-Match'] = etagEntry.etag;
    }

    const listUrl = `https://api.github.com/repos/${repo}/releases?per_page=10`;
    let resp = await fetch(listUrl, { headers, signal: controller.signal });

    // One bounded short retry for 429 if Retry-After <= 2s
    if (resp.status === 429) {
      const ra = Number.parseInt(resp.headers.get('retry-after') || '', 10);
      if (Number.isFinite(ra) && ra > 0 && ra <= 2) {
        await new Promise((r) => window.setTimeout(r, ra * 1000));
        resp = await fetch(listUrl, { headers, signal: controller.signal });
      }
    }

    const rateLimit = extractRateLimitFromHeaders(resp.headers);

    if (resp.status === 304 && etagEntry?.release) {
      const refreshed: GithubLatestReleaseInfo = {
        ...etagEntry.release,
        fromCache: true,
        rateLimit,
        syncedAt: new Date().toISOString(),
      };
      saveCachedGithubRelease(refreshed);
      return refreshed;
    }

    if (!resp.ok) {
      const bodyText = await resp.text().catch(() => '');
      throw mapDirectClientGithubError(
        resp.status,
        resp.headers,
        bodyText,
        repo,
        cachedFallback
      );
    }

    const rawList = (await resp.json()) as RawGithubRelease[];
    const list = Array.isArray(rawList)
      ? rawList.filter((r) => Boolean(r && !r.draft))
      : [];
    const release = list[0] || null;

    if (!release) {
      throw new GithubReleaseSyncError(
        'Không tìm thấy Repository hoặc Release.',
        'NO_RELEASE_FOUND',
        repo,
        {
          httpStatus: 404,
          guidance: `Repository "${repo}" chưa có bản phát hành GitHub Release công khai nào.`,
          rateLimit,
          cachedFallback,
        }
      );
    }

    const assets = Array.isArray(release.assets) ? release.assets : [];
    const apk = pickApkAssetFromRaw(assets);
    const { versionName, versionCode } = parseVersionFromGithubPayload(
      release.tag_name || '',
      release.name || '',
      release.body || ''
    );

    const recentReleases: GithubRecentReleaseSummary[] = list.slice(0, 6).map((item, idx) => {
      const itemAssets = Array.isArray(item.assets) ? item.assets : [];
      const itemApk = pickApkAssetFromRaw(itemAssets);
      const parsed = parseVersionFromGithubPayload(
        item.tag_name || '',
        item.name || '',
        item.body || ''
      );
      return {
        id: item.id ?? idx + 1,
        tagName: item.tag_name,
        releaseName: item.name || item.tag_name,
        versionName: parsed.versionName,
        versionCode: parsed.versionCode,
        publishedAt: item.published_at || item.created_at || null,
        prerelease: Boolean(item.prerelease),
        apkName: itemApk?.name || null,
        apkSize: itemApk?.size ?? null,
        directAssetUrl: itemApk?.browser_download_url || null,
      };
    });

    const result: GithubLatestReleaseInfo = {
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
      recentReleases,
      rateLimit,
      fromCache: false,
      syncedAt: new Date().toISOString(),
    };

    saveCachedGithubRelease(result);
    saveStoredGithubEtag(repo, resp.headers.get('etag'), result);
    return result;
  } catch (err) {
    if (err instanceof GithubReleaseSyncError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new GithubReleaseSyncError(
        'Không thể kết nối GitHub (quá thời gian phản hồi).',
        'TIMEOUT',
        repo,
        {
          httpStatus: 504,
          guidance: 'Kiểm tra kết nối mạng trên thiết bị rồi nhấn Thử lại.',
          cachedFallback,
        }
      );
    }
    throw new GithubReleaseSyncError(
      'Không thể kết nối GitHub.',
      'NETWORK_ERROR',
      repo,
      {
        httpStatus: 502,
        guidance: 'Kiểm tra kết nối Internet hoặc Wi-Fi / 4G rồi nhấn Thử lại.',
        cachedFallback,
      }
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchLatestGithubRelease(options?: {
  force?: boolean;
}): Promise<GithubLatestReleaseInfo> {
  const force = Boolean(options?.force);

  if (
    !force &&
    memoryReleaseCache &&
    Date.now() - memoryReleaseCache.cachedAtMs < CLIENT_MEMORY_TTL_MS
  ) {
    return {
      ...memoryReleaseCache.data,
      fromCache: true,
    };
  }

  if (!force && inflightReleasePromise) {
    return inflightReleasePromise;
  }

  const runSync = async (): Promise<GithubLatestReleaseInfo> => {
    const cachedFallback = getCachedGithubRelease();
    const apiBase = getConfiguredBackendBaseUrl();

    if (apiBase !== null) {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 11000);
      try {
        const query = force ? `?force=1&t=${Date.now()}` : `?t=${Date.now()}`;
        const resp = await fetch(`${apiBase}/api/github/releases/latest${query}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
          signal: controller.signal,
        });
        const data = (await resp.json().catch(() => null)) as
          | (GithubLatestReleaseInfo & {
              error?: string;
              errorCode?: string;
              guidance?: string;
              repository?: string;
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
              cachedFallback: fallbackCandidate,
            }
          );
        }

        // Normalize proxyDownloadUrl to absolute when backend base is external
        if (apiBase && data.apkAsset?.proxyDownloadUrl?.startsWith('/')) {
          data.apkAsset.proxyDownloadUrl = `${apiBase}${data.apkAsset.proxyDownloadUrl}`;
          if (data.isPrivateRepo) {
            data.apkAsset.directAssetUrl = data.apkAsset.proxyDownloadUrl;
          }
        }
        saveCachedGithubRelease(data);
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
            'Không thể kết nối GitHub (quá thời gian phản hồi).',
            'TIMEOUT',
            undefined,
            { httpStatus: 504, cachedFallback }
          );
        }
        throw new GithubReleaseSyncError(
          'Không thể kết nối GitHub.',
          'NETWORK_ERROR',
          undefined,
          { httpStatus: 502, cachedFallback }
        );
      } finally {
        window.clearTimeout(timer);
      }
    }

    // Standalone native APK without external backend URL: query public GitHub API directly
    const repo = await resolveFrontendPublicGithubRepo();
    if (!repo) {
      throw new GithubReleaseSyncError(
        'Chưa cấu hình repository GitHub trong bản dựng APK (VITE_GITHUB_REPOSITORY / VITE_GITHUB_REPO).',
        'REPO_NOT_CONFIGURED',
        undefined,
        {
          httpStatus: 422,
          guidance: 'Đặt VITE_GITHUB_REPOSITORY theo định dạng OWNER/REPOSITORY trước khi đóng gói APK.',
          cachedFallback,
        }
      );
    }
    return fetchPublicGithubReleaseDirect(repo);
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
    const timer = window.setTimeout(() => controller.abort(), 11000);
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
      throw new Error(`HTTP ${resp.status}`);
    } catch {
      const publicRepo = await resolveFrontendPublicGithubRepo();
      if (!publicRepo) {
        return {
          ok: false,
          checkedAt: new Date().toISOString(),
          repository: null,
          repositorySource: null,
          isPrivateRepo: null,
          tokenConfigured: false,
          tokenValid: null,
          tokenMessage: 'Không thể kết nối tới máy chủ kiểm tra trạng thái GitHub.',
          rateLimit: null,
          releaseCount: 0,
          latestTag: null,
          latestVersionName: null,
          latestVersionCode: null,
          latestApkName: null,
          errorCode: 'NETWORK_ERROR',
          error: 'Không thể kết nối GitHub.',
          guidance: 'Kiểm tra kết nối mạng hoặc trạng thái máy chủ rồi nhấn Kiểm tra lại.',
        };
      }
    } finally {
      window.clearTimeout(timer);
    }
  }

  // Standalone APK fallback check
  const repo = await resolveFrontendPublicGithubRepo();
  if (!repo) {
    return {
      ok: false,
      checkedAt: new Date().toISOString(),
      repository: null,
      repositorySource: null,
      isPrivateRepo: null,
      tokenConfigured: false,
      tokenValid: null,
      tokenMessage: 'Chế độ APK độc lập không dùng token cục bộ.',
      rateLimit: null,
      releaseCount: 0,
      latestTag: null,
      latestVersionName: null,
      latestVersionCode: null,
      latestApkName: null,
      errorCode: 'REPO_NOT_CONFIGURED',
      error: 'Chưa cấu hình repository GitHub trong ứng dụng.',
      guidance: 'Thiết lập GITHUB_REPOSITORY hoặc VITE_GITHUB_REPOSITORY theo định dạng OWNER/REPOSITORY.',
    };
  }

  try {
    const rel = await fetchPublicGithubReleaseDirect(repo);
    return {
      ok: true,
      checkedAt: new Date().toISOString(),
      repository: rel.repository,
      repositorySource: rel.repositorySource,
      isPrivateRepo: false,
      tokenConfigured: false,
      tokenValid: null,
      tokenMessage: 'Kết nối công khai trực tiếp tới GitHub API (không chứa token trong ứng dụng).',
      rateLimit: rel.rateLimit || null,
      releaseCount: rel.recentReleases?.length || 1,
      latestTag: rel.tagName,
      latestVersionName: rel.versionName,
      latestVersionCode: rel.versionCode,
      latestApkName: rel.apkAsset?.name || null,
      errorCode: null,
      error: null,
      guidance: null,
    };
  } catch (err) {
    const syncErr = err instanceof GithubReleaseSyncError ? err : null;
    return {
      ok: false,
      checkedAt: new Date().toISOString(),
      repository: repo,
      repositorySource: 'build-env',
      isPrivateRepo: null,
      tokenConfigured: false,
      tokenValid: null,
      tokenMessage: 'Chế độ APK độc lập kết nối trực tiếp công khai (repository Private cần máy chủ có GITHUB_TOKEN).',
      rateLimit: syncErr?.rateLimit || null,
      releaseCount: 0,
      latestTag: null,
      latestVersionName: null,
      latestVersionCode: null,
      latestApkName: null,
      errorCode: syncErr?.code || 'SYNC_ERROR',
      error: syncErr?.message || 'Không thể kết nối GitHub.',
      guidance: syncErr?.guidance || null,
    };
  }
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
