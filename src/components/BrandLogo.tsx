import React, { useId } from 'react';
import {
  BRAND_ARC_PATHS,
  BRAND_COLORS,
  BRAND_NAME,
  RECEIPT_LOGO_SPEC,
  RECEIPT_LOGO_VARIANTS,
} from '../utils/brandLogo';

export interface BrandMarkProps {
  /** Pixel width & height (when not overridden by className sizing) */
  size?: number;
  /** 'tile' = official tech-blue gradient tile; 'monochrome' = solid currentColor mark */
  variant?: 'tile' | 'monochrome';
  className?: string;
  label?: string;
  decorative?: boolean;
}

const BrandEmblemPaths: React.FC = () => (
  <>
    <rect x="132" y="128" width="56" height="256" rx="28" fill="currentColor" />
    <rect x="132" y="128" width="212" height="54" rx="27" fill="currentColor" />
    <rect x="132" y="229" width="154" height="54" rx="27" fill="currentColor" />
    <rect x="132" y="330" width="226" height="54" rx="27" fill="currentColor" />
    <path
      d={BRAND_ARC_PATHS.inner}
      stroke="currentColor"
      strokeWidth="23"
      strokeLinecap="round"
      fill="none"
    />
    <path
      d={BRAND_ARC_PATHS.outer}
      stroke="currentColor"
      strokeWidth="23"
      strokeLinecap="round"
      fill="none"
    />
  </>
);

/**
 * Single unified vector Brand Mark component for E-SMART POS.
 * Guarantees pixel-sharp rendering at every DPI across Header, Dashboard,
 * Developer About, APK Setup, Modals, and Thermal Receipts.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 32,
  variant = 'tile',
  className = '',
  label = BRAND_NAME,
  decorative = false,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradId = `esmart-grad-${uid}`;
  const sheenId = `esmart-sheen-${uid}`;

  const a11yProps = decorative
    ? { 'aria-hidden': true as const }
    : { role: 'img' as const, 'aria-label': label };

  if (variant === 'monochrome') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 512 512"
        fill="none"
        className={`shrink-0 ${className}`.trim()}
        {...a11yProps}
      >
        <g transform="translate(256 256) scale(1.02) translate(-256 -256)">
          <BrandEmblemPaths />
        </g>
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      className={`shrink-0 ${className}`.trim()}
      {...a11yProps}
    >
      <defs>
        <linearGradient
          id={gradId}
          x1="0"
          y1="0"
          x2="512"
          y2="512"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={BRAND_COLORS.primaryStart} />
          <stop offset="50%" stopColor={BRAND_COLORS.primaryMid} />
          <stop offset="100%" stopColor={BRAND_COLORS.primaryEnd} />
        </linearGradient>
        <radialGradient id={sheenId} cx="42%" cy="14%" r="62%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="512" height="512" rx="114" fill={`url(#${gradId})`} />
      <rect width="512" height="512" rx="114" fill={`url(#${sheenId})`} />
      <g
        transform="translate(256 256) scale(1.02) translate(-256 -256)"
        className="text-white"
      >
        <BrandEmblemPaths />
      </g>
    </svg>
  );
};

/**
 * Dual-variant V XANH SM receipt logo component (58mm/80mm):
 * - Screen preview: renders untouched full-color `logo_original` (no CSS filters).
 * - Browser print (@media print): swaps to crisp 1-bit monochrome `logo_thermal`.
 */
export const ThermalBrandLogo: React.FC<{ paperWidth?: '58mm' | '80mm' }> = ({
  paperWidth = '58mm',
}) => {
  const widthClass =
    paperWidth === '80mm' ? 'w-[180px]' : 'w-[144px]';

  return (
    <div className="flex justify-center w-full py-1">
      <img
        src={RECEIPT_LOGO_VARIANTS.logo_original.src}
        alt={RECEIPT_LOGO_SPEC.alt}
        width={RECEIPT_LOGO_VARIANTS.logo_original.naturalWidth}
        height={RECEIPT_LOGO_VARIANTS.logo_original.naturalHeight}
        decoding="async"
        className={`${widthClass} max-w-[70%] h-auto block print:hidden object-contain select-none`}
        draggable={false}
      />
      <img
        src={RECEIPT_LOGO_VARIANTS.logo_thermal.src}
        alt={RECEIPT_LOGO_SPEC.alt}
        width={RECEIPT_LOGO_VARIANTS.logo_thermal.naturalWidth}
        height={RECEIPT_LOGO_VARIANTS.logo_thermal.naturalHeight}
        decoding="async"
        className={`${widthClass} max-w-[70%] h-auto hidden print:block object-contain select-none`}
        draggable={false}
      />
    </div>
  );
};
