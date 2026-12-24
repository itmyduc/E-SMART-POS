import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  CURRENT_APP_BUILD_NUMBER,
  CURRENT_APP_VERSION_NAME,
} from '../data/changelog';
import {
  GithubLatestReleaseInfo,
  compareSemver,
  fetchLatestGithubRelease,
} from './githubReleases';
import { getAndroidBridge } from './thermalPrinter';

export interface WebApkBuildVersion {
  appName: string;
  versionName: string;
  buildNumber: number;
  buildId: string;
  builtAt: string;
  githubRepo: string | null;
}

export interface WebApkUpdaterState {
  initialized: boolean;
  isNativeApk: boolean;
  isStandaloneWebApk: boolean;
  isOffline: boolean;
  swRegistered: boolean;
  needRefresh: boolean;
  serverHasNewerVersion: boolean;
  updateAvailable: boolean;
  dismissedBanner: boolean;
  isChecking: boolean;
  isUpdating: boolean;
  currentVersion: WebApkBuildVersion;
  serverVersion: WebApkBuildVersion | null;
  githubRelease: GithubLatestReleaseInfo | null;
  githubAheadOfWeb: boolean;
  lastCheckedAt: string | null;
  statusMessage: string | null;
  errorMessage: string | null;
}

function getLocalBuildVersion(): WebApkBuildVersion {
  try {
    if (typeof __ESMART_BUILD_INFO__ !== 'undefined' && __ESMART_BUILD_INFO__) {
      return __ESMART_BUILD_INFO__;
    }
  } catch {
    // Fallback to changelog constants
  }
  return {
    appName: 'E-SMART POS',
    versionName: CURRENT_APP_VERSION_NAME,
    buildNumber: CURRENT_APP_BUILD_NUMBER,
    buildId: `v${CURRENT_APP_VERSION_NAME}-b${CURRENT_APP_BUILD_NUMBER}`,
    builtAt: '',
    githubRepo: null,
  };
}

