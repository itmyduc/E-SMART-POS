import React, { useState } from 'react';
import {
  IconCheck,
  IconChevronDown,
  IconContactBook,
  IconCopy,
  IconDevice,
  IconDownload,
  IconFileCode,
  IconPrinter,
  IconRefresh,
  IconSettings,
  IconShare,
  IconStorage,
  IconSuccess,
  IconTile,
  IconWarning,
} from './AppIcons';
import { DriverProfile, PaperWidth } from '../types/receipt';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { getAndroidBridge } from '../utils/thermalPrinter';
import {
  ContactsPermissionState,
  canOpenAndroidAppSettings,
  clearContactsDeniedFlag,
  getContactsPermissionState,
  openDeviceAppSettings,
  requestContactsPermission,
} from '../utils/contactsBridge';
import { DEFAULT_IMAGES_FOLDER_LABEL } from '../utils/storagePaths';
import { BrandMark } from './BrandLogo';

interface ApkSetupPanelProps {
  profile: DriverProfile;
  onUpdateProfile: (next: DriverProfile) => void;
}

export const APK_META = {
  fileName: 'e-smart-pos-release.apk',
  downloadUrl: '/downloads/e-smart-pos-release.apk',
  targetPackageId: 'com.esmartpos.app',
  targetAppName: 'E-SMART POS',
  version: '2.5.0 (build 11)',
  sizeLabel: '4.38 MB',
  signerDn:
    'CN=E-SMART POS, OU=Development, O=E-SMART POS, L=My Duc, ST=Ha Noi, C=VN',
  sha256:
    '4846e3ebe8599f58c9ba55d3387e0e7bd00428346ddc18f92a83f2eb7d70c2fc',
  fileSha256:
    '754cf2e2d84bfce74db1863e4f79bdde28a5967fe1d46de7f2bb81f3772930a7',
};

