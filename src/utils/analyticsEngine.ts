import { ReceiptData, ReceiptSource } from '../types/receipt';
import { BRAND_COLORS, BRAND_NAME, drawBrandEmblemOnCanvas } from './brandLogo';
import { getAndroidBridge } from './thermalPrinter';
import { parseVndAmount } from './vietqr';

export type AnalyticsPeriod = 'day' | 'week' | 'month' | 'year' | 'all' | 'custom';
export type AnalyticsDimension =
  | 'revenue_structure'
  | 'shift'
  | 'distance'
  | 'source';
export type AnalyticsMetric = 'amount' | 'count';
export type ChartStyle = 'donut' | 'pie';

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
 * Builds a minimal, standards-compliant single-page A4 PDF (v1.4)
 * embedding a high-DPI JPEG image XObject via /DCTDecode.
 * Works 100% offline with zero external libraries.
 */
function buildPdfFromJpegBytes(
  jpegBytes: Uint8Array,
  imgWidth: number,
  imgHeight: number
): Blob {
  // A4 portrait dimensions in points (72 dpi): 595.28 x 841.89
  const pageW = 595;
  const pageH = 842;
  const margin = 24;
  const availW = pageW - margin * 2;
  const availH = pageH - margin * 2;
  const scale = Math.min(availW / imgWidth, availH / imgHeight);
  const drawW = (imgWidth * scale).toFixed(2);
  const drawH = (imgHeight * scale).toFixed(2);
  const drawX = ((pageW - Number(drawW)) / 2).toFixed(2);
  const drawY = ((pageH - Number(drawH)) / 2).toFixed(2);

  const enc = new TextEncoder();
  const contentStr = `q\n${drawW} 0 0 ${drawH} ${drawX} ${drawY} cm\n/Im0 Do\nQ\n`;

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

  offsets.push(byteLen);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  offsets.push(byteLen);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  offsets.push(byteLen);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgWidth} /Height ${imgHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  offsets.push(byteLen);
  pushStr(
    `5 0 obj\n<< /Length ${contentStr.length} >>\nstream\n${contentStr}endstream\nendobj\n`
  );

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

    if (bridge?.savePngBase64) {
      const base64 = await blobToBase64(blob);
      if (bridge.savePngBase64(base64, fileName)) {
        return `Đã lưu báo cáo PNG (${fileName}) vào bộ nhớ thiết bị.`;
      }
    }
    if (bridge?.sharePngBase64) {
      const base64 = await blobToBase64(blob);
      if (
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

  if (bridge?.sharePngBase64) {
    const base64 = await blobToBase64(pdfBlob);
    if (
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
