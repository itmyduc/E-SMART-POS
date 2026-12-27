import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  IconClose,
  IconDelete,
  IconError,
  IconInfo,
  IconLoading,
  IconShield,
  IconSuccess,
  IconTile,
  IconWarning,
  type IconTileTone,
} from '../AppIcons';
import { AppPopup, type AppPopupSurface } from './AppPopup';

export type AppNotificationKind = 'success' | 'confirm' | 'warning' | 'error' | 'info';

export type AppNotificationPresentation = 'auto' | 'toast' | 'modal';

export interface AppNotificationAction {
  label: string;
  onClick: () => void | Promise<void>;
}

export interface ToastNotificationOptions {
  kind?: 'success' | 'warning' | 'error' | 'info';
  title?: string;
  message: React.ReactNode;
  icon?: React.ReactNode;
  iconTone?: IconTileTone;
  durationMs?: number;
  dedupeKey?: string;
  action?: AppNotificationAction;
}

export interface ModalNotificationOptions {
  kind?: AppNotificationKind;
  title?: string;
  message: React.ReactNode;
  details?: React.ReactNode;
  note?: React.ReactNode;
  icon?: React.ReactNode;
  iconTone?: IconTileTone;
  surface?: AppPopupSurface;
  confirmLabel?: string;
  cancelLabel?: string;
  acknowledgeLabel?: string;
  retryLabel?: string;
  tone?: 'brand' | 'danger' | 'amber' | 'emerald' | 'neutral';
  singleButton?: boolean;
  dismissible?: boolean;
  dedupeKey?: string;
  onRetry?: () => void | Promise<void>;
}

export interface AppNotifyApi {
  toast: (options: ToastNotificationOptions) => void;
  success: (
    message: React.ReactNode,
    options?: Omit<ToastNotificationOptions, 'message' | 'kind'>
  ) => void;
  info: (
    message: React.ReactNode,
    options?: Omit<ToastNotificationOptions, 'message' | 'kind'>
  ) => void;
  modal: (options: ModalNotificationOptions) => Promise<boolean>;
  confirm: (
    options: Omit<ModalNotificationOptions, 'kind' | 'singleButton'> & {
      title: string;
      message: React.ReactNode;
    }
  ) => Promise<boolean>;
  warning: (
    message: React.ReactNode,
    options?: Omit<ModalNotificationOptions, 'message' | 'kind'>
  ) => Promise<boolean>;
  error: (
    message: React.ReactNode,
    options?: Omit<ModalNotificationOptions, 'message' | 'kind'>
  ) => Promise<boolean>;
  dismissToast: () => void;
}

interface ActiveToastState {
  id: number;
  kind: 'success' | 'warning' | 'error' | 'info';
  title: string;
  message: React.ReactNode;
  icon: React.ReactNode;
  iconTone: IconTileTone;
  durationMs: number;
  dedupeKey: string;
  action?: AppNotificationAction;
}

interface QueuedModalItem {
  id: number;
  kind: AppNotificationKind;
  title: string;
  message: React.ReactNode;
  details?: React.ReactNode;
  note?: React.ReactNode;
  icon: React.ReactNode;
  iconTone: IconTileTone;
  surface: AppPopupSurface;
  confirmLabel: string;
  cancelLabel: string;
  tone: 'brand' | 'danger' | 'amber' | 'emerald' | 'neutral';
  singleButton: boolean;
  dismissible: boolean;
  dedupeKey: string;
  onRetry?: () => void | Promise<void>;
  resolve: (accepted: boolean) => void;
}

export function buildNotificationDedupeKey(
  kind: AppNotificationKind,
  title: string,
  message: React.ReactNode,
  explicitKey?: string
): string {
  if (explicitKey && explicitKey.trim()) {
    return `${kind}:${explicitKey.trim()}`;
  }
  const textPart =
    typeof message === 'string' || typeof message === 'number'
      ? String(message).trim()
      : '';
  return `${kind}:${title.trim()}:${textPart}`;
}