export const ApkSetupPanel: React.FC<ApkSetupPanelProps> = ({
  profile,
  onUpdateProfile,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [copiedLink, setCopiedLink] = useState(false);
  const [showBuildScript, setShowBuildScript] = useState(false);
  const [pkgAppName, setPkgAppName] = useState('E-SMART POS');
  const [pkgAppId, setPkgAppId] = useState('com.esmartpos.app');
  const [pkgVersionName, setPkgVersionName] = useState('2.5.0');
  const [pkgVersionCode, setPkgVersionCode] = useState('11');
  const [pkgAlias, setPkgAlias] = useState('esmartpos');
  const [pkgError, setPkgError] = useState<string | null>(null);
  const bridge = getAndroidBridge();
  const [storageGranted, setStorageGranted] = useState<boolean | null>(() =>
    bridge?.hasStoragePermission ? bridge.hasStoragePermission() : null
  );
  const [contactsPermState, setContactsPermState] =
    useState<ContactsPermissionState>(() => getContactsPermissionState());
  const [contactsMessage, setContactsMessage] = useState<string | null>(null);

  const handleRequestStorage = () => {
    if (!bridge?.requestStoragePermission) return;
    const grantedNow = bridge.requestStoragePermission();
    setStorageGranted(grantedNow);
    window.setTimeout(() => {
      if (bridge.hasStoragePermission) {
        setStorageGranted(bridge.hasStoragePermission());
      }
    }, 1200);
  };

  const handleRequestContacts = () => {
    const result = requestContactsPermission();
    setContactsPermState(result.state);
    setContactsMessage(result.message);
    if (!result.granted && bridge?.hasContactsPermission) {
      window.setTimeout(() => {
        const rechecked = getContactsPermissionState();
        setContactsPermState(rechecked);
        if (rechecked === 'granted') {
          setContactsMessage('Đã cấp quyền đọc danh bạ (chỉ đọc) thành công.');
        }
      }, 1200);
    }
  };

  const handleRecheckContacts = () => {
    clearContactsDeniedFlag();
    const rechecked = getContactsPermissionState();
    setContactsPermState(rechecked);
    setContactsMessage(
      rechecked === 'granted'
        ? 'Ứng dụng đã được cấp quyền đọc danh bạ.'
        : 'Chưa có quyền đọc danh bạ. Bạn vẫn có thể nhập tên người đi thủ công.'
    );
  };

  const fullApkUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${APK_META.downloadUrl}`
      : APK_META.downloadUrl;

  const handleCopyApkLink = async () => {
    try {
      await navigator.clipboard.writeText(fullApkUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleShareApkLink = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Cài đặt E-SMART POS (.APK)',
          text: 'Tải file APK đã ký để cài đặt trực tiếp trên Android (không cần Google Play):',
          url: fullApkUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyApkLink();
  };

  const sanitizedAppName =
    pkgAppName.trim().replace(/[^a-zA-Z0-9 ._-]+/g, '') || 'E-SMART POS';
  const sanitizedAppId = pkgAppId.trim() || 'com.esmartpos.app';
  const sanitizedVersionName = pkgVersionName.trim() || '2.5.0';
  const sanitizedVersionCode = /^\d+$/.test(pkgVersionCode.trim())
    ? pkgVersionCode.trim()
    : '11';
  const sanitizedAlias =
    pkgAlias.trim().replace(/[^a-zA-Z0-9._-]+/g, '') || 'esmartpos';
  const outputFilePrefix =
    sanitizedAppName.replace(/\s+/g, '-').replace(/-+/g, '-') || 'E-SMART-POS';
  const releaseFileName = `${outputFilePrefix}-v${sanitizedVersionName}-b${sanitizedVersionCode}-release.apk`;

  const capacitorConfigSnippet = JSON.stringify(
    {
      appId: sanitizedAppId,
      appName: sanitizedAppName,
      webDir: 'dist',
      server: { androidScheme: 'https' },
      android: { allowMixedContent: true },
    },
    null,
    2
  );

  const validateReleaseInputs = (): boolean => {
    if (sanitizedAppId !== 'com.esmartpos.app') {
      setPkgError(
        'Application ID phải giữ cố định là com.esmartpos.app để cập nhật đè không mất dữ liệu.'
      );
      return false;
    }
    if (!/^\d+\.\d+(\.\d+)?$/.test(sanitizedVersionName)) {
      setPkgError('Version Name phải theo định dạng số phiên bản (VD: 2.4.0).');
      return false;
    }
    if (Number.parseInt(sanitizedVersionCode, 10) <= 10) {
      setPkgError('Version Code phải lớn hơn phiên bản trước đó (Build > 10).');
      return false;
    }
    setPkgError(null);
    return true;
  };

  const downloadTextAsFile = (content: string, fileName: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const downloadCapacitorFiles = () => {
    if (!validateReleaseInputs()) return;
    const script = `#!/usr/bin/env bash
set -euo pipefail
# Dong goi & ky so Release APK (v1/v2/v3) voi ten goi moi (${sanitizedAppId})
# Mat khau duoc nhap truc tiep qua bien moi truong / terminal, KHONG luu trong ma nguon.

export APP_NAME="${sanitizedAppName}"
export APP_ID="${sanitizedAppId}"
export VERSION_NAME="${sanitizedVersionName}"
export VERSION_CODE="${sanitizedVersionCode}"
export KEY_ALIAS="${sanitizedAlias}"
export KEYSTORE_PATH="./android-upload.keystore"

bash ./scripts/build-and-sign-apk.sh
`;
    downloadTextAsFile(script, 'run-build-esmart-apk.sh');
  };

  const downloadKeystoreScript = () => {
    if (!validateReleaseInputs()) return;
    const script = `#!/usr/bin/env bash
set -euo pipefail
# Tao Android Keystore moi cho ${sanitizedAppName} (${sanitizedAppId})
# KHONG dua file .keystore hoac mat khau len GitHub!

if [ -f "./android-upload.keystore" ]; then
  echo "File ./android-upload.keystore da ton tai! Huy de tranh ghi de khoa ky cu."
  exit 1
fi

keytool -genkeypair -v \\
  -storetype PKCS12 \\
  -keystore ./android-upload.keystore \\
  -alias "${sanitizedAlias}" \\
  -keyalg RSA \\
  -keysize 2048 \\
  -validity 10000 \\
  -dname "CN=${sanitizedAppName}, OU=Mobile POS, O=${sanitizedAppName}, L=My Duc, ST=Ha Noi, C=VN"
`;
    downloadTextAsFile(script, 'create-esmart-keystore.sh');
  };

  return (
    <div className="space-y-4">
      {/* Section 1: Signed APK Direct Download & Sideload Guide */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-start gap-3">
          <BrandMark
            size={44}
            label="E-SMART POS"
            className="w-11 h-11 rounded-xl shrink-0"
          />
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold text-slate-900 truncate">
              Cài đặt APK Android
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5 leading-relaxed">
              Cài trực tiếp trên Android 6–15+ không cần Google Play.
            </p>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 shrink-0">Tên gói (Package ID)</span>
              <span className="font-mono font-semibold text-[#007070] min-w-0 truncate text-right">
                {APK_META.targetPackageId}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 shrink-0">Tên ứng dụng</span>
              <span className="font-semibold text-slate-900 min-w-0 truncate text-right">
                {APK_META.targetAppName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 shrink-0">Phiên bản · Dung lượng</span>
              <span className="font-medium text-slate-900 tabular-nums text-right">
                {APK_META.version} · {APK_META.sizeLabel}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 shrink-0">Chuẩn chữ ký</span>
              <span className="font-medium text-[#007070] text-right">
                Đã ký V1/V2/V3 (RSA 2048-bit)
              </span>
            </div>
            <div className="pt-1.5 border-t border-slate-200/70 space-y-0.5">
              <div className="text-[11px] text-slate-500">
                Chứng thư số &amp; SHA-256
              </div>
              <div className="text-[11px] text-slate-700 break-all">
                {APK_META.signerDn}
              </div>
              <div className="font-mono text-[10px] text-slate-500 break-all tabular-nums">
                Cert SHA-256: {APK_META.sha256}
              </div>
              <div className="font-mono text-[10px] text-slate-500 break-all tabular-nums">
                File SHA-256: {APK_META.fileSha256}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-teal-50/80 border border-teal-200 px-3.5 py-2.5 text-xs text-teal-950 leading-relaxed">
            Bản <strong>E-SMART POS v{APK_META.version}</strong> (<code className="font-mono font-semibold">{APK_META.targetPackageId}</code>) đã được build và xác minh chữ ký <strong>V1/V2/V3</strong> bằng khóa tạm thời mới (<code className="font-mono">PKCS12</code>, <code className="font-mono">RSA 2048-bit</code>, alias <code className="font-mono">esmartpos-temp-20261222</code>). Hãy sao lưu dữ liệu trong ứng dụng trước khi gỡ bản cũ để cài bản mới.
          </div>

          <a
            href={APK_META.downloadUrl}
            download={APK_META.fileName}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#008080] hover:bg-[#006a6a] active:scale-[0.99] text-white text-xs sm:text-sm font-semibold transition-all px-3 sm:px-4 text-center"
          >
            <IconDownload className="w-4 h-4" />
            <span className="truncate">Tải APK ({APK_META.sizeLabel})</span>
          </a>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleShareApkLink}
              title="Chia sẻ link tải APK"
              className="min-h-[44px] min-w-0 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium transition-colors px-2 sm:px-3"
            >
              <IconShare className="w-3.5 h-3.5 text-[#008080]" />
              <span className="truncate">Chia sẻ</span>
            </button>

            <button
              type="button"
              onClick={handleCopyApkLink}
              title="Sao chép link APK"
              className="min-h-[44px] min-w-0 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium transition-colors px-2 sm:px-3"
            >
              {copiedLink ? (
                <>
                  <IconCheck className="w-3.5 h-3.5 text-[#007070]" />
                  <span className="text-[#007070] truncate">Đã chép</span>
                </>
              ) : (
                <>
                  <IconCopy className="w-3.5 h-3.5 text-slate-500" />
                  <span className="truncate">Sao chép</span>
                </>
              )}
            </button>
          </div>

          <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 p-3.5 text-xs text-amber-950 space-y-1.5 leading-relaxed">
            <div className="font-semibold">
              Hướng dẫn cài trên nhiều máy Android (không cần CH Play):
            </div>
            <p>
              1. Tải file <strong>{APK_META.fileName}</strong> hoặc gửi file này qua Zalo / Google Drive cho các máy khác.
            </p>
            <p>
              2. Mở file APK trên điện thoại → bật <strong>Cho phép cài đặt ứng dụng không xác định</strong> (từ Chrome / Zalo / Tệp) nếu được hỏi.
            </p>
            <p>
              3. Nếu Google Play Protect hiện thông báo xác nhận ứng dụng tự ký, chọn <strong>Chi tiết → Vẫn cài đặt</strong> để hoàn tất.
            </p>
          </div>
        </div>
      </div>

      {/* Section 2: Instant WebAPK Install */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-3">
          <IconTile tone="neutral" size="xl">
            <IconDevice className="w-5 h-5" />
          </IconTile>
          <div className="flex-1">
            <h2 className="text-base font-semibold text-slate-900">
              Hoặc cài nhanh qua trình duyệt (WebAPK / iOS)
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
              Không cần cấp quyền cài file ngoài: mở bằng Chrome Android hoặc Safari iPhone để ghim thành app chạy ngoại tuyến.
            </p>
          </div>
        </div>

        {isInstalled ? (
          <div className="flex items-center gap-2 rounded-xl bg-teal-50 border border-teal-200 px-3.5 py-2.5 text-sm font-medium text-teal-900">
            <IconSuccess className="w-4 h-4 text-[#008080]" />
            <span>Ứng dụng đã được cài đặt trên thiết bị này.</span>
          </div>
        ) : isInstallable ? (
          <button
            type="button"
            onClick={install}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-[#008080] text-[#007070] hover:bg-teal-50 text-sm font-semibold transition-colors px-4"
          >
            <IconDownload className="w-4 h-4" />
            <span>Ghim ứng dụng vào màn hình chính</span>
          </button>
        ) : isIOS ? (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 space-y-1">
            <div className="font-semibold text-slate-900">
              Trên iPhone / iPad (Safari):
            </div>
            <p>
              Nhấn nút <strong>Chia sẻ</strong> ở thanh dưới Safari → chọn{' '}
              <strong>Thêm vào Màn hình chính</strong>.
            </p>
          </div>
        ) : (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
            Mở bằng Chrome trên Android → menu <strong>⋮</strong> →{' '}
            <strong>Cài đặt ứng dụng</strong>.
          </div>
        )}
      </div>

      {/* Section 2.5: Storage Access Permission (Device Memory) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-3">
          <IconTile tone="brand" size="xl">
            <IconStorage className="w-5 h-5" />
          </IconTile>
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              Quyền truy cập bộ nhớ máy (Lưu ảnh hóa đơn)
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
              Cho phép lưu trực tiếp hình ảnh hóa đơn vào thư mục{' '}
              <span className="font-mono text-slate-800">{DEFAULT_IMAGES_FOLDER_LABEL}</span>{' '}
              hoặc <span className="font-mono text-slate-800">Download</span> trên điện thoại.
            </p>
          </div>
        </div>

        {bridge?.requestStoragePermission ? (
          storageGranted ? (
            <div className="flex items-center gap-2 rounded-xl bg-teal-50 border border-teal-200 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-teal-900">
              <IconSuccess className="w-4 h-4 text-[#008080]" />
              <span>Đã cấp quyền truy cập bộ nhớ máy.</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleRequestStorage}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold transition-colors px-4"
            >
              <IconStorage className="w-4 h-4" />
              <span>Cấp quyền truy cập bộ nhớ máy</span>
            </button>
          )
        ) : (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 leading-relaxed">
            Trong bản cài đặt APK Android, ứng dụng đã tích hợp sẵn quyền bộ nhớ (<code className="font-mono">READ_MEDIA_IMAGES</code>, <code className="font-mono">WRITE_EXTERNAL_STORAGE</code>). Trên trình duyệt web, hình hóa đơn sẽ lưu tự động vào thư mục <strong>Tải xuống (Downloads)</strong>.
          </div>
        )}
      </div>

      {/* Section 2.6: Contacts Read-Only Permission (Passenger Grouping) */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1C1C1E] p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-3">
          <IconTile tone="sky" size="xl">
            <IconContactBook className="w-5 h-5" />
          </IconTile>
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Quyền đọc danh bạ (Phân nhóm người đi)
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              Chỉ đọc tên và số điện thoại khi bạn chủ động chọn người đi trong Lịch sử hóa đơn (<code className="font-mono text-slate-800 dark:text-slate-200">READ_CONTACTS</code>). Không tự chỉnh sửa, thêm hoặc xóa danh bạ.
            </p>
          </div>
        </div>

        {contactsPermState === 'granted' ? (
          <div className="flex items-center gap-2 rounded-xl bg-teal-50 dark:bg-[#14B8A6]/15 border border-teal-200 dark:border-[#5EEAD4]/25 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-teal-900 dark:text-teal-100">
            <IconSuccess className="w-4 h-4 text-[#008080] dark:text-[#5EEAD4]" />
            <span>Đã cấp quyền đọc danh bạ (chế độ chỉ đọc).</span>
          </div>
        ) : contactsPermState === 'denied' ? (
          <div className="space-y-2.5">
            <div className="rounded-xl bg-amber-50/90 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-3.5 py-3 text-xs text-amber-950 dark:text-amber-100 space-y-1.5 leading-relaxed">
              <div className="flex items-center gap-1.5 font-semibold">
                <IconWarning className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <span>Quyền danh bạ đang bị từ chối</span>
              </div>
              <p>
                Để bật lại, vào <strong>Cài đặt điện thoại → Ứng dụng → E-SMART POS → Quyền → Danh bạ → Cho phép</strong>. Trong lúc chưa cấp quyền, bạn vẫn nhập tên người đi thủ công bình thường.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {canOpenAndroidAppSettings() && (
                <button
                  type="button"
                  onClick={() => openDeviceAppSettings()}
                  className="min-h-[44px] flex-1 flex items-center justify-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-semibold transition-colors px-4"
                >
                  <IconSettings className="w-4 h-4" />
                  <span>Mở Cài đặt ứng dụng</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleRecheckContacts}
                className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-white/[0.06] hover:bg-slate-50 dark:hover:bg-white/[0.1] text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-medium transition-colors px-4"
              >
                <IconRefresh className="w-4 h-4" />
                <span>Kiểm tra lại</span>
              </button>
            </div>
          </div>
        ) : contactsPermState === 'prompt' ? (
          <button
            type="button"
            onClick={handleRequestContacts}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-sm font-semibold transition-colors px-4"
          >
            <IconContactBook className="w-4 h-4" />
            <span>Cấp quyền đọc danh bạ</span>
          </button>
        ) : contactsPermState === 'web_picker' ? (
          <div className="rounded-xl bg-teal-50/70 dark:bg-[#14B8A6]/12 border border-teal-200/80 dark:border-[#5EEAD4]/25 p-3 text-xs text-teal-950 dark:text-teal-100 leading-relaxed">
            Thiết bị hỗ trợ mở hộp thoại chọn danh bạ an toàn của trình duyệt khi bạn bấm chọn người đi trong <strong>Lịch sử hóa đơn</strong> (ứng dụng không tự đọc toàn bộ danh bạ).
          </div>
        ) : (
          <div className="rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] p-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            Bản APK Android đã khai báo quyền chỉ đọc <code className="font-mono">READ_CONTACTS</code> để xin quyền theo chuẩn Android khi bạn bấm chọn từ danh bạ. Trên trình duyệt hiện tại, bạn vẫn nhập tên người đi thủ công và chọn lại từ danh sách gợi ý đã lưu.
          </div>
        )}

        {contactsMessage && (
          <div className="rounded-xl bg-slate-50 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.08] px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200">
            {contactsMessage}
          </div>
        )}
      </div>

      {/* Section 3: Driver Defaults & Thermal Paper */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center gap-2.5">
          <IconPrinter className="w-5 h-5 text-[#008080]" />
          <h2 className="text-base font-semibold text-slate-900">
            Cấu hình mặc định cho tài xế & khổ giấy
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Tên tài xế mặc định
            </label>
            <input
              type="text"
              value={profile.driverName}
              onChange={(e) =>
                onUpdateProfile({ ...profile, driverName: e.target.value })
              }
              placeholder="Lưu sẵn khi tạo biên lai tay"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Biển số xe mặc định
            </label>
            <input
              type="text"
              value={profile.vehicleLicensePlate}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  vehicleLicensePlate: e.target.value,
                })
              }
              placeholder="VD: 30K-682.19"
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#008080]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1.5">
            Khổ giấy máy in nhiệt mặc định
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(['58mm', '80mm'] as PaperWidth[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() =>
                  onUpdateProfile({ ...profile, defaultPaperWidth: w })
                }
                className={`min-h-[44px] rounded-xl border text-sm font-medium transition-colors ${
                  profile.defaultPaperWidth === w
                    ? 'border-[#008080] bg-teal-50 text-[#007070]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {w === '58mm' ? 'Khổ K57 (58mm)' : 'Khổ K80 (80mm)'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Section 4: Reproducible Build & Sign Script for Developers (Collapsed by default) */}
      <div className="rounded-[20px] border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#1C1C1E] overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.03)] transition-colors">
        <button
          type="button"
          onClick={() => setShowBuildScript((prev) => !prev)}
          aria-expanded={showBuildScript}
          aria-controls="apk-build-sign-source-panel"
          className="w-full px-4 sm:px-5 py-3.5 sm:py-4 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] active:bg-black/[0.04] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080] focus-visible:ring-inset"
        >
          <div className="flex items-center gap-3 min-w-0">
            <IconTile tone="neutral" size="md">
              <IconFileCode className="w-4 h-4" />
            </IconTile>
            <h2 className="text-[14px] sm:text-[15px] font-semibold tracking-tight text-[#1C1C1E] dark:text-white truncate">
              Mã nguồn đóng gói &amp; Ký số lại APK
            </h2>
          </div>
          <span
            aria-hidden="true"
            className={`w-7 h-7 rounded-full bg-black/[0.04] dark:bg-white/[0.08] flex items-center justify-center text-[#6E6E73] dark:text-[#AEAEB2] shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              showBuildScript ? 'rotate-180 bg-[#008080]/10 text-[#008080]' : 'rotate-0'
            }`}
          >
            <IconChevronDown className="w-4 h-4" />
          </span>
        </button>

        <div
          id="apk-build-sign-source-panel"
          aria-hidden={!showBuildScript}
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            showBuildScript
              ? 'grid-rows-[1fr] opacity-100 visible'
              : 'grid-rows-[0fr] opacity-0 invisible pointer-events-none'
          }`}
        >
          <div className="overflow-hidden">
            {showBuildScript && (
              <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] space-y-3">
                <p className="text-xs text-slate-500">
                  Dùng khi muốn tự build bản cập nhật mới bằng Capacitor &amp; apksigner
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Tên ứng dụng Android
                    </label>
                    <input
                      type="text"
                      value={pkgAppName}
                      onChange={(e) => setPkgAppName(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Tên gói mới (Package ID)
                    </label>
                    <input
                      type="text"
                      value={pkgAppId}
                      onChange={(e) => setPkgAppId(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Version Name · Version Code
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={pkgVersionName}
                        onChange={(e) => setPkgVersionName(e.target.value)}
                        placeholder="2.5.0"
                        className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#008080]"
                      />
                      <input
                        type="text"
                        value={pkgVersionCode}
                        onChange={(e) => setPkgVersionCode(e.target.value)}
                        placeholder="11"
                        className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#008080]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Keystore Alias (RSA 2048-bit)
                    </label>
                    <input
                      type="text"
                      value={pkgAlias}
                      onChange={(e) => setPkgAlias(e.target.value)}
                      placeholder="esmartpos"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
                    />
                  </div>
                </div>

                {pkgError && (
                  <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800">
                    {pkgError}
                  </div>
                )}

                <div className="rounded-xl bg-teal-50/70 border border-teal-200/80 px-3 py-2 text-xs text-teal-950 flex flex-wrap items-center justify-between gap-2">
                  <span>File xuất bản dự kiến:</span>
                  <span className="font-mono font-semibold">{releaseFileName}</span>
                </div>

                <pre className="rounded-xl bg-slate-900 text-slate-100 p-3 text-[11px] font-mono overflow-x-auto leading-relaxed">
                  {capacitorConfigSnippet}
                </pre>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={downloadKeystoreScript}
                    className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium transition-colors px-3"
                  >
                    <IconDownload className="w-4 h-4" />
                    <span>Tải script tạo Keystore mới</span>
                  </button>
                  <button
                    type="button"
                    onClick={downloadCapacitorFiles}
                    className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs font-semibold transition-colors px-3"
                  >
                    <IconDownload className="w-4 h-4" />
                    <span>Tải script đóng gói &amp; ký APK</span>
                  </button>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 space-y-1 leading-relaxed">
                  <div className="font-semibold text-slate-900">
                    Đóng gói &amp; ký tự động qua GitHub Actions (.github/workflows/build-release-apk.yml):
                  </div>
                  <p>
                    Thêm 4 GitHub Secrets: <code className="font-mono">ANDROID_KEYSTORE_BASE64</code>, <code className="font-mono">ANDROID_KEYSTORE_PASSWORD</code>, <code className="font-mono">ANDROID_KEY_ALIAS</code>, <code className="font-mono">ANDROID_KEY_PASSWORD</code> — sau đó chạy workflow <strong>Build &amp; Sign E-SMART POS Release APK</strong> với <code className="font-mono">app_id={sanitizedAppId}</code>.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
