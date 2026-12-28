import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { isRunningInAndroidApk } from './platformDetection';
import { getAndroidBridge } from './thermalPrinter';

/**
 * Minimal OAuth 2.0 scope required to create the dedicated "E-SMART POS" folder
 * and manage backup JSON / receipt image files created by the app.
 */
export const GOOGLE_DRIVE_FILE_SCOPE =
  'https://www.googleapis.com/auth/drive.file';

export type GoogleDriveConnectionState =
  | 'disconnected'
  | 'needs_reauth'
  | 'connected';

export interface GoogleDriveAccountInfo {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export interface GoogleDriveAuthSnapshot {
  connectionState: GoogleDriveConnectionState;
  account: GoogleDriveAccountInfo | null;
  hasAccessToken: boolean;
  isAndroidApk: boolean;
}

interface AndroidOAuthBridgeResult {
  ok?: boolean;
  cancelled?: boolean;
  nonce?: string;
  idToken?: string;
  accessToken?: string;
  email?: string;
  displayName?: string;
  error?: string;
}

// Strictly in-memory OAuth access token storage.
// Never persist access tokens to localStorage, sessionStorage, or IndexedDB.
let cachedAccessToken: string | null = null;
let cachedAccessTokenAt = 0;

const authListeners = new Set<(snapshot: GoogleDriveAuthSnapshot) => void>();
let authWatcherInitialized = false;
let currentFirebaseUser: User | null = null;

function ensureFirebaseApp(): FirebaseApp {
  if (getApps().length > 0) {
    return getApp();
  }
  return initializeApp({
    apiKey: firebaseConfig.apiKey,
    authDomain: firebaseConfig.authDomain,
    projectId: firebaseConfig.projectId,
    storageBucket: firebaseConfig.storageBucket,
    messagingSenderId: firebaseConfig.messagingSenderId,
    appId: firebaseConfig.appId,
  });
}

export function getFirebaseAuthInstance(): Auth {
  const app = ensureFirebaseApp();
  const auth = getAuth(app);
  ensureAuthStateWatcher(auth);
  return auth;
}

function mapFirebaseUser(user: User | null): GoogleDriveAccountInfo | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email || null,
    displayName: user.displayName || null,
    photoURL: user.photoURL || null,
  };
}

export function getGoogleDriveAuthSnapshot(): GoogleDriveAuthSnapshot {
  const auth = getFirebaseAuthInstance();
  const user = currentFirebaseUser || auth.currentUser;
  const account = mapFirebaseUser(user);
  const hasToken = Boolean(cachedAccessToken);

  let connectionState: GoogleDriveConnectionState = 'disconnected';
  if (account) {
    connectionState = hasToken ? 'connected' : 'needs_reauth';
  }

  return {
    connectionState,
    account,
    hasAccessToken: hasToken,
    isAndroidApk: isRunningInAndroidApk(),
  };
}

function emitAuthSnapshot(): void {
  const snapshot = getGoogleDriveAuthSnapshot();
  for (const listener of authListeners) {
    try {
      listener(snapshot);
    } catch {
      // Isolate listener errors
    }
  }
}

function ensureAuthStateWatcher(auth: Auth): void {
  if (authWatcherInitialized || typeof window === 'undefined') return;
  authWatcherInitialized = true;
  currentFirebaseUser = auth.currentUser;

  onAuthStateChanged(auth, (user) => {
    currentFirebaseUser = user;
    if (!user) {
      cachedAccessToken = null;
      cachedAccessTokenAt = 0;
    }
    emitAuthSnapshot();
  });
}

export function subscribeGoogleDriveAuth(
  listener: (snapshot: GoogleDriveAuthSnapshot) => void
): () => void {
  ensureAuthStateWatcher(getFirebaseAuthInstance());
  authListeners.add(listener);
  listener(getGoogleDriveAuthSnapshot());
  return () => {
    authListeners.delete(listener);
  };
}

export function getInMemoryDriveAccessToken(): string | null {
  if (!cachedAccessToken) return null;
  // Standard OAuth 2.0 implicit/popup access token lifetime ~55 minutes safety window
  if (Date.now() - cachedAccessTokenAt > 55 * 60 * 1000) {
    return cachedAccessToken; // Let Drive API validate or refresh cleanly on 401
  }
  return cachedAccessToken;
}

export function setInMemoryDriveAccessToken(token: string | null): void {
  cachedAccessToken = token && token.trim() ? token.trim() : null;
  cachedAccessTokenAt = cachedAccessToken ? Date.now() : 0;
  emitAuthSnapshot();
}

export function clearCachedAccessToken(): void {
  if (!cachedAccessToken) return;
  cachedAccessToken = null;
  cachedAccessTokenAt = 0;
  emitAuthSnapshot();
}