function detectStandaloneWebApk(isNativeApk: boolean): boolean {
  if (typeof window === 'undefined' || isNativeApk) return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

const initialLocalVersion = getLocalBuildVersion();
const initialNativeApk = typeof window !== 'undefined' && Boolean(getAndroidBridge());

let state: WebApkUpdaterState = {
  initialized: false,
  isNativeApk: initialNativeApk,
  isStandaloneWebApk: detectStandaloneWebApk(initialNativeApk),
  isOffline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
  swRegistered: false,
  needRefresh: false,
  serverHasNewerVersion: false,
  updateAvailable: false,
  dismissedBanner: false,
  isChecking: false,
  isUpdating: false,
  currentVersion: initialLocalVersion,
  serverVersion: null,
  githubRelease: null,
  githubAheadOfWeb: false,
  lastCheckedAt: null,
  statusMessage: null,
  errorMessage: null,
};

const listeners = new Set<(next: WebApkUpdaterState) => void>();

function setState(patch: Partial<WebApkUpdaterState>) {
  state = { ...state, ...patch };
  state.updateAvailable = state.needRefresh || state.serverHasNewerVersion;
  for (const listener of listeners) {
    listener(state);
  }
}

let swRegistrationRef: ServiceWorkerRegistration | null = null;
let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let initStarted = false;
let isReloadingForUpdate = false;
let lastGithubCheckMs = 0;

function isServerBuildNewer(
  remote: WebApkBuildVersion,
  local: WebApkBuildVersion
): boolean {
  if (
    Number.isFinite(remote.buildNumber) &&
    Number.isFinite(local.buildNumber) &&
    remote.buildNumber > 0 &&
    local.buildNumber > 0 &&
    remote.buildNumber !== local.buildNumber
  ) {
    return remote.buildNumber > local.buildNumber;
  }

  const semverCmp = compareSemver(remote.versionName, local.versionName);
  if (semverCmp !== 0) {
    return semverCmp > 0;
  }

  // Same versionName & buildNumber: compare production buildId timestamps (ignore -dev suffix)
  if (
    remote.buildId &&
    local.buildId &&
    !remote.buildId.endsWith('-dev') &&
    !local.buildId.endsWith('-dev') &&
    remote.buildId !== local.buildId
  ) {
    return true;
  }

  return false;
}

function isGithubReleaseAheadOfLocal(
  release: GithubLatestReleaseInfo | null,
  local: WebApkBuildVersion
): boolean {
  if (!release) return false;
  if (
    typeof release.versionCode === 'number' &&
    Number.isFinite(release.versionCode) &&
    release.versionCode > 0 &&
    local.buildNumber > 0
  ) {
    if (release.versionCode > local.buildNumber) return true;
    if (release.versionCode < local.buildNumber) return false;
  }
  return compareSemver(release.versionName, local.versionName) > 0;
}

export async function clearStaticAssetCachesPreservingData(): Promise<number> {
  // ONLY deletes Cache Storage (JS/CSS/HTML/static assets).
  // NEVER touches localStorage or IndexedDB (xanhsm_pos_backup_db), keeping 100% of receipts, passengers, profiles & backups intact.
  if (typeof window === 'undefined' || !('caches' in window)) {
    return 0;
  }
  const keys = await window.caches.keys();
  await Promise.all(keys.map((key) => window.caches.delete(key)));
  return keys.length;
}

export async function checkForWebApkUpdate(options?: {
  includeGithub?: boolean;
  userInitiated?: boolean;
}): Promise<WebApkUpdaterState> {
  const { includeGithub = false, userInitiated = false } = options || {};
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  if (isOffline) {
    setState({
      isOffline: true,
      isChecking: false,
      statusMessage: userInitiated
        ? 'Đang ngoại tuyến — ứng dụng đang dùng bản lưu cục bộ ổn định.'
        : state.statusMessage,
    });
    return state;
  }

  setState({
    isOffline: false,
    isChecking: true,
    errorMessage: null,
    ...(userInitiated ? { dismissedBanner: false } : {}),
  });

  try {
    if (!state.isNativeApk && swRegistrationRef) {
      await swRegistrationRef.update().catch(() => undefined);
    }

    let serverVersion = state.serverVersion;
    let serverHasNewerVersion = state.serverHasNewerVersion;

    if (!state.isNativeApk) {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 7000);
      try {
        const resp = await fetch(`/version.json?t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
          signal: controller.signal,
        });
        if (resp.ok) {
          const parsed = (await resp.json()) as Partial<WebApkBuildVersion>;
          if (parsed && typeof parsed.versionName === 'string') {
            serverVersion = {
              appName: parsed.appName || 'E-SMART POS',
              versionName: parsed.versionName,
              buildNumber: Number(parsed.buildNumber) || state.currentVersion.buildNumber,
              buildId: parsed.buildId || '',
              builtAt: parsed.builtAt || '',
              githubRepo:
                typeof parsed.githubRepo === 'string' ? parsed.githubRepo : null,
            };
            serverHasNewerVersion = isServerBuildNewer(
              serverVersion,
              state.currentVersion
            );
          }
        }
      } catch {
        // Offline or transient network error; preserve existing state
      } finally {
        window.clearTimeout(timer);
      }
    }

    let githubRelease = state.githubRelease;
    const now = Date.now();
    if (includeGithub || now - lastGithubCheckMs > 10 * 60 * 1000) {
      lastGithubCheckMs = now;
      const fetchedRelease = await fetchLatestGithubRelease({
        force: Boolean(userInitiated),
      }).catch(() => null);
      if (fetchedRelease) {
        githubRelease = fetchedRelease;
      }
    }

    const githubAheadOfWeb = isGithubReleaseAheadOfLocal(
      githubRelease,
      state.currentVersion
    );
    const hasUpdate = state.needRefresh || serverHasNewerVersion;

    setState({
      isChecking: false,
      serverVersion,
      serverHasNewerVersion,
      githubRelease,
      githubAheadOfWeb,
      lastCheckedAt: new Date().toISOString(),
      statusMessage: hasUpdate
        ? `Đã phát hiện phiên bản WebAPK mới (${
            serverVersion?.versionName || state.currentVersion.versionName
          } · Build ${
            serverVersion?.buildNumber || state.currentVersion.buildNumber
          }).`
        : userInitiated
          ? `WebAPK đang ở phiên bản mới nhất (${state.currentVersion.versionName} · Build ${state.currentVersion.buildNumber}).`
          : null,
    });
  } catch (err) {
    setState({
      isChecking: false,
      errorMessage:
        err instanceof Error
          ? err.message
          : 'Không thể kiểm tra phiên bản WebAPK mới.',
    });
  }

  return state;
}

export async function applyWebApkUpdate(options?: {
  forceClearCache?: boolean;
}): Promise<void> {
  if (typeof window === 'undefined' || state.isUpdating) return;
  const forceClearCache = Boolean(options?.forceClearCache);

  setState({
    isUpdating: true,
    errorMessage: null,
    statusMessage: 'Đang làm mới bộ nhớ đệm và tải phiên bản mới...',
  });

  try {
    // Step 1: Purge static asset Cache Storage (preserves all IndexedDB & localStorage user data)
    await clearStaticAssetCachesPreservingData();

    // Step 2: Activate waiting SW or force clean re-registration on next load
    if (forceClearCache && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((reg) => reg.unregister()));
    } else if (updateSWFn && state.needRefresh) {
      isReloadingForUpdate = true;
      await Promise.race([
        updateSWFn(true),
        new Promise((resolve) => window.setTimeout(resolve, 2000)),
      ]);
    } else if (swRegistrationRef?.waiting) {
      isReloadingForUpdate = true;
      swRegistrationRef.waiting.postMessage({ type: 'SKIP_WAITING' });
      await new Promise((resolve) => window.setTimeout(resolve, 1200));
    }
  } catch {
    // Proceed to reload even if SW activation throws
  }

  // Step 3: Reload cleanly at the stable root/origin path (never creates duplicate WebAPK URLs)
  isReloadingForUpdate = true;
  const stableUrl =
    window.location.pathname === '/' ? window.location.origin + '/' : window.location.href;
  window.location.replace(stableUrl);
}

export function dismissWebApkUpdateBanner(): void {
  setState({ dismissedBanner: true });
}

export function initWebApkUpdater(): void {
  if (typeof window === 'undefined' || initStarted) return;
  initStarted = true;

  const isNativeApk = Boolean(getAndroidBridge());
  const isStandaloneWebApk = detectStandaloneWebApk(isNativeApk);

  setState({
    initialized: true,
    isNativeApk,
    isStandaloneWebApk,
  });

  // Inside native Android Capacitor APK: never keep a Web Service Worker around,
  // so APK updates always serve fresh bundled assets/public/ immediately.
  if (isNativeApk) {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => undefined);
    }
    return;
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (isReloadingForUpdate) return;
      // Another tab or waiting worker activated: only reload if we detected an update
      if (state.needRefresh || state.serverHasNewerVersion) {
        isReloadingForUpdate = true;
        window.location.reload();
      }
    });

    try {
      updateSWFn = registerSW({
        immediate: true,
        onNeedRefresh() {
          setState({
            needRefresh: true,
            dismissedBanner: false,
            statusMessage: 'Đã có phiên bản WebAPK mới sẵn sàng cài đặt.',
          });
          void checkForWebApkUpdate({ includeGithub: false });
        },
        onOfflineReady() {
          setState({
            swRegistered: true,
            statusMessage: 'WebAPK đã sẵn sàng hoạt động ngoại tuyến.',
          });
        },
        onRegisteredSW(_swUrl, registration) {
          swRegistrationRef = registration || null;
          setState({ swRegistered: Boolean(registration) });

          if (registration) {
            void registration.update().catch(() => undefined);
          }
          void checkForWebApkUpdate({ includeGithub: true });
        },
        onRegisterError(err) {
          setState({
            swRegistered: false,
            errorMessage:
              err instanceof Error
                ? `Không thể khởi tạo Service Worker: ${err.message}`
                : null,
          });
        },
      });
    } catch {
      // Fallback when SW is unavailable in restricted browser context
      void checkForWebApkUpdate({ includeGithub: true });
    }
  } else {
    void checkForWebApkUpdate({ includeGithub: true });
  }

  // Periodic background check (every 5 minutes) + resume/reconnect checks
  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void checkForWebApkUpdate({ includeGithub: false });
    }
  }, 5 * 60 * 1000);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkForWebApkUpdate({ includeGithub: false });
    }
  });

  window.addEventListener('online', () => {
    setState({ isOffline: false });
    void checkForWebApkUpdate({ includeGithub: true });
  });

  window.addEventListener('offline', () => {
    setState({ isOffline: true });
  });
}

export function useWebApkUpdater() {
  const [snapshot, setSnapshot] = useState<WebApkUpdaterState>(state);

  useEffect(() => {
    setSnapshot(state);
    listeners.add(setSnapshot);
    return () => {
      listeners.delete(setSnapshot);
    };
  }, []);

  return {
    ...snapshot,
    checkForUpdate: checkForWebApkUpdate,
    applyUpdate: applyWebApkUpdate,
    dismissBanner: dismissWebApkUpdateBanner,
  };
}
