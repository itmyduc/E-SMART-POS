import {
  CURRENT_APP_BUILD_NUMBER,
  CURRENT_APP_VERSION_NAME,
} from '../data/changelog';
import { compareSemver, getApiBaseUrl } from './githubReleases';
import { getAndroidBridge } from './thermalPrinter';

export type WebAppChannel = 'webapk' | 'pwa';

export type ChannelUpdateStatus =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'update_available'
  | 'offline'
  | 'error';

export interface LocalWebChannelVersion {
  versionName: string;
  buildNumber: number;
  buildId: string;
  swVersion?: string | null;
  swRegistered?: boolean;
  isStandaloneWebApk?: boolean;
}

export interface ServerWebChannelVersion {
  channel: WebAppChannel;
  appName: string;
  packageId?: string;
  versionName: string;
  buildNumber: number;
  buildId: string;
  releaseDate: string;
  releaseTitle: string;
  releaseNotes: string[];
  swVersion?: string | null;
  checkedAt: string;
}

export interface ChannelCheckResult {
  channel: WebAppChannel;
  status: ChannelUpdateStatus;
  local: LocalWebChannelVersion;
  server: ServerWebChannelVersion | null;
  hasUpdate: boolean;
  releaseDate: string | null;
  releaseTitle: string | null;
  releaseNotes: string[];
  checkedAt: string | null;
  errorCode: string | null;
  errorMessage: string | null;
}

export interface DualWebUpdateSnapshot {
  isChecking: boolean;
  isUpdating: boolean;
  isOffline: boolean;
  autoCheckOnOpen: boolean;
  lastCheckedAt: string | null;
  webapk: ChannelCheckResult;
  pwa: ChannelCheckResult;
  hasAnyUpdate: boolean;
  overallStatus: ChannelUpdateStatus;
}

export const WEB_AUTO_CHECK_STORAGE_KEY = 'esmart_web_auto_check_v1';

const VALID_SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export function getAutoCheckOnOpenSetting(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true;
    const raw = localStorage.getItem(WEB_AUTO_CHECK_STORAGE_KEY);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setAutoCheckOnOpenSetting(enabled: boolean): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WEB_AUTO_CHECK_STORAGE_KEY, enabled ? 'true' : 'false');
    }
  } catch {
    // Ignore storage quota/privacy mode failures
  }
  return enabled;
}

export function resolveWebUpdateEndpoint(
  channel: WebAppChannel,
  customApiBaseUrl?: string
): string {
  const path =
    channel === 'webapk' ? '/api/web-update/webapk' : '/api/web-update/pwa';

  if (typeof customApiBaseUrl === 'string') {
    const clean = customApiBaseUrl.trim().replace(/\/+$/, '');
    return clean ? `${clean}${path}` : path;
  }

  if (typeof window === 'undefined') {
    return path;
  }

  const isNativeApk = Boolean(getAndroidBridge());
  if (!isNativeApk && window.location.protocol.startsWith('http')) {
    return path;
  }

  const base = getApiBaseUrl().replace(/\/+$/, '');
  return base ? `${base}${path}` : path;
}

