import {
  BUNDLED_CHANGELOG,
  CURRENT_APP_BUILD_NUMBER,
  ChangelogEntry,
} from '../data/changelog';

const CHANGELOG_CACHE_KEY = 'esmartpos_changelog_history_v1';
const CHANGELOG_META_KEY = 'esmartpos_changelog_meta_v1';

interface ChangelogFeedPayload {
  entries?: unknown;
  updatedAt?: unknown;
}

interface StoredChangelogMeta {
  lastSyncedAt: string | null;
  lastBundleBuild: number;
}

export interface ChangelogLoadResult {
  entries: ChangelogEntry[];
  source: 'network' | 'cache' | 'offline';
  lastSyncedAt: string | null;
  errorMessage: string | null;
}

function compareSemverDesc(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const maxLen = Math.max(pa.length, pb.length);
  for (let i = 0; i < maxLen; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (db !== da) return db - da;
  }
  return 0;
}

function normalizeEntry(raw: unknown): ChangelogEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const versionName =
    typeof obj.versionName === 'string' ? obj.versionName.trim() : '';
  const buildNumber =
    typeof obj.buildNumber === 'number' && Number.isFinite(obj.buildNumber)
      ? Math.trunc(obj.buildNumber)
      : Number.parseInt(String(obj.buildNumber ?? ''), 10);
  const releaseDate =
    typeof obj.releaseDate === 'string' && obj.releaseDate.trim()
      ? obj.releaseDate.trim()
      : '';
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  const highlights = Array.isArray(obj.highlights)
    ? obj.highlights
        .filter((line): line is string => typeof line === 'string')
        .map((line) => line.trim())
        .filter(Boolean)
    : [];
  const packageId =
    typeof obj.packageId === 'string' ? obj.packageId.trim() : undefined;

  if (!versionName || !Number.isFinite(buildNumber) || buildNumber <= 0) {
    return null;
  }
  if (highlights.length === 0) return null;

  return {
    versionName,
    buildNumber,
    releaseDate,
    title: title || `Cập nhật phiên bản ${versionName}`,
    highlights,
    packageId,
  };
}

/**
 * Merges cached, bundled, and remote changelog entries without ever losing
 * historical versions or allowing stale cached notes to overwrite newer APK releases.
 */
export function mergeChangelogEntries(params: {
  cached?: ChangelogEntry[];
  bundled?: ChangelogEntry[];
  remote?: ChangelogEntry[];
}): ChangelogEntry[] {
  const { cached = [], bundled = BUNDLED_CHANGELOG, remote = [] } = params;
  const byBuild = new Map<number, ChangelogEntry>();

  // 1. Seed with older cached entries first (so stale cache never overrides newer builds)
  for (const item of cached) {
    const norm = normalizeEntry(item);
    if (norm) {
      byBuild.set(norm.buildNumber, norm);
    }
  }

  // 2. Apply bundled entries from the installed APK (authoritative for all shipped builds)
  for (const item of bundled) {
    const norm = normalizeEntry(item);
    if (norm) {
      byBuild.set(norm.buildNumber, norm);
    }
  }

  // 3. Apply remote entries (authoritative for new versions or server-side release note updates)
  for (const item of remote) {
    const norm = normalizeEntry(item);
    if (!norm) continue;
    const existing = byBuild.get(norm.buildNumber);
    // Never let an older remote feed overwrite a newer installed APK's bundled entry if highlights look older/empty
    if (!existing || norm.buildNumber >= CURRENT_APP_BUILD_NUMBER) {
      byBuild.set(norm.buildNumber, norm);
    } else if (norm.highlights.length >= existing.highlights.length) {
      byBuild.set(norm.buildNumber, norm);
    }
  }

  return Array.from(byBuild.values()).sort((a, b) => {
    if (b.buildNumber !== a.buildNumber) {
      return b.buildNumber - a.buildNumber;
    }
    return compareSemverDesc(a.versionName, b.versionName);
  });
}

