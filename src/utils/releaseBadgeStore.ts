import type {
  GithubLatestReleaseInfo,
  GithubRecentReleaseSummary,
  InstalledAppVersion,
} from './githubReleases';

export const RELEASE_BADGE_STORAGE_KEY = 'esmartpos_release_badge_state_v1';

export type ReleaseBadgeVisualState =
  | 'new'
  | 'viewed'
  | 'downloading'
  | 'success'
  | 'error'
  | 'idle';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface PersistedReleaseBadgeData {
  viewedReleaseIds: string[];
  downloadedReleaseIds: string[];
  updatedAt: string;
}

export interface ReleaseRuntimeDownloadState {
  status: 'downloading' | 'success' | 'error';
  message?: string;
  updatedAt: number;
}

export interface ReleaseIdentityInput {
  repository?: string | null;
  id?: number | string | null;
  tagName?: string | null;
  versionName?: string | null;
  versionCode?: number | null;
}

export interface ReleaseSnapshot {
  viewedReleaseIds: ReadonlySet<string>;
  downloadedReleaseIds: ReadonlySet<string>;
  runtimeDownloads: ReadonlyMap<string, ReleaseRuntimeDownloadState>;
  isOffline: boolean;
  lastError: string | null;
}

export interface ResolvedReleaseBadge {
  releaseId: string;
  state: ReleaseBadgeVisualState;
  isPulseActive: boolean;
  isNewerThanInstalled: boolean;
  isViewed: boolean;
  /** True even if download failed so retry keeps unviewed NEW awareness intact */
  preservesUnviewedNew: boolean;
  errorMessage?: string;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof localStorage !== 'undefined') {
      return localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function normalizeTag(tagOrVersion: string | null | undefined): string {
  return (tagOrVersion || '')
    .trim()
    .replace(/^refs\/tags\//i, '')
    .toLowerCase();
}

export function getCanonicalReleaseId(input: ReleaseIdentityInput): string {
  const repo = (input.repository || 'itmyduc/E-SMART-POS').trim().toLowerCase();
  if (input.id !== undefined && input.id !== null && String(input.id).trim() !== '') {
    return `${repo}:id:${String(input.id).trim()}`;
  }
  const tag = normalizeTag(input.tagName) || normalizeTag(input.versionName);
  if (tag) {
    return `${repo}:tag:${tag}`;
  }
  if (typeof input.versionCode === 'number' && Number.isFinite(input.versionCode)) {
    return `${repo}:build:${input.versionCode}`;
  }
  return `${repo}:unknown`;
}

export function parseSemverParts(version: string | null | undefined): number[] {
  const cleaned = (version || '')
    .trim()
    .replace(/^v/i, '')
    .split(/[-+]/)[0];
  if (!cleaned) return [];
  return cleaned
    .split('.')
    .map((part) => {
      const n = Number.parseInt(part, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
}

export function compareSemverStrings(
  a: string | null | undefined,
  b: string | null | undefined
): number {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

/**
 * Returns true strictly when candidate release is newer than installed version.
 * Uses versionCode first if both sides have positive integers; otherwise semver.
 */
export function isReleaseNewerThanInstalled(
  release: Pick<ReleaseIdentityInput, 'versionName' | 'versionCode' | 'tagName'>,
  installed: InstalledAppVersion
): boolean {
  const relCode =
    typeof release.versionCode === 'number' && release.versionCode > 0
      ? release.versionCode
      : null;
  const instCode =
    typeof installed.versionCode === 'number' && installed.versionCode > 0
      ? installed.versionCode
      : null;

  if (relCode !== null && instCode !== null && relCode !== instCode) {
    return relCode > instCode;
  }

  const candidateVer = release.versionName || release.tagName || '';
  return compareSemverStrings(candidateVer, installed.versionName) > 0;
}

/**
 * Returns the canonical release id of the single newest published release
 * (among a list of releases) that is strictly ahead of installedVersion,
 * or null if none is newer.
 */
export function findNewestEligibleReleaseId(
  releases: ReadonlyArray<ReleaseIdentityInput>,
  installed: InstalledAppVersion
): string | null {
  let best: ReleaseIdentityInput | null = null;
  for (const rel of releases) {
    if (!isReleaseNewerThanInstalled(rel, installed)) continue;
    if (!best) {
      best = rel;
      continue;
    }
    const relCode = rel.versionCode ?? 0;
    const bestCode = best.versionCode ?? 0;
    if (relCode > 0 && bestCode > 0 && relCode !== bestCode) {
      if (relCode > bestCode) best = rel;
      continue;
    }
    const cmp = compareSemverStrings(
      rel.versionName || rel.tagName,
      best.versionName || best.tagName
    );
    if (cmp > 0) best = rel;
  }
  return best ? getCanonicalReleaseId(best) : null;
}

export function buildReleaseEntriesFromLatest(
  latest: GithubLatestReleaseInfo | null
): Array<ReleaseIdentityInput & {
  releaseName: string;
  publishedAt: string | null;
  prerelease: boolean;
  apkName: string | null;
  apkSize: number | null;
  directAssetUrl: string | null;
  isLatestAsset: boolean;
}> {
  if (!latest) return [];

  const recent: GithubRecentReleaseSummary[] = Array.isArray(latest.recentReleases)
    ? latest.recentReleases
    : [];

  if (recent.length > 0) {
    return recent.map((item, idx) => ({
      repository: latest.repository,
      id: item.id,
      tagName: item.tagName,
      versionName: item.versionName,
      versionCode: item.versionCode,
      releaseName: item.releaseName || item.tagName,
      publishedAt: item.publishedAt,
      prerelease: item.prerelease,
      apkName: item.apkName,
      apkSize: item.apkSize,
      directAssetUrl: item.directAssetUrl,
      isLatestAsset: idx === 0 || item.tagName === latest.tagName,
    }));
  }

  return [
    {
      repository: latest.repository,
      id: null,
      tagName: latest.tagName,
      versionName: latest.versionName,
      versionCode: latest.versionCode,
      releaseName: latest.releaseName || latest.tagName,
      publishedAt: latest.publishedAt,
      prerelease: latest.prerelease,
      apkName: latest.apkAsset?.name || null,
      apkSize: latest.apkAsset?.size ?? null,
      directAssetUrl:
        latest.apkAsset?.githubBrowserDownloadUrl ||
        latest.apkAsset?.directAssetUrl ||
        latest.apkAsset?.proxyDownloadUrl ||
        null,
      isLatestAsset: true,
    },
  ];
}

export function createReleaseBadgeStore(customStorage?: StorageLike | null) {
  let viewedSet = new Set<string>();
  let downloadedSet = new Set<string>();
  const runtimeDownloads = new Map<string, ReleaseRuntimeDownloadState>();
  let isOffline = false;
  let lastError: string | null = null;
  const listeners = new Set<() => void>();

  const getStorage = () =>
    customStorage !== undefined ? customStorage : getDefaultStorage();

  const loadFromStorage = () => {
    viewedSet = new Set<string>();
    downloadedSet = new Set<string>();
    const storage = getStorage();
    if (!storage) return;
    try {
      const raw = storage.getItem(RELEASE_BADGE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedReleaseBadgeData>;
      if (Array.isArray(parsed.viewedReleaseIds)) {
        for (const id of parsed.viewedReleaseIds) {
          if (typeof id === 'string' && id.trim()) {
            viewedSet.add(id.trim());
          }
        }
      }
      if (Array.isArray(parsed.downloadedReleaseIds)) {
        for (const id of parsed.downloadedReleaseIds) {
          if (typeof id === 'string' && id.trim()) {
            downloadedSet.add(id.trim());
          }
        }
      }
    } catch {
      // Ignore corrupt storage entries safely without crashing UI
    }
  };

  const persist = () => {
    const storage = getStorage();
    if (!storage) return;
    const payload: PersistedReleaseBadgeData = {
      viewedReleaseIds: Array.from(viewedSet),
      downloadedReleaseIds: Array.from(downloadedSet),
      updatedAt: new Date().toISOString(),
    };
    try {
      storage.setItem(RELEASE_BADGE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  };

  const emit = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  loadFromStorage();

  return {
    getSnapshot(): ReleaseSnapshot {
      return {
        viewedReleaseIds: new Set(viewedSet),
        downloadedReleaseIds: new Set(downloadedSet),
        runtimeDownloads: new Map(runtimeDownloads),
        isOffline,
        lastError,
      };
    },

    reloadFromStorage(): void {
      loadFromStorage();
      emit();
    },

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    markViewed(releaseId: string): void {
      const id = releaseId.trim();
      if (!id) return;
      if (viewedSet.has(id)) return;
      viewedSet.add(id);
      persist();
      emit();
    },

    setDownloadState(
      releaseId: string,
      status: 'idle' | 'downloading' | 'success' | 'error',
      message?: string
    ): void {
      const id = releaseId.trim();
      if (!id) return;

      if (status === 'idle') {
        runtimeDownloads.delete(id);
        emit();
        return;
      }

      if (status === 'downloading') {
        runtimeDownloads.set(id, {
          status: 'downloading',
          message,
          updatedAt: Date.now(),
        });
        emit();
        return;
      }

      if (status === 'error') {
        // Never mark viewed or downloaded on failure so unviewed NEW state stays preserved!
        runtimeDownloads.set(id, {
          status: 'error',
          message: message || 'Tải xuống thất bại.',
          updatedAt: Date.now(),
        });
        emit();
        return;
      }

      // status === 'success'
      runtimeDownloads.set(id, {
        status: 'success',
        message,
        updatedAt: Date.now(),
      });
      downloadedSet.add(id);
      viewedSet.add(id);
      persist();
      emit();
    },

    setNetworkState(offline: boolean, errorMessage?: string | null): void {
      const nextErr = errorMessage ?? null;
      if (isOffline === offline && lastError === nextErr) return;
      isOffline = offline;
      lastError = nextErr;
      emit();
    },

    resolveBadge(
      release: ReleaseIdentityInput,
      installed: InstalledAppVersion,
      newestEligibleReleaseId: string | null
    ): ResolvedReleaseBadge {
      const releaseId = getCanonicalReleaseId(release);
      const runtime = runtimeDownloads.get(releaseId);
      const isNewer = isReleaseNewerThanInstalled(release, installed);
      const isViewed = viewedSet.has(releaseId);
      const isDownloaded = downloadedSet.has(releaseId);
      const isNewestCandidate =
        Boolean(newestEligibleReleaseId) && releaseId === newestEligibleReleaseId;
      const isUnviewedNew = isNewer && isNewestCandidate && !isViewed && !isDownloaded;

      // Strict mutually-exclusive priority:
      // 1. downloading -> overrides NEW (zero overlap)
      // 2. error -> shows Error/Retry, NEVER fake Success, preserves unviewed NEW flag
      // 3. success -> stops Pulse & NEW permanently for this Release ID
      // 4. new -> strictly newest unviewed release ahead of installed version
      // 5. viewed -> newer release already seen or downloaded
      // 6. idle -> current/older/normal release (no NEW)
      if (runtime?.status === 'downloading') {
        return {
          releaseId,
          state: 'downloading',
          isPulseActive: false,
          isNewerThanInstalled: isNewer,
          isViewed,
          preservesUnviewedNew: isUnviewedNew,
          errorMessage: runtime.message,
        };
      }

      if (runtime?.status === 'error') {
        return {
          releaseId,
          state: 'error',
          isPulseActive: false,
          isNewerThanInstalled: isNewer,
          isViewed,
          preservesUnviewedNew: isUnviewedNew,
          errorMessage: runtime.message,
        };
      }

      if (runtime?.status === 'success' || isDownloaded) {
        return {
          releaseId,
          state: 'success',
          isPulseActive: false,
          isNewerThanInstalled: isNewer,
          isViewed: true,
          preservesUnviewedNew: false,
          errorMessage: runtime?.message,
        };
      }

      if (isUnviewedNew) {
        return {
          releaseId,
          state: 'new',
          isPulseActive: true,
          isNewerThanInstalled: true,
          isViewed: false,
          preservesUnviewedNew: true,
        };
      }

      if (isNewer && isViewed) {
        return {
          releaseId,
          state: 'viewed',
          isPulseActive: false,
          isNewerThanInstalled: true,
          isViewed: true,
          preservesUnviewedNew: false,
        };
      }

      if (isViewed && !isNewer) {
        return {
          releaseId,
          state: 'viewed',
          isPulseActive: false,
          isNewerThanInstalled: false,
          isViewed: true,
          preservesUnviewedNew: false,
        };
      }

      return {
        releaseId,
        state: 'idle',
        isPulseActive: false,
        isNewerThanInstalled: isNewer,
        isViewed,
        preservesUnviewedNew: false,
      };
    },
  };
}

export const releaseBadgeStore = createReleaseBadgeStore();