export function parseAndValidateServerVersionPayload(
  raw: unknown,
  expectedChannel: WebAppChannel
):
  | { ok: true; data: ServerWebChannelVersion }
  | { ok: false; errorCode: string; errorMessage: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      errorCode: 'INVALID_SERVER_PAYLOAD',
      errorMessage: 'Dữ liệu phiên bản từ máy chủ không đúng định dạng.',
    };
  }

  const obj = raw as Record<string, unknown>;
  if (obj.ok === false) {
    return {
      ok: false,
      errorCode: 'SERVER_REPORTED_ERROR',
      errorMessage:
        typeof obj.error === 'string' && obj.error.trim()
          ? obj.error.trim()
          : 'Máy chủ báo lỗi khi kiểm tra phiên bản.',
    };
  }

  if (typeof obj.channel === 'string' && obj.channel !== expectedChannel) {
    return {
      ok: false,
      errorCode: 'CHANNEL_MISMATCH',
      errorMessage: `Dữ liệu kênh trả về không khớp (${expectedChannel}).`,
    };
  }

  const versionName =
    typeof obj.versionName === 'string' ? obj.versionName.trim() : '';
  if (!versionName || !VALID_SEMVER_RE.test(versionName)) {
    return {
      ok: false,
      errorCode: 'INVALID_VERSION_FORMAT',
      errorMessage: 'Số phiên bản trên máy chủ không hợp lệ.',
    };
  }

  const buildNumber = Number(obj.buildNumber);
  if (!Number.isFinite(buildNumber) || buildNumber <= 0) {
    return {
      ok: false,
      errorCode: 'INVALID_BUILD_NUMBER',
      errorMessage: 'Mã Build trên máy chủ không hợp lệ.',
    };
  }

  const releaseDate =
    typeof obj.releaseDate === 'string' && obj.releaseDate.trim()
      ? obj.releaseDate.trim()
      : '';
  const releaseTitle =
    typeof obj.releaseTitle === 'string' && obj.releaseTitle.trim()
      ? obj.releaseTitle.trim()
      : `E-SMART POS v${versionName}`;
  const releaseNotes = Array.isArray(obj.releaseNotes)
    ? obj.releaseNotes
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean)
    : [];

  return {
    ok: true,
    data: {
      channel: expectedChannel,
      appName:
        typeof obj.appName === 'string' && obj.appName.trim()
          ? obj.appName.trim()
          : 'E-SMART POS',
      packageId:
        typeof obj.packageId === 'string' && obj.packageId.trim()
          ? obj.packageId.trim()
          : 'com.esmartpos.app',
      versionName,
      buildNumber: Math.trunc(buildNumber),
      buildId:
        typeof obj.buildId === 'string' && obj.buildId.trim()
          ? obj.buildId.trim()
          : `v${versionName}-b${Math.trunc(buildNumber)}`,
      releaseDate,
      releaseTitle,
      releaseNotes,
      swVersion:
        typeof obj.swVersion === 'string' && obj.swVersion.trim()
          ? obj.swVersion.trim()
          : null,
      checkedAt:
        typeof obj.checkedAt === 'string' && obj.checkedAt.trim()
          ? obj.checkedAt.trim()
          : new Date().toISOString(),
    },
  };
}

/**
 * Returns:
 *   1  if remote is newer than local
 *   0  if same version
 *  -1  if remote is older than local
 */
export function compareChannelVersions(
  remote: Pick<ServerWebChannelVersion, 'versionName' | 'buildNumber' | 'buildId'>,
  local: Pick<LocalWebChannelVersion, 'versionName' | 'buildNumber' | 'buildId'>
): 1 | 0 | -1 {
  const semverDiff = compareSemver(remote.versionName, local.versionName);
  if (semverDiff !== 0) {
    return semverDiff > 0 ? 1 : -1;
  }

  if (
    Number.isFinite(remote.buildNumber) &&
    Number.isFinite(local.buildNumber) &&
    remote.buildNumber > 0 &&
    local.buildNumber > 0 &&
    remote.buildNumber !== local.buildNumber
  ) {
    return remote.buildNumber > local.buildNumber ? 1 : -1;
  }

  if (
    remote.buildId &&
    local.buildId &&
    !remote.buildId.endsWith('-dev') &&
    !local.buildId.endsWith('-dev') &&
    remote.buildId !== local.buildId
  ) {
    return 1;
  }

  return 0;
}

export function getDefaultLocalChannelVersions(): {
  webapk: LocalWebChannelVersion;
  pwa: LocalWebChannelVersion;
} {
  let versionName = CURRENT_APP_VERSION_NAME;
  let buildNumber = CURRENT_APP_BUILD_NUMBER;
  let buildId = `v${versionName}-b${buildNumber}`;

  try {
    if (typeof __ESMART_BUILD_INFO__ !== 'undefined' && __ESMART_BUILD_INFO__) {
      versionName = __ESMART_BUILD_INFO__.versionName || versionName;
      buildNumber = Number(__ESMART_BUILD_INFO__.buildNumber) || buildNumber;
      buildId = __ESMART_BUILD_INFO__.buildId || buildId;
    }
  } catch {
    // Fallback to changelog constants in Node test runtime
  }

  const isNativeApk =
    typeof window !== 'undefined' && Boolean(getAndroidBridge());
  const isStandaloneWebApk =
    typeof window !== 'undefined' &&
    !isNativeApk &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true);

  return {
    webapk: {
      versionName,
      buildNumber,
      buildId,
      isStandaloneWebApk,
    },
    pwa: {
      versionName,
      buildNumber,
      buildId,
      swVersion: `sw-${versionName}-b${buildNumber}`,
      swRegistered: false,
    },
  };
}

export function createInitialChannelResult(
  channel: WebAppChannel,
  local: LocalWebChannelVersion
): ChannelCheckResult {
  return {
    channel,
    status: 'idle',
    local,
    server: null,
    hasUpdate: false,
    releaseDate: null,
    releaseTitle: null,
    releaseNotes: [],
    checkedAt: null,
    errorCode: null,
    errorMessage: null,
  };
}