export function resolveDefaultsByKind(
  kind: AppNotificationKind,
  toneOverride?: ModalNotificationOptions['tone']
): {
  defaultTitle: string;
  defaultIconTone: IconTileTone;
  defaultButtonTone: 'brand' | 'danger' | 'amber' | 'emerald' | 'neutral';
  defaultConfirmLabel: string;
  defaultCancelLabel: string;
} {
  switch (kind) {
    case 'success':
      return {
        defaultTitle: 'Thành công!',
        defaultIconTone: 'emerald',
        defaultButtonTone: toneOverride || 'brand',
        defaultConfirmLabel: 'Đã hiểu',
        defaultCancelLabel: 'Đóng',
      };
    case 'confirm':
      return {
        defaultTitle: 'Xác nhận thao tác',
        defaultIconTone:
          toneOverride === 'danger'
            ? 'red'
            : toneOverride === 'amber'
              ? 'amber'
              : 'brand',
        defaultButtonTone: toneOverride || 'brand',
        defaultConfirmLabel: 'Xác nhận',
        defaultCancelLabel: 'Hủy',
      };
    case 'warning':
      return {
        defaultTitle: 'Cảnh báo',
        defaultIconTone: 'amber',
        defaultButtonTone: toneOverride || 'amber',
        defaultConfirmLabel: 'Tiếp tục',
        defaultCancelLabel: 'Quay lại',
      };
    case 'error':
      return {
        defaultTitle: 'Không thể thực hiện',
        defaultIconTone: 'red',
        defaultButtonTone: toneOverride || 'brand',
        defaultConfirmLabel: 'Thử lại',
        defaultCancelLabel: 'Đóng',
      };
    case 'info':
    default:
      return {
        defaultTitle: 'Thông báo',
        defaultIconTone: 'sky',
        defaultButtonTone: toneOverride || 'brand',
        defaultConfirmLabel: 'Đã hiểu',
        defaultCancelLabel: 'Đóng',
      };
  }
}

function getDefaultIconForKind(
  kind: AppNotificationKind,
  sizeClass: string,
  tone?: ModalNotificationOptions['tone']
): React.ReactNode {
  if (kind === 'confirm') {
    if (tone === 'danger') return <IconDelete className={sizeClass} />;
    if (tone === 'amber') return <IconWarning className={sizeClass} />;
    return <IconShield className={sizeClass} />;
  }
  switch (kind) {
    case 'success':
      return <IconSuccess className={sizeClass} />;
    case 'warning':
      return <IconWarning className={sizeClass} />;
    case 'error':
      return <IconError className={sizeClass} />;
    case 'info':
    default:
      return <IconInfo className={sizeClass} />;
  }
}

const DEFAULT_TOAST_DURATION_MS = 3400;
const TOAST_EXIT_MS = 180;
const TOAST_DEDUPE_WINDOW_MS = 1200;

const NOOP_NOTIFY_API: AppNotifyApi = {
  toast: () => {},
  success: () => {},
  info: () => {},
  modal: async () => false,
  confirm: async () => false,
  warning: async () => false,
  error: async () => false,
  dismissToast: () => {},
};

const AppNotificationContext = createContext<AppNotifyApi>(NOOP_NOTIFY_API);

export function useAppNotify(): AppNotifyApi {
  return useContext(AppNotificationContext);
}

