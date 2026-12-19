/**
 * Single source of truth for E-SMART POS brand identity constants,
 * canonical asset paths, and HTML5 Canvas emblem rendering.
 * Matches public/icon.svg and scripts/generate-brand-assets.py pixel-for-pixel.
 */
export const BRAND_NAME = 'E-SMART POS';

export const BRAND_COLORS = {
  primaryStart: '#0A4D9E',
  primaryMid: '#0284C7',
  primaryEnd: '#00A1A8',
  themeColor: '#0A4D9E',
  white: '#FFFFFF',
  ink: '#0F172A',
} as const;

export const BRAND_ASSETS = {
  iconSvg: '/icon.svg',
  iconMonoSvg: '/icon-monochrome.svg',
  favicon32: '/favicon-32x32.png',
  appleTouchIcon: '/apple-touch-icon.png',
  pwa192: '/pwa-192x192.png',
  pwa512: '/pwa-512x512.png',
  pwaMaskable512: '/pwa-maskable-512x512.png',
  /** Original untouched full-color V XANH SM logo (Preview / Color Share / PDF) */
  receiptLogoOriginal: '/assets/aistudio/Xanh_SM_logo.svg_93f10231.webp',
  /** Pre-optimized 1-bit monochrome V XANH SM logo (Thermal K57/K80 Print) */
  receiptLogoMono: '/xanhsm-receipt-logo-mono.png',
} as const;

export type ReceiptLogoVariant = 'logo_original' | 'logo_thermal';

export const RECEIPT_LOGO_VARIANTS = {
  logo_original: {
    src: BRAND_ASSETS.receiptLogoOriginal,
    naturalWidth: 3840,
    naturalHeight: 1118,
  },
  logo_thermal: {
    src: BRAND_ASSETS.receiptLogoMono,
    naturalWidth: 640,
    naturalHeight: 186,
  },
} as const;

export const RECEIPT_LOGO_SPEC = {
  src: BRAND_ASSETS.receiptLogoOriginal,
  thermalSrc: BRAND_ASSETS.receiptLogoMono,
  naturalWidth: 3840,
  naturalHeight: 1118,
  alt: 'V XANH SM',
  /** Proportion of printable thermal paper width occupied by the centered logo */
  widthRatio58: 0.62,
  widthRatio80: 0.60,
} as const;

const cachedReceiptLogos = new Map<ReceiptLogoVariant, HTMLImageElement>();
const receiptLogoPromises = new Map<
  ReceiptLogoVariant,
  Promise<HTMLImageElement | null>
>();

function loadImageBySrc(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Loads and caches each V XANH SM receipt logo variant independently in memory:
 * - 'logo_original': Untouched full-color brand logo for Preview, Color PNG, PDF & Share
 * - 'logo_thermal': Crisp 1-bit monochrome bitmap optimized for 58mm/80mm thermal printers
 */
export function loadReceiptLogoImage(
  variant: ReceiptLogoVariant = 'logo_original'
): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  const existing = cachedReceiptLogos.get(variant);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  const inflight = receiptLogoPromises.get(variant);
  if (inflight) return inflight;

  const task = loadImageBySrc(RECEIPT_LOGO_VARIANTS[variant].src).then(
    async (img) => {
      if (img) {
        cachedReceiptLogos.set(variant, img);
        return img;
      }
      receiptLogoPromises.delete(variant);
      return null;
    }
  );
  receiptLogoPromises.set(variant, task);
  return task;
}

/**
 * Renders an offscreen pure black/transparent thermal bitmap from the original
 * color logo ONLY as a runtime fallback if the precomputed thermal asset fails.
 * Never mutates or applies filters to the original logo file.
 */
export function rasterizeOriginalToThermalCanvas(
  source: HTMLImageElement,
  targetW: number,
  targetH: number
): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = Math.max(1, targetW);
  off.height = Math.max(1, targetH);
  const octx = off.getContext('2d')!;
  octx.clearRect(0, 0, off.width, off.height);
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(source, 0, 0, off.width, off.height);

  const imgData = octx.getImageData(0, 0, off.width, off.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a >= 110) {
      d[i] = 0;
      d[i + 1] = 0;
      d[i + 2] = 0;
      d[i + 3] = 255;
    } else {
      d[i] = 255;
      d[i + 1] = 255;
      d[i + 2] = 255;
      d[i + 3] = 0;
    }
  }
  octx.putImageData(imgData, 0, 0);
  return off;
}

// Canonical 512x512 emblem arcs (degrees)
const ARC_CX = 302;
const ARC_CY = 256;
const ARC_HALF_RAD = (44 * Math.PI) / 180;

export const BRAND_ARC_PATHS = {
  inner: (() => {
    const r = 34;
    const x1 = ARC_CX + r * Math.cos(-ARC_HALF_RAD);
    const y1 = ARC_CY + r * Math.sin(-ARC_HALF_RAD);
    const x2 = ARC_CX + r * Math.cos(ARC_HALF_RAD);
    const y2 = ARC_CY + r * Math.sin(ARC_HALF_RAD);
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  })(),
  outer: (() => {
    const r = 68;
    const x1 = ARC_CX + r * Math.cos(-ARC_HALF_RAD);
    const y1 = ARC_CY + r * Math.sin(-ARC_HALF_RAD);
    const x2 = ARC_CX + r * Math.cos(ARC_HALF_RAD);
    const y2 = ARC_CY + r * Math.sin(ARC_HALF_RAD);
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  })(),
} as const;

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Draws the official E-SMART POS emblem onto an HTML5 Canvas.
 * When `withTile` is true, renders the full tech-blue squircle tile with white emblem.
 * When false, renders a crisp monochrome emblem (ideal for thermal K57/K80 receipts).
 */
export function drawBrandEmblemOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  options: { withTile?: boolean; color?: string } = {}
): void {
  const { withTile = false, color = BRAND_COLORS.ink } = options;
  const s = size / 512;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  if (withTile) {
    const grad = ctx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, BRAND_COLORS.primaryStart);
    grad.addColorStop(0.5, BRAND_COLORS.primaryMid);
    grad.addColorStop(1, BRAND_COLORS.primaryEnd);
    drawRoundedRectPath(ctx, 0, 0, 512, 512, 114);
    ctx.fillStyle = grad;
    ctx.fill();
  }

  const fg = withTile ? BRAND_COLORS.white : color;
  ctx.fillStyle = fg;
  ctx.strokeStyle = fg;
  ctx.lineCap = 'round';
  ctx.lineWidth = 23;

  ctx.translate(256, 256);
  ctx.scale(1.02, 1.02);
  ctx.translate(-256, -256);

  // Geometric "E" receipt-spine emblem
  drawRoundedRectPath(ctx, 132, 128, 56, 256, 28);
  ctx.fill();
  drawRoundedRectPath(ctx, 132, 128, 212, 54, 27);
  ctx.fill();
  drawRoundedRectPath(ctx, 132, 229, 154, 54, 27);
  ctx.fill();
  drawRoundedRectPath(ctx, 132, 330, 226, 54, 27);
  ctx.fill();

  // Smart contactless payment arcs
  ctx.beginPath();
  ctx.arc(ARC_CX, ARC_CY, 34, -ARC_HALF_RAD, ARC_HALF_RAD);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(ARC_CX, ARC_CY, 68, -ARC_HALF_RAD, ARC_HALF_RAD);
  ctx.stroke();

  ctx.restore();
}
