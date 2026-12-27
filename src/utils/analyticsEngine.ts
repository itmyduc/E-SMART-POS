import { ReceiptData, ReceiptSource } from '../types/receipt';
import { BRAND_COLORS, BRAND_NAME, drawBrandEmblemOnCanvas } from './brandLogo';
import { getAndroidBridge } from './thermalPrinter';
import { parseVndAmount } from './vietqr';

import {
  buildBarChartPassengerCsv,
  PassengerReportSortBy,
  PassengerReportSummary,
} from './passengerReport';

export type AnalyticsPeriod = 'day' | 'week' | 'month' | 'year' | 'all' | 'custom';
export type BarChartPeriod = AnalyticsPeriod;
export type BarChartMode = 'revenue' | 'trips' | 'distance';
export type AnalyticsDimension =
  | 'revenue_structure'
  | 'shift'
  | 'distance'
  | 'source';
export type AnalyticsMetric = 'amount' | 'count';
export type ChartStyle = 'donut' | 'pie';

export interface BarChartDayItem {
  dayKey: string;
  dateDisplay: string;
  dayTitle: string;
  receiptCount: number;
  distanceKm: number;
  totalReceived: number;
  totalDiscount: number;
  totalBeforeDiscount: number;
}

export interface BarChartExportParams {
  format: 'png' | 'pdf' | 'csv';
  chartMode: BarChartMode;
  periodLabel: string;
  dayItems: BarChartDayItem[];
  summary: {
    totalReceived: number;
    totalDiscount: number;
    totalBeforeDiscount: number;
    tripCount: number;
    totalDistanceKm: number;
  };
  passengerReport?: PassengerReportSummary;
  sortBy?: PassengerReportSortBy;
  activePassengerFilterName?: string | null;
}

export interface AnalyticsGroupItem {
  id: string;
  label: string;
  shortLabel: string;
  color: string;
  darkColor: string;
  amountVnd: number;
  tripCount: number;
  distanceKm: number;
  value: number;
  percent: number;
  receipts: ReceiptData[];
}

export interface PeriodComparison {
  currentValue: number;
  previousValue: number;
  deltaValue: number;
  deltaPercent: number | null;
  direction: 'up' | 'down' | 'flat';
  label: string;
}

export interface AnalyticsSnapshot {
  period: AnalyticsPeriod;
  periodLabel: string;
  dimension: AnalyticsDimension;
  metric: AnalyticsMetric;
  filteredReceipts: ReceiptData[];
  allGroups: AnalyticsGroupItem[];
  visibleGroups: AnalyticsGroupItem[];
  hiddenIds: string[];
  totalVisibleValue: number;
  totalVisibleAmountVnd: number;
  totalVisibleCount: number;
  totalVisibleDistanceKm: number;
  highestGroup: AnalyticsGroupItem | null;
  lowestGroup: AnalyticsGroupItem | null;
  comparison: PeriodComparison;
}

export function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')}đ`;
}

export function formatVndCompact(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(1)}tỷ`;
  if (abs >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}tr`;
  if (abs >= 1_000) return `${Math.round(amount / 1_000)}k`;
  return `${Math.round(amount)}đ`;
}

export function parseDistanceKm(display?: string): number {
  if (!display) return 0;
  const normalized = display.replace(',', '.').replace(/[^\d.]/g, '');
  const n = parseFloat(normalized);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function parseReceiptDateTime(item: ReceiptData): Date | null {
  const printed = (item.printed_at || '').trim();
  const dmyMatch = printed.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2}))?/
  );
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const hour = dmyMatch[4] !== undefined ? Number(dmyMatch[4]) : 12;
    const min = dmyMatch[5] !== undefined ? Number(dmyMatch[5]) : 0;
    const parsed = new Date(year, month - 1, day, hour, min, 0, 0);
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    ) {
      return parsed;
    }
  }

  const ymdMatch = printed.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{1,2}))?/
  );
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    const hour = ymdMatch[4] !== undefined ? Number(ymdMatch[4]) : 12;
    const min = ymdMatch[5] !== undefined ? Number(ymdMatch[5]) : 0;
    const parsed = new Date(year, month - 1, day, hour, min, 0, 0);
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    ) {
      return parsed;
    }
  }

  if (item.created_at_iso) {
    const iso = new Date(item.created_at_iso);
    if (!Number.isNaN(iso.getTime())) {
      return iso;
    }
  }

  return null;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function endOfDay(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    23,
    59,
    59,
    999
  );
}

