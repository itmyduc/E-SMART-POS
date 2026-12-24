import type { ChangelogEntry } from '../data/changelog';

const GITHUB_RELEASE_CACHE_KEY = 'esmartpos_latest_github_release_v1';
const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export type GithubReleaseStatus =
  | 'ready'
  | 'no_release'
  | 'no_apk_asset'
  | 'unconfigured'
  | 'error';

export interface GithubReleaseInfo {
  status: GithubReleaseStatus;
  repo: string;
  tagName: string;
  releaseName: string;
  versionName: string;
  buildNumber: number | null;
  releaseUrl: string;
  downloadUrl: string;
  apkFileName: string;
  apkSizeBytes: number | null;
  apkSha256: string;
  certSha256: string;
  keyAlgorithm: string;
  releaseNotes: string;
  publishedAt: string;
  message: string | null;
  fetchedAt: string;
}

export interface LocalReleaseMeta {
  versionName?: string;
  versionCode?: number;
  apkSha256?: string;
  certSha256?: string;
  apkSizeBytes?: number;
  keystoreMode?: string;
  keyAlgorithm?: string;
  keyAlias?: string;
  githubRepo?: string;
  releaseTag?: string;
  downloadUrl?: string;
  releaseUrl?: string;
}

interface GithubAssetRaw {
  name?: string;
  size?: number;
  browser_download_url?: string;
  content_type?: string;
}

interface GithubReleaseRaw {
  tag_name?: string;
  name?: string;
  body?: string;
  draft?: boolean;
  prerelease?: boolean;
  published_at?: string;
  html_url?: string;
  assets?: GithubAssetRaw[];
}

export function isValidRepoSlug(value: unknown): value is string {
  return typeof value === 'string' && REPO_SLUG_REGEX.test(value.trim());
}

export function isSafeGithubApkDownloadUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    // Strictly allow direct GitHub Releases asset URLs; reject Actions Artifacts & redirects.
    if (host !== 'github.com' && host !== 'objects.githubusercontent.com') {
      return false;
    }
    if (parsed.pathname.includes('/actions/artifacts')) {
      return false;
    }
    return parsed.pathname.toLowerCase().endsWith('.apk');
  } catch {
    return false;
  }
}

export function parseVersionFromRelease(
  tagName: string,
  releaseName: string
): { versionName: string; buildNumber: number | null } {
  const cleanTag = (tagName || '').trim();
  const cleanName = (releaseName || '').trim();

  const tagMatch = cleanTag.match(/^v?(\d+\.\d+(?:\.\d+)?)(?:-b(\d+))?$/i);
  const nameBuildMatch = cleanName.match(/Build\s+(\d+)/i);
  const nameVerMatch = cleanName.match(/v?(\d+\.\d+(?:\.\d+)?)/i);

  const versionName =
    tagMatch?.[1] || nameVerMatch?.[1] || cleanTag.replace(/^v/i, '') || '';
  const buildStr = tagMatch?.[2] || nameBuildMatch?.[1] || '';
  const buildNum = buildStr ? Number.parseInt(buildStr, 10) : null;

  return {
    versionName,
    buildNumber: buildNum && Number.isFinite(buildNum) ? buildNum : null,
  };
}

export function parseShaFromBody(body: string, labelPattern: RegExp): string {
  const m = body.match(labelPattern);
  return m?.[1]?.trim().toLowerCase() || '';
}

