import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronRight,
  DollarSign,
  Download,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  RefreshCw,
  ShoppingBag,
  X,
} from 'lucide-react';
import { ReceiptData } from '../types/receipt';
import {
  AnalyticsDimension,
  AnalyticsGroupItem,
  AnalyticsMetric,
  AnalyticsPeriod,
  ChartStyle,
  computePieAnalytics,
  exportAnalyticsReport,
  formatVnd,
  formatVndCompact,
  getDefaultCustomDates,
  parseDistanceKm,
} from '../utils/analyticsEngine';

interface PieAnalyticsDashboardProps {
  history: ReceiptData[];
  onSelectReceipt?: (item: ReceiptData) => void;
  onNavigateCreate?: () => void;
}

function polarToCartesian(
  cx: number,
  cy: number,
  r: number,
  angleDeg: number
): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describePieOrDonutSlice(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const sweep = endAngle - startAngle;
  if (sweep >= 359.99) {
    const p1 = polarToCartesian(cx, cy, outerR, 0);
    const p2 = polarToCartesian(cx, cy, outerR, 180);
    if (innerR <= 0) {
      return [
        `M ${p1.x} ${p1.y}`,
        `A ${outerR} ${outerR} 0 1 1 ${p2.x} ${p2.y}`,
        `A ${outerR} ${outerR} 0 1 1 ${p1.x} ${p1.y}`,
        'Z',
      ].join(' ');
    }
    const i1 = polarToCartesian(cx, cy, innerR, 0);
    const i2 = polarToCartesian(cx, cy, innerR, 180);
    return [
      `M ${p1.x} ${p1.y}`,
      `A ${outerR} ${outerR} 0 1 1 ${p2.x} ${p2.y}`,
      `A ${outerR} ${outerR} 0 1 1 ${p1.x} ${p1.y}`,
      `M ${i1.x} ${i1.y}`,
      `A ${innerR} ${innerR} 0 1 0 ${i2.x} ${i2.y}`,
      `A ${innerR} ${innerR} 0 1 0 ${i1.x} ${i1.y}`,
      'Z',
    ].join(' ');
  }

  const largeArc = sweep > 180 ? 1 : 0;
  const outerStart = polarToCartesian(cx, cy, outerR, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerR, endAngle);

  if (innerR <= 0) {
    return [
      `M ${cx} ${cy}`,
      `L ${outerStart.x} ${outerStart.y}`,
      `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
      'Z',
    ].join(' ');
  }

  const innerStart = polarToCartesian(cx, cy, innerR, startAngle);
  const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);
  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y}`,
    'Z',
  ].join(' ');
}

const PERIOD_OPTIONS: Array<{ id: AnalyticsPeriod; label: string }> = [
  { id: 'day', label: 'Ngày' },
  { id: 'week', label: 'Tuần' },
  { id: 'month', label: 'Tháng' },
  { id: 'year', label: 'Năm' },
  { id: 'all', label: 'Tất cả' },
  { id: 'custom', label: 'Tùy chỉnh' },
];

const DIMENSION_OPTIONS: Array<{ id: AnalyticsDimension; label: string }> = [
  { id: 'revenue_structure', label: 'Cơ cấu thu' },
  { id: 'shift', label: 'Khung giờ' },
  { id: 'distance', label: 'Cự ly' },
  { id: 'source', label: 'Nguồn tạo' },
];

export const PieAnalyticsDashboard: React.FC<PieAnalyticsDashboardProps> = ({
  history,
  onSelectReceipt,
  onNavigateCreate,
}) => {
  const defaultCustom = useMemo(() => getDefaultCustomDates(), []);

  const [chartStyle, setChartStyle] = useState<ChartStyle>('donut');
  const [period, setPeriod] = useState<AnalyticsPeriod>('all');
  const [customStart, setCustomStart] = useState<string>(defaultCustom.start);
  const [customEnd, setCustomEnd] = useState<string>(defaultCustom.end);
  const [dimension, setDimension] =
    useState<AnalyticsDimension>('revenue_structure');
  const [metric, setMetric] = useState<AnalyticsMetric>('amount');
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [selectedSliceId, setSelectedSliceId] = useState<string | null>(null);
  const [hoveredSliceId, setHoveredSliceId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date>(() => new Date());
  const [isSpinning, setIsSpinning] = useState(false);
  const [exportState, setExportState] = useState<'png' | 'pdf' | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleChangeDimension = (nextDim: AnalyticsDimension) => {
    setDimension(nextDim);
    setHiddenIds([]);
    setSelectedSliceId(null);
    setHoveredSliceId(null);
  };

  const snapshot = useMemo(
    () =>
      computePieAnalytics({
        history,
        period,
        customStart,
        customEnd,
        dimension,
        metric,
        hiddenIds,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      history,
      period,
      customStart,
      customEnd,
      dimension,
      metric,
      hiddenIds,
      refreshTick,
    ]
  );

  const activeGroup: AnalyticsGroupItem | null = useMemo(() => {
    const targetId = hoveredSliceId || selectedSliceId;
    if (!targetId) return null;
    return snapshot.visibleGroups.find((g) => g.id === targetId) || null;
  }, [hoveredSliceId, selectedSliceId, snapshot.visibleGroups]);

  const lockedGroup: AnalyticsGroupItem | null = useMemo(() => {
    if (!selectedSliceId) return null;
    return snapshot.visibleGroups.find((g) => g.id === selectedSliceId) || null;
  }, [selectedSliceId, snapshot.visibleGroups]);

  const sliceGeometry = useMemo(() => {
    const cx = 140;
    const cy = 140;
    const outerR = 110;
    const innerR = chartStyle === 'donut' ? 66 : 0;

    let currentAngle = 0;
    return snapshot.visibleGroups.map((group) => {
      const sweep = (group.percent / 100) * 360;
      const startAngle = currentAngle;
      const endAngle = currentAngle + sweep;
      const midAngle = startAngle + sweep / 2;
      currentAngle = endAngle;

      const labelR = innerR > 0 ? (outerR + innerR) / 2 : outerR * 0.6;
      const labelPos = polarToCartesian(cx, cy, labelR, midAngle);
      const pathD = describePieOrDonutSlice(
        cx,
        cy,
        outerR,
        innerR,
        startAngle,
        endAngle
      );

      return {
        group,
        pathD,
        labelPos,
        sweep,
      };
    });
  }, [snapshot.visibleGroups, chartStyle]);

  const handleToggleGroupVisibility = (groupId: string) => {
    setHiddenIds((prev) => {
      const exists = prev.includes(groupId);
      const next = exists
        ? prev.filter((id) => id !== groupId)
        : [...prev, groupId];
      if (!exists && selectedSliceId === groupId) {
        setSelectedSliceId(null);
      }
      return next;
    });
  };

  const handleRefresh = () => {
    setIsSpinning(true);
    setRefreshTick((t) => t + 1);
    setLastRefreshedAt(new Date());
    window.setTimeout(() => setIsSpinning(false), 400);
  };

  const handleExport = async (format: 'png' | 'pdf') => {
    if (snapshot.visibleGroups.length === 0) {
      setExportError('Chưa có dữ liệu hiển thị để xuất báo cáo.');
      return;
    }
    setExportError(null);
    setExportMessage(null);
    setExportState(format);
    try {
      const msg = await exportAnalyticsReport({
        format,
        snapshot,
        chartStyle,
        isDark: false,
      });
      setExportMessage(msg);
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : 'Không thể xuất báo cáo trên thiết bị này.'
      );
    } finally {
      setExportState(null);
    }
  };

  const refreshedTimeLabel = `${String(lastRefreshedAt.getHours()).padStart(
    2,
    '0'
  )}:${String(lastRefreshedAt.getMinutes()).padStart(2, '0')}`;

  return (
    <div className="space-y-4">
      {/* 1. Nhóm Tab thời gian (Capsule style, horizontal scroll) */}
      <div className="bg-slate-100/90 p-1.5 rounded-2xl flex items-center gap-1.5 overflow-x-auto no-scrollbar border border-slate-200/70">
        {PERIOD_OPTIONS.map((opt) => {
          const isActive = period === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setPeriod(opt.id);
                setSelectedSliceId(null);
              }}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap transition-all shrink-0 ${
                isActive
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {period === 'custom' && (
        <div className="grid grid-cols-2 gap-2 bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              Từ ngày
            </span>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              Đến ngày
            </span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </label>
        </div>
      )}

      {/* 2. Nhóm Tab phân tích (Independent horizontal scrollable pills) */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {DIMENSION_OPTIONS.map((dim) => {
          const isActive = dimension === dim.id;
          return (
            <button
              key={dim.id}
              type="button"
              onClick={() => handleChangeDimension(dim.id)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all shrink-0 ${
                isActive
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {dim.label}
            </button>
          );
        })}
      </div>

      {/* 3. Nhóm chỉ số thống kê (Statistics Cards - 2 Cards side-by-side iOS style) */}
      <div className="grid grid-cols-2 gap-3">
        {/* Thẻ 1: Giá trị (đ) */}
        <button
          type="button"
          onClick={() => setMetric('amount')}
          className={`p-4 rounded-[20px] border text-left transition-all ${
            metric === 'amount'
              ? 'bg-white border-teal-600 shadow-md ring-2 ring-teal-600/10'
              : 'bg-white/80 border-slate-200 shadow-xs hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs font-medium text-slate-500 truncate">
              Giá trị
            </span>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <DollarSign className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <div className="text-base sm:text-2xl font-bold text-slate-900 tracking-tight tabular-nums mt-2 truncate">
            {formatVnd(snapshot.totalVisibleAmountVnd)}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5 truncate">
            {snapshot.periodLabel}
          </div>
        </button>

        {/* Thẻ 2: Số chuyến */}
        <button
          type="button"
          onClick={() => setMetric('count')}
          className={`p-3.5 sm:p-4 rounded-[20px] border text-left transition-all min-w-0 ${
            metric === 'count'
              ? 'bg-white border-slate-900 shadow-md ring-2 ring-slate-900/10'
              : 'bg-white/80 border-slate-200 shadow-xs hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs font-medium text-slate-500 truncate">
              Số chuyến
            </span>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
          </div>
          <div className="text-base sm:text-2xl font-bold text-slate-900 tracking-tight tabular-nums mt-2 truncate">
            {snapshot.totalVisibleCount}{' '}
            <span className="text-xs font-medium text-slate-500">chuyến</span>
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5 truncate">
            {snapshot.totalVisibleDistanceKm.toFixed(1)} km
          </div>
        </button>
      </div>

      {/* Main Dashboard Card (Chart + Legend + Detail) */}
      <div className="bg-white rounded-[24px] border border-slate-200 shadow-xs overflow-hidden">
        {/* Card Header & Chart Style toggle */}
        <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-slate-900 truncate">
              Tỷ trọng chi tiết
            </h4>
            <p className="text-[11px] text-slate-500 tabular-nums truncate">
              Cập nhật {refreshedTimeLabel}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-100 border border-slate-200/80">
              <button
                type="button"
                onClick={() => setChartStyle('donut')}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                  chartStyle === 'donut'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Donut
              </button>
              <button
                type="button"
                onClick={() => setChartStyle('pie')}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                  chartStyle === 'pie'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Tròn
              </button>
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              title="Làm mới"
              aria-label="Làm mới"
              className="min-h-[34px] min-w-[34px] p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors flex items-center justify-center"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-600 ${
                  isSpinning ? 'animate-spin' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {history.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <ShoppingBag className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-800">
              Chưa có dữ liệu chuyến xe nào
            </p>
            {onNavigateCreate && (
              <button
                type="button"
                onClick={onNavigateCreate}
                className="min-h-[40px] px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <span>Tạo biên lai ngay</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        ) : snapshot.filteredReceipts.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-xs font-medium text-slate-600">
              Không có dữ liệu trong khoảng thời gian đã chọn.
            </p>
            <button
              type="button"
              onClick={() => setPeriod('all')}
              className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Xem toàn bộ thời gian
            </button>
          </div>
        ) : (
          <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            {/* Chart Column */}
            <div className="lg:col-span-5 flex flex-col items-center">
              {snapshot.visibleGroups.length === 0 ? (
                <div className="w-[200px] h-[200px] rounded-full border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-center p-3">
                  <EyeOff className="w-5 h-5 text-slate-400 mb-1" />
                  <p className="text-[11px] text-slate-500">
                    Tất cả các nhóm đang ẩn.
                  </p>
                </div>
              ) : (
                <div className="relative w-full max-w-[240px] aspect-square">
                  <svg
                    viewBox="0 0 280 280"
                    className="w-full h-full select-none overflow-visible"
                    role="img"
                    aria-label="Biểu đồ phân tích"
                    onMouseLeave={() => setHoveredSliceId(null)}
                  >
                    {sliceGeometry.map(({ group, pathD, labelPos, sweep }) => {
                      const isSelected = selectedSliceId === group.id;
                      const isHovered = hoveredSliceId === group.id;
                      const isActive = isSelected || isHovered;
                      const hasFocus =
                        selectedSliceId !== null || hoveredSliceId !== null;

                      return (
                        <g
                          key={group.id}
                          className="cursor-pointer"
                          style={{
                            transform: isActive ? 'scale(1.04)' : 'scale(1)',
                            transformOrigin: '140px 140px',
                            opacity: hasFocus && !isActive ? 0.5 : 1,
                            transition:
                              'transform 180ms ease, opacity 150ms ease',
                          }}
                          onMouseEnter={() => setHoveredSliceId(group.id)}
                          onClick={() =>
                            setSelectedSliceId((prev) =>
                              prev === group.id ? null : group.id
                            )
                          }
                        >
                          <path
                            d={pathD}
                            fill={group.color}
                            stroke="#FFFFFF"
                            strokeWidth={isActive ? 3 : 2}
                          />
                          {group.percent >= 8 && sweep > 24 && (
                            <text
                              x={labelPos.x}
                              y={labelPos.y}
                              textAnchor="middle"
                              dominantBaseline="central"
                              className="text-[10px] font-bold fill-white pointer-events-none tabular-nums"
                            >
                              {group.percent.toFixed(0)}%
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>

                  {chartStyle === 'donut' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-10 text-center">
                      <span className="text-[10px] font-medium text-slate-400 truncate max-w-[100px]">
                        {activeGroup ? activeGroup.shortLabel : 'Tổng'}
                      </span>
                      <span className="text-sm font-bold text-slate-900 tabular-nums leading-tight mt-0.5 truncate max-w-[110px]">
                        {activeGroup
                          ? metric === 'amount'
                            ? formatVndCompact(activeGroup.value)
                            : `${activeGroup.value} chuyến`
                          : metric === 'amount'
                            ? formatVndCompact(snapshot.totalVisibleValue)
                            : `${snapshot.totalVisibleValue} chuyến`}
                      </span>
                      <span className="text-[10px] font-semibold text-teal-700 tabular-nums mt-0.5">
                        {activeGroup
                          ? `${activeGroup.percent.toFixed(1)}%`
                          : `${snapshot.totalVisibleCount} chuyến`}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Legend Column */}
            <div className="lg:col-span-7 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700 pb-1.5 border-b border-slate-100">
                <span>Danh sách nhóm ({snapshot.allGroups.length})</span>
                {hiddenIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setHiddenIds([])}
                    className="min-h-[30px] px-2 rounded-md text-[11px] text-teal-700 hover:bg-teal-50"
                  >
                    Hiện tất cả ({hiddenIds.length})
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100 max-h-[220px] overflow-y-auto pr-1">
                {snapshot.allGroups.map((group) => {
                  const isHidden = hiddenIds.includes(group.id);
                  const visibleItem = snapshot.visibleGroups.find(
                    (v) => v.id === group.id
                  );
                  const displayPercent = isHidden
                    ? 0
                    : visibleItem?.percent ?? group.percent;
                  const isSelected = selectedSliceId === group.id;

                  return (
                    <div
                      key={group.id}
                      className={`flex items-center justify-between gap-2 py-2 px-2 rounded-xl transition-colors ${
                        isSelected
                          ? 'bg-slate-100/80 font-medium'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isHidden}
                        onClick={() =>
                          setSelectedSliceId((prev) =>
                            prev === group.id ? null : group.id
                          )
                        }
                        onMouseEnter={() =>
                          !isHidden && setHoveredSliceId(group.id)
                        }
                        onMouseLeave={() => setHoveredSliceId(null)}
                        className="flex-1 min-w-0 min-h-[38px] flex items-center justify-between gap-2 text-left disabled:opacity-40"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: group.color }}
                          />
                          <div className="min-w-0">
                            <div
                              className={`text-xs font-semibold truncate ${
                                isHidden
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-900'
                              }`}
                            >
                              {group.label}
                            </div>
                            <div className="text-[10px] text-slate-500 tabular-nums">
                              {group.tripCount} chuyến · {formatVnd(group.amountVnd)}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0 tabular-nums">
                          <div className="text-xs font-bold text-slate-900">
                            {isHidden ? 'Ẩn' : `${displayPercent.toFixed(1)}%`}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleGroupVisibility(group.id)}
                        aria-label={isHidden ? 'Hiện nhóm' : 'Ẩn nhóm'}
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-200/60 transition-colors shrink-0"
                      >
                        {isHidden ? (
                          <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Selected Slice Detail Drawer */}
        {lockedGroup && (
          <div className="border-t border-slate-100 bg-slate-50 p-3.5 sm:px-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: lockedGroup.color }}
                />
                <span className="text-xs font-bold text-slate-900 truncate">
                  {lockedGroup.label} ({lockedGroup.percent.toFixed(1)}% ·{' '}
                  {formatVnd(lockedGroup.amountVnd)})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSliceId(null)}
                aria-label="Đóng chi tiết"
                className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {lockedGroup.receipts.length > 0 && (
              <div className="divide-y divide-slate-200/60 border-t border-slate-200/60">
                {lockedGroup.receipts.slice(0, 3).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onSelectReceipt?.(r)}
                    className="w-full min-h-[42px] py-1.5 flex items-center justify-between gap-2 text-left hover:bg-slate-200/50 px-1 rounded-lg transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {r.order_id || 'Chưa có mã chuyến'}
                      </div>
                      <div className="text-[10px] text-slate-500 tabular-nums truncate">
                        {r.printed_at} · {parseDistanceKm(r.distance_display).toFixed(1)} km
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-xs font-bold text-teal-700 tabular-nums">
                        {r.total_pay_display}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Export Footer Bar */}
        <div className="px-4 py-3 sm:px-5 bg-slate-50 border-t border-slate-100 space-y-2">
          {exportError && (
            <div className="text-xs text-rose-700 font-medium flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{exportError}</span>
            </div>
          )}
          {exportMessage && (
            <div className="text-xs text-teal-700 font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{exportMessage}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500 truncate">
              Xuất báo cáo
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={exportState !== null}
                onClick={() => handleExport('png')}
                title="Lưu ảnh PNG"
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                {exportState === 'png' ? (
                  <Loader2 className="w-3.5 h-3.5 text-teal-700 shrink-0 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                )}
                <span>PNG</span>
              </button>
              <button
                type="button"
                disabled={exportState !== null}
                onClick={() => handleExport('pdf')}
                title="Xuất PDF"
                className="min-h-[38px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                {exportState === 'pdf' ? (
                  <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>PDF</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