function formatDateDdMm(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${d}/${m}`;
}

function parseYmdInput(ymd: string): Date | null {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function getDefaultCustomDates(): { start: string; end: string } {
  const now = new Date();
  const weekAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
  const toYmd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  return { start: toYmd(weekAgo), end: toYmd(now) };
}

interface ResolvedWindow {
  currentStart: Date | null;
  currentEnd: Date | null;
  prevStart: Date | null;
  prevEnd: Date | null;
  periodLabel: string;
  comparisonLabel: string;
}

function resolvePeriodWindows(
  period: AnalyticsPeriod,
  customStart: string,
  customEnd: string
): ResolvedWindow {
  const now = new Date();
  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);

  if (period === 'day') {
    const yesterday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 1
    );
    return {
      currentStart: todayStart,
      currentEnd: todayEnd,
      prevStart: startOfDay(yesterday),
      prevEnd: endOfDay(yesterday),
      periodLabel: `Hôm nay (${formatDateDdMm(now)})`,
      comparisonLabel: 'So với hôm qua',
    };
  }

  if (period === 'week') {
    const curStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 6
    );
    const prevEndDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 7
    );
    const prevStartDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 13
    );
    return {
      currentStart: startOfDay(curStart),
      currentEnd: todayEnd,
      prevStart: startOfDay(prevStartDate),
      prevEnd: endOfDay(prevEndDate),
      periodLabel: `7 ngày qua (${formatDateDdMm(curStart)} – ${formatDateDdMm(now)})`,
      comparisonLabel: 'So với 7 ngày trước',
    };
  }

  if (period === 'month') {
    const curStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const curEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevEnd = new Date(now.getFullYear(), now.getMonth(), 0);
    return {
      currentStart: startOfDay(curStart),
      currentEnd: endOfDay(curEnd),
      prevStart: startOfDay(prevStart),
      prevEnd: endOfDay(prevEnd),
      periodLabel: `Tháng ${now.getMonth() + 1}/${now.getFullYear()}`,
      comparisonLabel: 'So với tháng trước',
    };
  }

  if (period === 'year') {
    const curStart = new Date(now.getFullYear(), 0, 1);
    const curEnd = new Date(now.getFullYear(), 11, 31);
    const prevStart = new Date(now.getFullYear() - 1, 0, 1);
    const prevEnd = new Date(now.getFullYear() - 1, 11, 31);
    return {
      currentStart: startOfDay(curStart),
      currentEnd: endOfDay(curEnd),
      prevStart: startOfDay(prevStart),
      prevEnd: endOfDay(prevEnd),
      periodLabel: `Năm ${now.getFullYear()}`,
      comparisonLabel: `So với năm ${now.getFullYear() - 1}`,
    };
  }

  if (period === 'custom') {
    const s = parseYmdInput(customStart) || todayStart;
    const e = parseYmdInput(customEnd) || todayEnd;
    const orderedStart = s.getTime() <= e.getTime() ? s : e;
    const orderedEnd = s.getTime() <= e.getTime() ? e : s;
    const spanDays =
      Math.max(
        1,
        Math.round(
          (startOfDay(orderedEnd).getTime() - startOfDay(orderedStart).getTime()) /
            (24 * 60 * 60 * 1000)
        ) + 1
      );
    const prevEndDate = new Date(
      orderedStart.getFullYear(),
      orderedStart.getMonth(),
      orderedStart.getDate() - 1
    );
    const prevStartDate = new Date(
      prevEndDate.getFullYear(),
      prevEndDate.getMonth(),
      prevEndDate.getDate() - (spanDays - 1)
    );
    return {
      currentStart: startOfDay(orderedStart),
      currentEnd: endOfDay(orderedEnd),
      prevStart: startOfDay(prevStartDate),
      prevEnd: endOfDay(prevEndDate),
      periodLabel: `${formatDateDdMm(orderedStart)} – ${formatDateDdMm(orderedEnd)}`,
      comparisonLabel: `So với ${spanDays} ngày liền trước`,
    };
  }

  // 'all': compare last 7 days vs 7 days prior as baseline trend
  const recent7Start = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 6
  );
  const prior7End = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 7
  );
  const prior7Start = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 13
  );
  return {
    currentStart: null,
    currentEnd: null,
    prevStart: startOfDay(prior7Start),
    prevEnd: endOfDay(prior7End),
    periodLabel: 'Toàn bộ lịch sử',
    comparisonLabel: `7 ngày gần nhất (${formatDateDdMm(recent7Start)}–${formatDateDdMm(
      now
    )}) so với 7 ngày trước`,
  };
}

function filterByWindow(
  items: ReceiptData[],
  start: Date | null,
  end: Date | null
): ReceiptData[] {
  if (!start || !end) return items;
  const sTime = start.getTime();
  const eTime = end.getTime();
  return items.filter((item) => {
    const dt = parseReceiptDateTime(item);
    if (!dt) return false;
    const t = dt.getTime();
    return t >= sTime && t <= eTime;
  });
}

export function filterByBarChartPeriod(
  items: ReceiptData[],
  period: BarChartPeriod,
  customStart = '',
  customEnd = ''
): { filtered: ReceiptData[]; periodLabel: string } {
  const win = resolvePeriodWindows(period, customStart, customEnd);
  const filtered = filterByWindow(items, win.currentStart, win.currentEnd);
  return {
    filtered,
    periodLabel: period === 'all' ? 'Toàn bộ thời gian' : win.periodLabel,
  };
}

const SOURCE_META: Record<
  ReceiptSource,
  { label: string; shortLabel: string; color: string; darkColor: string }
> = {
  'qr-image': {
    label: 'Quét ảnh QR',
    shortLabel: 'Ảnh QR',
    color: '#008080',
    darkColor: '#2DD4BF',
  },
  'qr-camera': {
    label: 'Camera QR',
    shortLabel: 'Cam QR',
    color: '#0284C7',
    darkColor: '#38BDF8',
  },
  'ai-scan': {
    label: 'Quét ảnh AI',
    shortLabel: 'AI Scan',
    color: '#7C3AED',
    darkColor: '#A78BFA',
  },
  json: {
    label: 'Nhập JSON',
    shortLabel: 'JSON',
    color: '#D97706',
    darkColor: '#FBBF24',
  },
  manual: {
    label: 'Nhập thủ công',
    shortLabel: 'Thủ công',
    color: '#059669',
    darkColor: '#34D399',
  },
  sample: {
    label: 'Biên lai mẫu',
    shortLabel: 'Mẫu',
    color: '#64748B',
    darkColor: '#94A3B8',
  },
};

interface MutableBucket {
  id: string;
  label: string;
  shortLabel: string;
  color: string;
  darkColor: string;
  amountVnd: number;
  tripCount: number;
  distanceKm: number;
  receipts: ReceiptData[];
}

function buildGroups(
  receipts: ReceiptData[],
  dimension: AnalyticsDimension,
  metric: AnalyticsMetric
): AnalyticsGroupItem[] {
  const buckets = new Map<string, MutableBucket>();

  const ensureBucket = (
    id: string,
    label: string,
    shortLabel: string,
    color: string,
    darkColor: string
  ): MutableBucket => {
    const existing = buckets.get(id);
    if (existing) return existing;
    const created: MutableBucket = {
      id,
      label,
      shortLabel,
      color,
      darkColor,
      amountVnd: 0,
      tripCount: 0,
      distanceKm: 0,
      receipts: [],
    };
    buckets.set(id, created);
    return created;
  };

  if (dimension === 'revenue_structure') {
    const bBase = ensureBucket('base', 'Cước chính', 'Cước chính', '#008080', '#2DD4BF');
    const bAddon = ensureBucket('addons', 'Dịch vụ thêm', 'DV thêm', '#0284C7', '#38BDF8');
    const bSurcharge = ensureBucket('surcharge', 'Phụ phí', 'Phụ phí', '#7C3AED', '#A78BFA');
    const bDiscount = ensureBucket('discount', 'Khuyến mại', 'Khuyến mại', '#D97706', '#FBBF24');

    for (const item of receipts) {
      const base = parseVndAmount(item.base_fee_display);
      const addons = parseVndAmount(item.addons_fee_display);
      const surcharge = parseVndAmount(item.surcharge_fee_display);
      const discount = parseVndAmount(item.discount_display);
      const totalPay = parseVndAmount(item.total_pay_display);
      const km = parseDistanceKm(item.distance_display);

      const effectiveBase =
        base === 0 && addons === 0 && surcharge === 0 && totalPay > 0
          ? totalPay
          : base;

      if (effectiveBase > 0) {
        bBase.amountVnd += effectiveBase;
        bBase.tripCount += 1;
        bBase.distanceKm += km;
        bBase.receipts.push(item);
      }
      if (addons > 0) {
        bAddon.amountVnd += addons;
        bAddon.tripCount += 1;
        bAddon.distanceKm += km;
        bAddon.receipts.push(item);
      }
      if (surcharge > 0) {
        bSurcharge.amountVnd += surcharge;
        bSurcharge.tripCount += 1;
        bSurcharge.distanceKm += km;
        bSurcharge.receipts.push(item);
      }
      if (discount > 0) {
        bDiscount.amountVnd += discount;
        bDiscount.tripCount += 1;
        bDiscount.distanceKm += km;
        bDiscount.receipts.push(item);
      }
    }
  } else if (dimension === 'shift') {
    for (const item of receipts) {
      const dt = parseReceiptDateTime(item);
      const hour = dt ? dt.getHours() : 12;
      let id = 'morning';
      let label = 'Ca Sáng (05h–12h)';
      let shortLabel = 'Sáng';
      let color = '#008080';
      let darkColor = '#2DD4BF';

      if (hour >= 12 && hour < 18) {
        id = 'afternoon';
        label = 'Ca Chiều (12h–18h)';
        shortLabel = 'Chiều';
        color = '#0284C7';
        darkColor = '#38BDF8';
      } else if (hour >= 18 && hour < 23) {
        id = 'evening';
        label = 'Ca Tối (18h–23h)';
        shortLabel = 'Tối';
        color = '#D97706';
        darkColor = '#FBBF24';
      } else if (hour >= 23 || hour < 5) {
        id = 'night';
        label = 'Ca Đêm (23h–05h)';
        shortLabel = 'Đêm';
        color = '#7C3AED';
        darkColor = '#A78BFA';
      }

      const bucket = ensureBucket(id, label, shortLabel, color, darkColor);
      bucket.amountVnd += parseVndAmount(item.total_pay_display);
      bucket.tripCount += 1;
      bucket.distanceKm += parseDistanceKm(item.distance_display);
      bucket.receipts.push(item);
    }
  } else if (dimension === 'distance') {
    for (const item of receipts) {
      const km = parseDistanceKm(item.distance_display);
      let id = 'short';
      let label = 'Ngắn (< 5 km)';
      let shortLabel = '< 5km';
      let color = '#059669';
      let darkColor = '#34D399';

      if (km >= 5 && km <= 15) {
        id = 'medium';
        label = 'Trung bình (5–15 km)';
        shortLabel = '5–15km';
        color = '#008080';
        darkColor = '#2DD4BF';
      } else if (km > 15) {
        id = 'long';
        label = 'Đường dài (> 15 km)';
        shortLabel = '> 15km';
        color = '#0284C7';
        darkColor = '#38BDF8';
      }

      const bucket = ensureBucket(id, label, shortLabel, color, darkColor);
      bucket.amountVnd += parseVndAmount(item.total_pay_display);
      bucket.tripCount += 1;
      bucket.distanceKm += km;
      bucket.receipts.push(item);
    }
  } else {
    for (const item of receipts) {
      const src = item.source || 'manual';
      const meta = SOURCE_META[src] || SOURCE_META.manual;
      const bucket = ensureBucket(
        src,
        meta.label,
        meta.shortLabel,
        meta.color,
        meta.darkColor
      );
      bucket.amountVnd += parseVndAmount(item.total_pay_display);
      bucket.tripCount += 1;
      bucket.distanceKm += parseDistanceKm(item.distance_display);
      bucket.receipts.push(item);
    }
  }

  return Array.from(buckets.values())
    .map((b) => ({
      ...b,
      value: metric === 'amount' ? b.amountVnd : b.tripCount,
      percent: 0,
    }))
    .filter((b) => b.value > 0)
    .sort((a, b) => b.value - a.value);
}

export function computePieAnalytics(params: {
  history: ReceiptData[];
  period: AnalyticsPeriod;
  customStart: string;
  customEnd: string;
  dimension: AnalyticsDimension;
  metric: AnalyticsMetric;
  hiddenIds: string[];
}): AnalyticsSnapshot {
  const {
    history,
    period,
    customStart,
    customEnd,
    dimension,
    metric,
    hiddenIds,
  } = params;

  const win = resolvePeriodWindows(period, customStart, customEnd);
  const filteredReceipts = filterByWindow(history, win.currentStart, win.currentEnd);

  // Baseline for 'all' uses recent 7 days vs prior 7 days
  const now = new Date();
  const recent7Start = startOfDay(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
  );
  const comparisonCurrentReceipts =
    period === 'all'
      ? filterByWindow(history, recent7Start, endOfDay(now))
      : filteredReceipts;
  const comparisonPrevReceipts = filterByWindow(
    history,
    win.prevStart,
    win.prevEnd
  );

  const sumMetric = (items: ReceiptData[]) =>
    metric === 'amount'
      ? items.reduce((acc, r) => acc + parseVndAmount(r.total_pay_display), 0)
      : items.length;

  const currentCompValue = sumMetric(comparisonCurrentReceipts);
  const previousCompValue = sumMetric(comparisonPrevReceipts);
  const deltaValue = currentCompValue - previousCompValue;
  const deltaPercent =
    previousCompValue > 0
      ? ((currentCompValue - previousCompValue) / previousCompValue) * 100
      : null;
  const direction: 'up' | 'down' | 'flat' =
    deltaValue > 0 ? 'up' : deltaValue < 0 ? 'down' : 'flat';

  const allGroupsRaw = buildGroups(filteredReceipts, dimension, metric);
  const hiddenSet = new Set(hiddenIds);

  const visibleRaw = allGroupsRaw.filter((g) => !hiddenSet.has(g.id));
  const totalVisibleValue = visibleRaw.reduce((sum, g) => sum + g.value, 0);

  const visibleGroups: AnalyticsGroupItem[] = visibleRaw.map((g) => ({
    ...g,
    percent: totalVisibleValue > 0 ? (g.value / totalVisibleValue) * 100 : 0,
  }));

  const totalAllValue = allGroupsRaw.reduce((sum, g) => sum + g.value, 0);
  const allGroups: AnalyticsGroupItem[] = allGroupsRaw.map((g) => ({
    ...g,
    percent: totalAllValue > 0 ? (g.value / totalAllValue) * 100 : 0,
  }));

  // Compute unique receipt totals across visible receipts when possible
  const visibleReceiptIds = new Set<string>();
  let totalVisibleAmountVnd = 0;
  let totalVisibleDistanceKm = 0;

  if (dimension === 'revenue_structure') {
    for (const g of visibleGroups) {
      totalVisibleAmountVnd += g.amountVnd;
    }
    for (const r of filteredReceipts) {
      visibleReceiptIds.add(r.id);
      totalVisibleDistanceKm += parseDistanceKm(r.distance_display);
    }
  } else {
    for (const g of visibleGroups) {
      totalVisibleAmountVnd += g.amountVnd;
      totalVisibleDistanceKm += g.distanceKm;
      for (const r of g.receipts) {
        visibleReceiptIds.add(r.id);
      }
    }
  }

  const highestGroup = visibleGroups.length > 0 ? visibleGroups[0] : null;
  const lowestGroup =
    visibleGroups.length > 0 ? visibleGroups[visibleGroups.length - 1] : null;

  return {
    period,
    periodLabel: win.periodLabel,
    dimension,
    metric,
    filteredReceipts,
    allGroups,
    visibleGroups,
    hiddenIds,
    totalVisibleValue,
    totalVisibleAmountVnd,
    totalVisibleCount: visibleReceiptIds.size,
    totalVisibleDistanceKm,
    highestGroup,
    lowestGroup,
    comparison: {
      currentValue: currentCompValue,
      previousValue: previousCompValue,
      deltaValue,
      deltaPercent,
      direction,
      label: win.comparisonLabel,
    },
  };
}

const DIMENSION_LABELS: Record<AnalyticsDimension, string> = {
  revenue_structure: 'Cơ cấu dòng tiền',
  shift: 'Khung giờ vận hành',
  distance: 'Cự ly chuyến đi',
  source: 'Nguồn tạo biên lai',
};

function renderAnalyticsReportCanvas(
  snapshot: AnalyticsSnapshot,
  chartStyle: ChartStyle,
  isDark: boolean
): HTMLCanvasElement {
  const width = 1240;
  const height = 1680;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const bg = isDark ? '#0F172A' : '#FFFFFF';
  const surface = isDark ? '#1E293B' : '#F8FAFC';
  const border = isDark ? '#334155' : '#E2E8F0';
  const textMain = isDark ? '#F8FAFC' : '#0F172A';
  const textMuted = isDark ? '#94A3B8' : '#64748B';
  const accent = isDark ? '#2DD4BF' : '#008080';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Header band
  const headerAccent = isDark ? '#38BDF8' : BRAND_COLORS.primaryStart;
  ctx.fillStyle = headerAccent;
  ctx.fillRect(0, 0, width, 10);

  drawBrandEmblemOnCanvas(ctx, 64, 42, 38, { withTile: true });

  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = headerAccent;
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText(`${BRAND_NAME} · BÁO CÁO PHÂN TÍCH TRỰC QUAN`, 114, 49);

  ctx.fillStyle = textMain;
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(DIMENSION_LABELS[snapshot.dimension], 64, 92);

  ctx.fillStyle = textMuted;
  ctx.font = '22px sans-serif';
  const nowStr = new Date().toLocaleString('vi-VN');
  ctx.fillText(
    `Kỳ dữ liệu: ${snapshot.periodLabel}   |   Xuất lúc: ${nowStr}`,
    64,
    152
  );

  // KPI strip
  const kpis = [
    {
      title: 'Tổng số lượng',
      val: `${snapshot.totalVisibleCount} biên lai`,
      sub: `${snapshot.totalVisibleDistanceKm.toFixed(1)} km`,
    },
    {
      title: 'Tổng giá trị hiển thị',
      val:
        snapshot.metric === 'amount'
          ? formatVnd(snapshot.totalVisibleValue)
          : `${snapshot.totalVisibleValue} lượt`,
      sub: formatVnd(snapshot.totalVisibleAmountVnd),
    },
    {
      title: 'Nhóm lớn nhất',
      val: snapshot.highestGroup ? snapshot.highestGroup.shortLabel : '---',
      sub: snapshot.highestGroup
        ? `${snapshot.highestGroup.percent.toFixed(1)}%`
        : '0%',
    },
    {
      title: 'Xu hướng kỳ trước',
      val:
        snapshot.comparison.deltaPercent !== null
          ? `${snapshot.comparison.deltaPercent >= 0 ? '+' : ''}${snapshot.comparison.deltaPercent.toFixed(1)}%`
          : snapshot.comparison.currentValue > 0
            ? 'Mới phát sinh'
            : '0%',
      sub: snapshot.comparison.label,
    },
  ];

  const cardW = (width - 128 - 48) / 4;
  kpis.forEach((k, idx) => {
    const x = 64 + idx * (cardW + 16);
    const y = 212;
    ctx.fillStyle = surface;
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, 134, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = textMuted;
    ctx.font = '20px sans-serif';
    ctx.fillText(k.title, x + 22, y + 22);

    ctx.fillStyle = textMain;
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(k.val, x + 22, y + 58);

    ctx.fillStyle = accent;
    ctx.font = '18px sans-serif';
    ctx.fillText(k.sub.slice(0, 26), x + 22, y + 100);
  });

  // Donut / Pie Chart drawn cleanly onto Canvas
  const cx = width / 2;
  const cy = 620;
  const outerR = 220;
  const innerR = chartStyle === 'donut' ? 124 : 0;

  let startAngle = -Math.PI / 2;
  for (const group of snapshot.visibleGroups) {
    const sliceAngle = (group.percent / 100) * Math.PI * 2;
    if (sliceAngle <= 0) continue;
    const endAngle = startAngle + sliceAngle;
    const fill = isDark ? group.darkColor : group.color;

    ctx.beginPath();
    if (innerR > 0) {
      ctx.arc(cx, cy, outerR, startAngle, endAngle);
      ctx.arc(cx, cy, innerR, endAngle, startAngle, true);
    } else {
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, outerR, startAngle, endAngle);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = bg;
    ctx.lineWidth = 4;
    ctx.stroke();

    // Label percentage on sufficiently large slices
    if (group.percent >= 7) {
      const midAngle = startAngle + sliceAngle / 2;
      const labelR = innerR > 0 ? (outerR + innerR) / 2 : outerR * 0.65;
      const lx = cx + Math.cos(midAngle) * labelR;
      const ly = cy + Math.sin(midAngle) * labelR;
      ctx.fillStyle = isDark ? '#0F172A' : '#FFFFFF';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${group.percent.toFixed(1)}%`, lx, ly);
    }

    startAngle = endAngle;
  }

  if (chartStyle === 'donut') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textMuted;
    ctx.font = '20px sans-serif';
    ctx.fillText('TỔNG HIỂN THỊ', cx, cy - 22);
    ctx.fillStyle = textMain;
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(
      snapshot.metric === 'amount'
        ? formatVndCompact(snapshot.totalVisibleValue)
        : `${snapshot.totalVisibleValue} chuyến`,
      cx,
      cy + 16
    );
  }

  // Breakdown Table
  const tableTop = 900;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = textMain;
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('Chi tiết các nhóm dữ liệu', 64, tableTop);

  const rowStart = tableTop + 54;
  ctx.fillStyle = surface;
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(64, rowStart, width - 128, 60, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = textMuted;
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Nhóm dữ liệu', 92, rowStart + 19);
  ctx.textAlign = 'right';
  ctx.fillText('Số chuyến', 720, rowStart + 19);
  ctx.fillText('Giá trị (VNĐ)', 970, rowStart + 19);
  ctx.fillText('Tỷ lệ (%)', width - 92, rowStart + 19);

  let yPos = rowStart + 72;
  snapshot.visibleGroups.slice(0, 8).forEach((g) => {
    const color = isDark ? g.darkColor : g.color;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(100, yPos + 24, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = textMain;
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(g.label, 126, yPos + 11);

    ctx.textAlign = 'right';
    ctx.fillStyle = textMuted;
    ctx.font = '22px sans-serif';
    ctx.fillText(`${g.tripCount}`, 720, yPos + 12);

    ctx.fillStyle = textMain;
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(formatVnd(g.amountVnd), 970, yPos + 11);

    ctx.fillStyle = accent;
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(`${g.percent.toFixed(1)}%`, width - 92, yPos + 11);

    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(64, yPos + 56);
    ctx.lineTo(width - 64, yPos + 56);
    ctx.stroke();

    yPos += 66;
  });

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = textMuted;
  ctx.font = '19px sans-serif';
  ctx.fillText(
    'Báo cáo được tạo tự động từ dữ liệu thực tế trên thiết bị · E-SMART POS',
    width / 2,
    height - 60
  );

  return canvas;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Không thể mã hóa tệp báo cáo.'));
    reader.readAsDataURL(blob);
  });
}

function triggerDownloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Builds a standards-compliant multi-page A4 PDF (v1.4) embedding one high-DPI
 * JPEG image XObject per page via /DCTDecode. Works 100% offline.
 */
function buildMultiPagePdfFromJpegPages(
  pages: Array<{
    jpegBytes: Uint8Array;
    imgWidth: number;
    imgHeight: number;
  }>
): Blob {
  const safePages = pages.length > 0 ? pages : [];
  const pageW = 595;
  const pageH = 842;
  const margin = 22;
  const availW = pageW - margin * 2;
  const availH = pageH - margin * 2;

  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLen = 0;

  const pushStr = (s: string) => {
    const b = enc.encode(s);
    chunks.push(b);
    byteLen += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteLen += b.length;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  offsets.push(byteLen);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  const kidRefs = safePages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  offsets.push(byteLen);
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${kidRefs}] /Count ${safePages.length} >>\nendobj\n`
  );

  safePages.forEach((p, idx) => {
    const pageObjId = 3 + idx * 3;
    const imgObjId = 4 + idx * 3;
    const contentObjId = 5 + idx * 3;

    const scale = Math.min(availW / p.imgWidth, availH / p.imgHeight);
    const drawW = (p.imgWidth * scale).toFixed(2);
    const drawH = (p.imgHeight * scale).toFixed(2);
    const drawX = ((pageW - Number(drawW)) / 2).toFixed(2);
    const drawY = ((pageH - Number(drawH)) / 2).toFixed(2);
    const contentStr = `q\n${drawW} 0 0 ${drawH} ${drawX} ${drawY} cm\n/Im0 Do\nQ\n`;

    offsets.push(byteLen);
    pushStr(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );

    offsets.push(byteLen);
    pushStr(
      `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.imgWidth} /Height ${p.imgHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(p.jpegBytes);
    pushStr('\nendstream\nendobj\n');

    offsets.push(byteLen);
    pushStr(
      `${contentObjId} 0 obj\n<< /Length ${contentStr.length} >>\nstream\n${contentStr}endstream\nendobj\n`
    );
  });

  const xrefOffset = byteLen;
  pushStr(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  );

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

