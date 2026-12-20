import React, { useEffect, useRef, useState } from 'react';
import {
  IconCheck,
  IconClose,
  IconDownload,
  IconError,
  IconLoading,
  IconRefresh,
  IconShield,
  IconSuccess,
  IconTile,
  IconUpdate,
  IconWarning,
} from './AppIcons';
import { BrandMark } from './BrandLogo';
import {
  DownloadedApkPayload,
  InstalledAppVersion,
  SystemReleaseInfo,
  UpdateClassification,
  downloadAndVerifyApk,
  formatBytesReadable,
  formatReleaseDateVi,
  installVerifiedApk,
} from '../utils/appUpdateManager';

interface UpdateNotificationModalProps {
  isOpen: boolean;
  installed: InstalledAppVersion;
  latest: SystemReleaseInfo;
  effectiveType?: UpdateClassification;
  onDefer: () => void;
  onRecheck?: () => Promise<void> | void;
  isRechecking?: boolean;
}

type ModalPhase =
  | 'prompt'
  | 'downloading'
  | 'ready_to_install'
  | 'installed_notice'
  | 'error';

function useSystemDarkMode(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (event: MediaQueryListEvent) => setIsDark(event.matches);
    setIsDark(mq.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return isDark;
}

export const UpdateNotificationModal: React.FC<UpdateNotificationModalProps> = ({
  isOpen,
  installed,
  latest,
  effectiveType,
  onDefer,
  onRecheck,
  isRechecking = false,
}) => {
  const isSystemDark = useSystemDarkMode();
  const isMandatory =
    latest.mandatory === true || effectiveType === 'mandatory';
  const isImportant =
    !isMandatory &&
    (effectiveType === 'important' || latest.updateType === 'important');

  const [phase, setPhase] = useState<ModalPhase>('prompt');
  const [downloadPercent, setDownloadPercent] = useState<number>(0);
  const [loadedBytes, setLoadedBytes] = useState<number>(0);
  const [totalBytes, setTotalBytes] = useState<number>(latest.apkSizeBytes || 0);
  const [verifyStage, setVerifyStage] = useState<
    'downloading' | 'verifying_sha256' | 'verifying_signature'
  >('downloading');
  const [verifiedPayload, setVerifiedPayload] =
    useState<DownloadedApkPayload | null>(null);
  const [installNotice, setInstallNotice] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [localRechecking, setLocalRechecking] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      return;
    }
    setPhase('prompt');
    setDownloadPercent(0);
    setLoadedBytes(0);
    setTotalBytes(latest.apkSizeBytes || 0);
    setVerifyStage('downloading');
    setVerifiedPayload(null);
    setInstallNotice('');
    setErrorMessage('');
  }, [isOpen, latest.versionCode, latest.versionName, latest.apkSizeBytes]);

  useEffect(() => {
    if (!isOpen || isMandatory) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase !== 'downloading') {
        onDefer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isMandatory, phase, onDefer]);

  if (!isOpen) return null;

  const handleStartDownload = async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setPhase('downloading');
    setDownloadPercent(0);
    setLoadedBytes(0);
    setTotalBytes(latest.apkSizeBytes || 0);
    setVerifyStage('downloading');
    setErrorMessage('');

    try {
      const payload = await downloadAndVerifyApk(latest, {
        signal: controller.signal,
        onStageChange: (stage) => setVerifyStage(stage),
        onProgress: (pct, loaded, total) => {
          setDownloadPercent(pct);
          setLoadedBytes(loaded);
          if (total > 0) setTotalBytes(total);
        },
      });
      setVerifiedPayload(payload);
      setPhase('ready_to_install');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setPhase('prompt');
        return;
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Không thể tải hoặc xác minh tệp cập nhật APK.'
      );
      setPhase('error');
    } finally {
      abortControllerRef.current = null;
    }
  };

  const handleCancelDownload = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setPhase('prompt');
  };

  const handleConfirmInstall = async () => {
    if (!verifiedPayload) return;
    try {
      const res = await installVerifiedApk(verifiedPayload);
      setInstallNotice(res.message);
      setPhase('installed_notice');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Không thể khởi chạy cài đặt APK.'
      );
      setPhase('error');
    }
  };

  const handleInternalRecheck = async () => {
    if (isRechecking || localRechecking) return;
    if (onRecheck) {
      try {
        setLocalRechecking(true);
        await onRecheck();
      } finally {
        setLocalRechecking(false);
      }
    }
  };

  const tileTone = isMandatory ? 'red' : isImportant ? 'amber' : 'brand';
  const notesList = latest.releaseNotes?.length ? latest.releaseNotes : latest.whatsNew || [];
  const checkingActive = isRechecking || localRechecking;

  return (
    <div
      className={isSystemDark ? 'dark' : ''}
      style={{
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-update-modal-title"
        onClick={() => {
          if (!isMandatory && phase !== 'downloading') {
            onDefer();
          }
        }}
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[6px] p-0 sm:p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full sm:max-w-[480px] max-h-[92dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-2xl border border-black/[0.08] dark:border-white/[0.12] shadow-2xl overflow-hidden animate-chart-reveal text-[#1C1C1E] dark:text-white"
        >
          {/* Mobile sheet grab handle */}
          {!isMandatory && (
            <div
              aria-hidden="true"
              className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/20 mx-auto mt-2.5 sm:hidden shrink-0"
            />
          )}

          {/* Header - Apple Design */}
          <div className="px-5 pt-4 pb-3.5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="relative shrink-0">
                <BrandMark
                  size={46}
                  label="Logo E-SMART POS"
                  className="w-[46px] h-[46px] rounded-[13px] shadow-[0_6px_16px_rgba(0,128,128,0.22)]"
                />
                <IconTile
                  tone={tileTone}
                  size="sm"
                  className="w-5 h-5 !rounded-full absolute -right-1 -bottom-1 ring-2 ring-white dark:ring-[#1C1C1E]"
                >
                  <IconUpdate className="w-3 h-3" />
                </IconTile>
              </div>
              <div className="min-w-0">
                <h2
                  id="app-update-modal-title"
                  className="text-[15px] sm:text-base font-bold tracking-tight text-[#1C1C1E] dark:text-white leading-snug uppercase"
                >
                  PHIÊN BẢN MỚI ĐÃ SẴN SÀNG
                </h2>
                <p className="text-[12px] text-[#6E6E73] dark:text-[#AEAEB2] mt-0.5 leading-snug truncate">
                  Giao thức System Release · E-SMART POS
                </p>
              </div>
            </div>

            {!isMandatory && phase !== 'downloading' && (
              <button
                type="button"
                onClick={onDefer}
                aria-label="Đóng cửa sổ cập nhật"
                className="w-9 h-9 min-w-[36px] min-h-[36px] rounded-full bg-black/[0.06] dark:bg-white/[0.1] text-[#3A3A3C] dark:text-[#D1D1D6] flex items-center justify-center hover:bg-black/[0.1] dark:hover:bg-white/[0.16] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]"
              >
                <IconClose className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Scrollable Body */}
          <div className="px-5 py-4 overflow-y-auto space-y-4">
            {/* Status Indicator Bar: Connection & Download Status */}
            <div className="rounded-[16px] bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12px] border border-black/[0.04] dark:border-white/[0.06]">
              {/* Connection Status */}
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    checkingActive
                      ? 'bg-amber-500 animate-pulse'
                      : phase === 'error'
                      ? 'bg-red-500'
                      : 'bg-emerald-500'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-[#3A3A3C] dark:text-[#D1D1D6] font-medium truncate">
                  {checkingActive
                    ? 'Đang kiểm tra kết nối...'
                    : phase === 'error'
                    ? 'Lỗi tải tệp'
                    : 'Đã kết nối System Release'}
                </span>
              </div>

              {/* Download Status */}
              <div className="text-[#6E6E73] dark:text-[#AEAEB2] font-medium shrink-0 tabular-nums">
                {phase === 'prompt' && 'Sẵn sàng tải xuống'}
                {phase === 'downloading' && `Đang tải: ${downloadPercent}%`}
                {phase === 'ready_to_install' && 'Đã tải & xác minh'}
                {phase === 'installed_notice' && 'Hoàn tất'}
                {phase === 'error' && 'Tải thất bại'}
              </div>
            </div>

            {/* Mandatory Alert Banner */}
            {isMandatory && (
              <div className="rounded-[16px] bg-[#FF3B30]/10 dark:bg-[#FF453A]/15 border border-[#FF3B30]/25 dark:border-[#FF453A]/30 px-3.5 py-3 flex items-start gap-2.5">
                <IconError className="w-[18px] h-[18px] text-[#D70015] dark:text-[#FF6961] mt-0.5 shrink-0" />
                <div className="min-w-0 text-[12px] leading-relaxed">
                  <div className="font-semibold text-[#D70015] dark:text-[#FF6961]">
                    Cập nhật bắt buộc
                  </div>
                  <p className="text-[#3A3A3C] dark:text-[#E5E5EA] mt-0.5">
                    Phiên bản hiện tại không còn được hỗ trợ. Vui lòng cập nhật ngay để tiếp tục sử dụng hệ thống an toàn.
                  </p>
                </div>
              </div>
            )}

            {/* Version Metadata Card (Apple Settings List Style) */}
            <div className="rounded-[18px] bg-[#F2F2F7] dark:bg-[#2C2C2E] divide-y divide-black/[0.06] dark:divide-white/[0.08] border border-black/[0.04] dark:border-white/[0.06] overflow-hidden">
              <div className="px-4 py-2.5 flex items-center justify-between gap-3 text-[13px]">
                <span className="text-[#6E6E73] dark:text-[#AEAEB2]">
                  Phiên bản mới
                </span>
                <span className="font-bold text-[#007070] dark:text-[#5EEAD4] tabular-nums">
                  v{latest.versionName} (Build {latest.versionCode})
                </span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-3 text-[13px]">
                <span className="text-[#6E6E73] dark:text-[#AEAEB2]">
                  Phiên bản đang cài
                </span>
                <span className="font-medium text-[#1C1C1E] dark:text-white tabular-nums">
                  v{installed.versionName} (Build {installed.versionCode})
                </span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-3 text-[13px]">
                <span className="text-[#6E6E73] dark:text-[#AEAEB2]">
                  Ngày phát hành
                </span>
                <span className="font-medium text-[#1C1C1E] dark:text-white tabular-nums">
                  {formatReleaseDateVi(latest.releaseDate)}
                </span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-3 text-[13px]">
                <span className="text-[#6E6E73] dark:text-[#AEAEB2]">
                  Dung lượng gói APK
                </span>
                <span className="font-medium text-[#1C1C1E] dark:text-white tabular-nums">
                  {formatBytesReadable(latest.apkSizeBytes)}
                </span>
              </div>
            </div>

            {/* Update Contents (What's New) */}
            {notesList.length > 0 && phase === 'prompt' && (
              <div className="space-y-2">
                <h3 className="text-[12px] font-semibold text-[#6E6E73] dark:text-[#AEAEB2] uppercase tracking-wider">
                  Nội dung cập nhật
                </h3>
                <div className="rounded-[18px] bg-[#F2F2F7] dark:bg-[#2C2C2E] p-3.5 border border-black/[0.04] dark:border-white/[0.06]">
                  <ul className="space-y-2 text-[13px] text-[#3A3A3C] dark:text-[#E5E5EA] leading-relaxed">
                    {notesList.map((note, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="mt-2 w-1.5 h-1.5 rounded-full bg-[#008080] dark:bg-[#5EEAD4] shrink-0"
                        />
                        <span className="min-w-0">{note}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* Downloading & Verification Progress Bar */}
            {phase === 'downloading' && (
              <div className="rounded-[18px] bg-[#F2F2F7] dark:bg-[#2C2C2E] p-4 space-y-3 border border-black/[0.04] dark:border-white/[0.06]">
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <IconLoading className="w-4 h-4 text-[#008080] dark:text-[#5EEAD4] animate-spin shrink-0" />
                    <span className="font-medium text-[#1C1C1E] dark:text-white truncate">
                      {verifyStage === 'downloading'
                        ? 'Đang tải gói cập nhật APK...'
                        : verifyStage === 'verifying_sha256'
                        ? 'Đang kiểm tra toàn vẹn SHA-256...'
                        : 'Đang xác minh chữ ký ứng dụng...'}
                    </span>
                  </div>
                  <span className="font-bold text-[#008080] dark:text-[#5EEAD4] tabular-nums shrink-0">
                    {downloadPercent}%
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-black/[0.08] dark:bg-white/[0.12] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#008080] dark:bg-[#5EEAD4] transition-transform duration-150 ease-out origin-left"
                    style={{
                      transform: `scaleX(${Math.max(0.03, downloadPercent / 100)})`,
                    }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#6E6E73] dark:text-[#AEAEB2] tabular-nums">
                  <span>
                    {formatBytesReadable(loadedBytes)}
                    {totalBytes > 0 ? ` / ${formatBytesReadable(totalBytes)}` : ''}
                  </span>
                  <span>{latest.apkFileName || 'e-smart-pos-release.apk'}</span>
                </div>
              </div>
            )}

            {/* Ready to Install Stage */}
            {phase === 'ready_to_install' && verifiedPayload && (
              <div className="rounded-[18px] bg-[#34C759]/10 dark:bg-[#30D158]/14 border border-[#34C759]/25 dark:border-[#30D158]/30 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-[#1E8E3E] dark:text-[#6EE792]">
                  <IconShield className="w-[18px] h-[18px] shrink-0" />
                  <span>Đã tải &amp; xác minh toàn vẹn thành công</span>
                </div>
                <div className="space-y-1 text-[12px] text-[#3A3A3C] dark:text-[#E5E5EA]">
                  <div className="flex items-center gap-1.5">
                    <IconCheck className="w-3.5 h-3.5 text-[#1E8E3E] dark:text-[#6EE792] shrink-0" />
                    <span>Mã SHA-256 khớp chuẩn nguồn System Release</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <IconCheck className="w-3.5 h-3.5 text-[#1E8E3E] dark:text-[#6EE792] shrink-0" />
                    <span>
                      Chữ ký số hợp lệ ({verifiedPayload.verification.signatureScheme.toUpperCase()}) ·{' '}
                      {latest.packageId}
                    </span>
                  </div>
                  <div className="font-mono text-[10px] text-[#6E6E73] dark:text-[#AEAEB2] break-all pt-1 tabular-nums">
                    SHA-256: {verifiedPayload.verification.computedApkSha256}
                  </div>
                </div>
                <p className="text-[11px] text-[#6E6E73] dark:text-[#AEAEB2] leading-relaxed pt-1 border-t border-black/[0.06] dark:border-white/[0.08]">
                  Dữ liệu hóa đơn, cấu hình và hồ sơ tài xế hiện tại được giữ nguyên vẹn 100%.
                </p>
              </div>
            )}

            {/* Post-install notice */}
            {phase === 'installed_notice' && (
              <div className="rounded-[18px] bg-[#008080]/10 dark:bg-[#14B8A6]/15 border border-[#008080]/20 dark:border-[#5EEAD4]/25 p-4 flex items-start gap-2.5">
                <IconSuccess className="w-[18px] h-[18px] text-[#007070] dark:text-[#5EEAD4] mt-0.5 shrink-0" />
                <p className="text-[13px] text-[#1C1C1E] dark:text-[#E5E5EA] leading-relaxed">
                  {installNotice}
                </p>
              </div>
            )}

            {/* Error notice */}
            {phase === 'error' && (
              <div className="rounded-[18px] bg-[#FF3B30]/10 dark:bg-[#FF453A]/15 border border-[#FF3B30]/25 dark:border-[#FF453A]/30 p-4 flex items-start gap-2.5">
                <IconError className="w-[18px] h-[18px] text-[#D70015] dark:text-[#FF6961] mt-0.5 shrink-0" />
                <div className="min-w-0 text-[12px] leading-relaxed">
                  <div className="font-semibold text-[#D70015] dark:text-[#FF6961]">
                    Không thể hoàn tất cập nhật
                  </div>
                  <p className="text-[#3A3A3C] dark:text-[#E5E5EA] mt-0.5">
                    {errorMessage}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Footer Actions - Apple Design */}
          <div className="px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#1C1C1E]/80 flex flex-col sm:flex-row-reverse gap-2.5 shrink-0">
            {phase === 'prompt' && (
              <>
                {/* Nút TẢI CẬP NHẬT */}
                <button
                  type="button"
                  onClick={handleStartDownload}
                  className="w-full min-h-[46px] px-4 rounded-[14px] bg-[#008080] hover:bg-[#006a6a] active:scale-[0.99] text-white text-[14px] font-semibold flex items-center justify-center gap-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080] uppercase tracking-wide"
                >
                  <IconDownload className="w-4 h-4" />
                  <span className="whitespace-nowrap">TẢI CẬP NHẬT</span>
                </button>

                {/* Nút KIỂM TRA LẠI */}
                {onRecheck && (
                  <button
                    type="button"
                    onClick={handleInternalRecheck}
                    disabled={checkingActive}
                    className="w-full sm:w-auto sm:min-w-[130px] min-h-[46px] px-4 rounded-[14px] bg-black/[0.05] dark:bg-white/[0.1] hover:bg-black/[0.08] dark:hover:bg-white/[0.15] disabled:opacity-50 text-[#1C1C1E] dark:text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors uppercase tracking-wide"
                  >
                    <IconRefresh
                      className={`w-3.5 h-3.5 ${checkingActive ? 'animate-spin' : ''}`}
                    />
                    <span className="whitespace-nowrap">
                      {checkingActive ? 'ĐANG KIỂM...' : 'KIỂM TRA LẠI'}
                    </span>
                  </button>
                )}

                {/* Nút Để sau (chỉ khi không bắt buộc) */}
                {!isMandatory && (
                  <button
                    type="button"
                    onClick={onDefer}
                    className="w-full sm:w-auto sm:min-w-[100px] min-h-[46px] px-3.5 rounded-[14px] bg-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#6E6E73] dark:text-[#AEAEB2] text-[13px] font-medium flex items-center justify-center transition-colors"
                  >
                    <span className="whitespace-nowrap">Để sau</span>
                  </button>
                )}
              </>
            )}

            {phase === 'downloading' && (
              <button
                type="button"
                onClick={handleCancelDownload}
                className="w-full min-h-[46px] px-4 rounded-[14px] bg-black/[0.05] dark:bg-white/[0.1] hover:bg-black/[0.08] dark:hover:bg-white/[0.15] text-[#1C1C1E] dark:text-white text-[14px] font-medium flex items-center justify-center transition-colors"
              >
                <span className="whitespace-nowrap">Hủy tải xuống</span>
              </button>
            )}

            {phase === 'ready_to_install' && (
              <>
                <button
                  type="button"
                  onClick={handleConfirmInstall}
                  className="w-full min-h-[46px] px-4 rounded-[14px] bg-[#0A4D9E] hover:bg-[#083d7e] active:scale-[0.99] text-white text-[14px] font-semibold flex items-center justify-center gap-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A4D9E]"
                >
                  <IconShield className="w-4 h-4" />
                  <span className="whitespace-nowrap">Xác nhận cài đặt APK</span>
                </button>
                {!isMandatory && (
                  <button
                    type="button"
                    onClick={onDefer}
                    className="w-full sm:w-auto sm:min-w-[110px] min-h-[46px] px-4 rounded-[14px] bg-black/[0.05] dark:bg-white/[0.1] text-[#1C1C1E] dark:text-white text-[14px] font-medium flex items-center justify-center transition-colors"
                  >
                    <span className="whitespace-nowrap">Để sau</span>
                  </button>
                )}
              </>
            )}

            {phase === 'installed_notice' && (
              <>
                <button
                  type="button"
                  onClick={handleConfirmInstall}
                  className="w-full min-h-[46px] px-4 rounded-[14px] bg-[#008080] hover:bg-[#006a6a] text-white text-[14px] font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <IconDownload className="w-4 h-4" />
                  <span className="whitespace-nowrap">Mở lại tệp APK</span>
                </button>
                {!isMandatory && (
                  <button
                    type="button"
                    onClick={onDefer}
                    className="w-full sm:w-auto sm:min-w-[110px] min-h-[46px] px-4 rounded-[14px] bg-black/[0.05] dark:bg-white/[0.1] text-[#1C1C1E] dark:text-white text-[14px] font-medium flex items-center justify-center transition-colors"
                  >
                    <span className="whitespace-nowrap">Đóng</span>
                  </button>
                )}
              </>
            )}

            {phase === 'error' && (
              <>
                <button
                  type="button"
                  onClick={handleStartDownload}
                  className="w-full min-h-[46px] px-4 rounded-[14px] bg-[#008080] hover:bg-[#006a6a] text-white text-[14px] font-semibold flex items-center justify-center gap-2 transition-colors uppercase tracking-wide"
                >
                  <IconRefresh className="w-4 h-4" />
                  <span className="whitespace-nowrap">TẢI LẠI CẬP NHẬT</span>
                </button>
                {onRecheck && (
                  <button
                    type="button"
                    onClick={handleInternalRecheck}
                    disabled={checkingActive}
                    className="w-full sm:w-auto sm:min-w-[120px] min-h-[46px] px-4 rounded-[14px] bg-black/[0.05] dark:bg-white/[0.1] text-[#1C1C1E] dark:text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors uppercase tracking-wide"
                  >
                    <IconRefresh className={`w-3.5 h-3.5 ${checkingActive ? 'animate-spin' : ''}`} />
                    <span>KIỂM TRA LẠI</span>
                  </button>
                )}
                {!isMandatory && (
                  <button
                    type="button"
                    onClick={onDefer}
                    className="w-full sm:w-auto sm:min-w-[100px] min-h-[46px] px-3.5 rounded-[14px] bg-transparent text-[#6E6E73] dark:text-[#AEAEB2] text-[13px] font-medium flex items-center justify-center transition-colors"
                  >
                    <span>Để sau</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
