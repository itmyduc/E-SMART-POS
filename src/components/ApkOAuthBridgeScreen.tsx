import React, { useMemo, useState } from 'react';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import {
  IconCheck,
  IconError,
  IconLoading,
  IconShield,
  IconWarning,
} from './AppIcons';
import {
  createGoogleDriveAuthProvider,
  getFirebaseAuthInstance,
  mapGoogleAuthErrorMessage,
} from '../utils/googleDriveAuth';

interface ApkOAuthBridgeScreenProps {
  nonce: string;
}

function isValidOAuthNonce(value: string): boolean {
  return /^[a-zA-Z0-9_-]{16,128}$/.test(value);
}

export const ApkOAuthBridgeScreen: React.FC<ApkOAuthBridgeScreenProps> = ({
  nonce,
}) => {
  const [status, setStatus] = useState<
    'ready' | 'signing_in' | 'success' | 'cancelled' | 'error'
  >('ready');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [signedEmail, setSignedEmail] = useState<string | null>(null);

  const nonceValid = useMemo(() => isValidOAuthNonce(nonce), [nonce]);

  const sendCallbackToApp = async (payload: Record<string, unknown>) => {
    await fetch('/oauth-callback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  };

  const navigateBackToApp = (cancelled = false) => {
    const targetUrl = `esmartpos://oauth-complete?nonce=${encodeURIComponent(
      nonce
    )}${cancelled ? '&cancelled=1' : ''}`;
    window.location.href = targetUrl;
  };

  const handleSignInClick = async () => {
    if (!nonceValid) {
      setStatus('error');
      setErrorMsg('Mã xác thực phiên OAuth không hợp lệ.');
      return;
    }

    setStatus('signing_in');
    setErrorMsg(null);

    try {
      const auth = getFirebaseAuthInstance();
      const provider = createGoogleDriveAuthProvider();
      const result = await signInWithPopup(auth, provider);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      const accessToken = cred?.accessToken || '';
      const idToken = cred?.idToken || '';

      if (!accessToken) {
        throw new Error(
          'Không nhận được quyền truy cập Google Drive. Vui lòng chọn Cho phép quyền Google Drive khi đăng nhập.'
        );
      }

      await sendCallbackToApp({
        ok: true,
        nonce,
        accessToken,
        idToken,
        email: result.user.email || '',
        displayName: result.user.displayName || '',
      });

      setSignedEmail(result.user.email || result.user.displayName || null);
      setStatus('success');

      window.setTimeout(() => {
        navigateBackToApp(false);
      }, 250);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setStatus('ready');
        setErrorMsg('Bạn đã đóng hộp thoại đăng nhập Google. Nhấn nút bên dưới để thử lại.');
        return;
      }
      setStatus('error');
      setErrorMsg(mapGoogleAuthErrorMessage(err));
    }
  };

  const handleCancelAndReturn = async () => {
    try {
      if (nonceValid) {
        await sendCallbackToApp({
          ok: false,
          cancelled: true,
          nonce,
        });
      }
    } catch {
      // Ignore loopback callback error on cancel
    }
    setStatus('cancelled');
    navigateBackToApp(true);
  };

  return (
    <div className="min-h-screen bg-[#F2F2F7] text-[#1C1C1E] flex items-center justify-center p-5">
      <div className="w-full max-w-sm rounded-[24px] bg-white border border-black/[0.06] shadow-[0_12px_36px_rgba(0,0,0,0.08)] p-6 space-y-5 text-center">
        <div className="w-14 h-14 mx-auto rounded-[18px] bg-[#F2F2F7] flex items-center justify-center">
          <svg
            viewBox="0 0 87.3 78"
            className="w-8 h-8"
            aria-hidden="true"
          >
            <path
              d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8H0c0 1.55.4 3.1 1.2 4.5z"
              fill="#0066da"
            />
            <path
              d="M43.65 25 29.9 1.2c-1.35.8-2.5 1.9-3.3 3.3L1.2 48.5A9.06 9.06 0 0 0 0 53h27.5z"
              fill="#00ac47"
            />
            <path
              d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5H59.8l5.85 11.5z"
              fill="#ea4335"
            />
            <path
              d="M43.65 25 57.4 1.2C56.05.4 54.5 0 52.9 0H34.4c-1.6 0-3.15.45-4.5 1.2z"
              fill="#00832d"
            />
            <path
              d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z"
              fill="#2684fc"
            />
            <path
              d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25 59.8 53h27.45c0-1.55-.4-3.1-1.2-4.5z"
              fill="#ffba00"
            />
          </svg>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-[18px] font-bold tracking-tight text-[#1C1C1E]">
            Kết nối Google Drive
          </h1>
          <p className="text-[12.5px] text-[#6E6E73] leading-relaxed">
            Đăng nhập tài khoản Google an toàn qua Chrome để đồng bộ bản sao lưu
            vào thư mục <span className="font-semibold text-[#1C1C1E]">E-SMART POS</span>.
          </p>
        </div>

        <div className="rounded-[14px] bg-[#008080]/[0.06] border border-[#008080]/15 px-3.5 py-2.5 flex items-start gap-2.5 text-left">
          <IconShield className="w-4 h-4 text-[#008080] shrink-0 mt-0.5" />
          <p className="text-[11.5px] text-[#3A3A3C] leading-snug">
            Ứng dụng chỉ xin quyền <span className="font-mono font-semibold">drive.file</span> để
            tạo và đọc các tệp sao lưu do chính E-SMART POS tạo ra.
          </p>
        </div>

        {status === 'success' ? (
          <div className="rounded-[16px] bg-[#34C759]/10 border border-[#34C759]/25 p-4 space-y-3">
            <div className="w-10 h-10 mx-auto rounded-full bg-[#34C759]/15 text-[#1E8E3E] flex items-center justify-center">
              <IconCheck className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#1E8E3E]">
                Đã kết nối thành công!
              </p>
              {signedEmail && (
                <p className="text-xs text-[#3A3A3C] font-medium truncate">
                  {signedEmail}
                </p>
              )}
              <p className="text-[11px] text-[#6E6E73]">
                Đang tự động quay lại ứng dụng E-SMART POS...
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateBackToApp(false)}
              className="w-full min-h-[44px] rounded-[13px] bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold transition-all active:scale-[0.98]"
            >
              Quay lại E-SMART POS
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {errorMsg && (
              <div className="rounded-[14px] bg-[#FF3B30]/10 border border-[#FF3B30]/20 px-3 py-2.5 flex items-start gap-2 text-left text-xs text-[#D70015]">
                {status === 'error' ? (
                  <IconError className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <IconWarning className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span className="leading-snug">{errorMsg}</span>
              </div>
            )}

            <button
              type="button"
              disabled={!nonceValid || status === 'signing_in'}
              onClick={handleSignInClick}
              className="w-full min-h-[48px] rounded-[14px] bg-[#1C1C1E] hover:bg-[#3A3A3C] disabled:opacity-60 text-white text-[14px] font-semibold flex items-center justify-center gap-2.5 shadow-sm transition-all active:scale-[0.98]"
            >
              {status === 'signing_in' ? (
                <>
                  <IconLoading className="w-4 h-4 animate-spin" />
                  <span>Đang xác thực Google...</span>
                </>
              ) : (
                <>
                  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>Đăng nhập với Google</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCancelAndReturn}
              className="w-full min-h-[42px] rounded-[13px] bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#3A3A3C] text-[13px] font-semibold transition-all active:scale-[0.98]"
            >
              Hủy &amp; Quay lại ứng dụng
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