export const AppNotificationProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const nextIdRef = useRef(1);

  // Toast state
  const [activeToast, setActiveToast] = useState<ActiveToastState | null>(null);
  const [toastPhase, setToastPhase] = useState<'enter' | 'exit'>('enter');
  const toastTimerRef = useRef<number | null>(null);
  const toastUnmountTimerRef = useRef<number | null>(null);
  const lastToastRef = useRef<{ key: string; at: number } | null>(null);

  // Centered Notification Modal queue state
  const [modalQueue, setModalQueue] = useState<QueuedModalItem[]>([]);
  const [isActionLoading, setIsActionLoading] = useState(false);

  const clearToastTimers = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (toastUnmountTimerRef.current !== null) {
      window.clearTimeout(toastUnmountTimerRef.current);
      toastUnmountTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearToastTimers();
  }, [clearToastTimers]);

  const dismissToast = useCallback(() => {
    clearToastTimers();
    setActiveToast((current) => {
      if (!current) return null;
      setToastPhase('exit');
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const delay = prefersReducedMotion ? 0 : TOAST_EXIT_MS;
      toastUnmountTimerRef.current = window.setTimeout(() => {
        toastUnmountTimerRef.current = null;
        setActiveToast(null);
      }, delay);
      return current;
    });
  }, [clearToastTimers]);

  const scheduleToastDismiss = useCallback(
    (durationMs: number) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      if (durationMs > 0) {
        toastTimerRef.current = window.setTimeout(() => {
          toastTimerRef.current = null;
          dismissToast();
        }, durationMs);
      }
    },
    [dismissToast]
  );

  const toast = useCallback(
    (options: ToastNotificationOptions) => {
      const kind = options.kind || 'success';
      const defaults = resolveDefaultsByKind(kind);
      const title = options.title || defaults.defaultTitle;
      const dedupeKey = buildNotificationDedupeKey(
        kind,
        title,
        options.message,
        options.dedupeKey
      );

      const now = Date.now();
      if (
        lastToastRef.current &&
        lastToastRef.current.key === dedupeKey &&
        now - lastToastRef.current.at < TOAST_DEDUPE_WINDOW_MS
      ) {
        return;
      }
      lastToastRef.current = { key: dedupeKey, at: now };

      clearToastTimers();
      const durationMs =
        typeof options.durationMs === 'number'
          ? options.durationMs
          : DEFAULT_TOAST_DURATION_MS;

      setToastPhase('enter');
      setActiveToast({
        id: nextIdRef.current++,
        kind,
        title,
        message: options.message,
        icon: options.icon || getDefaultIconForKind(kind, 'w-5 h-5'),
        iconTone: options.iconTone || defaults.defaultIconTone,
        durationMs,
        dedupeKey,
        action: options.action,
      });
      scheduleToastDismiss(durationMs);
    },
    [clearToastTimers, scheduleToastDismiss]
  );

  const enqueueModal = useCallback(
    (options: ModalNotificationOptions): Promise<boolean> => {
      const kind: AppNotificationKind = options.kind || 'info';
      const defaults = resolveDefaultsByKind(kind, options.tone);
      const title = options.title || defaults.defaultTitle;
      const dedupeKey = buildNotificationDedupeKey(
        kind,
        title,
        options.message,
        options.dedupeKey
      );

      const singleButton =
        typeof options.singleButton === 'boolean'
          ? options.singleButton
          : kind === 'success' ||
            kind === 'info' ||
            (kind === 'error' && !options.onRetry);

      const confirmLabel =
        options.confirmLabel ||
        options.acknowledgeLabel ||
        (kind === 'error' && options.onRetry
          ? options.retryLabel || defaults.defaultConfirmLabel
          : defaults.defaultConfirmLabel);

      const cancelLabel = options.cancelLabel || defaults.defaultCancelLabel;

      return new Promise<boolean>((resolve) => {
        setModalQueue((prev) => {
          if (prev.some((item) => item.dedupeKey === dedupeKey)) {
            resolve(false);
            return prev;
          }
          const item: QueuedModalItem = {
            id: nextIdRef.current++,
            kind,
            title,
            message: options.message,
            details: options.details,
            note: options.note,
            icon:
              options.icon ||
              getDefaultIconForKind(kind, 'w-7 h-7', options.tone),
            iconTone: options.iconTone || defaults.defaultIconTone,
            surface: options.surface || 'glass',
            confirmLabel,
            cancelLabel,
            tone: options.tone || defaults.defaultButtonTone,
            singleButton,
            dismissible:
              typeof options.dismissible === 'boolean'
                ? options.dismissible
                : true,
            dedupeKey,
            onRetry: options.onRetry,
            resolve,
          };
          return [...prev, item];
        });
      });
    },
    []
  );

  const success = useCallback(
    (
      message: React.ReactNode,
      options?: Omit<ToastNotificationOptions, 'message' | 'kind'>
    ) => {
      toast({ ...options, kind: 'success', message });
    },
    [toast]
  );

  const info = useCallback(
    (
      message: React.ReactNode,
      options?: Omit<ToastNotificationOptions, 'message' | 'kind'>
    ) => {
      toast({ ...options, kind: 'info', message });
    },
    [toast]
  );

  const confirm = useCallback(
    (
      options: Omit<ModalNotificationOptions, 'kind' | 'singleButton'> & {
        title: string;
        message: React.ReactNode;
      }
    ) => enqueueModal({ ...options, kind: 'confirm', singleButton: false }),
    [enqueueModal]
  );

  const warning = useCallback(
    (
      message: React.ReactNode,
      options?: Omit<ModalNotificationOptions, 'message' | 'kind'>
    ) =>
      enqueueModal({
        ...options,
        kind: 'warning',
        message,
        singleButton: options?.singleButton ?? false,
      }),
    [enqueueModal]
  );

  const error = useCallback(
    (
      message: React.ReactNode,
      options?: Omit<ModalNotificationOptions, 'message' | 'kind'>
    ) =>
      enqueueModal({
        ...options,
        kind: 'error',
        message,
      }),
    [enqueueModal]
  );

  const activeModal = modalQueue[0] || null;

  const resolveActiveModal = useCallback((accepted: boolean) => {
    setModalQueue((prev) => {
      const [head, ...rest] = prev;
      if (head) {
        head.resolve(accepted);
      }
      return rest;
    });
  }, []);

  const handleModalPrimaryAction = async () => {
    if (!activeModal || isActionLoading) return;
    if (activeModal.kind === 'error' && activeModal.onRetry) {
      setIsActionLoading(true);
      try {
        await activeModal.onRetry();
      } finally {
        setIsActionLoading(false);
      }
    }
    resolveActiveModal(true);
  };

  const api = useMemo<AppNotifyApi>(
    () => ({
      toast,
      success,
      info,
      modal: enqueueModal,
      confirm,
      warning,
      error,
      dismissToast,
    }),
    [toast, success, info, enqueueModal, confirm, warning, error, dismissToast]
  );

  const modalPrimaryBtnClass = (() => {
    if (!activeModal) return '';
    switch (activeModal.tone) {
      case 'danger':
        return 'bg-[#FF3B30] hover:bg-[#D70015] text-white shadow-[0_6px_18px_rgba(255,59,48,0.28)]';
      case 'amber':
        return 'bg-[#FF9500] hover:bg-[#D97706] text-white shadow-[0_6px_18px_rgba(255,149,0,0.28)]';
      case 'emerald':
        return 'bg-[#1E8E3E] hover:bg-[#177332] text-white shadow-[0_6px_18px_rgba(30,142,62,0.26)]';
      case 'neutral':
        return 'bg-[#1C1C1E] hover:bg-[#2C2C2E] dark:bg-white dark:hover:bg-slate-100 text-white dark:text-[#1C1C1E] shadow-sm';
      case 'brand':
      default:
        return 'bg-[#008080] hover:bg-[#006a6a] text-white shadow-[0_6px_18px_rgba(0,128,128,0.28)]';
    }
  })();

  const toastRingClass =
    activeToast?.kind === 'error'
      ? 'border-[#FF3B30]/25 dark:border-[#FF453A]/30'
      : activeToast?.kind === 'warning'
        ? 'border-[#FF9500]/25 dark:border-[#FF9F0A]/30'
        : 'border-black/[0.08] dark:border-white/[0.12]';

  return (
    <AppNotificationContext.Provider value={api}>
      {children}

      {/* Unified Floating iOS Toast Viewport */}
      {typeof document !== 'undefined' &&
        activeToast &&
        createPortal(
          <div
            aria-live={activeToast.kind === 'error' ? 'assertive' : 'polite'}
            className="fixed inset-x-0 top-[max(0.75rem,var(--safe-top))] z-[98] flex justify-center px-[max(0.75rem,var(--safe-left))] pr-[max(0.75rem,var(--safe-right))] pointer-events-none print:hidden"
          >
            <div
              key={activeToast.id}
              role={activeToast.kind === 'error' ? 'alert' : 'status'}
              onMouseEnter={() => {
                if (toastTimerRef.current !== null) {
                  window.clearTimeout(toastTimerRef.current);
                  toastTimerRef.current = null;
                }
              }}
              onMouseLeave={() => {
                if (toastPhase === 'enter' && activeToast.durationMs > 0) {
                  scheduleToastDismiss(1800);
                }
              }}
              className={`pointer-events-auto w-full max-w-[420px] rounded-[20px] border ${toastRingClass} bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-2xl shadow-[0_14px_38px_rgba(0,0,0,0.16),0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-[0_18px_44px_rgba(0,0,0,0.58)] px-3.5 py-3 flex items-start gap-3 ${
                toastPhase === 'enter' ? 'ios-toast-in' : 'ios-toast-out'
              }`}
            >
              <IconTile tone={activeToast.iconTone} size="lg" className="mt-0.5 rounded-[12px]">
                {activeToast.icon}
              </IconTile>

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-[13px] font-bold text-[#1C1C1E] dark:text-white leading-snug tracking-tight truncate">
                  {activeToast.title}
                </div>
                <div className="text-[12px] text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed break-words">
                  {activeToast.message}
                </div>
                {activeToast.action && (
                  <div className="pt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const act = activeToast.action;
                        dismissToast();
                        void act?.onClick();
                      }}
                      className="min-h-[32px] px-3 rounded-[10px] bg-[#008080] hover:bg-[#006a6a] text-white text-[11.5px] font-semibold inline-flex items-center justify-center transition-all active:scale-[0.97]"
                    >
                      {activeToast.action.label}
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={dismissToast}
                aria-label="Đóng thông báo"
                title="Đóng"
                className="w-8 h-8 -mr-1 -mt-0.5 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.1] text-[#8E8E93] hover:text-[#1C1C1E] dark:hover:text-white flex items-center justify-center shrink-0 transition-colors active:scale-90"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Unified Centered iOS Notification / Confirm / Warning / Error Popup */}
      <AppPopup
        isOpen={Boolean(activeModal)}
        onClose={() => {
          if (activeModal && !isActionLoading) {
            resolveActiveModal(false);
          }
        }}
        variant="center"
        surface={activeModal?.surface || 'glass'}
        size="sm"
        zIndexClass="z-[96]"
        ariaLabel={activeModal?.title || 'Thông báo'}
        hideHeader
        dismissible={Boolean(activeModal?.dismissible) && !isActionLoading}
        footer={
          activeModal ? (
            activeModal.singleButton ? (
              <button
                type="button"
                disabled={isActionLoading}
                onClick={() => {
                  if (activeModal.kind === 'error') {
                    resolveActiveModal(false);
                  } else {
                    resolveActiveModal(true);
                  }
                }}
                className={`w-full min-h-[46px] rounded-2xl text-[14px] font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60 ${
                  activeModal.kind === 'error'
                    ? 'bg-[#1C1C1E] hover:bg-[#2C2C2E] dark:bg-white dark:hover:bg-slate-100 text-white dark:text-[#1C1C1E]'
                    : modalPrimaryBtnClass
                }`}
              >
                <span>
                  {activeModal.kind === 'error'
                    ? activeModal.cancelLabel
                    : activeModal.confirmLabel}
                </span>
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isActionLoading}
                  onClick={() => resolveActiveModal(false)}
                  className="min-h-[46px] rounded-2xl border border-black/[0.08] dark:border-white/[0.12] bg-[#F2F2F7] dark:bg-[#2C2C2E] hover:bg-[#E5E5EA] dark:hover:bg-[#3A3A3C] text-[14px] font-semibold text-[#1C1C1E] dark:text-white flex items-center justify-center transition-colors active:scale-[0.98] disabled:opacity-50"
                >
                  <span>{activeModal.cancelLabel}</span>
                </button>
                <button
                  type="button"
                  disabled={isActionLoading}
                  onClick={() => void handleModalPrimaryAction()}
                  className={`min-h-[46px] rounded-2xl text-[14px] font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] disabled:opacity-60 ${modalPrimaryBtnClass}`}
                >
                  {isActionLoading ? (
                    <>
                      <IconLoading className="w-4 h-4 animate-spin" />
                      <span>Đang xử lý...</span>
                    </>
                  ) : (
                    <span>{activeModal.confirmLabel}</span>
                  )}
                </button>
              </div>
            )
          ) : undefined
        }
      >
        {activeModal && (
          <div className="px-5 pt-6 pb-5 text-center space-y-3.5">
            <div className="flex justify-center">
              <IconTile
                tone={activeModal.iconTone}
                size="xl"
                flat={activeModal.surface === 'flat'}
                className="w-14 h-14 rounded-[18px]"
              >
                {activeModal.icon}
              </IconTile>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-[17px] font-bold text-[#1C1C1E] dark:text-white tracking-tight text-balance">
                {activeModal.title}
              </h4>
              <div className="text-[13.5px] text-[#3A3A3C] dark:text-[#D1D1D6] leading-relaxed break-words">
                {activeModal.message}
              </div>
            </div>

            {activeModal.details && (
              <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] border border-black/[0.05] dark:border-white/[0.08] px-3.5 py-2.5 text-left">
                {activeModal.details}
              </div>
            )}

            {activeModal.note && (
              <p className="text-[11.5px] text-[#6E6E73] dark:text-[#AEAEB2] leading-relaxed">
                {activeModal.note}
              </p>
            )}
          </div>
        )}
      </AppPopup>
    </AppNotificationContext.Provider>
  );
};
