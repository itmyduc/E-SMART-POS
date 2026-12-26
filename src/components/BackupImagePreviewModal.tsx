import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  IconChevronLeft,
  IconChevronRight,
  IconDelete,
  IconDownload,
  IconError,
  IconFileImage,
  IconLoading,
  IconSuccess,
  IconZoomIn,
  IconZoomOut,
} from './AppIcons';
import { AppPopup } from './ui/AppPopup';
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
  const downloadToastTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const pinchStartRef = useRef<{ dist: number; initialZoom: number } | null>(
    null
  );
  const navDirectionRef = useRef<'next' | 'prev' | null>(null);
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

  // ArrowLeft/ArrowRight keyboard navigation while AppPopup handles Escape & Android Back
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isDeleteDialogOpenRef.current) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrevRef.current();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNextRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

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

  const getTouchDistance = (touches: React.TouchList): number => {
    if (touches.length < 2) return 0;
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && !isLoading && !hasError) {
      const dist = getTouchDistance(e.touches);
      if (dist > 0) {
        pinchStartRef.current = { dist, initialZoom: zoom };
      }
      touchStartRef.current = null;
      return;
    }

    pinchStartRef.current = null;
    if (!canNavigate || zoom > 1 || e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartRef.current && !isLoading && !hasError) {
      const dist = getTouchDistance(e.touches);
      if (dist > 0) {
        const scaleRatio = dist / pinchStartRef.current.dist;
        applyZoom(pinchStartRef.current.initialZoom * scaleRatio);
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStartRef.current = null;
    }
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

  const mediaFooter = (
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={isLoading || hasError || zoom <= MIN_ZOOM}
          onClick={() => applyZoom(zoom - ZOOM_STEP)}
          aria-label="Thu nhỏ ảnh"
          title="Thu nhỏ"
          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#2C2C2E] hover:bg-[#3A3A3C] active:scale-95 disabled:opacity-35 text-white flex items-center justify-center transition-all"
        >
          <IconZoomOut className="w-4 h-4" />
        </button>

        <button
          type="button"
          disabled={isLoading || hasError}
          onClick={() => applyZoom(1)}
          title="Đặt lại tỷ lệ 100%"
          className="min-h-[44px] px-3 rounded-xl bg-[#2C2C2E] hover:bg-[#3A3A3C] active:scale-95 disabled:opacity-35 text-xs font-semibold text-white tabular-nums transition-all"
        >
          {Math.round(zoom * 100)}%
        </button>

        <button
          type="button"
          disabled={isLoading || hasError || zoom >= MAX_ZOOM}
          onClick={() => applyZoom(zoom + ZOOM_STEP)}
          aria-label="Phóng to ảnh"
          title="Phóng to"
          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#2C2C2E] hover:bg-[#3A3A3C] active:scale-95 disabled:opacity-35 text-white flex items-center justify-center transition-all"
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
          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#008080] hover:bg-[#006a6a] active:scale-95 disabled:opacity-35 text-white flex items-center justify-center transition-all"
        >
          {isDownloading ? (
            <IconLoading className="w-4 h-4 animate-spin" />
          ) : (
            <IconDownload className="w-4 h-4" />
          )}
        </button>

        {onDelete && imageRecord && (
          <button
            type="button"
            onClick={() => onDelete(imageRecord)}
            aria-label="Xoá ảnh"
            title="Xoá ảnh"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FF3B30]/20 hover:bg-[#FF3B30]/35 active:scale-95 border border-[#FF453A]/35 text-[#FF857D] flex items-center justify-center transition-all"
          >
            <IconDelete className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <AppPopup
      isOpen={isOpen}
      onClose={onClose}
      variant="media"
      surface="flat"
      size="2xl"
      zIndexClass="z-[75]"
      pauseDismiss={isDeleteDialogOpen}
      scrollableBody={false}
      ariaLabel={imageRecord ? `Xem ảnh ${imageRecord.path}` : 'Xem ảnh hóa đơn'}
      icon={<IconFileImage className="w-4 h-4 text-[#5EEAD4]" />}
      iconTone="neutral"
      title={
        imageRecord ? (
          <span className="font-mono text-xs sm:text-sm text-white">
            {imageRecord.path}
          </span>
        ) : (
          'Xem ảnh hóa đơn'
        )
      }
      subtitle={
        imageRecord
          ? `${formatBytes(imageRecord.byteSize)} · JPEG${
              naturalSize ? ` · ${naturalSize.width}×${naturalSize.height}px` : ''
            }`
          : undefined
      }
      headerRightContent={
        indexLabel ? (
          <span
            aria-live="polite"
            className="text-xs sm:text-sm font-semibold text-white/85 tabular-nums whitespace-nowrap pr-1"
          >
            {indexLabel}
          </span>
        ) : undefined
      }
      footer={mediaFooter}
    >
      {/* Centered Image Viewport with Left/Right Navigation Controls & Pinch Zoom */}
      <div className="relative flex-1 min-h-[240px] bg-black/45 overflow-hidden flex">
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className={`flex-1 overflow-auto overscroll-contain flex py-3 sm:py-5 ${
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
                  onClick={onClose}
                  className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors"
                >
                  Đóng cửa sổ
                </button>
              </div>
            </div>
          ) : (
            objectUrl &&
            imageRecord && (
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
                      ? 'max-w-full max-h-[calc(100dvh-max(13rem,11rem+var(--safe-top)+var(--safe-bottom)))] w-auto h-auto object-contain rounded-xl bg-white shadow-xl select-none cursor-zoom-in'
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
            className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-[#2C2C2E]/90 hover:bg-[#3A3A3C] active:scale-95 border border-white/15 text-white flex items-center justify-center transition-all"
          >
            <IconChevronLeft className="w-5 h-5" />
          </button>
        )}

        {/* Right Navigation Button (Next Image) */}
        {canNavigate && (
          <button
            type="button"
            onClick={goNext}
            aria-label="Ảnh tiếp theo"
            title="Ảnh tiếp theo"
            className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-[#2C2C2E]/90 hover:bg-[#3A3A3C] active:scale-95 border border-white/15 text-white flex items-center justify-center transition-all"
          >
            <IconChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Download Feedback Banner */}
      {downloadStatus && (
        <div
          role="status"
          aria-live="polite"
          className={`mx-3.5 my-2 px-3 py-2 rounded-xl border text-xs flex items-center gap-2 shrink-0 ${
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
    </AppPopup>
  );
};