export function buildChangelogEntryFromRelease(release: {
  versionName: string;
  versionCode: number | null;
  publishedAt: string | null;
  releaseName: string;
  releaseNotes: string;
}): ChangelogEntry | null {
  const vn = (release.versionName || '').trim();
  if (!vn) return null;
  const fallbackBuild =
    release.versionCode && release.versionCode > 0
      ? release.versionCode
      : CURRENT_APP_BUILD_NUMBER + 1;

  const noteLines = (release.releaseNotes || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*#>\s]+/, '').trim())
    .filter((line) => line.length >= 6 && !/^https?:\/\//i.test(line))
    .slice(0, 6);

  return {
    versionName: vn,
    buildNumber: fallbackBuild,
    releaseDate: release.publishedAt
      ? release.publishedAt.slice(0, 10)
      : new Date().toISOString().slice(0, 10),
    title: release.releaseName || `Phát hành GitHub Release v${vn}`,
    packageId: 'com.esmartpos.app',
    highlights:
      noteLines.length > 0
        ? noteLines
        : [`Phát hành bản cập nhật ${vn} (Build ${fallbackBuild}) từ GitHub Releases.`],
  };
}

function readCachedEntries(): ChangelogEntry[] {
  try {
    const raw = localStorage.getItem(CHANGELOG_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => normalizeEntry(item))
      .filter((item): item is ChangelogEntry => item !== null);
  } catch {
    return [];
  }
}

function readCachedMeta(): StoredChangelogMeta {
  try {
    const raw = localStorage.getItem(CHANGELOG_META_KEY);
    if (!raw) {
      return { lastSyncedAt: null, lastBundleBuild: CURRENT_APP_BUILD_NUMBER };
    }
    const parsed = JSON.parse(raw) as Partial<StoredChangelogMeta>;
    return {
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      lastBundleBuild:
        typeof parsed.lastBundleBuild === 'number'
          ? parsed.lastBundleBuild
          : 0,
    };
  } catch {
    return { lastSyncedAt: null, lastBundleBuild: 0 };
  }
}

function persistChangelogState(
  entries: ChangelogEntry[],
  lastSyncedAt: string | null
): void {
  try {
    localStorage.setItem(CHANGELOG_CACHE_KEY, JSON.stringify(entries));
    const meta: StoredChangelogMeta = {
      lastSyncedAt,
      lastBundleBuild: CURRENT_APP_BUILD_NUMBER,
    };
    localStorage.setItem(CHANGELOG_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore localStorage quota errors
  }
}

export function getImmediateChangelogSnapshot(): ChangelogLoadResult {
  const cached = readCachedEntries();
  const meta = readCachedMeta();
  const merged = mergeChangelogEntries({
    cached,
    bundled: BUNDLED_CHANGELOG,
  });
  // Persist immediately when the installed APK upgraded to a newer buildNumber
  if (meta.lastBundleBuild < CURRENT_APP_BUILD_NUMBER || cached.length === 0) {
    persistChangelogState(merged, meta.lastSyncedAt);
  }
  return {
    entries: merged,
    source: 'cache',
    lastSyncedAt: meta.lastSyncedAt,
    errorMessage: null,
  };
}

function buildChangelogFetchUrls(): string[] {
  const urls: string[] = [];
  const bust = `t=${Date.now()}`;

  const envUrl = import.meta.env.VITE_CHANGELOG_URL;
  if (typeof envUrl === 'string' && envUrl.trim()) {
    try {
      const parsed = new URL(envUrl.trim());
      parsed.searchParams.set('t', String(Date.now()));
      urls.push(parsed.toString());
    } catch {
      // Ignore malformed custom URL
    }
  } else {
    const officialSite = import.meta.env.VITE_OFFICIAL_WEBSITE;
    const isCapacitorLocal =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.protocol === 'file:');
    if (isCapacitorLocal && typeof officialSite === 'string' && officialSite.trim()) {
      try {
        const siteUrl = new URL('/changelog.json', officialSite.trim());
        siteUrl.searchParams.set('t', String(Date.now()));
        urls.push(siteUrl.toString());
      } catch {
        // Ignore malformed site URL
      }
    }
  }

  urls.push(`/changelog.json?${bust}`);
  return urls;
}

export async function refreshChangelogHistory(): Promise<ChangelogLoadResult> {
  const cached = readCachedEntries();
  const meta = readCachedMeta();
  const offlineFallback = mergeChangelogEntries({
    cached,
    bundled: BUNDLED_CHANGELOG,
  });

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    // Still attempt local /changelog.json when bundled inside Capacitor offline WebView
    try {
      const localResp = await fetch(`/changelog.json?t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (localResp.ok) {
        const payload = (await localResp.json()) as ChangelogFeedPayload;
        const remoteEntries = Array.isArray(payload?.entries)
          ? payload.entries
              .map((item) => normalizeEntry(item))
              .filter((item): item is ChangelogEntry => item !== null)
          : [];
        const mergedLocal = mergeChangelogEntries({
          cached,
          bundled: BUNDLED_CHANGELOG,
          remote: remoteEntries,
        });
        persistChangelogState(mergedLocal, meta.lastSyncedAt);
        return {
          entries: mergedLocal,
          source: 'offline',
          lastSyncedAt: meta.lastSyncedAt,
          errorMessage: null,
        };
      }
    } catch {
      // Fall back to cached + bundled entries
    }

    persistChangelogState(offlineFallback, meta.lastSyncedAt);
    return {
      entries: offlineFallback,
      source: 'offline',
      lastSyncedAt: meta.lastSyncedAt,
      errorMessage: null,
    };
  }

  const candidateUrls = buildChangelogFetchUrls();
  let lastError: string | null = null;

  for (const url of candidateUrls) {
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 7000);
      const response = await fetch(url, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache',
        },
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);

      if (!response.ok) {
        lastError = `Máy chủ trả về mã lỗi HTTP ${response.status} khi tải lịch sử cập nhật.`;
        continue;
      }

      const payload = (await response.json()) as ChangelogFeedPayload;
      if (!payload || !Array.isArray(payload.entries)) {
        lastError = 'Dữ liệu lịch sử cập nhật JSON không đúng định dạng.';
        continue;
      }

      const remoteEntries = payload.entries
        .map((item) => normalizeEntry(item))
        .filter((item): item is ChangelogEntry => item !== null);

      if (remoteEntries.length === 0) {
        lastError = 'Nguồn dữ liệu lịch sử cập nhật không có bản ghi hợp lệ.';
        continue;
      }

      const merged = mergeChangelogEntries({
        cached,
        bundled: BUNDLED_CHANGELOG,
        remote: remoteEntries,
      });
      const syncedAt = new Date().toISOString();
      persistChangelogState(merged, syncedAt);

      return {
        entries: merged,
        source: 'network',
        lastSyncedAt: syncedAt,
        errorMessage: null,
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        lastError = 'Quá thời gian kết nối khi tải lịch sử cập nhật.';
      } else {
        lastError =
          err instanceof Error
            ? `Không thể tải lịch sử cập nhật (${err.message}).`
            : 'Không thể kết nối để tải lịch sử cập nhật.';
      }
    }
  }

  persistChangelogState(offlineFallback, meta.lastSyncedAt);
  return {
    entries: offlineFallback,
    source: 'cache',
    lastSyncedAt: meta.lastSyncedAt,
    errorMessage: lastError,
  };
}

export function formatChangelogDateVi(isoDate: string): string {
  if (!isoDate) return '';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const dt = new Date(isoDate);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}