export function createGoogleDriveAuthProvider(
  loginHintEmail?: string | null
): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.addScope(GOOGLE_DRIVE_FILE_SCOPE);
  const customParams: Record<string, string> = {
    prompt: 'select_account',
    include_granted_scopes: 'true',
  };
  if (loginHintEmail && loginHintEmail.includes('@')) {
    customParams.login_hint = loginHintEmail;
  }
  provider.setCustomParameters(customParams);
  return provider;
}

export function generateOAuthNonce(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function mapGoogleAuthErrorMessage(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const message =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';

  if (code === 'auth/popup-blocked') {
    return 'Trình duyệt đang chặn cửa sổ đăng nhập Google. Vui lòng cho phép popup rồi thử lại.';
  }
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request'
  ) {
    return 'Bạn đã đóng cửa sổ đăng nhập Google trước khi hoàn tất.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Không thể kết nối máy chủ Google. Vui lòng kiểm tra Wi-Fi/4G và thử lại.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Tên miền hiện tại chưa được cấp phép OAuth trong Firebase Authorized Domains.';
  }
  if (code === 'auth/user-disabled') {
    return 'Tài khoản Google này hiện đang bị tạm khóa.';
  }
  if (
    message.includes('disallowed_useragent') ||
    message.includes('403')
  ) {
    return 'WebView nhúng bị Google OAuth từ chối. Ứng dụng sẽ dùng Chrome Custom Tabs để đăng nhập an toàn.';
  }

  return (
    message || 'Không thể đăng nhập tài khoản Google Drive. Vui lòng thử lại.'
  );
}

function awaitAndroidOAuthBridgeResult(
  expectedNonce: string,
  timeoutMs = 180000
): Promise<AndroidOAuthBridgeResult> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timerId: number | null = null;
    const win = window as Window & {
      __esmartGoogleOAuthResult?: (raw: unknown) => void;
    };

    const prevHook = win.__esmartGoogleOAuthResult;

    const cleanup = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      window.removeEventListener('esmart-google-oauth-result', onCustomEvent);
      if (win.__esmartGoogleOAuthResult === onBridgeHook) {
        win.__esmartGoogleOAuthResult = prevHook;
      }
    };

    const handlePayload = (raw: unknown) => {
      if (settled) return;
      let parsed: AndroidOAuthBridgeResult | null = null;
      if (typeof raw === 'string') {
        try {
          parsed = JSON.parse(raw) as AndroidOAuthBridgeResult;
        } catch {
          parsed = null;
        }
      } else if (raw && typeof raw === 'object') {
        parsed = raw as AndroidOAuthBridgeResult;
      }
      if (!parsed) return;

      // Strictly verify session nonce when present
      if (parsed.nonce && parsed.nonce !== expectedNonce) {
        return;
      }

      settled = true;
      cleanup();
      resolve(parsed);
    };

    const onBridgeHook = (raw: unknown) => {
      handlePayload(raw);
    };

    const onCustomEvent = (evt: Event) => {
      const detail = (evt as CustomEvent<unknown>).detail;
      handlePayload(detail);
    };

    win.__esmartGoogleOAuthResult = onBridgeHook;
    window.addEventListener('esmart-google-oauth-result', onCustomEvent);

    timerId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      getAndroidBridge()?.cancelGoogleDriveOAuth?.();
      reject(
        new Error(
          'Hết thời gian chờ đăng nhập Google Drive trên trình duyệt hệ thống. Vui lòng thử lại.'
        )
      );
    }, timeoutMs);

    const bridge = getAndroidBridge();
    if (!bridge?.startGoogleDriveOAuth) {
      settled = true;
      cleanup();
      reject(
        new Error(
          'Cầu nối đăng nhập Google Drive Android chưa sẵn sàng trong bản APK này.'
        )
      );
      return;
    }

    try {
      const launchStatus = bridge.startGoogleDriveOAuth(expectedNonce) || '';
      if (launchStatus.startsWith('ERR:')) {
        settled = true;
        cleanup();
        reject(new Error(launchStatus.slice(4).trim() || 'Không thể mở Chrome Custom Tabs để đăng nhập Google.'));
      }
    } catch (err) {
      settled = true;
      cleanup();
      reject(
        err instanceof Error
          ? err
          : new Error('Không thể khởi chạy đăng nhập Google Drive.')
      );
    }
  });
}

export interface ConnectGoogleDriveResult {
  cancelled?: boolean;
  accessToken?: string;
  account?: GoogleDriveAccountInfo;
}

