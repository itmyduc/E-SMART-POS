import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconDelete,
  IconDownload,
  IconError,
  IconFileImage,
  IconLoading,
  IconSuccess,
  IconZoomIn,
  IconZoomOut,
} from './AppIcons';
import {
  StoredImageRecord,
  downloadBackupImageToDevice,
  formatBytes,
} from '../utils/backupManager';

interface BackupImagePreviewModalProps {
  imageRecord: StoredImageRecord | null;
  images: StoredImageRecord[];
  onSelectImage: (record: StoredImageRecord) => void;
  onClose: () => void;
  onDelete?: (record: StoredImageRecord) => void;
  isDeleteDialogOpen?: boolean;
}

const MIN_ZOOM = 0.75;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;
const SWIPE_THRESHOLD_PX = 48;

export const BackupImagePreviewModal: React.FC<BackupImagePreviewModalProps> = ({
  imageRecord,
  images,
  onSelectImage,
  onClose,
  onDelete,
  isDeleteDialogOpen = false,
}) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [baseWidth, setBaseWidth] = useState<number | null>(null);
  const [naturalSize, setNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [slidePhase, setSlidePhase] = useState<'idle' | 'enter-next' | 'enter-prev'>('idle');
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const imgRef = useRef<HTMLImageElement>(null);
  const pushedHistoryRef = useRef(false);
  const downloadToastTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const navDirectionRef = useRef<'next' | 'prev' | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onSelectImageRef = useRef(onSelectImage);
  onSelectImageRef.current = onSelectImage;
  const isDeleteDialogOpenRef = useRef(isDeleteDialogOpen);
  isDeleteDialogOpenRef.current = isDeleteDialogOpen;

  const isOpen = Boolean(imageRecord);

  const currentIndex = useMemo(() => {
    if (!imageRecord || images.length === 0) return -1;
    return images.findIndex((item) => item.path === imageRecord.path);
  }, [imageRecord, images]);

  const totalCount = images.length;
  const canNavigate = totalCount > 1;

  const goToIndex = useCallback(
    (targetIndex: number, dir: 'next' | 'prev') => {
      if (images.length <= 1) return;
      const safeIndex =
        ((targetIndex % images.length) + images.length) % images.length;
      const nextRecord = images[safeIndex];
      if (!nextRecord) return;
      navDirectionRef.current = dir;
      onSelectImageRef.current(nextRecord);
    },
    [images]
  );

  const goPrev = useCallback(() => {
    if (images.length <= 1) return;
    const base = currentIndex >= 0 ? currentIndex : 0;
    goToIndex(base - 1, 'prev');
  }, [currentIndex, goToIndex, images.length]);

  const goNext = useCallback(() => {
    if (images.length <= 1) return;
    const base = currentIndex >= 0 ? currentIndex : -1;
    goToIndex(base + 1, 'next');
  }, [currentIndex, goToIndex, images.length]);

  const goPrevRef = useRef(goPrev);
  goPrevRef.current = goPrev;
  const goNextRef = useRef(goNext);
  goNextRef.current = goNext;

  // Create & cleanly revoke ObjectURL whenever the target imageRecord changes
  useEffect(() => {
    setZoom(1);
    setBaseWidth(null);
    setNaturalSize(null);
    setDownloadStatus(null);
    if (downloadToastTimerRef.current !== null) {
      window.clearTimeout(downloadToastTimerRef.current);
      downloadToastTimerRef.current = null;
    }

    if (!imageRecord) {
      setObjectUrl(null);
      setIsLoading(false);
      setHasError(false);
      setSlidePhase('idle');
      navDirectionRef.current = null;
      return;
    }

    const dir = navDirectionRef.current;
    navDirectionRef.current = null;
    if (dir === 'next') {
      setSlidePhase('enter-next');
    } else if (dir === 'prev') {
      setSlidePhase('enter-prev');
    } else {
      setSlidePhase('idle');
    }

    const rafId = window.requestAnimationFrame(() => {
      setSlidePhase('idle');
    });

    if (!(imageRecord.blob instanceof Blob) || imageRecord.blob.size <= 0) {
      setObjectUrl(null);
      setIsLoading(false);
      setHasError(true);
      return () => {
        window.cancelAnimationFrame(rafId);
      };
    }

    setIsLoading(true);
    setHasError(false);
    const url = URL.createObjectURL(imageRecord.blob);
    setObjectUrl(url);

    return () => {
      window.cancelAnimationFrame(rafId);
      URL.revokeObjectURL(url);
    };
  }, [imageRecord]);

  const requestClose = useCallback(() => {
    if (pushedHistoryRef.current) {
      pushedHistoryRef.current = false;
      try {
        window.history.back();
      } catch {
        // Fallback if history navigation fails in restricted embeds
      }
    }
    onCloseRef.current();
  }, []);

  // Android Back button (popstate), Escape, and ArrowLeft/ArrowRight handling
  useEffect(() => {
    if (!isOpen) return;

    try {
      window.history.pushState(
        { ...(window.history.state || {}), esmartPosImagePreview: true },
        ''
      );
      pushedHistoryRef.current = true;
    } catch {
      pushedHistoryRef.current = false;
    }

    const handlePopState = () => {
      if (pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        onCloseRef.current();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isDeleteDialogOpenRef.current) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        requestClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrevRef.current();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNextRef.current();
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
      if (pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        try {
          window.history.back();
        } catch {
          // Ignore
        }
      }
    };
  }, [isOpen, requestClose]);

  const applyZoom = (nextZoom: number) => {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(nextZoom.toFixed(2))));
    if (clamped !== 1 && baseWidth === null && imgRef.current) {
      const measuredWidth = imgRef.current.getBoundingClientRect().width;
      if (measuredWidth > 0) {
        setBaseWidth(measuredWidth);
      }
    }
    if (clamped === 1) {
      setBaseWidth(null);
    }
    setZoom(clamped);
  };

  const handleToggleDoubleTapZoom = () => {
    if (isLoading || hasError) return;
    if (zoom > 1) {
      applyZoom(1);
    } else {
      applyZoom(2);
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!canNavigate || zoom > 1 || e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!canNavigate || zoom > 1 || !touchStartRef.current || e.changedTouches.length === 0) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.changedTouches[0];
    const deltaX = touch.clientX - touchStartRef.current.x;
    const deltaY = touch.clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (
      Math.abs(deltaX) >= SWIPE_THRESHOLD_PX &&
      Math.abs(deltaX) > Math.abs(deltaY) * 1.25
    ) {
      if (deltaX < 0) {
        goNext();
      } else {
        goPrev();
      }
    }
  };

  const handleDownloadCurrentImage = async () => {
    if (!imageRecord || isDownloading) return;
    setIsDownloading(true);
    setDownloadStatus(null);
    if (downloadToastTimerRef.current !== null) {
      window.clearTimeout(downloadToastTimerRef.current);
      downloadToastTimerRef.current = null;
    }
    try {
      const res = await downloadBackupImageToDevice(imageRecord);
      setDownloadStatus({ type: 'success', text: res.message });
      downloadToastTimerRef.current = window.setTimeout(() => {
        setDownloadStatus(null);
      }, 3500);
    } catch (err) {
      setDownloadStatus({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Không thể tải ảnh hóa đơn về máy. Vui lòng thử lại.',
      });
    } finally {
      setIsDownloading(false);
    }
  };

  if (!imageRecord || typeof document === 'undefined') {
    return null;
  }

  const transitionTransformClass =
    slidePhase === 'enter-next'
      ? 'opacity-0 translate-x-4'
      : slidePhase === 'enter-prev'
        ? 'opacity-0 -translate-x-4'
        : 'opacity-100 translate-x-0';

  const indexLabel =
    totalCount > 0 && currentIndex >= 0
      ? `${currentIndex + 1} / ${totalCount}`
      : totalCount > 0
        ? `1 / ${totalCount}`
        : null;

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !isDeleteDialogOpen) {
          requestClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Xem ảnh ${imageRecord.path}`}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-md p-3 sm:p-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col rounded-[24px] bg-[#1C1C1E]/95 text-white border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.65)] overflow-hidden"
      >
        {/* Header bar */}
        <div className="px-4 py-3 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
              <IconFileImage className="w-4 h-4 text-[#5EEAD4]" />
            </span>
            <div className="min-w-0">
              <h4 className="text-xs sm:text-sm font-semibold text-white font-mono truncate">
                {imageRecord.path}
              </h4>
              <p className="text-[11px] text-white/60 tabular-nums mt-0.5 truncate">
                {formatBytes(imageRecord.byteSize)} · JPEG
                {naturalSize
                  ? ` · ${naturalSize.width}×${naturalSize.height}px`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {indexLabel && (
              <span
                aria-live="polite"
                className="text-xs sm:text-sm font-semibold text-white/85 tabular-nums whitespace-nowrap"
              >
                {indexLabel}
              </span>
            )}
            <button
              type="button"
              onClick={requestClose}
              aria-label="Đóng"
              title="Đóng"
              className="min-h-[44px] min-w-[44px] rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors shrink-0"
            >
              <IconClose className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Centered Image Viewport with Left/Right Navigation Controls */}
        <div className="relative flex-1 min-h-[240px] bg-black/45 overflow-hidden flex">
          <div
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className={`flex-1 overflow-auto flex py-3 sm:py-5 ${
              canNavigate && zoom === 1 ? 'px-14 sm:px-16' : 'px-3 sm:px-5'
            }`}
          >
            {isLoading && !hasError && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-black/40 pointer-events-none">
                <IconLoading className="w-7 h-7 animate-spin text-[#5EEAD4]" />
                <span className="text-xs font-medium text-white/80">
                  Đang tải ảnh...
                </span>
              </div>
            )}

            {hasError ? (
              <div className="m-auto max-w-xs text-center space-y-3 py-6 px-4">
                <div className="w-12 h-12 mx-auto rounded-full bg-red-500/15 border border-red-400/25 flex items-center justify-center text-red-400">
                  <IconError className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-white">
                    Không thể mở ảnh hóa đơn
                  </div>
                  <p className="text-xs text-white/65 leading-relaxed">
                    Tệp ảnh trong thư mục sao lưu bị lỗi hoặc không còn khả dụng.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2">
                  {canNavigate && (
                    <button
                      type="button"
                      onClick={goNext}
                      className="min-h-[44px] px-4 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition-colors"
                    >
                      Xem ảnh tiếp theo
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={requestClose}
                    className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
                  >
                    Đóng cửa sổ
                  </button>
                </div>
              </div>
            ) : (
              objectUrl && (
                <div
                  key={imageRecord.path}
                  className={`m-auto flex items-center justify-center transition-all duration-200 ease-out motion-reduce:transition-none ${transitionTransformClass}`}
                >
                  <img
                    ref={imgRef}
                    src={objectUrl}
                    alt={imageRecord.path}
                    onDoubleClick={handleToggleDoubleTapZoom}
                    onLoad={(e) => {
                      setIsLoading(false);
                      setHasError(false);
                      setNaturalSize({
                        width: e.currentTarget.naturalWidth,
                        height: e.currentTarget.naturalHeight,
                      });
                    }}
                    onError={() => {
                      setIsLoading(false);
                      setHasError(true);
                    }}
                    style={
                      zoom !== 1 && baseWidth
                        ? {
                            width: `${Math.round(baseWidth * zoom)}px`,
                            height: 'auto',
                            maxWidth: 'none',
                            maxHeight: 'none',
                          }
                        : undefined
                    }
                    className={
                      zoom === 1
                        ? 'max-w-full max-h-[calc(100dvh-13rem)] w-auto h-auto object-contain rounded-xl bg-white shadow-xl select-none cursor-zoom-in'
                        : 'rounded-xl bg-white shadow-xl select-none cursor-zoom-out'
                    }
                  />
                </div>
              )
            )}
          </div>

          {/* Left Navigation Button (Previous Image) */}
          {canNavigate && (
            <button
              type="button"
              onClick={goPrev}
              aria-label="Ảnh trước"
              title="Ảnh trước"
              className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 z-20 w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/55 hover:bg-black/75 active:scale-95 backdrop-blur-md border border-white/20 text-white shadow-lg flex items-center justify-center transition-all"
            >
              <IconChevronLeft className="w-6 h-6" />
            </button>
          )}

          {/* Right Navigation Button (Next Image) */}
          {canNavigate && (
            <button
              type="button"
              onClick={goNext}
              aria-label="Ảnh tiếp theo"
              title="Ảnh tiếp theo"
              className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 z-20 w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/55 hover:bg-black/75 active:scale-95 backdrop-blur-md border border-white/20 text-white shadow-lg flex items-center justify-center transition-all"
            >
              <IconChevronRight className="w-6 h-6" />
            </button>
          )}
        </div>

        {/* Download Feedback Banner */}
        {downloadStatus && (
          <div
            role="status"
            aria-live="polite"
            className={`mx-3.5 mt-2 px-3 py-2 rounded-xl border text-xs flex items-center gap-2 shrink-0 ${
              downloadStatus.type === 'success'
                ? 'bg-emerald-500/20 border-emerald-400/30 text-emerald-100'
                : 'bg-red-500/20 border-red-400/30 text-red-100'
            }`}
          >
            {downloadStatus.type === 'success' ? (
              <IconSuccess className="w-4 h-4 text-emerald-300 shrink-0" />
            ) : (
              <IconError className="w-4 h-4 text-red-300 shrink-0" />
            )}
            <span className="leading-snug flex-1">{downloadStatus.text}</span>
          </div>
        )}

        {/* Bottom Zoom & Action Bar */}
        <div className="px-3.5 py-2.5 bg-white/[0.04] border-t border-white/10 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={isLoading || hasError || zoom <= MIN_ZOOM}
              onClick={() => applyZoom(zoom - ZOOM_STEP)}
              aria-label="Thu nhỏ ảnh"
              title="Thu nhỏ"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white flex items-center justify-center transition-colors"
            >
              <IconZoomOut className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={isLoading || hasError}
              onClick={() => applyZoom(1)}
              title="Đặt lại tỷ lệ 100%"
              className="min-h-[44px] px-2.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-xs font-semibold text-white tabular-nums transition-colors"
            >
              {Math.round(zoom * 100)}%
            </button>

            <button
              type="button"
              disabled={isLoading || hasError || zoom >= MAX_ZOOM}
              onClick={() => applyZoom(zoom + ZOOM_STEP)}
              aria-label="Phóng to ảnh"
              title="Phóng to"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white flex items-center justify-center transition-colors"
            >
              <IconZoomIn className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isDownloading || isLoading || hasError}
              onClick={handleDownloadCurrentImage}
              aria-label="Tải ảnh xuống"
              title="Tải ảnh xuống"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-35 text-white flex items-center justify-center transition-colors"
            >
              {isDownloading ? (
                <IconLoading className="w-4 h-4 animate-spin" />
              ) : (
                <IconDownload className="w-4 h-4" />
              )}
            </button>

            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(imageRecord)}
                aria-label="Xoá ảnh"
                title="Xoá ảnh"
                className="min-h-[44px] min-w-[44px] rounded-xl border border-red-400/30 bg-red-500/20 hover:bg-red-500/30 text-red-200 flex items-center justify-center transition-colors"
              >
                <IconDelete className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
