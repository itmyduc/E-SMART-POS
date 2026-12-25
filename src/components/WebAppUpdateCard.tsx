import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  AppWindow,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Globe,
  Layers,
  Loader2,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { useWebApkUpdater } from '../utils/webApkUpdater';
import { ChannelCheckResult } from '../utils/webUpdateManager';
import { detectAppPlatform } from '../utils/platformDetection';

function formatCompactDate(raw: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const ymd = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) {
    return `${ymd[3]}/${ymd[2]}/${ymd[1]}`;
  }
  const dt = new Date(trimmed);
  if (Number.isNaN(dt.getTime())) return trimmed;
  return `${String(dt.getDate()).padStart(2, '0')}/${String(
    dt.getMonth() + 1
  ).padStart(2, '0')}/${dt.getFullYear()}`;
}

const ChannelRow: React.FC<{
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  iconBoxClass: string;
  result: ChannelCheckResult;
}> = ({ title, subtitle, icon, iconBoxClass, result }) => {
  const { status, local, server, hasUpdate, errorMessage } = result;
  const isChecking = status === 'checking';

  return (
    <div
      data-web-channel={result.channel}
      data-web-channel-status={status}
      className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 min-w-0"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span
          className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 ${iconBoxClass}`}
        >
          {icon}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
              {title}
            </span>
            <span className="text-[10.5px] text-slate-400 dark:text-slate-500 truncate hidden min-[380px]:inline">
              · {subtitle}
            </span>
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate mt-0.5">
            <span>
              v{local.versionName} · b{local.buildNumber}
            </span>
            {server && hasUpdate ? (
              <span className="text-[#007070] dark:text-[#5EEAD4] font-semibold">
                {' '}
                → v{server.versionName} · b{server.buildNumber}
              </span>
            ) : server ? (
              <span className="text-slate-400 dark:text-slate-500 font-sans">
                {' '}
                · Máy chủ v{server.versionName}
              </span>
            ) : null}
          </div>

          {status === 'error' && errorMessage && (
            <div className="text-[11px] text-red-600 dark:text-red-400 truncate mt-0.5">
              {errorMessage}
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 flex items-center gap-1.5">
        {isChecking ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#008080] dark:text-[#5EEAD4] whitespace-nowrap">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span className="hidden min-[360px]:inline">Đang kiểm tra</span>
          </span>
        ) : hasUpdate ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-500 text-white text-[10px] font-bold tracking-wide shadow-[0_0_10px_rgba(249,115,22,0.35)] animate-pulse whitespace-nowrap">
            NEW
          </span>
        ) : status === 'up_to_date' ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Đã cập nhật</span>
          </span>
        ) : status === 'offline' ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Ngoại tuyến</span>
          </span>
        ) : status === 'error' ? (
          <span
            title={errorMessage || 'Lỗi kết nối máy chủ'}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 dark:text-red-400 whitespace-nowrap"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Lỗi kết nối</span>
          </span>
        ) : (
          <span className="text-[11px] text-slate-400 dark:text-slate-500 whitespace-nowrap">
            Chưa kiểm tra
          </span>
        )}
      </div>
    </div>
  );
};

export const WebAppUpdateCard: React.FC = () => {
  const updater = useWebApkUpdater();
  const { webUpdate } = updater;
  const [showNotes, setShowNotes] = useState(false);

  const platform = useMemo(() => detectAppPlatform(), []);
  if (platform.isAndroidApk || updater.isNativeApk) {
    return null;
  }

  const isChecking = updater.isChecking || webUpdate.isChecking;
  const hasAnyUpdate = updater.updateAvailable || webUpdate.hasAnyUpdate;
  const hasError =
    !hasAnyUpdate &&
    (webUpdate.webapk.status === 'error' || webUpdate.pwa.status === 'error');
  const isOffline = updater.isOffline || webUpdate.isOffline;

  const primaryMetadata = useMemo(() => {
    const candidates = [webUpdate.webapk, webUpdate.pwa];
    const withUpdate = candidates.find((c) => c.hasUpdate && c.server);
    if (withUpdate) return withUpdate;
    return candidates.find((c) => c.server) || null;
  }, [webUpdate.webapk, webUpdate.pwa]);

  const releaseNotes = primaryMetadata?.releaseNotes || [];
  const releaseDateLabel = formatCompactDate(primaryMetadata?.releaseDate || null);

  const summaryStatusText = useMemo(() => {
    if (isChecking) return 'Đang kiểm tra máy chủ...';
    if (isOffline) return 'Đang ngoại tuyến · Dùng bản cục bộ';
    if (hasAnyUpdate) {
      const target =
        webUpdate.webapk.hasUpdate && webUpdate.webapk.server
          ? `v${webUpdate.webapk.server.versionName} (b${webUpdate.webapk.server.buildNumber})`
          : webUpdate.pwa.server
            ? `v${webUpdate.pwa.server.versionName} (b${webUpdate.pwa.server.buildNumber})`
            : null;
      return target ? `Có phiên bản mới ${target}` : 'Có phiên bản Web mới';
    }
    if (hasError) {
      return (
        webUpdate.webapk.errorMessage ||
        webUpdate.pwa.errorMessage ||
        'Không thể kết nối máy chủ cập nhật'
      );
    }
    if (
      webUpdate.webapk.status === 'up_to_date' &&
      webUpdate.pwa.status === 'up_to_date'
    ) {
      return 'WebAPK & PWA đang ở bản mới nhất';
    }
    return 'Kiểm tra phiên bản WebAPK & PWA từ máy chủ';
  }, [hasAnyUpdate, hasError, isChecking, isOffline, webUpdate]);

  return (
    <section
      aria-label="Cập nhật ứng dụng WebAPK và PWA"
      data-web-update-card="true"
      data-web-overall-status={webUpdate.overallStatus}
      className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#1C1C1E] shadow-sm overflow-hidden max-w-full"
    >
      {/* Header + Check Button */}
      <div className="px-3.5 py-3 border-b border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-100 dark:border-teal-800/50 text-[#008080] dark:text-[#5EEAD4] flex items-center justify-center shrink-0">
            <Globe className="w-4 h-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[12.5px] sm:text-[13px] font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
              Cập nhật ứng dụng WebAPK và PWA
            </h2>
            <p
              className={`text-[11px] truncate mt-0.5 ${
                hasAnyUpdate
                  ? 'text-orange-600 dark:text-orange-400 font-semibold'
                  : hasError
                    ? 'text-red-600 dark:text-red-400 font-medium'
                    : isOffline
                      ? 'text-slate-500 dark:text-slate-400'
                      : webUpdate.webapk.status === 'up_to_date' &&
                          webUpdate.pwa.status === 'up_to_date'
                        ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                        : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {summaryStatusText}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            void updater.checkForUpdate({
              includeGithub: false,
              userInitiated: true,
            })
          }
          disabled={updater.isUpdating}
          className="min-h-[38px] px-3 rounded-xl bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 border border-teal-200/80 dark:border-teal-800/60 text-[#007070] dark:text-[#5EEAD4] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60 active:scale-[0.97] transition-all whitespace-nowrap touch-manipulation"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`}
          />
          <span>{isChecking ? 'Đang kiểm tra...' : 'Kiểm tra cập nhật'}</span>
        </button>
      </div>

      {/* Independent WebAPK & PWA Rows */}
      <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
        <ChannelRow
          title="WebAPK"
          subtitle={
            webUpdate.webapk.local.isStandaloneWebApk
              ? 'Độc lập'
              : updater.isNativeApk
                ? 'APK Bridge'
                : 'Trình duyệt'
          }
          icon={<AppWindow className="w-4 h-4" />}
          iconBoxClass="bg-[#008080]/10 text-[#007070] dark:bg-[#14B8A6]/18 dark:text-[#5EEAD4]"
          result={webUpdate.webapk}
        />

        <ChannelRow
          title="PWA"
          subtitle={
            webUpdate.pwa.local.swRegistered ? 'SW sẵn sàng' : 'Service Worker'
          }
          icon={<Layers className="w-4 h-4" />}
          iconBoxClass="bg-[#007AFF]/10 text-[#007AFF] dark:bg-[#0A84FF]/18 dark:text-[#5AA9FF]"
          result={webUpdate.pwa}
        />
      </div>

      {/* New Version Confirmation Banner (never auto-installs without user tap) */}
      {hasAnyUpdate && (
        <div className="px-3.5 py-2.5 bg-teal-50/75 dark:bg-teal-950/25 border-t border-teal-100 dark:border-teal-900/50 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1 text-[11.5px] text-teal-950 dark:text-teal-100">
            <span className="font-semibold">
              Bản cập nhật mới sẵn sàng áp dụng
            </span>
            {releaseDateLabel && (
              <span className="text-teal-700 dark:text-teal-300 ml-1.5 tabular-nums">
                · {releaseDateLabel}
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={updater.isUpdating}
            onClick={() => void updater.applyUpdate()}
            className="min-h-[36px] px-3.5 rounded-xl bg-[#008080] hover:bg-[#006a6a] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 active:scale-[0.97] transition-all whitespace-nowrap"
          >
            {updater.isUpdating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>
              {updater.isUpdating ? 'Đang cập nhật...' : 'Cập nhật ngay'}
            </span>
          </button>
        </div>
      )}

      {/* Release Date & Collapsible Release Notes (from server) */}
      {(releaseDateLabel || releaseNotes.length > 0) && (
        <div className="border-t border-slate-100 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={() => setShowNotes((prev) => !prev)}
            aria-expanded={showNotes}
            className="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left text-[11.5px] text-slate-600 dark:text-slate-300 hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Calendar className="w-3.5 h-3.5 text-[#008080] dark:text-[#5EEAD4] shrink-0" />
              <span className="truncate font-medium">
                {releaseDateLabel
                  ? `Phát hành ${releaseDateLabel}`
                  : 'Chi tiết phiên bản máy chủ'}
                {releaseNotes.length > 0
                  ? ` · ${releaseNotes.length} ghi chú cập nhật`
                  : ''}
              </span>
            </div>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-200 ${
                showNotes ? 'rotate-180 text-[#008080]' : ''
              }`}
            />
          </button>

          {showNotes && (
            <div className="px-3.5 pb-3 pt-1 space-y-1.5 bg-slate-50/70 dark:bg-white/[0.02] text-[11.5px] text-slate-600 dark:text-slate-300">
              {primaryMetadata?.releaseTitle && (
                <div className="font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                  {primaryMetadata.releaseTitle}
                </div>
              )}
              {releaseNotes.length > 0 ? (
                <ul className="space-y-1 pl-4 list-disc leading-relaxed">
                  {releaseNotes.map((line, idx) => (
                    <li key={idx} className="break-words">
                      {line}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-500 dark:text-slate-400">
                  Không có ghi chú cập nhật bổ sung.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Configurable Auto-Check Toggle */}
      <div className="px-3.5 py-2.5 border-t border-slate-100 dark:border-white/[0.06] bg-slate-50/60 dark:bg-white/[0.02] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[12px] font-medium text-slate-800 dark:text-slate-200 truncate">
            Tự động kiểm tra khi mở ứng dụng
          </div>
          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
            Không tự ý tải hay cài khi chưa được bạn xác nhận
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={webUpdate.autoCheckOnOpen}
          aria-label="Tự động kiểm tra cập nhật khi mở ứng dụng"
          onClick={() => updater.setAutoCheckOnOpen(!webUpdate.autoCheckOnOpen)}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
            webUpdate.autoCheckOnOpen
              ? 'bg-[#34C759]'
              : 'bg-slate-300 dark:bg-slate-600'
          }`}
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
              webUpdate.autoCheckOnOpen ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
    </section>
  );
};