/**
 * Interactive sign-in with Google OAuth 2.0 (`drive.file` scope only).
 * - Web/PWA: uses synchronous click-triggered Firebase `signInWithPopup`.
 * - Android APK WebView: routes via loopback HTTP server + Chrome Custom Tabs
 *   (`esmartpos://oauth-complete`) to bypass Google `disallowed_useragent` blocks
 *   and immediately returns focus back into the app.
 */
export async function connectGoogleDriveAccount(options?: {
  loginHintEmail?: string | null;
}): Promise<ConnectGoogleDriveResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error(
      'Không có kết nối Internet. Vui lòng bật Wi-Fi hoặc dữ liệu di động để kết nối Google Drive.'
    );
  }

  const auth = getFirebaseAuthInstance();
  const bridge = getAndroidBridge();

  if (isRunningInAndroidApk() && bridge?.startGoogleDriveOAuth) {
    const nonce = generateOAuthNonce(24);
    const nativeRes = await awaitAndroidOAuthBridgeResult(nonce);
    if (nativeRes.cancelled) {
      return { cancelled: true };
    }
    if (!nativeRes.ok || !nativeRes.accessToken) {
      throw new Error(
        nativeRes.error ||
          'Đăng nhập Google Drive chưa hoàn tất hoặc chưa cấp quyền Google Drive.'
      );
    }

    if (nativeRes.idToken || nativeRes.accessToken) {
      const cred = GoogleAuthProvider.credential(
        nativeRes.idToken || null,
        nativeRes.accessToken
      );
      const userCred = await signInWithCredential(auth, cred);
      currentFirebaseUser = userCred.user;
    }

    setInMemoryDriveAccessToken(nativeRes.accessToken);
    const account: GoogleDriveAccountInfo = mapFirebaseUser(
      auth.currentUser
    ) || {
      uid: auth.currentUser?.uid || 'android_oauth_user',
      email: nativeRes.email || auth.currentUser?.email || null,
      displayName:
        nativeRes.displayName || auth.currentUser?.displayName || null,
      photoURL: auth.currentUser?.photoURL || null,
    };

    return {
      accessToken: nativeRes.accessToken,
      account,
    };
  }

  // Standard Web / PWA flow
  try {
    const provider = createGoogleDriveAuthProvider(options?.loginHintEmail);
    const result = await signInWithPopup(auth, provider);
    const cred = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = cred?.accessToken || '';

    if (!accessToken) {
      throw new Error(
        'Không nhận được mã truy cập Google Drive. Vui lòng cấp quyền truy cập tệp ứng dụng khi đăng nhập.'
      );
    }

    currentFirebaseUser = result.user;
    setInMemoryDriveAccessToken(accessToken);

    const account = mapFirebaseUser(result.user);
    if (!account) {
      throw new Error('Không đọc được thông tin tài khoản Google sau khi đăng nhập.');
    }

    return { accessToken, account };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request'
    ) {
      return { cancelled: true };
    }
    throw new Error(mapGoogleAuthErrorMessage(err));
  }
}

export class DriveReauthRequiredError extends Error {
  constructor(
    message = 'Phiên kết nối Google Drive cần xác thực lại trước khi đồng bộ đám mây.'
  ) {
    super(message);
    this.name = 'DriveReauthRequiredError';
  }
}

/**
 * Retrieves the active in-memory Google Drive access token.
 * When missing on cold restart or expired, optionally prompts interactive re-auth.
 */
export async function ensureDriveAccessToken(options?: {
  interactiveIfNeeded?: boolean;
  loginHintEmail?: string | null;
}): Promise<{ token: string; account: GoogleDriveAccountInfo | null }> {
  const existing = getInMemoryDriveAccessToken();
  const snap = getGoogleDriveAuthSnapshot();
  if (existing) {
    return { token: existing, account: snap.account };
  }

  if (!options?.interactiveIfNeeded) {
    throw new DriveReauthRequiredError();
  }

  const res = await connectGoogleDriveAccount({
    loginHintEmail: options.loginHintEmail || snap.account?.email,
  });
  if (res.cancelled || !res.accessToken) {
    throw new Error('Đã hủy xác thực Google Drive.');
  }
  return {
    token: res.accessToken,
    account: res.account || getGoogleDriveAuthSnapshot().account,
  };
}

export async function disconnectGoogleDriveAccount(): Promise<void> {
  const tokenToRevoke = cachedAccessToken;
  cachedAccessToken = null;
  cachedAccessTokenAt = 0;

  if (tokenToRevoke && typeof fetch === 'function') {
    try {
      await fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ token: tokenToRevoke }).toString(),
      });
    } catch {
      // Best-effort token revocation
    }
  }

  try {
    const auth = getFirebaseAuthInstance();
    await signOut(auth);
  } finally {
    currentFirebaseUser = null;
    cachedAccessToken = null;
    cachedAccessTokenAt = 0;
    emitAuthSnapshot();
  }
}