export function parseReleaseNotesHighlights(body: string): string[] {
  if (!body) return [];
  const lines = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const highlights: string[] = [];
  for (const line of lines) {
    if (line === '---') break;
    if (/^#{1,4}\s*Thông tin đóng gói/i.test(line)) break;
    if (/^[-*]\s+/.test(line)) {
      const cleaned = line
        .replace(/^[-*]\s+/, '')
        .replace(/\*\*/g, '')
        .replace(/`/g, '')
        .trim();
      if (
        cleaned &&
        !/^(Phiên bản|Package ID|Tải APK trực tiếp|APK SHA-256|Signing Cert SHA-256|Keystore Alias)/i.test(
          cleaned
        )
      ) {
        highlights.push(cleaned);
      }
    }
    if (highlights.length >= 10) break;
  }
  return highlights;
}

export function releaseToChangelogEntry(
  rel: GithubReleaseRaw
): ChangelogEntry | null {
  const tagName = String(rel.tag_name || '').trim();
  const releaseName = String(rel.name || '').trim();
  const body = String(rel.body || '').trim();
  const { versionName, buildNumber } = parseVersionFromRelease(
    tagName,
    releaseName
  );
  if (!versionName || !buildNumber || buildNumber <= 0) return null;

  const highlights = parseReleaseNotesHighlights(body);
  if (highlights.length === 0) {
    highlights.push(`Phát hành chính thức E-SMART POS ${tagName || `v${versionName}`} qua GitHub Releases.`);
  }

  const publishedDate = rel.published_at
    ? String(rel.published_at).slice(0, 10)
    : '';
  const titleClean = releaseName
    ? releaseName
        .replace(/^E-SMART POS\s*/i, '')
        .replace(/^v?\d+\.\d+(?:\.\d+)?\s*/i, '')
        .replace(/^\(Build\s+\d+\)\s*/i, '')
        .replace(/^[-–—]\s*/, '')
        .trim()
    : '';

  return {
    versionName,
    buildNumber,
    releaseDate: publishedDate,
    title: titleClean || `Phát hành phiên bản ${versionName}`,
    highlights,
    packageId: 'com.esmartpos.app',
  };
}

function normalizeGithubRelease(
  repo: string,
  rel: GithubReleaseRaw
): GithubReleaseInfo {
  const tagName = String(rel.tag_name || '').trim();
  const releaseName = String(rel.name || tagName).trim();
  const body = String(rel.body || '').trim();
  const releaseUrl = String(
    rel.html_url || `https://github.com/${repo}/releases/tag/${encodeURIComponent(tagName)}`
  ).trim();
  const publishedAt = String(rel.published_at || '').trim();
  const { versionName, buildNumber } = parseVersionFromRelease(
    tagName,
    releaseName
  );

  const assets = Array.isArray(rel.assets) ? rel.assets : [];
  const apkAssets = assets.filter(
    (a) =>
      typeof a.name === 'string' &&
      a.name.toLowerCase().endsWith('.apk') &&
      isSafeGithubApkDownloadUrl(a.browser_download_url)
  );
  const preferredApk =
    apkAssets.find((a) => a.name?.toLowerCase() === 'e-smart-pos-release.apk') ||
    apkAssets[0] ||
    null;

  const apkSha256 = parseShaFromBody(
    body,
    /APK SHA-256:\*?\*?\s*`?([a-f0-9]{64})`?/i
  );
  const certSha256 = parseShaFromBody(
    body,
    /Signing Cert SHA-256:\*?\*?\s*`?([a-f0-9]{64})`?/i
  );
  const keyAlgMatch = body.match(/(\d{4}-bit\s+RSA[^,`\n)]*(?:\([^)\n]+\))?)/i);

  if (!preferredApk || !preferredApk.browser_download_url) {
    return {
      status: 'no_apk_asset',
      repo,
      tagName,
      releaseName,
      versionName,
      buildNumber,
      releaseUrl,
      downloadUrl: '',
      apkFileName: 'e-smart-pos-release.apk',
      apkSizeBytes: null,
      apkSha256,
      certSha256,
      keyAlgorithm: keyAlgMatch?.[1]?.trim() || '',
      releaseNotes: body,
      publishedAt,
      message: `Bản phát hành ${tagName || releaseName} chưa có tệp APK đính kèm trong mục Assets.`,
      fetchedAt: new Date().toISOString(),
    };
  }

  return {
    status: 'ready',
    repo,
    tagName,
    releaseName,
    versionName,
    buildNumber,
    releaseUrl,
    downloadUrl: preferredApk.browser_download_url.trim(),
    apkFileName: String(preferredApk.name || 'e-smart-pos-release.apk'),
    apkSizeBytes:
      typeof preferredApk.size === 'number' && preferredApk.size > 0
        ? preferredApk.size
        : null,
    apkSha256,
    certSha256,
    keyAlgorithm: keyAlgMatch?.[1]?.trim() || '',
    releaseNotes: body,
    publishedAt,
    message: null,
    fetchedAt: new Date().toISOString(),
  };
}

export function getCachedGithubRelease(): GithubReleaseInfo | null {
  try {
    const raw = localStorage.getItem(GITHUB_RELEASE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GithubReleaseInfo;
    if (!parsed || typeof parsed !== 'object') return null;
    if (
      parsed.status === 'ready' &&
      !isSafeGithubApkDownloadUrl(parsed.downloadUrl)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveCachedGithubRelease(info: GithubReleaseInfo): void {
  try {
    if (info.status === 'ready') {
      localStorage.setItem(GITHUB_RELEASE_CACHE_KEY, JSON.stringify(info));
    }
  } catch {
    // Ignore localStorage quota errors
  }
}

export async function fetchLocalReleaseMeta(): Promise<LocalReleaseMeta | null> {
  try {
    const r = await fetch(`/release-info.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!r.ok) return null;
    return (await r.json()) as LocalReleaseMeta;
  } catch {
    return null;
  }
}

function resolveClientRepoSlug(localMeta?: LocalReleaseMeta | null): string {
  const envRepo = import.meta.env.VITE_GITHUB_REPO;
  if (isValidRepoSlug(envRepo)) return envRepo.trim();
  if (isValidRepoSlug(localMeta?.githubRepo)) return localMeta.githubRepo.trim();
  const cached = getCachedGithubRelease();
  if (isValidRepoSlug(cached?.repo)) return cached.repo.trim();
  return '';
}

async function fetchDirectFromGithubApi(
  repo: string,
  signal: AbortSignal
): Promise<GithubReleaseInfo> {
  const headers = {
    Accept: 'application/vnd.github+json',
  };

  let resp = await fetch(
    `https://api.github.com/repos/${repo}/releases/latest`,
    { headers, cache: 'no-store', signal }
  );

  if (resp.status === 404) {
    // Check list endpoint in case only pre-release or empty list exists
    const listResp = await fetch(
      `https://api.github.com/repos/${repo}/releases?per_page=10`,
      { headers, cache: 'no-store', signal }
    );
    if (listResp.status === 404) {
      return {
        status: 'no_release',
        repo,
        tagName: '',
        releaseName: '',
        versionName: '',
        buildNumber: null,
        releaseUrl: `https://github.com/${repo}/releases`,
        downloadUrl: '',
        apkFileName: 'e-smart-pos-release.apk',
        apkSizeBytes: null,
        apkSha256: '',
        certSha256: '',
        keyAlgorithm: '',
        releaseNotes: '',
        publishedAt: '',
        message: 'Chưa có bản phát hành nào trên GitHub Releases.',
        fetchedAt: new Date().toISOString(),
      };
    }
    if (!listResp.ok) {
      throw new Error(`GitHub API HTTP ${listResp.status}`);
    }
    const list = (await listResp.json()) as GithubReleaseRaw[];
    const stable = (Array.isArray(list) ? list : []).find(
      (r) => !r.draft && !r.prerelease
    );
    if (!stable) {
      return {
        status: 'no_release',
        repo,
        tagName: '',
        releaseName: '',
        versionName: '',
        buildNumber: null,
        releaseUrl: `https://github.com/${repo}/releases`,
        downloadUrl: '',
        apkFileName: 'e-smart-pos-release.apk',
        apkSizeBytes: null,
        apkSha256: '',
        certSha256: '',
        keyAlgorithm: '',
        releaseNotes: '',
        publishedAt: '',
        message: 'Chưa có bản phát hành chính thức nào trên GitHub Releases.',
        fetchedAt: new Date().toISOString(),
      };
    }
    return normalizeGithubRelease(repo, stable);
  }

  if (!resp.ok) {
    throw new Error(`GitHub API HTTP ${resp.status}`);
  }

  const data = (await resp.json()) as GithubReleaseRaw;
  return normalizeGithubRelease(repo, data);
}

/**
 * Resolves the latest official E-SMART POS Release & direct APK Asset download URL
 * from GitHub Releases. Uses the Express proxy (/api/latest-release) when available
 * and falls back to GitHub's public API directly inside Capacitor Android APK WebView.
 */
export async function fetchLatestGithubRelease(options?: {
  force?: boolean;
  localMeta?: LocalReleaseMeta | null;
}): Promise<GithubReleaseInfo> {
  const force = Boolean(options?.force);
  const localMeta = options?.localMeta ?? (await fetchLocalReleaseMeta());
  const repoSlug = resolveClientRepoSlug(localMeta);

  // 1. Prefer Express backend proxy (supports optional server-side GITHUB_TOKEN & caching)
  if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
    const isCapacitorLocal =
      window.location.hostname === 'localhost' && window.location.port === '';
    if (!isCapacitorLocal) {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 8000);
        const params = new URLSearchParams();
        if (force) params.set('force', '1');
        if (repoSlug) params.set('repo', repoSlug);
        const qs = params.toString();
        const resp = await fetch(`/api/latest-release${qs ? `?${qs}` : ''}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        window.clearTimeout(timer);

        const contentType = resp.headers.get('content-type') || '';
        if (resp.ok && contentType.includes('application/json')) {
          const payload = (await resp.json()) as GithubReleaseInfo;
          if (payload && typeof payload.status === 'string') {
            if (
              payload.status === 'ready' &&
              isSafeGithubApkDownloadUrl(payload.downloadUrl)
            ) {
              saveCachedGithubRelease(payload);
            }
            return payload;
          }
        }
      } catch {
        // Fall through to direct GitHub API call below
      }
    }
  }

  // 2. Direct GitHub Releases API fallback (used in Capacitor APK or static hosting)
  if (!repoSlug) {
    return {
      status: 'unconfigured',
      repo: '',
      tagName: localMeta?.releaseTag || '',
      releaseName: '',
      versionName: localMeta?.versionName || '',
      buildNumber: localMeta?.versionCode ?? null,
      releaseUrl: localMeta?.releaseUrl || '',
      downloadUrl: isSafeGithubApkDownloadUrl(localMeta?.downloadUrl)
        ? localMeta!.downloadUrl!
        : '',
      apkFileName: 'e-smart-pos-release.apk',
      apkSizeBytes: localMeta?.apkSizeBytes ?? null,
      apkSha256: localMeta?.apkSha256 || '',
      certSha256: localMeta?.certSha256 || '',
      keyAlgorithm: localMeta?.keyAlgorithm || '',
      releaseNotes: '',
      publishedAt: '',
      message:
        'Chưa cấu hình repository GitHub Releases (VITE_GITHUB_REPO / GITHUB_REPO).',
      fetchedAt: new Date().toISOString(),
    };
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    const info = await fetchDirectFromGithubApi(repoSlug, controller.signal);
    window.clearTimeout(timer);
    if (info.status === 'ready') {
      saveCachedGithubRelease(info);
    }
    return info;
  } catch (err) {
    const cached = getCachedGithubRelease();
    if (cached && cached.status === 'ready') {
      return {
        ...cached,
        message: 'Đang dùng thông tin GitHub Release đã lưu gần nhất.',
      };
    }
    return {
      status: 'error',
      repo: repoSlug,
      tagName: '',
      releaseName: '',
      versionName: '',
      buildNumber: null,
      releaseUrl: `https://github.com/${repoSlug}/releases`,
      downloadUrl: '',
      apkFileName: 'e-smart-pos-release.apk',
      apkSizeBytes: null,
      apkSha256: '',
      certSha256: '',
      keyAlgorithm: '',
      releaseNotes: '',
      publishedAt: '',
      message:
        err instanceof Error
          ? `Không thể kết nối GitHub Releases (${err.message}).`
          : 'Không thể kết nối GitHub Releases.',
      fetchedAt: new Date().toISOString(),
    };
  }
}

/**
 * Fetches recent published GitHub Releases and converts them into ChangelogEntry items
 * so the in-app Update History always stays synced with GitHub Releases.
 */
export async function fetchGithubReleaseChangelogEntries(): Promise<
  ChangelogEntry[]
> {
  const localMeta = await fetchLocalReleaseMeta();
  const repoSlug = resolveClientRepoSlug(localMeta);

  if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
    const isCapacitorLocal =
      window.location.hostname === 'localhost' && window.location.port === '';
    if (!isCapacitorLocal) {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 7000);
        const params = new URLSearchParams();
        if (repoSlug) params.set('repo', repoSlug);
        const qs = params.toString();
        const resp = await fetch(`/api/github-releases${qs ? `?${qs}` : ''}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        window.clearTimeout(timer);
        const ct = resp.headers.get('content-type') || '';
        if (resp.ok && ct.includes('application/json')) {
          const data = (await resp.json()) as { releases?: GithubReleaseRaw[] };
          if (Array.isArray(data.releases)) {
            return data.releases
              .filter((r) => !r.draft && !r.prerelease)
              .map((r) => releaseToChangelogEntry(r))
              .filter((e): e is ChangelogEntry => e !== null);
          }
        }
      } catch {
        // Fall through to direct API below
      }
    }
  }

  if (!repoSlug) return [];

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 7000);
    const resp = await fetch(
      `https://api.github.com/repos/${repoSlug}/releases?per_page=15`,
      {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
        signal: controller.signal,
      }
    );
    window.clearTimeout(timer);
    if (!resp.ok) return [];
    const list = (await resp.json()) as GithubReleaseRaw[];
    if (!Array.isArray(list)) return [];
    return list
      .filter((r) => !r.draft && !r.prerelease)
      .map((r) => releaseToChangelogEntry(r))
      .filter((e): e is ChangelogEntry => e !== null);
  } catch {
    return [];
  }
}