export async function checkSingleWebChannel(params: {
  channel: WebAppChannel;
  local: LocalWebChannelVersion;
  swHasWaitingUpdate?: boolean;
  isOnline?: boolean;
  apiBaseUrl?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<ChannelCheckResult & { aborted?: boolean }> {
  const {
    channel,
    local,
    swHasWaitingUpdate = false,
    isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
    apiBaseUrl,
    timeoutMs = 7000,
    signal,
    fetchImpl = fetch,
  } = params;

  const channelLabel = channel === 'webapk' ? 'WebAPK' : 'PWA';

  if (!isOnline) {
    return {
      channel,
      status: 'offline',
      local,
      server: null,
      hasUpdate: channel === 'pwa' && swHasWaitingUpdate,
      releaseDate: null,
      releaseTitle: null,
      releaseNotes: [],
      checkedAt: new Date().toISOString(),
      errorCode: 'OFFLINE',
      errorMessage:
        'Thiết bị đang ngoại tuyến. Không thể kiểm tra cập nhật từ máy chủ.',
    };
  }

  const endpoint = resolveWebUpdateEndpoint(channel, apiBaseUrl);
  const url = `${endpoint}${endpoint.includes('?') ? '&' : '?'}t=${Date.now()}`;

  const controller = new AbortController();
  let timedOut = false;
  let abortedExternally = Boolean(signal?.aborted);

  const onExternalAbort = () => {
    abortedExternally = true;
    controller.abort();
  };

  if (signal) {
    if (signal.aborted) {
      return {
        ...createInitialChannelResult(channel, local),
        aborted: true,
      };
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const resp = await fetchImpl(url, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
      },
      signal: controller.signal,
    });

    if (!resp.ok) {
      return {
        channel,
        status: 'error',
        local,
        server: null,
        hasUpdate: channel === 'pwa' && swHasWaitingUpdate,
        releaseDate: null,
        releaseTitle: null,
        releaseNotes: [],
        checkedAt: new Date().toISOString(),
        errorCode: `HTTP_${resp.status}`,
        errorMessage:
          resp.status >= 500
            ? `Máy chủ ${channelLabel} đang gặp sự cố (HTTP ${resp.status}).`
            : `Không thể truy vấn phiên bản ${channelLabel} (HTTP ${resp.status}).`,
      };
    }

    let rawJson: unknown;
    try {
      rawJson = await resp.json();
    } catch {
      return {
        channel,
        status: 'error',
        local,
        server: null,
        hasUpdate: channel === 'pwa' && swHasWaitingUpdate,
        releaseDate: null,
        releaseTitle: null,
        releaseNotes: [],
        checkedAt: new Date().toISOString(),
        errorCode: 'INVALID_SERVER_JSON',
        errorMessage: `Máy chủ ${channelLabel} trả về JSON không hợp lệ.`,
      };
    }

    const validated = parseAndValidateServerVersionPayload(rawJson, channel);
    if (!validated.ok) {
      return {
        channel,
        status: 'error',
        local,
        server: null,
        hasUpdate: channel === 'pwa' && swHasWaitingUpdate,
        releaseDate: null,
        releaseTitle: null,
        releaseNotes: [],
        checkedAt: new Date().toISOString(),
        errorCode: validated.errorCode,
        errorMessage: validated.errorMessage,
      };
    }

    const remote = validated.data;
    const cmp = compareChannelVersions(remote, local);
    const hasUpdate =
      cmp > 0 || (channel === 'pwa' && swHasWaitingUpdate);

    return {
      channel,
      status: hasUpdate ? 'update_available' : 'up_to_date',
      local,
      server: remote,
      hasUpdate,
      releaseDate: remote.releaseDate || null,
      releaseTitle: remote.releaseTitle || null,
      releaseNotes: remote.releaseNotes,
      checkedAt: remote.checkedAt || new Date().toISOString(),
      errorCode: null,
      errorMessage: null,
    };
  } catch (err) {
    if (abortedExternally || (signal && signal.aborted)) {
      return {
        ...createInitialChannelResult(channel, local),
        aborted: true,
      };
    }

    const isAbort =
      timedOut || (err instanceof Error && err.name === 'AbortError');
    return {
      channel,
      status: 'error',
      local,
      server: null,
      hasUpdate: channel === 'pwa' && swHasWaitingUpdate,
      releaseDate: null,
      releaseTitle: null,
      releaseNotes: [],
      checkedAt: new Date().toISOString(),
      errorCode: isAbort ? 'REQUEST_TIMEOUT' : 'SERVER_UNREACHABLE',
      errorMessage: isAbort
        ? `Quá thời gian kết nối máy chủ ${channelLabel}.`
        : `Không thể kết nối máy chủ kiểm tra ${channelLabel}.`,
    };
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export function deriveOverallStatus(
  isChecking: boolean,
  isOffline: boolean,
  webapk: ChannelCheckResult,
  pwa: ChannelCheckResult
): ChannelUpdateStatus {
  if (isChecking) return 'checking';
  if (isOffline || (webapk.status === 'offline' && pwa.status === 'offline')) {
    return 'offline';
  }
  if (webapk.status === 'update_available' || pwa.status === 'update_available') {
    return 'update_available';
  }
  if (webapk.status === 'error' && pwa.status === 'error') {
    return 'error';
  }
  if (webapk.status === 'error' || pwa.status === 'error') {
    return 'error';
  }
  if (webapk.status === 'up_to_date' || pwa.status === 'up_to_date') {
    return 'up_to_date';
  }
  return 'idle';
}

export interface WebUpdateControllerOptions {
  fetchImpl?: typeof fetch;
  apiBaseUrl?: string;
  timeoutMs?: number;
  getOnlineStatus?: () => boolean;
  getLocalVersions?: () => {
    webapk: LocalWebChannelVersion;
    pwa: LocalWebChannelVersion;
  };
  getSwWaitingState?: () => boolean;
  onSwCheck?: () => Promise<void>;
}

/**
 * Stateful, abort-safe dual-channel (WebAPK + PWA) controller.
 * Rapid consecutive checks cancel previous in-flight requests cleanly so UI & state never race.
 */
export function createWebUpdateController(
  options: WebUpdateControllerOptions = {}
) {
  const {
    fetchImpl = fetch,
    apiBaseUrl,
    timeoutMs = 7000,
    getOnlineStatus = () =>
      typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
    getLocalVersions = getDefaultLocalChannelVersions,
    getSwWaitingState = () => false,
    onSwCheck,
  } = options;

  let activeController: AbortController | null = null;
  let activeSeq = 0;

  const initialLocals = getLocalVersions();
  let snapshot: DualWebUpdateSnapshot = {
    isChecking: false,
    isUpdating: false,
    isOffline: !getOnlineStatus(),
    autoCheckOnOpen: getAutoCheckOnOpenSetting(),
    lastCheckedAt: null,
    webapk: createInitialChannelResult('webapk', initialLocals.webapk),
    pwa: createInitialChannelResult('pwa', initialLocals.pwa),
    hasAnyUpdate: false,
    overallStatus: !getOnlineStatus() ? 'offline' : 'idle',
  };

  const listeners = new Set<(next: DualWebUpdateSnapshot) => void>();

  const emit = (next: DualWebUpdateSnapshot) => {
    snapshot = next;
    for (const listener of listeners) {
      listener(snapshot);
    }
  };

  const checkUpdates = async (): Promise<DualWebUpdateSnapshot> => {
    if (activeController) {
      activeController.abort();
    }
    const seq = ++activeSeq;
    const controller = new AbortController();
    activeController = controller;

    const online = getOnlineStatus();
    const locals = getLocalVersions();
    const swWaiting = getSwWaitingState();

    if (!online) {
      const [webapkOffline, pwaOffline] = await Promise.all([
        checkSingleWebChannel({
          channel: 'webapk',
          local: locals.webapk,
          swHasWaitingUpdate: false,
          isOnline: false,
          apiBaseUrl,
          timeoutMs,
          fetchImpl,
        }),
        checkSingleWebChannel({
          channel: 'pwa',
          local: locals.pwa,
          swHasWaitingUpdate: swWaiting,
          isOnline: false,
          apiBaseUrl,
          timeoutMs,
          fetchImpl,
        }),
      ]);

      if (seq === activeSeq) {
        activeController = null;
        emit({
          ...snapshot,
          isChecking: false,
          isOffline: true,
          lastCheckedAt: new Date().toISOString(),
          webapk: webapkOffline,
          pwa: pwaOffline,
          hasAnyUpdate: webapkOffline.hasUpdate || pwaOffline.hasUpdate,
          overallStatus: deriveOverallStatus(
            false,
            true,
            webapkOffline,
            pwaOffline
          ),
        });
      }
      return snapshot;
    }

    emit({
      ...snapshot,
      isChecking: true,
      isOffline: false,
      webapk: {
        ...snapshot.webapk,
        local: locals.webapk,
        status: 'checking',
        errorCode: null,
        errorMessage: null,
      },
      pwa: {
        ...snapshot.pwa,
        local: locals.pwa,
        status: 'checking',
        errorCode: null,
        errorMessage: null,
      },
      overallStatus: 'checking',
    });

    if (onSwCheck) {
      await onSwCheck().catch(() => undefined);
    }

    if (seq !== activeSeq || controller.signal.aborted) {
      return snapshot;
    }

    const latestSwWaiting = getSwWaitingState();

    const [webapkResult, pwaResult] = await Promise.all([
      checkSingleWebChannel({
        channel: 'webapk',
        local: locals.webapk,
        swHasWaitingUpdate: false,
        isOnline: true,
        apiBaseUrl,
        timeoutMs,
        signal: controller.signal,
        fetchImpl,
      }),
      checkSingleWebChannel({
        channel: 'pwa',
        local: locals.pwa,
        swHasWaitingUpdate: latestSwWaiting,
        isOnline: true,
        apiBaseUrl,
        timeoutMs,
        signal: controller.signal,
        fetchImpl,
      }),
    ]);

    if (
      seq !== activeSeq ||
      controller.signal.aborted ||
      webapkResult.aborted ||
      pwaResult.aborted
    ) {
      return snapshot;
    }

    activeController = null;
    const checkedAt =
      webapkResult.checkedAt || pwaResult.checkedAt || new Date().toISOString();

    const cleanWebapk: ChannelCheckResult = {
      channel: webapkResult.channel,
      status: webapkResult.status,
      local: webapkResult.local,
      server: webapkResult.server,
      hasUpdate: webapkResult.hasUpdate,
      releaseDate: webapkResult.releaseDate,
      releaseTitle: webapkResult.releaseTitle,
      releaseNotes: webapkResult.releaseNotes,
      checkedAt: webapkResult.checkedAt,
      errorCode: webapkResult.errorCode,
      errorMessage: webapkResult.errorMessage,
    };

    const cleanPwa: ChannelCheckResult = {
      channel: pwaResult.channel,
      status: pwaResult.status,
      local: pwaResult.local,
      server: pwaResult.server,
      hasUpdate: pwaResult.hasUpdate,
      releaseDate: pwaResult.releaseDate,
      releaseTitle: pwaResult.releaseTitle,
      releaseNotes: pwaResult.releaseNotes,
      checkedAt: pwaResult.checkedAt,
      errorCode: pwaResult.errorCode,
      errorMessage: pwaResult.errorMessage,
    };

    emit({
      ...snapshot,
      isChecking: false,
      isOffline: false,
      lastCheckedAt: checkedAt,
      webapk: cleanWebapk,
      pwa: cleanPwa,
      hasAnyUpdate: cleanWebapk.hasUpdate || cleanPwa.hasUpdate,
      overallStatus: deriveOverallStatus(false, false, cleanWebapk, cleanPwa),
    });

    return snapshot;
  };

  const setAutoCheckOnOpen = (enabled: boolean) => {
    const saved = setAutoCheckOnOpenSetting(enabled);
    emit({
      ...snapshot,
      autoCheckOnOpen: saved,
    });
  };

  const setOffline = (offline: boolean) => {
    emit({
      ...snapshot,
      isOffline: offline,
      overallStatus: deriveOverallStatus(
        snapshot.isChecking,
        offline,
        snapshot.webapk,
        snapshot.pwa
      ),
    });
  };

  const setUpdating = (updating: boolean) => {
    emit({
      ...snapshot,
      isUpdating: updating,
    });
  };

  const markSwNeedRefresh = (swRegistered = true) => {
    const locals = getLocalVersions();
    const updatedPwa: ChannelCheckResult = {
      ...snapshot.pwa,
      local: {
        ...locals.pwa,
        swRegistered,
      },
      status: 'update_available',
      hasUpdate: true,
    };
    emit({
      ...snapshot,
      pwa: updatedPwa,
      hasAnyUpdate: snapshot.webapk.hasUpdate || updatedPwa.hasUpdate,
      overallStatus: deriveOverallStatus(
        snapshot.isChecking,
        snapshot.isOffline,
        snapshot.webapk,
        updatedPwa
      ),
    });
  };

  const markSwRegistered = (swRegistered: boolean) => {
    const locals = getLocalVersions();
    emit({
      ...snapshot,
      pwa: {
        ...snapshot.pwa,
        local: {
          ...locals.pwa,
          swRegistered,
        },
      },
    });
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: (next: DualWebUpdateSnapshot) => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    checkUpdates,
    setAutoCheckOnOpen,
    setOffline,
    setUpdating,
    markSwNeedRefresh,
    markSwRegistered,
  };
}
