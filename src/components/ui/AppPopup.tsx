import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IconChevronLeft,
  IconClose,
  IconDelete,
  IconLoading,
  IconShield,
  IconTile,
  IconWarning,
  type IconTileTone,
} from '../AppIcons';

export type AppPopupVariant = 'center' | 'sheet' | 'media';
export type AppPopupSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl';
export type AppPopupSurface = 'glass' | 'flat';

// Global stack & body scroll ref-count to prevent overlapping conflicts
const activePopupStack: string[] = [];
let bodyLockCount = 0;
let previousBodyOverflow = '';

function lockBodyScroll() {
  if (typeof document === 'undefined') return;
  if (bodyLockCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  bodyLockCount += 1;
}

function unlockBodyScroll() {
  if (typeof document === 'undefined') return;
  bodyLockCount = Math.max(0, bodyLockCount - 1);
  if (bodyLockCount === 0) {
    document.body.style.overflow = previousBodyOverflow;
  }
}

const SIZE_CLASSES: Record<AppPopupSize, string> = {
  sm: 'sm:max-w-[380px]',
  md: 'sm:max-w-[440px]',
  lg: 'sm:max-w-[520px]',
  xl: 'sm:max-w-[600px]',
  '2xl': 'sm:max-w-[680px]',
};

const CENTER_SIZE_CLASSES: Record<AppPopupSize, string> = {
  sm: 'max-w-[380px]',
  md: 'max-w-[440px]',
  lg: 'max-w-[520px]',
  xl: 'max-w-[600px]',
  '2xl': 'max-w-[680px]',
};

export interface AppPopupProps {
  isOpen: boolean;
  onClose: () => void;
  variant?: AppPopupVariant;
  surface?: AppPopupSurface;
  size?: AppPopupSize;
  zIndexClass?: string;
  /** Optional accessible label when header title isn't rendered */
  ariaLabel?: string;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  iconTone?: IconTileTone;
  headerActions?: React.ReactNode;
  headerRightContent?: React.ReactNode;
  /** Optional custom header replacing default header bar */
  customHeader?: React.ReactNode;
  hideHeader?: boolean;
  hideCloseButton?: boolean;
  /** Render a compact iOS-style top-left Back button that invokes the same history-synced close handler */
  showBackButton?: boolean;
  /** Label displayed next to the Back chevron icon */
  backLabel?: string;
  /** Disable closing via backdrop tap, Escape, or Android Back (e.g., mandatory TOS) */
  dismissible?: boolean;
  /** Temporarily pause Escape/backdrop/back handling while a child confirmation dialog is open */
  pauseDismiss?: boolean;
  /** Push browser history entry so Android hardware/gesture Back closes popup cleanly */
  enableHistoryBack?: boolean;
  /** Wrap body in default scrollable container; set false when managing custom scroll regions */
  scrollableBody?: boolean;
  bodyClassName?: string;
  containerClassName?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const EXIT_ANIMATION_MS = 170;

export const AppPopup: React.FC<AppPopupProps> = ({
  isOpen,
  onClose,
  variant = 'center',
  surface = 'glass',
  size = 'md',
  zIndexClass = 'z-50',
  ariaLabel,
  title,
  subtitle,
  icon,
  iconTone = 'brand',
  headerActions,
  headerRightContent,
  customHeader,
  hideHeader = false,
  hideCloseButton = false,
  showBackButton = false,
  backLabel = 'Quay lại',
  dismissible = true,
  pauseDismiss = false,
  enableHistoryBack = true,
  scrollableBody = true,
  bodyClassName = '',
  containerClassName = '',
  footer,
  children,
}) => {
  const reactId = useId();
  const popupId = `esmart-popup-${reactId}`;
  const titleId = `${popupId}-title`;

  const [rendered, setRendered] = useState(isOpen);
  const [phase, setPhase] = useState<'enter' | 'exit'>(
    isOpen ? 'enter' : 'exit'
  );

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dismissibleRef = useRef(dismissible);
  dismissibleRef.current = dismissible;
  const pauseDismissRef = useRef(pauseDismiss);
  pauseDismissRef.current = pauseDismiss;
  const pushedHistoryRef = useRef(false);

  // Manage enter/exit unmount lifecycle
  useEffect(() => {
    if (isOpen) {
      setRendered(true);
      setPhase('enter');
      return;
    }
    if (!rendered) return;

    setPhase('exit');
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const delay = prefersReducedMotion ? 0 : EXIT_ANIMATION_MS;
    const timer = window.setTimeout(() => {
      setRendered(false);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [isOpen, rendered]);

  // Body scroll lock & top-most popup stack registration
  useEffect(() => {
    if (!isOpen) return;
    activePopupStack.push(popupId);
    lockBodyScroll();

    return () => {
      const idx = activePopupStack.lastIndexOf(popupId);
      if (idx !== -1) {
        activePopupStack.splice(idx, 1);
      }
      unlockBodyScroll();
    };
  }, [isOpen, popupId]);

  const requestClose = useCallback(() => {
    if (!dismissibleRef.current || pauseDismissRef.current) return;
    if (
      pushedHistoryRef.current &&
      typeof window !== 'undefined' &&
      window.history.state?.__esmartPopupId === popupId
    ) {
      pushedHistoryRef.current = false;
      try {
        window.history.back();
      } catch {
        // Fallback if history navigation is restricted
      }
    }
    onCloseRef.current();
  }, [popupId]);

  // Escape key & Android Back (popstate) handling scoped strictly to top-most popup
  useEffect(() => {
    if (!isOpen) return;

    const shouldUseHistory = enableHistoryBack && dismissible;
    if (shouldUseHistory && typeof window !== 'undefined') {
      try {
        window.history.pushState(
          { ...(window.history.state || {}), __esmartPopupId: popupId },
          ''
        );
        pushedHistoryRef.current = true;
      } catch {
        pushedHistoryRef.current = false;
      }
    }

    const handlePopState = () => {
      if (!pushedHistoryRef.current) return;
      // Returning from a nested child popup back to THIS popup keeps history.state.__esmartPopupId === popupId.
      // Ignore it so the parent popup stays open with all state preserved.
      if (
        typeof window !== 'undefined' &&
        window.history.state?.__esmartPopupId === popupId
      ) {
        return;
      }
      pushedHistoryRef.current = false;
      const isTopMost =
        activePopupStack[activePopupStack.length - 1] === popupId;
      if (isTopMost && dismissibleRef.current && !pauseDismissRef.current) {
        onCloseRef.current();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const isTopMost =
        activePopupStack[activePopupStack.length - 1] === popupId;
      if (!isTopMost || !dismissibleRef.current || pauseDismissRef.current) {
        return;
      }
      e.preventDefault();
      requestClose();
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
      if (
        pushedHistoryRef.current &&
        typeof window !== 'undefined' &&
        window.history.state?.__esmartPopupId === popupId
      ) {
        pushedHistoryRef.current = false;
        try {
          window.history.back();
        } catch {
          // Ignore
        }
      } else {
        pushedHistoryRef.current = false;
      }
    };
  }, [isOpen, enableHistoryBack, dismissible, popupId, requestClose]);

  if (!rendered || typeof document === 'undefined') {
    return null;
  }

  const isEntering = phase === 'enter';
  const isFlat = surface === 'flat';

  const backdropBase =
    variant === 'media'
      ? isFlat
        ? 'bg-black/75 backdrop-blur-[2px]'
        : 'bg-black/80 backdrop-blur-xl'
      : isFlat
        ? 'bg-black/40 dark:bg-black/60 backdrop-blur-[2px]'
        : 'bg-black/45 dark:bg-black/65 backdrop-blur-md';

  const backdropAnimation = isEntering ? 'ios-backdrop-in' : 'ios-backdrop-out';

  const outerLayoutClass =
    variant === 'sheet'
      ? 'items-end sm:items-center p-0 pt-[max(0.75rem,var(--safe-top))] pl-[var(--safe-left)] pr-[var(--safe-right)] sm:pt-[max(1.25rem,var(--safe-top))] sm:pb-[max(1.25rem,var(--safe-bottom))] sm:pl-[max(1.25rem,var(--safe-left))] sm:pr-[max(1.25rem,var(--safe-right))]'
      : 'items-center pt-[max(0.75rem,var(--safe-top))] pb-[max(0.75rem,var(--safe-bottom))] pl-[max(0.75rem,var(--safe-left))] pr-[max(0.75rem,var(--safe-right))] sm:pt-[max(1.25rem,var(--safe-top))] sm:pb-[max(1.25rem,var(--safe-bottom))] sm:pl-[max(1.25rem,var(--safe-left))] sm:pr-[max(1.25rem,var(--safe-right))]';

  const cardAnimation =
    variant === 'sheet'
      ? isEntering
        ? 'ios-popup-sheet-in'
        : 'ios-popup-sheet-out'
      : isEntering
        ? 'ios-popup-center-in'
        : 'ios-popup-center-out';

  const centerMaxHeightClass =
    'max-h-[min(88dvh,calc(100dvh-max(1.5rem,var(--safe-top)+var(--safe-bottom))))]';

  const sheetMaxHeightClass =
    'max-h-[min(90dvh,calc(100dvh-max(0.75rem,var(--safe-top))))]';

  const cardVariantClass =
    variant === 'sheet'
      ? `w-full ${SIZE_CLASSES[size]} rounded-t-[28px] sm:rounded-[28px] ${sheetMaxHeightClass} ${
          isFlat
            ? 'bg-white dark:bg-[#1C1C1E]'
            : 'bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-2xl'
        } text-[#1C1C1E] dark:text-white border border-black/[0.08] dark:border-white/[0.12]`
      : variant === 'media'
        ? `w-full ${CENTER_SIZE_CLASSES[size]} ${
            isFlat ? 'rounded-[22px] bg-[#141416]' : 'rounded-[28px] bg-[#161618]/94 backdrop-blur-2xl'
          } ${centerMaxHeightClass} text-white border border-white/[0.14]`
        : `w-full ${CENTER_SIZE_CLASSES[size]} ${
            isFlat
              ? 'rounded-[22px] bg-white dark:bg-[#1C1C1E]'
              : 'rounded-[28px] bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-2xl'
          } ${centerMaxHeightClass} text-[#1C1C1E] dark:text-white border border-black/[0.08] dark:border-white/[0.12]`;

  const shadowClass =
    variant === 'media'
      ? isFlat
        ? 'shadow-[0_16px_44px_rgba(0,0,0,0.5)]'
        : 'shadow-[0_28px_84px_rgba(0,0,0,0.68)]'
      : isFlat
        ? 'shadow-[0_12px_36px_rgba(0,0,0,0.16)] dark:shadow-[0_16px_42px_rgba(0,0,0,0.56)]'
        : 'shadow-[0_24px_72px_rgba(0,0,0,0.26),0_4px_16px_rgba(0,0,0,0.08)]';

  const headerBorderClass =
    variant === 'media'
      ? isFlat
        ? 'bg-[#1C1C1E] border-b border-white/[0.1]'
        : 'bg-white/[0.04] border-b border-white/[0.1]'
      : isFlat
        ? 'bg-white dark:bg-[#1C1C1E] border-b border-black/[0.07] dark:border-white/[0.08]'
        : 'bg-white/80 dark:bg-[#1C1C1E]/85 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08]';

  const closeButtonClass =
    variant === 'media'
      ? isFlat
        ? 'min-h-[40px] min-w-[40px] rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-white'
        : 'min-h-[40px] min-w-[40px] rounded-full bg-white/10 hover:bg-white/20 text-white'
      : isFlat
        ? 'min-h-[40px] min-w-[40px] rounded-full bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-[#3A3A3C] dark:text-[#D1D1D6]'
        : 'min-h-[40px] min-w-[40px] rounded-full bg-black/[0.05] dark:bg-white/[0.1] hover:bg-black/[0.1] dark:hover:bg-white/[0.16] text-[#3A3A3C] dark:text-[#D1D1D6]';

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    requestClose();
  };

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={title && !customHeader && !hideHeader ? titleId : undefined}
      aria-label={!title || customHeader || hideHeader ? ariaLabel : undefined}
      data-popup-variant={variant}
      data-popup-surface={surface}
      onClick={handleBackdropClick}
      className={`fixed inset-0 ${zIndexClass} flex justify-center ${outerLayoutClass} ${backdropBase} ${backdropAnimation} ${
        isEntering ? '' : 'pointer-events-none'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative flex flex-col overflow-hidden ${cardVariantClass} ${shadowClass} ${cardAnimation} ${containerClassName}`}
      >
        {variant === 'sheet' && (
          <div
            aria-hidden="true"
            className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/20 mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0"
          />
        )}

        {!hideHeader &&
          (customHeader ? (
            customHeader
          ) : (
            <div
              className={`px-3.5 sm:px-5 py-3 ${headerBorderClass} flex items-center justify-between gap-2 shrink-0`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {showBackButton && dismissible && (
                  <button
                    type="button"
                    onClick={requestClose}
                    aria-label={backLabel}
                    title={backLabel}
                    className={`min-h-[38px] px-2 -ml-1 rounded-[10px] inline-flex items-center gap-0.5 text-[13px] font-semibold whitespace-nowrap shrink-0 transition-all active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080] ${
                      variant === 'media'
                        ? 'text-white hover:bg-white/10 active:bg-white/20'
                        : 'text-[#007070] dark:text-[#5EEAD4] hover:bg-[#008080]/[0.09] active:bg-[#008080]/[0.15]'
                    }`}
                  >
                    <IconChevronLeft className="w-[18px] h-[18px] shrink-0 -ml-0.5" />
                    <span>{backLabel}</span>
                  </button>
                )}
                {!showBackButton && icon && (
                  <IconTile tone={iconTone} size="md" flat={isFlat}>
                    {icon}
                  </IconTile>
                )}
                {showBackButton && (
                  <span
                    aria-hidden="true"
                    className={`w-px h-5 shrink-0 ${
                      variant === 'media'
                        ? 'bg-white/15'
                        : 'bg-black/[0.08] dark:bg-white/[0.12]'
                    }`}
                  />
                )}
                <div className="min-w-0 flex-1">
                  {title && (
                    <h3
                      id={titleId}
                      className={`text-[16px] font-semibold tracking-tight truncate ${
                        variant === 'media'
                          ? 'text-white'
                          : 'text-[#1C1C1E] dark:text-white'
                      }`}
                    >
                      {title}
                    </h3>
                  )}
                  {subtitle && (
                    <p
                      className={`text-[11px] tabular-nums truncate mt-0.5 ${
                        variant === 'media'
                          ? 'text-white/65'
                          : 'text-[#6E6E73] dark:text-[#AEAEB2]'
                      }`}
                    >
                      {subtitle}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {headerRightContent}
                {headerActions}
                {dismissible && !hideCloseButton && (
                  <button
                    type="button"
                    onClick={requestClose}
                    aria-label="Đóng"
                    title="Đóng"
                    className={`${closeButtonClass} flex items-center justify-center transition-colors active:scale-95 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]`}
                  >
                    <IconClose className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}

        {scrollableBody ? (
          <div
            className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${bodyClassName}`}
          >
            {children}
          </div>
        ) : (
          children
        )}

        {footer && (
          <div
            className={`px-4 sm:px-5 py-3.5 shrink-0 ${
              variant === 'media'
                ? isFlat
                  ? 'bg-[#1C1C1E] border-t border-white/[0.1]'
                  : 'bg-white/[0.04] border-t border-white/[0.1]'
                : isFlat
                  ? 'bg-white dark:bg-[#1C1C1E] border-t border-black/[0.07] dark:border-white/[0.08]'
                  : 'bg-white/90 dark:bg-[#1C1C1E]/90 backdrop-blur-xl border-t border-black/[0.06] dark:border-white/[0.08]'
            } ${
              variant === 'sheet'
                ? 'pb-[max(0.875rem,var(--safe-bottom))]'
                : ''
            }`}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(modalNode, document.body);
};

export interface AppConfirmPopupProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: React.ReactNode;
  details?: React.ReactNode;
  note?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'brand' | 'danger' | 'amber';
  surface?: AppPopupSurface;
  icon?: React.ReactNode;
  isLoading?: boolean;
  loadingLabel?: string;
  zIndexClass?: string;
}

export const AppConfirmPopup: React.FC<AppConfirmPopupProps> = ({
  isOpen,
  onCancel,
  onConfirm,
  title,
  description,
  details,
  note,
  confirmLabel = 'Đồng ý',
  cancelLabel = 'Hủy',
  tone = 'brand',
  surface = 'flat',
  icon,
  isLoading = false,
  loadingLabel = 'Đang xử lý...',
  zIndexClass = 'z-[75]',
}) => {
  const isFlat = surface === 'flat';
  const tileTone: IconTileTone =
    tone === 'danger' ? 'red' : tone === 'amber' ? 'amber' : 'brand';
  const resolvedIcon =
    icon ??
    (tone === 'danger' ? (
      <IconDelete className="w-6 h-6" />
    ) : tone === 'amber' ? (
      <IconWarning className="w-6 h-6" />
    ) : (
      <IconShield className="w-6 h-6" />
    ));

  const confirmButtonClass =
    tone === 'danger'
      ? isFlat
        ? 'bg-[#FF3B30] hover:bg-[#D70015] text-white'
        : 'bg-[#FF3B30] hover:bg-[#D70015] text-white shadow-[0_6px_18px_rgba(255,59,48,0.28)]'
      : tone === 'amber'
        ? isFlat
          ? 'bg-[#FF9500] hover:bg-[#D97706] text-white'
          : 'bg-[#FF9500] hover:bg-[#D97706] text-white shadow-[0_6px_18px_rgba(255,149,0,0.28)]'
        : isFlat
          ? 'bg-[#008080] hover:bg-[#006a6a] text-white'
          : 'bg-[#008080] hover:bg-[#006a6a] text-white shadow-[0_6px_18px_rgba(0,128,128,0.28)]';

  return (
    <AppPopup
      isOpen={isOpen}
      onClose={onCancel}
      variant="center"
      surface={surface}
      size="sm"
      zIndexClass={zIndexClass}
      ariaLabel={title}
      hideHeader
      dismissible={!isLoading}
      footer={
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={isLoading}
            onClick={onCancel}
            className="min-h-[46px] rounded-2xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-[14px] font-semibold text-[#1C1C1E] dark:text-white flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] disabled:opacity-50"
          >
            <span>{cancelLabel}</span>
          </button>
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void onConfirm()}
            className={`min-h-[46px] rounded-2xl text-[14px] font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] disabled:opacity-60 ${confirmButtonClass}`}
          >
            {isLoading ? (
              <>
                <IconLoading className="w-4 h-4 animate-spin" />
                <span>{loadingLabel}</span>
              </>
            ) : (
              <span>{confirmLabel}</span>
            )}
          </button>
        </div>
      }
    >
      <div className="px-5 pt-6 pb-5 text-center space-y-3.5">
        <div className="flex justify-center">
          <IconTile
            tone={tileTone}
            size="xl"
            flat={isFlat}
            className="w-14 h-14 rounded-[18px]"
          >
            {resolvedIcon}
          </IconTile>
        </div>

        <div className="space-y-1.5">
          <h4 className="text-[17px] font-bold text-[#1C1C1E] dark:text-white tracking-tight text-balance">
            {title}
          </h4>
          <div className="text-[13.5px] text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed">
            {description}
          </div>
        </div>

        {details && (
          <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.05] dark:border-white/[0.08] px-3.5 py-2.5 text-left">
            {details}
          </div>
        )}

        {note && (
          <p className="text-[11.5px] text-[#6E6E73] dark:text-[#AEAEB2] leading-relaxed">
            {note}
          </p>
        )}
      </div>
    </AppPopup>
  );
};