function buildPdfFromJpegBytes(
  jpegBytes: Uint8Array,
  imgWidth: number,
  imgHeight: number
): Blob {
  return buildMultiPagePdfFromJpegPages([{ jpegBytes, imgWidth, imgHeight }]);
}

export async function exportAnalyticsReport(params: {
  format: 'png' | 'pdf';
  snapshot: AnalyticsSnapshot;
  chartStyle: ChartStyle;
  isDark: boolean;
}): Promise<string> {
  const { format, snapshot, chartStyle, isDark } = params;
  const canvas = renderAnalyticsReportCanvas(snapshot, chartStyle, isDark);
  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `bao-cao-phan-tich-${stamp}.${format}`;
  const bridge = getAndroidBridge();

  if (format === 'png') {
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Không thể tạo ảnh PNG.'))),
        'image/png'
      );
    });

    if (bridge) {
      const base64 = await blobToBase64(blob);
      if (bridge.saveFileToDevice) {
        const res =
          bridge.saveFileToDevice(base64, fileName, 'image/png', 'E-SMART_POS/Reports') ||
          '';
        if (res.startsWith('OK:')) {
          return `Đã lưu báo cáo PNG (${fileName}) vào thiết bị (${res.slice(3).trim()}).`;
        }
        if (res === 'PERMISSION_REQUIRED') {
          throw new Error(
            'Đã gửi yêu cầu cấp quyền bộ nhớ Android. Vui lòng chọn "Cho phép" rồi xuất lại.'
          );
        }
      }
      if (bridge.savePngBase64 && bridge.savePngBase64(base64, fileName)) {
        return `Đã lưu báo cáo PNG (${fileName}) vào bộ nhớ thiết bị.`;
      }
      if (bridge.shareFileWithStatus) {
        if (
          bridge.shareFileWithStatus(
            base64,
            fileName,
            'image/png',
            'file',
            'Báo cáo phân tích E-SMART POS',
            `Báo cáo ${snapshot.periodLabel}`
          ) === 'OK'
        ) {
          return `Đã mở trình lưu / chia sẻ ảnh PNG (${fileName}).`;
        }
      }
      if (
        bridge.sharePngBase64 &&
        bridge.sharePngBase64(
          base64,
          fileName,
          'file',
          'Báo cáo phân tích E-SMART POS',
          `Báo cáo ${snapshot.periodLabel}`
        )
      ) {
        return `Đã mở trình lưu / chia sẻ ảnh PNG (${fileName}).`;
      }
    }

    triggerDownloadBlob(blob, fileName);
    return `Đã tải báo cáo hình ảnh (${fileName}) xuống thiết bị.`;
  }

  // PDF Export
  const jpegBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Không thể tạo dữ liệu PDF.'))),
      'image/jpeg',
      0.92
    );
  });
  const jpegBuffer = await jpegBlob.arrayBuffer();
  const pdfBlob = buildPdfFromJpegBytes(
    new Uint8Array(jpegBuffer),
    canvas.width,
    canvas.height
  );

  if (bridge) {
    const base64 = await blobToBase64(pdfBlob);
    if (bridge.saveFileToDevice) {
      const res =
        bridge.saveFileToDevice(
          base64,
          fileName,
          'application/pdf',
          'E-SMART_POS/Reports'
        ) || '';
      if (res.startsWith('OK:')) {
        return `Đã lưu báo cáo PDF (${fileName}) vào thiết bị (${res.slice(3).trim()}).`;
      }
      if (res === 'PERMISSION_REQUIRED') {
        throw new Error(
          'Đã gửi yêu cầu cấp quyền bộ nhớ Android. Vui lòng chọn "Cho phép" rồi xuất lại.'
        );
      }
    }
    if (bridge.shareFileWithStatus) {
      if (
        bridge.shareFileWithStatus(
          base64,
          fileName,
          'application/pdf',
          'file',
          'Báo cáo PDF E-SMART POS',
          `Báo cáo phân tích (${snapshot.periodLabel})`
        ) === 'OK'
      ) {
        return `Đã xuất tệp PDF (${fileName}) qua trình lưu / chia sẻ Android.`;
      }
    }
    if (
      bridge.sharePngBase64 &&
      bridge.sharePngBase64(
        base64,
        fileName,
        'file',
        'Báo cáo PDF E-SMART POS',
        `Báo cáo phân tích (${snapshot.periodLabel})`
      )
    ) {
      return `Đã xuất tệp PDF (${fileName}) qua trình lưu / chia sẻ Android.`;
    }
  }

  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
    share?: (data?: ShareData) => Promise<void>;
  };
  if (typeof nav.share === 'function') {
    const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });
    if (typeof nav.canShare === 'function' && nav.canShare({ files: [pdfFile] })) {
      try {
        await nav.share({
          title: 'Báo cáo phân tích E-SMART POS',
          text: `Báo cáo (${snapshot.periodLabel})`,
          files: [pdfFile],
        });
        return `Đã chia sẻ / lưu tệp PDF (${fileName}).`;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return 'Đã hủy chia sẻ tệp PDF.';
        }
      }
    }
  }

  triggerDownloadBlob(pdfBlob, fileName);
  return `Đã tải báo cáo PDF (${fileName}) xuống thiết bị.`;
}

const BAR_MODE_TITLES: Record<BarChartMode, string> = {
  revenue: 'Doanh thu theo ngày',
  trips: 'Số chuyến theo ngày',
  distance: 'Km vận doanh theo ngày',
};

function formatKmAxis(km: number): string {
  if (km >= 100) return `${Math.round(km)} km`;
  if (km >= 10) return `${km.toFixed(1)} km`;
  return `${km.toFixed(1)} km`;
}

function wrapCanvasTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const cleaned = (text || '---').replace(/\s+/g, ' ').trim();
  if (!cleaned) return ['---'];
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        // Long unbroken token
        let clipped = word;
        while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
          clipped = clipped.slice(0, -1);
        }
        lines.push(`${clipped}…`);
        current = '';
      }
      if (lines.length >= maxLines) {
        if (current) {
          let last = lines[maxLines - 1];
          while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
            last = last.slice(0, -1);
          }
          lines[maxLines - 1] = last.endsWith('…') ? last : `${last}…`;
        }
        return lines;
      }
    }
  }

  if (current) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

function fitCanvasSingleLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const str = (text || '').trim();
  if (!str) return '';
  if (ctx.measureText(str).width <= maxWidth) return str;
  let clipped = str;
  while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped}…`;
}

function renderBarChartReportPages(
  params: BarChartExportParams
): HTMLCanvasElement[] {
  const {
    chartMode,
    periodLabel,
    dayItems,
    summary,
    passengerReport,
    sortBy = 'trips',
    activePassengerFilterName,
  } = params;

  const width = 1240;
  const pageHeight = 1754;
  const contentBottom = pageHeight - 92;

  const bg = '#FFFFFF';
  const surface = '#F8FAFC';
  const border = '#E2E8F0';
  const textMain = '#0F172A';
  const textMuted = '#64748B';
  const accent = '#008080';
  const accentDark = '#007070';
  const distanceAccent = '#0284C7';
  const amber = '#F59E0B';

  const nowStr = new Date().toLocaleString('vi-VN');
  const pages: HTMLCanvasElement[] = [];
  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D;
  let cursorY = 0;

  const openPage = (isFirstPage: boolean) => {
    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = pageHeight;
    ctx = canvas.getContext('2d')!;
    pages.push(canvas);

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, pageHeight);

    ctx.fillStyle = BRAND_COLORS.primaryStart;
    ctx.fillRect(0, 0, width, 10);

    if (!isFirstPage) {
      drawBrandEmblemOnCanvas(ctx, 64, 30, 28, { withTile: true });
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillStyle = accentDark;
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(
        `${BRAND_NAME} · BÁO CÁO BIỂU ĐỒ & CHI TIẾT NGƯỜI ĐI`,
        104,
        35
      );

      ctx.textAlign = 'right';
      ctx.fillStyle = textMuted;
      ctx.font = '17px sans-serif';
      ctx.fillText(
        fitCanvasSingleLine(ctx, `Kỳ: ${periodLabel}`, 440),
        width - 64,
        36
      );

      ctx.strokeStyle = border;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(64, 72);
      ctx.lineTo(width - 64, 72);
      ctx.stroke();

      cursorY = 90;
    } else {
      cursorY = 42;
    }
  };

  const ensureSpace = (needed: number, onNewPage?: () => void) => {
    if (cursorY + needed > contentBottom) {
      openPage(false);
      onNewPage?.();
    }
  };

  // --- PAGE 1 HEADER & CHART OVERVIEW ---
  openPage(true);

  drawBrandEmblemOnCanvas(ctx!, 64, 42, 40, { withTile: true });

  ctx!.textBaseline = 'top';
  ctx!.textAlign = 'left';
  ctx!.fillStyle = accentDark;
  ctx!.font = 'bold 22px sans-serif';
  ctx!.fillText(`${BRAND_NAME} · BÁO CÁO VẬN HÀNH & NGƯỜI ĐI`, 118, 48);

  ctx!.fillStyle = textMain;
  ctx!.font = 'bold 38px sans-serif';
  ctx!.fillText('Báo cáo biểu đồ hình cột', 64, 94);

  ctx!.fillStyle = textMuted;
  ctx!.font = '20px sans-serif';
  const sortLabel = sortBy === 'revenue' ? 'Tổng doanh thu' : 'Số chuyến';
  const metaParts = [
    `Kỳ: ${periodLabel}`,
    `Biểu đồ: ${BAR_MODE_TITLES[chartMode]}`,
    `Sắp xếp người đi: ${sortLabel}`,
    `Xuất: ${nowStr}`,
  ];
  if (activePassengerFilterName) {
    metaParts.push(`Lọc: ${activePassengerFilterName}`);
  }
  ctx!.fillText(
    fitCanvasSingleLine(ctx!, metaParts.join('   ·   '), width - 128),
    64,
    146
  );

  // 4 KPI Summary Cards
  const sortedChrono = [...dayItems].sort((a, b) =>
    a.dayKey.localeCompare(b.dayKey)
  );
  const identifiedCount = passengerReport?.identifiedPassengerCount ?? 0;
  const assignedTripsCount = passengerReport?.assignedTrips ?? 0;

  const kpis = [
    {
      title: 'Tổng thực nhận',
      val: formatVnd(summary.totalReceived),
      sub: `Doanh thu gốc: ${formatVnd(summary.totalBeforeDiscount)}`,
      color: accentDark,
    },
    {
      title: 'Tổng giảm giá',
      val: summary.totalDiscount > 0 ? `-${formatVnd(summary.totalDiscount)}` : '0đ',
      sub: 'Ưu đãi đã áp dụng',
      color: '#B45309',
    },
    {
      title: 'Tổng số chuyến',
      val: `${summary.tripCount} chuyến`,
      sub: `${sortedChrono.length} ngày · ${summary.totalDistanceKm.toFixed(1)} km`,
      color: textMain,
    },
    {
      title: 'Người đi phát sinh',
      val: `${identifiedCount} người`,
      sub:
        identifiedCount > 0
          ? `${assignedTripsCount}/${summary.tripCount} chuyến đã gắn`
          : 'Chưa gắn người đi',
      color: distanceAccent,
    },
  ];

  const cardW = (width - 128 - 48) / 4;
  kpis.forEach((k, idx) => {
    const x = 64 + idx * (cardW + 16);
    const y = 192;
    ctx!.fillStyle = surface;
    ctx!.strokeStyle = border;
    ctx!.lineWidth = 2;
    ctx!.beginPath();
    ctx!.roundRect(x, y, cardW, 126, 18);
    ctx!.fill();
    ctx!.stroke();

    ctx!.textAlign = 'left';
    ctx!.fillStyle = textMuted;
    ctx!.font = '19px sans-serif';
    ctx!.fillText(k.title, x + 18, y + 18);

    ctx!.fillStyle = k.color;
    ctx!.font = 'bold 26px sans-serif';
    ctx!.fillText(fitCanvasSingleLine(ctx!, k.val, cardW - 36), x + 18, y + 52);

    ctx!.fillStyle = textMuted;
    ctx!.font = '17px sans-serif';
    ctx!.fillText(fitCanvasSingleLine(ctx!, k.sub, cardW - 36), x + 18, y + 92);
  });

  // Bar Chart Container
  const chartBoxX = 64;
  const chartBoxY = 342;
  const chartBoxW = width - 128;
  const chartBoxH = 470;

  ctx!.fillStyle = '#FFFFFF';
  ctx!.strokeStyle = border;
  ctx!.lineWidth = 2;
  ctx!.beginPath();
  ctx!.roundRect(chartBoxX, chartBoxY, chartBoxW, chartBoxH, 22);
  ctx!.fill();
  ctx!.stroke();

  // Chart Box Header & Legend
  ctx!.textAlign = 'left';
  ctx!.fillStyle = textMain;
  ctx!.font = 'bold 24px sans-serif';
  ctx!.fillText(BAR_MODE_TITLES[chartMode], chartBoxX + 32, chartBoxY + 24);

  ctx!.font = '19px sans-serif';
  ctx!.textAlign = 'right';
  if (chartMode === 'revenue') {
    ctx!.fillStyle = textMuted;
    ctx!.fillText('Khuyến mại', chartBoxX + chartBoxW - 32, chartBoxY + 28);
    ctx!.fillStyle = amber;
    ctx!.beginPath();
    ctx!.arc(chartBoxX + chartBoxW - 148, chartBoxY + 38, 7, 0, Math.PI * 2);
    ctx!.fill();

    ctx!.fillStyle = textMuted;
    ctx!.fillText('Thực nhận', chartBoxX + chartBoxW - 178, chartBoxY + 28);
    ctx!.fillStyle = accent;
    ctx!.beginPath();
    ctx!.arc(chartBoxX + chartBoxW - 288, chartBoxY + 38, 7, 0, Math.PI * 2);
    ctx!.fill();
  } else if (chartMode === 'trips') {
    ctx!.fillStyle = textMuted;
    ctx!.fillText('Số chuyến', chartBoxX + chartBoxW - 32, chartBoxY + 28);
    ctx!.fillStyle = accent;
    ctx!.beginPath();
    ctx!.arc(chartBoxX + chartBoxW - 138, chartBoxY + 38, 7, 0, Math.PI * 2);
    ctx!.fill();
  } else {
    const legendLabel = 'Km vận doanh (km)';
    ctx!.fillStyle = textMuted;
    ctx!.fillText(legendLabel, chartBoxX + chartBoxW - 32, chartBoxY + 28);
    const labelW = ctx!.measureText(legendLabel).width;
    ctx!.fillStyle = distanceAccent;
    ctx!.beginPath();
    ctx!.arc(
      chartBoxX + chartBoxW - 32 - labelW - 14,
      chartBoxY + 38,
      7,
      0,
      Math.PI * 2
    );
    ctx!.fill();
  }

  // Plot area
  const plotLeft = chartBoxX + 116;
  const plotRight = chartBoxX + chartBoxW - 36;
  const plotTop = chartBoxY + 84;
  const plotBottom = chartBoxY + chartBoxH - 58;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const maxVal =
    chartMode === 'revenue'
      ? Math.max(
          ...sortedChrono.map((d) => d.totalBeforeDiscount || d.totalReceived),
          100000
        )
      : chartMode === 'trips'
        ? Math.max(...sortedChrono.map((d) => d.receiptCount), 5)
        : Math.max(...sortedChrono.map((d) => d.distanceKm), 10);

  [0, 0.25, 0.5, 0.75, 1.0].forEach((ratio) => {
    const y = plotBottom - plotH * ratio;
    const val = maxVal * ratio;
    ctx!.save();
    ctx!.strokeStyle = '#E2E8F0';
    ctx!.lineWidth = 1.5;
    if (ratio > 0) ctx!.setLineDash([6, 6]);
    ctx!.beginPath();
    ctx!.moveTo(plotLeft, y);
    ctx!.lineTo(plotRight, y);
    ctx!.stroke();
    ctx!.restore();

    ctx!.textAlign = 'right';
    ctx!.textBaseline = 'middle';
    ctx!.fillStyle = '#94A3B8';
    ctx!.font = '18px monospace';
    const label =
      chartMode === 'revenue'
        ? formatVndCompact(val)
        : chartMode === 'trips'
          ? `${Math.round(val)}`
          : formatKmAxis(val);
    ctx!.fillText(label, plotLeft - 14, y);
  });

  const count = sortedChrono.length;
  if (count > 0) {
    const slotW = plotW / count;
    const barW = Math.max(10, Math.min(54, slotW * 0.58));
    const xLabelStep = count > 14 ? Math.ceil(count / 12) : 1;

    sortedChrono.forEach((day, idx) => {
      const centerX = plotLeft + idx * slotW + slotW / 2;
      const barX = centerX - barW / 2;

      const mainVal =
        chartMode === 'revenue'
          ? day.totalReceived
          : chartMode === 'trips'
            ? day.receiptCount
            : day.distanceKm;
      const discountVal = chartMode === 'revenue' ? day.totalDiscount : 0;

      const mainH = mainVal > 0 ? Math.max(6, (mainVal / maxVal) * plotH) : 0;
      const discH =
        discountVal > 0 ? Math.max(4, (discountVal / maxVal) * plotH) : 0;
      const barY = plotBottom - mainH;
      const discY = barY - discH;

      if (discH > 0) {
        const discGrad = ctx!.createLinearGradient(0, discY, 0, barY);
        discGrad.addColorStop(0, '#F59E0B');
        discGrad.addColorStop(1, '#FCD34D');
        ctx!.fillStyle = discGrad;
        ctx!.beginPath();
        ctx!.roundRect(barX, discY, barW, discH, [6, 6, 2, 2]);
        ctx!.fill();
      }

      if (mainH > 0) {
        const barGrad = ctx!.createLinearGradient(0, barY, 0, plotBottom);
        if (chartMode === 'distance') {
          barGrad.addColorStop(0, '#0284C7');
          barGrad.addColorStop(1, '#38BDF8');
        } else {
          barGrad.addColorStop(0, '#008080');
          barGrad.addColorStop(1, '#2DD4BF');
        }
        ctx!.fillStyle = barGrad;
        ctx!.beginPath();
        ctx!.roundRect(
          barX,
          barY,
          barW,
          mainH,
          discH > 0 ? [2, 2, 0, 0] : [8, 8, 0, 0]
        );
        ctx!.fill();
      }

      if (count <= 14 && mainVal > 0) {
        const topY = Math.max(plotTop + 14, (discH > 0 ? discY : barY) - 10);
        ctx!.textAlign = 'center';
        ctx!.textBaseline = 'bottom';
        ctx!.fillStyle = textMain;
        ctx!.font = 'bold 16px sans-serif';
        const valText =
          chartMode === 'revenue'
            ? formatVndCompact(day.totalReceived)
            : chartMode === 'trips'
              ? `${day.receiptCount}`
              : `${day.distanceKm.toFixed(1)}`;
        ctx!.fillText(valText, centerX, topY);
      }

      if (idx % xLabelStep === 0 || idx === count - 1) {
        ctx!.textAlign = 'center';
        ctx!.textBaseline = 'top';
        ctx!.fillStyle = textMuted;
        ctx!.font = '18px sans-serif';
        ctx!.fillText(day.dateDisplay.slice(0, 5), centerX, plotBottom + 14);
      }
    });
  }

  cursorY = chartBoxY + chartBoxH + 28;

  // --- SECTION 1B: DAILY BREAKDOWN TABLE (NO TRUNCATION) ---
  const drawDailyTableHeader = () => {
    ctx!.fillStyle = surface;
    ctx!.strokeStyle = border;
    ctx!.lineWidth = 2;
    ctx!.beginPath();
    ctx!.roundRect(64, cursorY, width - 128, 50, 12);
    ctx!.fill();
    ctx!.stroke();

    ctx!.textBaseline = 'top';
    ctx!.fillStyle = textMuted;
    ctx!.font = 'bold 18px sans-serif';
    ctx!.textAlign = 'left';
    ctx!.fillText('Ngày', 88, cursorY + 15);
    ctx!.textAlign = 'right';
    ctx!.fillText('Chuyến', 530, cursorY + 15);
    ctx!.fillText('Km', 685, cursorY + 15);
    ctx!.fillText('Tổng doanh thu', 875, cursorY + 15);
    ctx!.fillText('Giảm giá', 1020, cursorY + 15);
    ctx!.fillText('Thực nhận', width - 88, cursorY + 15);

    cursorY += 58;
  };

  ensureSpace(140);
  ctx!.textBaseline = 'top';
  ctx!.textAlign = 'left';
  ctx!.fillStyle = textMain;
  ctx!.font = 'bold 26px sans-serif';
  ctx!.fillText('Phần 1 · Số liệu chi tiết theo ngày', 64, cursorY);

  ctx!.textAlign = 'right';
  ctx!.fillStyle = textMuted;
  ctx!.font = '19px sans-serif';
  ctx!.fillText(`${dayItems.length} ngày phát sinh`, width - 64, cursorY + 4);
  cursorY += 42;

  drawDailyTableHeader();

  const sortedDesc = [...dayItems].sort((a, b) =>
    b.dayKey.localeCompare(a.dayKey)
  );
  sortedDesc.forEach((row) => {
    ensureSpace(52, drawDailyTableHeader);

    ctx!.textBaseline = 'top';
    ctx!.textAlign = 'left';
    ctx!.fillStyle = textMain;
    ctx!.font = 'bold 20px sans-serif';
    ctx!.fillText(fitCanvasSingleLine(ctx!, row.dayTitle, 380), 88, cursorY + 10);

    ctx!.textAlign = 'right';
    ctx!.fillStyle = textMuted;
    ctx!.font = '20px sans-serif';
    ctx!.fillText(`${row.receiptCount}`, 530, cursorY + 10);

    ctx!.fillStyle = distanceAccent;
    ctx!.font = 'bold 20px sans-serif';
    ctx!.fillText(`${row.distanceKm.toFixed(1)}`, 685, cursorY + 10);

    ctx!.fillStyle = textMain;
    ctx!.font = '20px sans-serif';
    ctx!.fillText(formatVnd(row.totalBeforeDiscount), 875, cursorY + 10);

    ctx!.fillStyle = row.totalDiscount > 0 ? '#B45309' : textMuted;
    ctx!.font = '20px sans-serif';
    ctx!.fillText(
      row.totalDiscount > 0 ? `-${formatVnd(row.totalDiscount)}` : '0đ',
      1020,
      cursorY + 10
    );

    ctx!.fillStyle = accentDark;
    ctx!.font = 'bold 21px sans-serif';
    ctx!.fillText(formatVnd(row.totalReceived), width - 88, cursorY + 9);

    ctx!.strokeStyle = '#F1F5F9';
    ctx!.lineWidth = 1.5;
    ctx!.beginPath();
    ctx!.moveTo(64, cursorY + 46);
    ctx!.lineTo(width - 64, cursorY + 46);
    ctx!.stroke();

    cursorY += 50;
  });

  // Daily Summary Row
  ensureSpace(76);
  cursorY += 6;
  ctx!.fillStyle = '#F0FDFA';
  ctx!.strokeStyle = '#99F6E4';
  ctx!.lineWidth = 2;
  ctx!.beginPath();
  ctx!.roundRect(64, cursorY, width - 128, 60, 14);
  ctx!.fill();
  ctx!.stroke();

  ctx!.textBaseline = 'top';
  ctx!.textAlign = 'left';
  ctx!.fillStyle = accentDark;
  ctx!.font = 'bold 20px sans-serif';
  ctx!.fillText(
    fitCanvasSingleLine(ctx!, `TỔNG KẾT (${periodLabel})`, 390),
    88,
    cursorY + 19
  );

  ctx!.textAlign = 'right';
  ctx!.fillStyle = textMain;
  ctx!.font = 'bold 20px sans-serif';
  ctx!.fillText(`${summary.tripCount}`, 530, cursorY + 19);

  ctx!.fillStyle = distanceAccent;
  ctx!.fillText(`${summary.totalDistanceKm.toFixed(1)}`, 685, cursorY + 19);

  ctx!.fillStyle = textMain;
  ctx!.fillText(formatVnd(summary.totalBeforeDiscount), 875, cursorY + 19);

  ctx!.fillStyle = summary.totalDiscount > 0 ? '#B45309' : textMuted;
  ctx!.fillText(
    summary.totalDiscount > 0 ? `-${formatVnd(summary.totalDiscount)}` : '0đ',
    1020,
    cursorY + 19
  );

  ctx!.fillStyle = accentDark;
  ctx!.font = 'bold 22px sans-serif';
  ctx!.fillText(formatVnd(summary.totalReceived), width - 88, cursorY + 18);

  cursorY += 86;

  // --- SECTION 2 & 3: PASSENGER STATISTICS & TRIP DETAILS ---
  if (passengerReport) {
    // Section 2 Header
    ensureSpace(190);
    ctx!.fillStyle = '#F0FDFA';
    ctx!.strokeStyle = '#99F6E4';
    ctx!.lineWidth = 2;
    ctx!.beginPath();
    ctx!.roundRect(64, cursorY, width - 128, 68, 16);
    ctx!.fill();
    ctx!.stroke();

    ctx!.textBaseline = 'top';
    ctx!.textAlign = 'left';
    ctx!.fillStyle = accentDark;
    ctx!.font = 'bold 24px sans-serif';
    ctx!.fillText(
      'Phần 2 · Thống kê tổng hợp & đối chiếu người đi',
      88,
      cursorY + 12
    );
    ctx!.fillStyle = textMuted;
    ctx!.font = '17px sans-serif';
    ctx!.fillText(
      `Sắp xếp: ${
        passengerReport.sortBy === 'revenue'
          ? 'Theo tổng doanh thu giảm dần'
          : 'Theo số chuyến giảm dần'
      } · Nguồn: Danh bạ & Lịch sử hóa đơn`,
      88,
      cursorY + 41
    );

    ctx!.textAlign = 'right';
    ctx!.fillStyle = accentDark;
    ctx!.font = 'bold 20px sans-serif';
    ctx!.fillText(
      `${passengerReport.identifiedPassengerCount} người đi · ${passengerReport.totalTrips} chuyến`,
      width - 88,
      cursorY + 23
    );
    cursorY += 84;

    if (
      passengerReport.passengers.length === 0 &&
      !passengerReport.unassignedGroup
    ) {
      ctx!.fillStyle = surface;
      ctx!.strokeStyle = border;
      ctx!.lineWidth = 1.5;
      ctx!.beginPath();
      ctx!.roundRect(64, cursorY, width - 128, 64, 14);
      ctx!.fill();
      ctx!.stroke();
      ctx!.textAlign = 'center';
      ctx!.fillStyle = textMuted;
      ctx!.font = '20px sans-serif';
      ctx!.fillText(
        'Không có thông tin người đi nào trong khoảng thời gian này.',
        width / 2,
        cursorY + 21
      );
      cursorY += 88;
    } else {
      const drawPassengerSummaryHeader = () => {
        ctx!.fillStyle = surface;
        ctx!.strokeStyle = border;
        ctx!.lineWidth = 2;
        ctx!.beginPath();
        ctx!.roundRect(64, cursorY, width - 128, 50, 12);
        ctx!.fill();
        ctx!.stroke();

        ctx!.textBaseline = 'top';
        ctx!.fillStyle = textMuted;
        ctx!.font = 'bold 18px sans-serif';
        ctx!.textAlign = 'left';
        ctx!.fillText('Người đi & Số điện thoại', 88, cursorY + 15);
        ctx!.textAlign = 'right';
        ctx!.fillText('Chuyến (%)', 565, cursorY + 15);
        ctx!.fillText('Km', 685, cursorY + 15);
        ctx!.fillText('Tổng doanh thu', 875, cursorY + 15);
        ctx!.fillText('Giảm giá', 1020, cursorY + 15);
        ctx!.fillText('Thực nhận', width - 88, cursorY + 15);
        cursorY += 58;
      };

      drawPassengerSummaryHeader();

      const summaryRows = passengerReport.unassignedGroup
        ? [...passengerReport.passengers, passengerReport.unassignedGroup]
        : passengerReport.passengers;

      summaryRows.forEach((p, idx) => {
        ensureSpace(74, drawPassengerSummaryHeader);

        const rowTop = cursorY;
        const isUnassigned = p.isUnassigned;

        if (isUnassigned) {
          ctx!.fillStyle = '#F8FAFC';
          ctx!.fillRect(64, rowTop, width - 128, 68);
        }

        ctx!.textBaseline = 'top';
        ctx!.textAlign = 'left';

        const prefix = isUnassigned ? '—' : `#${idx + 1}`;
        ctx!.fillStyle = isUnassigned ? textMuted : accentDark;
        ctx!.font = 'bold 19px sans-serif';
        ctx!.fillText(prefix, 88, rowTop + 11);

        ctx!.fillStyle = isUnassigned ? textMuted : textMain;
        ctx!.font = 'bold 20px sans-serif';
        const titleText = p.isSavedInDirectory || isUnassigned
          ? p.name
          : `${p.name} (Từ hóa đơn)`;
        ctx!.fillText(
          fitCanvasSingleLine(ctx!, titleText, 330),
          132,
          rowTop + 10
        );

        ctx!.fillStyle = textMuted;
        ctx!.font = '17px sans-serif';
        const subContact = isUnassigned
          ? 'Hóa đơn chưa gắn thông tin người đi'
          : p.phone
            ? `SĐT: ${p.phone}${p.note ? ` · ${p.note}` : ''}`
            : p.note
              ? `Ghi chú: ${p.note}`
              : 'Chưa có SĐT';
        ctx!.fillText(
          fitCanvasSingleLine(ctx!, subContact, 330),
          132,
          rowTop + 38
        );

        ctx!.textAlign = 'right';
        ctx!.fillStyle = textMain;
        ctx!.font = 'bold 19px sans-serif';
        ctx!.fillText(
          `${p.tripCount} (${p.tripSharePercent.toFixed(0)}%)`,
          565,
          rowTop + 19
        );

        ctx!.fillStyle = distanceAccent;
        ctx!.font = 'bold 19px sans-serif';
        ctx!.fillText(`${p.totalDistanceKm.toFixed(1)}`, 685, rowTop + 19);

        ctx!.fillStyle = textMain;
        ctx!.font = '19px sans-serif';
        ctx!.fillText(formatVnd(p.grossRevenue), 875, rowTop + 19);

        ctx!.fillStyle = p.discountAmount > 0 ? '#B45309' : textMuted;
        ctx!.fillText(
          p.discountAmount > 0 ? `-${formatVnd(p.discountAmount)}` : '0đ',
          1020,
          rowTop + 19
        );

        ctx!.fillStyle = isUnassigned ? textMain : accentDark;
        ctx!.font = 'bold 21px sans-serif';
        ctx!.fillText(formatVnd(p.netReceived), width - 88, rowTop + 18);

        ctx!.strokeStyle = '#E2E8F0';
        ctx!.lineWidth = 1.5;
        ctx!.beginPath();
        ctx!.moveTo(64, rowTop + 68);
        ctx!.lineTo(width - 64, rowTop + 68);
        ctx!.stroke();

        cursorY += 70;
      });

      // Reconciliation Total Row
      ensureSpace(78);
      cursorY += 6;
      ctx!.fillStyle = '#F0FDFA';
      ctx!.strokeStyle = '#99F6E4';
      ctx!.lineWidth = 2;
      ctx!.beginPath();
      ctx!.roundRect(64, cursorY, width - 128, 58, 14);
      ctx!.fill();
      ctx!.stroke();

      ctx!.textBaseline = 'top';
      ctx!.textAlign = 'left';
      ctx!.fillStyle = accentDark;
      ctx!.font = 'bold 20px sans-serif';
      ctx!.fillText('TỔNG CỘNG ĐỐI CHIẾU', 88, cursorY + 18);

      ctx!.textAlign = 'right';
      ctx!.fillStyle = textMain;
      ctx!.fillText(
        `${passengerReport.totalTrips} (100%)`,
        565,
        cursorY + 18
      );
      ctx!.fillStyle = distanceAccent;
      ctx!.fillText(
        `${passengerReport.totalDistanceKm.toFixed(1)}`,
        685,
        cursorY + 18
      );
      ctx!.fillStyle = textMain;
      ctx!.fillText(
        formatVnd(passengerReport.totalGrossRevenue),
        875,
        cursorY + 18
      );
      ctx!.fillStyle =
        passengerReport.totalDiscountAmount > 0 ? '#B45309' : textMuted;
      ctx!.fillText(
        passengerReport.totalDiscountAmount > 0
          ? `-${formatVnd(passengerReport.totalDiscountAmount)}`
          : '0đ',
        1020,
        cursorY + 18
      );
      ctx!.fillStyle = accentDark;
      ctx!.font = 'bold 22px sans-serif';
      ctx!.fillText(
        formatVnd(passengerReport.totalNetReceived),
        width - 88,
        cursorY + 17
      );

      cursorY += 86;

      // --- SECTION 3: DETAILED RECEIPT LIST PER PASSENGER ---
      if (summaryRows.length > 0) {
        ensureSpace(160);
        ctx!.fillStyle = '#EFF6FF';
        ctx!.strokeStyle = '#BFDBFE';
        ctx!.lineWidth = 2;
        ctx!.beginPath();
        ctx!.roundRect(64, cursorY, width - 128, 64, 16);
        ctx!.fill();
        ctx!.stroke();

        ctx!.textBaseline = 'top';
        ctx!.textAlign = 'left';
        ctx!.fillStyle = '#1E3A8A';
        ctx!.font = 'bold 24px sans-serif';
        ctx!.fillText(
          'Phần 3 · Danh sách hóa đơn & chi tiết chuyến đi theo người đi',
          88,
          cursorY + 11
        );
        ctx!.fillStyle = '#475569';
        ctx!.font = '17px sans-serif';
        ctx!.fillText(
          'Bao gồm ngày giờ từng chuyến, mã hóa đơn, lộ trình đón/trả, cự ly và chi tiết thanh toán',
          88,
          cursorY + 39
        );
        cursorY += 82;

        summaryRows.forEach((p, pIdx) => {
          const drawTripTableHeader = (contLabel?: string) => {
            if (contLabel) {
              ctx!.textBaseline = 'top';
              ctx!.textAlign = 'left';
              ctx!.fillStyle = accentDark;
              ctx!.font = 'bold 19px sans-serif';
              ctx!.fillText(contLabel, 64, cursorY);
              cursorY += 30;
            }

            ctx!.fillStyle = surface;
            ctx!.strokeStyle = border;
            ctx!.lineWidth = 1.5;
            ctx!.beginPath();
            ctx!.roundRect(64, cursorY, width - 128, 42, 10);
            ctx!.fill();
            ctx!.stroke();

            ctx!.textBaseline = 'top';
            ctx!.fillStyle = textMuted;
            ctx!.font = 'bold 16px sans-serif';
            ctx!.textAlign = 'left';
            ctx!.fillText('Ngày giờ', 82, cursorY + 12);
            ctx!.fillText('Mã hóa đơn & Chi tiết chuyến đi', 238, cursorY + 12);
            ctx!.textAlign = 'right';
            ctx!.fillText('Km', 745, cursorY + 12);
            ctx!.fillText('Doanh thu', 905, cursorY + 12);
            ctx!.fillText('Giảm giá', 1030, cursorY + 12);
            ctx!.fillText('Thực nhận', width - 82, cursorY + 12);
            cursorY += 48;
          };

          // Keep passenger card + table header + first trip together on a page
          ensureSpace(220);

          // Passenger Group Card Header
          ctx!.fillStyle = p.isUnassigned ? '#F8FAFC' : '#FFFFFF';
          ctx!.strokeStyle = p.isUnassigned ? border : '#99F6E4';
          ctx!.lineWidth = 2;
          ctx!.beginPath();
          ctx!.roundRect(64, cursorY, width - 128, 74, 14);
          ctx!.fill();
          ctx!.stroke();

          ctx!.textBaseline = 'top';
          ctx!.textAlign = 'left';
          ctx!.fillStyle = p.isUnassigned ? textMuted : accentDark;
          ctx!.font = 'bold 21px sans-serif';
          const headingLeft = p.isUnassigned
            ? p.name
            : `${pIdx + 1}. ${p.name}${
                p.isSavedInDirectory ? '' : ' (Từ hóa đơn)'
              }`;
          ctx!.fillText(
            fitCanvasSingleLine(ctx!, headingLeft, 520),
            84,
            cursorY + 12
          );

          ctx!.fillStyle = textMuted;
          ctx!.font = '17px sans-serif';
          const contactLine = p.isUnassigned
            ? 'Tổng hợp các hóa đơn chưa gắn người đi'
            : `SĐT: ${p.phone || 'Chưa có SĐT'}${
                p.note ? `   ·   Ghi chú: ${p.note}` : ''
              }`;
          ctx!.fillText(
            fitCanvasSingleLine(ctx!, contactLine, 540),
            84,
            cursorY + 42
          );

          ctx!.textAlign = 'right';
          ctx!.fillStyle = textMain;
          ctx!.font = 'bold 19px sans-serif';
          ctx!.fillText(
            `${p.tripCount} chuyến · ${p.totalDistanceKm.toFixed(1)} km · Thực nhận: ${formatVnd(p.netReceived)}`,
            width - 84,
            cursorY + 13
          );
          ctx!.fillStyle = textMuted;
          ctx!.font = '17px sans-serif';
          ctx!.fillText(
            `Tổng doanh thu: ${formatVnd(p.grossRevenue)} · Giảm giá: ${
              p.discountAmount > 0 ? `-${formatVnd(p.discountAmount)}` : '0đ'
            }`,
            width - 84,
            cursorY + 42
          );

          cursorY += 82;
          drawTripTableHeader();

          p.trips.forEach((trip) => {
            ctx!.font = '16px sans-serif';
            const routeText = `${trip.pickup} → ${trip.dropoff}`;
            const routeLines = wrapCanvasTextLines(ctx!, routeText, 420, 2);
            const rowH = routeLines.length > 1 ? 82 : 64;

            ensureSpace(rowH + 6, () =>
              drawTripTableHeader(`${p.name} (tiếp theo)`)
            );

            const rTop = cursorY;
            ctx!.textBaseline = 'top';
            ctx!.textAlign = 'left';

            // Date & time
            ctx!.fillStyle = textMain;
            ctx!.font = 'bold 17px sans-serif';
            ctx!.fillText(trip.dateLabel, 82, rTop + 10);
            ctx!.fillStyle = textMuted;
            ctx!.font = '16px sans-serif';
            ctx!.fillText(trip.timeLabel, 82, rTop + 33);

            // Order ID + Route lines
            ctx!.fillStyle = textMain;
            ctx!.font = 'bold 17px sans-serif';
            ctx!.fillText(
              fitCanvasSingleLine(ctx!, trip.orderId, 420),
              238,
              rTop + 10
            );
            ctx!.fillStyle = textMuted;
            ctx!.font = '16px sans-serif';
            routeLines.forEach((line, lIdx) => {
              ctx!.fillText(line, 238, rTop + 33 + lIdx * 21);
            });

            // Metrics
            ctx!.textAlign = 'right';
            ctx!.fillStyle = distanceAccent;
            ctx!.font = 'bold 17px sans-serif';
            ctx!.fillText(`${trip.distanceKm.toFixed(1)}`, 745, rTop + 14);

            ctx!.fillStyle = textMain;
            ctx!.font = '17px sans-serif';
            ctx!.fillText(formatVnd(trip.grossRevenue), 905, rTop + 14);

            ctx!.fillStyle = trip.discountAmount > 0 ? '#B45309' : textMuted;
            ctx!.fillText(
              trip.discountAmount > 0 ? `-${formatVnd(trip.discountAmount)}` : '0đ',
              1030,
              rTop + 14
            );

            ctx!.fillStyle = accentDark;
            ctx!.font = 'bold 18px sans-serif';
            ctx!.fillText(formatVnd(trip.netReceived), width - 82, rTop + 13);

            ctx!.strokeStyle = '#F1F5F9';
            ctx!.lineWidth = 1.5;
            ctx!.beginPath();
            ctx!.moveTo(64, rTop + rowH);
            ctx!.lineTo(width - 64, rTop + rowH);
            ctx!.stroke();

            cursorY += rowH + 2;
          });

          cursorY += 22;
        });
      }
    }
  }

  // Stamp unified footers with total page count
  const totalPages = pages.length;
  pages.forEach((pg, idx) => {
    const pctx = pg.getContext('2d')!;
    pctx.textBaseline = 'top';
    pctx.textAlign = 'center';
    pctx.fillStyle = textMuted;
    pctx.font = '18px sans-serif';
    pctx.fillText(
      `Báo cáo biểu đồ & chi tiết người đi · E-SMART POS · Trang ${idx + 1}/${totalPages}`,
      width / 2,
      pageHeight - 52
    );
  });

  return pages;
}

