export interface SafeAreaInsetsSnapshot {
  top: number;
  right: number;
  bottom: number;
  left: number;
  imeOpen: boolean;
}

interface AndroidSafeAreaBridgeWindow extends Window {
  __esmartAndroidSafeArea?: Partial<SafeAreaInsetsSnapshot>;
  AndroidPosBridge?: {
    getSafeAreaInsets?: () => string;
  };
}

const ZERO_INSETS: SafeAreaInsetsSnapshot = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  imeOpen: false,
};

function sanitizeInsetValue(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return 0;
  }
  return Math.round(num * 100) / 100;
}

export function normalizeSafeAreaInsets(
  raw: Partial<SafeAreaInsetsSnapshot> | null | undefined
): SafeAreaInsetsSnapshot {
  if (!raw || typeof raw !== 'object') {
    return { ...ZERO_INSETS };
  }
  const imeOpen = Boolean(raw.imeOpen);
  return {
    top: sanitizeInsetValue(raw.top),
    right: sanitizeInsetValue(raw.right),
    bottom: imeOpen ? 0 : sanitizeInsetValue(raw.bottom),
    left: sanitizeInsetValue(raw.left),
    imeOpen,
  };
}

export function parseNativeSafeAreaPayload(
  payload: string | null | undefined
): SafeAreaInsetsSnapshot | null {
  if (!payload || typeof payload !== 'string') {
    return null;
  }
  try {
    const parsed = JSON.parse(payload) as Partial<SafeAreaInsetsSnapshot>;
    return normalizeSafeAreaInsets(parsed);
  } catch {
    return null;
  }
}

export function applySafeAreaInsetsToRoot(
  snapshot: SafeAreaInsetsSnapshot,
  rootEl?: HTMLElement | null
): void {
  const target =
    rootEl ??
    (typeof document !== 'undefined' ? document.documentElement : null);
  if (!target || !target.style) return;

  target.style.setProperty('--android-safe-top', `${snapshot.top}px`);
  target.style.setProperty('--android-safe-right', `${snapshot.right}px`);
  target.style.setProperty('--android-safe-bottom', `${snapshot.bottom}px`);
  target.style.setProperty('--android-safe-left', `${snapshot.left}px`);

  if (snapshot.imeOpen) {
    target.classList.add('esmart-ime-open');
  } else {
    target.classList.remove('esmart-ime-open');
  }
}

function isEditableElementFocused(): boolean {
  if (typeof document === 'undefined') return false;
  const active = document.activeElement as HTMLElement | null;
  if (!active) return false;
  const tag = active.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    const type = (active as HTMLInputElement).type?.toLowerCase();
    return (
      type !== 'checkbox' &&
      type !== 'radio' &&
      type !== 'button' &&
      type !== 'submit' &&
      type !== 'file' &&
      type !== 'range'
    );
  }
  return active.isContentEditable;
}

export function readAndroidSafeAreaSnapshot(): SafeAreaInsetsSnapshot | null {
  if (typeof window === 'undefined') return null;
  const w = window as AndroidSafeAreaBridgeWindow;
  if (w.AndroidPosBridge?.getSafeAreaInsets) {
    const fromBridge = parseNativeSafeAreaPayload(
      w.AndroidPosBridge.getSafeAreaInsets()
    );
    if (fromBridge) {
      w.__esmartAndroidSafeArea = fromBridge;
      return fromBridge;
    }
  }
  if (w.__esmartAndroidSafeArea) {
    return normalizeSafeAreaInsets(w.__esmartAndroidSafeArea);
  }
  return null;
}

let bridgeInitialized = false;

export function initSafeAreaBridge(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let currentSnapshot = readAndroidSafeAreaSnapshot() ?? { ...ZERO_INSETS };
  applySafeAreaInsetsToRoot(currentSnapshot);

  if (bridgeInitialized) {
    return () => {};
  }
  bridgeInitialized = true;

  let baselineHeight =
    window.visualViewport?.height || window.innerHeight || 0;
  let lastOrientation =
    window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';

  const syncFromNative = () => {
    const next = readAndroidSafeAreaSnapshot();
    if (next) {
      currentSnapshot = next;
      applySafeAreaInsetsToRoot(currentSnapshot);
    }
  };

  const syncViewportImeFallback = () => {
    const orientation =
      window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
    const currentHeight =
      window.visualViewport?.height || window.innerHeight || 0;

    if (orientation !== lastOrientation) {
      lastOrientation = orientation;
      baselineHeight = currentHeight;
    } else if (currentHeight > baselineHeight) {
      baselineHeight = currentHeight;
    }

    const nativeSnapshot = readAndroidSafeAreaSnapshot();
    if (nativeSnapshot) {
      currentSnapshot = nativeSnapshot;
      applySafeAreaInsetsToRoot(currentSnapshot);
      return;
    }

    const keyboardLikelyOpen =
      isEditableElementFocused() &&
      baselineHeight > 0 &&
      baselineHeight - currentHeight >= 150;

    applySafeAreaInsetsToRoot({
      ...currentSnapshot,
      imeOpen: keyboardLikelyOpen,
    });
  };

  const handleNativeEvent = (event: Event) => {
    const customEvent = event as CustomEvent<Partial<SafeAreaInsetsSnapshot>>;
    if (customEvent.detail) {
      currentSnapshot = normalizeSafeAreaInsets(customEvent.detail);
      applySafeAreaInsetsToRoot(currentSnapshot);
    } else {
      syncFromNative();
    }
  };

  const handleFocusChange = () => {
    window.setTimeout(syncViewportImeFallback, 60);
  };

  window.addEventListener('esmart-safe-area-change', handleNativeEvent);
  window.addEventListener('resize', syncViewportImeFallback);
  window.addEventListener('orientationchange', syncViewportImeFallback);
  document.addEventListener('focusin', handleFocusChange);
  document.addEventListener('focusout', handleFocusChange);
  window.visualViewport?.addEventListener('resize', syncViewportImeFallback);

  return () => {
    window.removeEventListener('esmart-safe-area-change', handleNativeEvent);
    window.removeEventListener('resize', syncViewportImeFallback);
    window.removeEventListener('orientationchange', syncViewportImeFallback);
    document.removeEventListener('focusin', handleFocusChange);
    document.removeEventListener('focusout', handleFocusChange);
    window.visualViewport?.removeEventListener(
      'resize',
      syncViewportImeFallback
    );
    bridgeInitialized = false;
  };
}
