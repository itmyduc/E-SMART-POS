import React from 'react';
import {
  BadgeCheck,
  Check,
  CheckCircle2,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import type { ReleaseBadgeVisualState } from '../utils/releaseBadgeStore';

export interface ReleaseStatusIconProps {
  state: ReleaseBadgeVisualState;
  /** Optional hint for idle state when it represents the current/latest version */
  isLatestIdle?: boolean;
  /** Size class; default renders crisp 32x32 square icon */
  sizeClass?: string;
  /** Slightly tighter radius and font size for compact single-line rows */
  compact?: boolean;
  onRetry?: () => void;
  title?: string;
  className?: string;
}

export interface ReleaseLatestBadgeProps {
  /** Compact variant tuned for tight single-line mobile rows */
  compact?: boolean;
  title?: string;
  className?: string;
}

/**
 * Modern iOS emerald badge for the single official latest release.
 * Displays a crisp checkmark + uppercase "LATEST" with a one-shot
 * fade-in and scale-in entrance (no continuous blinking).
 */
export const ReleaseLatestBadge: React.FC<ReleaseLatestBadgeProps> = ({
  compact = false,
  title,
  className = '',
}) => (
  <span
    role="img"
    aria-label={title || 'Phiên bản mới nhất chính thức'}
    title={title || 'Phiên bản mới nhất chính thức'}
    data-release-badge-state="latest"
    className={`inline-flex items-center justify-center shrink-0 whitespace-nowrap select-none font-bold uppercase tracking-[0.03em] leading-none border border-emerald-500/30 dark:border-emerald-400/30 bg-emerald-500/10 dark:bg-emerald-400/14 text-emerald-700 dark:text-emerald-300 apk-latest-enter ${
      compact
        ? 'h-[22px] px-1.5 gap-0.5 rounded-[6.5px] text-[9px]'
        : 'h-[24px] px-2 gap-1 rounded-[7px] text-[9.5px]'
    } ${className}`}
  >
    <Check
      className={compact ? 'w-2.5 h-2.5 shrink-0' : 'w-3 h-3 shrink-0'}
      strokeWidth={2.8}
      aria-hidden="true"
    />
    <span>LATEST</span>
  </span>
);

/**
 * Square, mutually-exclusive status indicator shared between
 * "Lịch sử phiên bản" and "Tải lại" areas.
 * Guarantees NEW never overlaps with LATEST/Downloading/Success/Error.
 */
export const ReleaseStatusIcon: React.FC<ReleaseStatusIconProps> = ({
  state,
  isLatestIdle = false,
  sizeClass = 'w-8 h-8',
  compact = false,
  onRetry,
  title,
  className = '',
}) => {
  if (state === 'new') {
    return (
      <span
        role="img"
        aria-label={title || 'Phiên bản mới chưa xem'}
        title={title || 'Phiên bản mới chưa xem'}
        data-release-badge-state="new"
        className={`${sizeClass} ${
          compact ? 'rounded-[7px] text-[8px]' : 'rounded-[8.5px] text-[9.5px]'
        } aspect-square bg-gradient-to-br from-[#F97316] to-[#D9480F] dark:from-[#FB923C] dark:to-[#EA580C] text-white dark:text-white inline-flex items-center justify-center shrink-0 font-extrabold uppercase tracking-[0.02em] leading-none select-none shadow-[0_2px_10px_rgba(234,88,12,0.34)] ring-1 ring-inset ring-white/20 apk-new-pulse ${className}`}
      >
        NEW
      </span>
    );
  }

  if (state === 'downloading') {
    return (
      <span
        role="img"
        aria-label={title || 'Đang tải APK'}
        title={title || 'Đang tải APK'}
        data-release-badge-state="downloading"
        className={`${sizeClass} rounded-[8px] bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-[#008080] dark:text-[#5EEAD4] inline-flex items-center justify-center shrink-0 select-none ${className}`}
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2.2} />
      </span>
    );
  }

  if (state === 'success') {
    return (
      <span
        role="img"
        aria-label={title || 'Đã tải thành công'}
        title={title || 'Đã tải thành công'}
        data-release-badge-state="success"
        className={`${sizeClass} rounded-[8px] bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center shrink-0 select-none ${className}`}
      >
        <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2.2} />
      </span>
    );
  }

  if (state === 'error') {
    if (onRetry) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRetry();
          }}
          aria-label={title || 'Lỗi tải APK - nhấn để thử lại'}
          title={title || 'Lỗi tải APK - nhấn để thử lại'}
          data-release-badge-state="error"
          className={`${sizeClass} rounded-[8px] bg-red-50 dark:bg-red-950/45 hover:bg-red-100 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 inline-flex items-center justify-center shrink-0 active:scale-95 transition-colors ${className}`}
        >
          <RotateCcw className="w-3.5 h-3.5" strokeWidth={2.2} />
        </button>
      );
    }
    return (
      <span
        role="img"
        aria-label={title || 'Tải APK thất bại'}
        title={title || 'Tải APK thất bại'}
        data-release-badge-state="error"
        className={`${sizeClass} rounded-[8px] bg-red-50 dark:bg-red-950/45 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 inline-flex items-center justify-center shrink-0 select-none ${className}`}
      >
        <RotateCcw className="w-3.5 h-3.5" strokeWidth={2.2} />
      </span>
    );
  }

  if (state === 'viewed') {
    return (
      <span
        role="img"
        aria-label={title || 'Đã xem phiên bản'}
        title={title || 'Đã xem phiên bản'}
        data-release-badge-state="viewed"
        className={`${sizeClass} rounded-[8px] bg-slate-100 dark:bg-white/[0.08] border border-slate-200/90 dark:border-white/[0.1] text-slate-500 dark:text-slate-300 inline-flex items-center justify-center shrink-0 select-none ${className}`}
      >
        <Check className="w-3.5 h-3.5" strokeWidth={2.2} />
      </span>
    );
  }

  return (
    <span
      role="img"
      aria-label={title || (isLatestIdle ? 'Phiên bản mới nhất' : 'Phiên bản đã phát hành')}
      title={title || (isLatestIdle ? 'Phiên bản mới nhất' : 'Phiên bản đã phát hành')}
      data-release-badge-state="idle"
      className={`${sizeClass} rounded-[8px] ${
        isLatestIdle
          ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200/90 dark:border-emerald-800/80 text-emerald-600 dark:text-emerald-400'
          : 'bg-slate-50 dark:bg-white/[0.06] border border-slate-200/80 dark:border-white/[0.08] text-slate-400 dark:text-slate-500'
      } inline-flex items-center justify-center shrink-0 select-none ${className}`}
    >
      <BadgeCheck className="w-3.5 h-3.5" strokeWidth={2} />
    </span>
  );
};