function stitchCanvasesVertically(
  pages: HTMLCanvasElement[]
): HTMLCanvasElement {
  if (pages.length === 1) return pages[0];
  const baseWidth = pages[0].width;
  const baseHeight = pages[0].height;
  const totalRawHeight = pages.length * baseHeight;
  const maxSafeHeight = 14000;
  const scale = totalRawHeight > maxSafeHeight ? maxSafeHeight / totalRawHeight : 1;

  const targetW = Math.round(baseWidth * scale);
  const targetH = Math.round(totalRawHeight * scale);
  const combined = document.createElement('canvas');
  combined.width = targetW;
  combined.height = targetH;
  const ctx = combined.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);

  let yOffset = 0;
  pages.forEach((pg, idx) => {
    const drawH = Math.round(pg.height * scale);
    ctx.drawImage(pg, 0, yOffset, targetW, drawH);
    if (idx > 0) {
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(0, yOffset, targetW, 2);
    }
    yOffset += drawH;
  });

  return combined;
}

export async function exportBarChartReport(
  params: BarChartExportParams
): Promise<string> {
  const {
    format,
    chartMode,
    periodLabel,
    dayItems,
    summary,
    passengerReport,
    sortBy = 'trips',
    activePassengerFilterName,
  } = params;
  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `bao-cao-bieu-do-nguoi-di-${stamp}.${format}`;
  const bridge = getAndroidBridge();

  if (format === 'csv') {
    if (!passengerReport) {
      throw new Error('Không có dữ liệu người đi để xuất Excel/CSV.');
    }
    const csvString = buildBarChartPassengerCsv({
      periodLabel,
      chartModeLabel: BAR_MODE_TITLES[chartMode],
      sortBy,
      exportedAtText: new Date().toLocaleString('vi-VN'),
      dayItems: dayItems.map((d) => ({
        dayTitle: d.dayTitle,
        receiptCount: d.receiptCount,
        distanceKm: d.distanceKm,
        totalBeforeDiscount: d.totalBeforeDiscount,
        totalDiscount: d.totalDiscount,
        totalReceived: d.totalReceived,
      })),
      summary,
      passengerReport,
      activePassengerFilterName,
    });

    const csvBlob = new Blob([csvString], {
      type: 'text/csv;charset=utf-8;',
    });

    if (bridge) {
      const base64 = await blobToBase64(csvBlob);
      if (bridge.saveFileToDevice) {
        const res =
          bridge.saveFileToDevice(
            base64,
            fileName,
            'text/csv',
            'E-SMART_POS/Reports'
          ) || '';
        if (res.startsWith('OK:')) {
          return `Đã lưu báo cáo Excel/CSV (${fileName}) vào thiết bị (${res.slice(3).trim()}).`;
        }
        if (res === 'PERMISSION_REQUIRED') {
          throw new Error(
            'Đã gửi yêu cầu cấp quyền bộ nhớ Android. Vui lòng chọn "Cho phép" rồi xuất lại.'
          );
        }
      }
      if (bridge.shareFileWithStatus) {
        if (
          bridge.shareFileWithStatus(
            base64,
            fileName,
            'text/csv',
            'file',
            'Báo cáo biểu đồ & người đi E-SMART POS',
            `Báo cáo ${periodLabel}`
          ) === 'OK'
        ) {
          return `Đã xuất tệp Excel/CSV (${fileName}) qua trình lưu / chia sẻ Android.`;
        }
      }
    }

    triggerDownloadBlob(csvBlob, fileName);
    return `Đã tải báo cáo Excel/CSV (${fileName}) xuống thiết bị.`;
  }

  const pageCanvases = renderBarChartReportPages(params);

  if (format === 'png') {
    const stitchedCanvas = stitchCanvasesVertically(pageCanvases);
    const blob = await new Promise<Blob>((resolve, reject) => {
      stitchedCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Không thể tạo ảnh PNG.'))),
        'image/png'
      );
    });

    if (bridge) {
      const base64 = await blobToBase64(blob);
      if (bridge.saveFileToDevice) {
        const res =
          bridge.saveFileToDevice(
            base64,
            fileName,
            'image/png',
            'E-SMART_POS/Reports'
          ) || '';
        if (res.startsWith('OK:')) {
          return `Đã lưu ảnh PNG (${fileName}) vào thiết bị (${res.slice(3).trim()}).`;
        }
        if (res === 'PERMISSION_REQUIRED') {
          throw new Error(
            'Đã gửi yêu cầu cấp quyền bộ nhớ Android. Vui lòng chọn "Cho phép" rồi xuất lại.'
          );
        }
      }
      if (bridge.savePngToDevice) {
        const res = bridge.savePngToDevice(base64, fileName) || '';
        if (res.startsWith('OK:')) {
          return `Đã lưu ảnh PNG (${fileName}) vào thiết bị (${res.slice(3).trim()}).`;
        }
        if (res === 'PERMISSION_REQUIRED') {
          throw new Error(
            'Đã gửi yêu cầu cấp quyền bộ nhớ Android. Vui lòng chọn "Cho phép" rồi xuất lại.'
          );
        }
      }
      if (bridge.savePngBase64 && bridge.savePngBase64(base64, fileName)) {
        return `Đã lưu ảnh PNG (${fileName}) vào bộ nhớ thiết bị.`;
      }
      if (bridge.shareFileWithStatus) {
        if (
          bridge.shareFileWithStatus(
            base64,
            fileName,
            'image/png',
            'file',
            'Báo cáo biểu đồ & người đi E-SMART POS',
            `Báo cáo ${periodLabel}`
          ) === 'OK'
        ) {
          return `Đã mở trình lưu / chia sẻ ảnh PNG (${fileName}).`;
        }
      }
      if (
        bridge.sharePngBase64 &&
        bridge.sharePngBase64(
          base64,
          fileName,
          'file',
          'Báo cáo biểu đồ & người đi E-SMART POS',
          `Báo cáo ${periodLabel}`
        )
      ) {
        return `Đã mở trình lưu / chia sẻ ảnh PNG (${fileName}).`;
      }
    }

    triggerDownloadBlob(blob, fileName);
    return `Đã tải ảnh PNG (${fileName}) xuống thiết bị.`;
  }

  // Multi-page PDF export (100% offline A4 PDF v1.4)
  const pdfPages: Array<{
    jpegBytes: Uint8Array;
    imgWidth: number;
    imgHeight: number;
  }> = [];

  for (const pageCanvas of pageCanvases) {
    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      pageCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Không thể tạo dữ liệu PDF.'))),
        'image/jpeg',
        0.9
      );
    });
    const jpegBuffer = await jpegBlob.arrayBuffer();
    pdfPages.push({
      jpegBytes: new Uint8Array(jpegBuffer),
      imgWidth: pageCanvas.width,
      imgHeight: pageCanvas.height,
    });
  }

  const pdfBlob = buildMultiPagePdfFromJpegPages(pdfPages);

  if (bridge) {
    const base64 = await blobToBase64(pdfBlob);
    if (bridge.saveFileToDevice) {
      const res =
        bridge.saveFileToDevice(
          base64,
          fileName,
          'application/pdf',
          'E-SMART_POS/Reports'
        ) || '';
      if (res.startsWith('OK:')) {
        return `Đã lưu báo cáo PDF (${fileName}) vào thiết bị (${res.slice(3).trim()}).`;
      }
      if (res === 'PERMISSION_REQUIRED') {
        throw new Error(
          'Đã gửi yêu cầu cấp quyền bộ nhớ Android. Vui lòng chọn "Cho phép" rồi xuất lại.'
        );
      }
    }
    if (bridge.shareFileWithStatus) {
      if (
        bridge.shareFileWithStatus(
          base64,
          fileName,
          'application/pdf',
          'file',
          'Báo cáo PDF E-SMART POS',
          `Báo cáo biểu đồ & người đi (${periodLabel})`
        ) === 'OK'
      ) {
        return `Đã xuất tệp PDF (${fileName}) qua trình lưu / chia sẻ Android.`;
      }
    }
    if (
      bridge.sharePngBase64 &&
      bridge.sharePngBase64(
        base64,
        fileName,
        'file',
        'Báo cáo PDF E-SMART POS',
        `Báo cáo biểu đồ & người đi (${periodLabel})`
      )
    ) {
      return `Đã xuất tệp PDF (${fileName}) qua trình lưu / chia sẻ Android.`;
    }
  }

  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
    share?: (data?: ShareData) => Promise<void>;
  };
  if (typeof nav.share === 'function') {
    const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });
    if (typeof nav.canShare === 'function' && nav.canShare({ files: [pdfFile] })) {
      try {
        await nav.share({
          title: 'Báo cáo biểu đồ & người đi E-SMART POS',
          text: `Báo cáo (${periodLabel})`,
          files: [pdfFile],
        });
        return `Đã chia sẻ / lưu tệp PDF (${fileName}).`;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return 'Đã hủy chia sẻ tệp PDF.';
        }
      }
    }
  }

  triggerDownloadBlob(pdfBlob, fileName);
  return `Đã tải tệp PDF (${fileName}) xuống thiết bị.`;
}
