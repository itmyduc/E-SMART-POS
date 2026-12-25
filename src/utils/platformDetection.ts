export type AppRuntimePlatform = 'android_apk' | 'pwa_standalone' | 'web';

export interface PlatformDetectionResult {
  platform: AppRuntimePlatform;
  isAndroidApk: boolean;
  isWebOrPwa: boolean;
  isPwaStandalone: boolean;
  signals: string[];
}

export interface PlatformEnvSnapshot {
  hasAndroidPosBridge?: boolean;
  capacitorIsNative?: boolean;
  capacitorPlatform?: string | null;
  protocol?: string;
  hostname?: string;
  port?: string;
  userAgent?: string;
  isStandaloneDisplayMode?: boolean;
  navigatorStandalone?: boolean;
}

function readBrowserPlatformSnapshot(): PlatformEnvSnapshot | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AndroidPosBridge?: unknown;
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
  };

  let isStandaloneDisplayMode = false;
  try {
    isStandaloneDisplayMode = window.matchMedia('(display-mode: standalone)').matches;
  } catch {
    isStandaloneDisplayMode = false;
  }

  let capacitorIsNative = false;
  let capacitorPlatform: string | null = null;
  try {
    capacitorIsNative = Boolean(win.Capacitor?.isNativePlatform?.());
    capacitorPlatform =
      typeof win.Capacitor?.getPlatform === 'function'
        ? win.Capacitor.getPlatform()
        : null;
  } catch {
    capacitorIsNative = false;
    capacitorPlatform = null;
  }

  return {
    hasAndroidPosBridge: Boolean(
      win.AndroidPosBridge && typeof win.AndroidPosBridge === 'object'
    ),
    capacitorIsNative,
    capacitorPlatform,
    protocol: window.location?.protocol || '',
    hostname: window.location?.hostname || '',
    port: window.location?.port || '',
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent || '' : '',
    isStandaloneDisplayMode,
    navigatorStandalone:
      typeof navigator !== 'undefined' &&
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
  };
}

/**
 * Multi-signal runtime platform detector (Web vs PWA Standalone vs Native Android APK).
 * Relies primarily on native JS bridges, Capacitor container hooks, and origin protocol
 * rather than User-Agent alone.
 */
export function detectAppPlatform(
  overrideEnv?: PlatformEnvSnapshot | null
): PlatformDetectionResult {
  const snap = overrideEnv !== undefined ? overrideEnv : readBrowserPlatformSnapshot();
  if (!snap) {
    return {
      platform: 'web',
      isAndroidApk: false,
      isWebOrPwa: true,
      isPwaStandalone: false,
      signals: ['non_browser_default'],
    };
  }

  const signals: string[] = [];
  const protocol = (snap.protocol || '').toLowerCase();
  const hostname = (snap.hostname || '').toLowerCase();
  const port = snap.port || '';
  const ua = (snap.userAgent || '').toLowerCase();

  if (snap.hasAndroidPosBridge) {
    signals.push('android_pos_bridge');
  }

  if (snap.capacitorIsNative || snap.capacitorPlatform === 'android') {
    signals.push('capacitor_native_android');
  }

  if (protocol === 'capacitor:' || protocol === 'file:') {
    signals.push(`embedded_protocol:${protocol}`);
  }

  // Capacitor 6 Android with androidScheme: "https" serves bundled assets on https://localhost (no port)
  const isCapacitorHttpsLocalhost =
    protocol === 'https:' && hostname === 'localhost' && port === '';
  const hasAndroidWebViewMarker =
    ua.includes('; wv)') || ua.includes('capacitor') || ua.includes('version/');
  if (isCapacitorHttpsLocalhost && (hasAndroidWebViewMarker || snap.hasAndroidPosBridge || snap.capacitorIsNative)) {
    signals.push('capacitor_https_localhost');
  }

  const isAndroidApk = signals.length > 0;
  if (isAndroidApk) {
    return {
      platform: 'android_apk',
      isAndroidApk: true,
      isWebOrPwa: false,
      isPwaStandalone: false,
      signals,
    };
  }

  const isPwaStandalone = Boolean(
    snap.isStandaloneDisplayMode || snap.navigatorStandalone
  );
  if (isPwaStandalone) {
    signals.push('standalone_display_mode');
  } else {
    signals.push('browser_web');
  }

  return {
    platform: isPwaStandalone ? 'pwa_standalone' : 'web',
    isAndroidApk: false,
    isWebOrPwa: true,
    isPwaStandalone,
    signals,
  };
}

export function isRunningInAndroidApk(
  overrideEnv?: PlatformEnvSnapshot | null
): boolean {
  return detectAppPlatform(overrideEnv).isAndroidApk;
}
