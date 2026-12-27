import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  type AppIconComponent,
  IconAllTime,
  IconBarChart,
  IconCalendar,
  IconCalendarDay,
  IconCalendarRange,
  IconCalendarWeek,
  IconCalendarYear,
  IconCar,
  IconChevronDown,
  IconClock,
  IconClose,
  IconDollar,
  IconDownload,
  IconFileImage,
  IconFileText,
  IconFlag,
  IconLoading,
  IconLocation,
  IconMap,
  IconPhone,
  IconRevenue,
  IconSale,
  IconTile,
  IconTrend,
  IconTrips,
  IconUser,
  IconUsers,
} from './AppIcons';
import { PassengerEntry, ReceiptData } from '../types/receipt';
import {
  BarChartDayItem,
  BarChartMode,
  BarChartPeriod,
  exportBarChartReport,
  formatVnd,
} from '../utils/analyticsEngine';
import {
  buildPassengerReportSummary,
  PassengerReportSortBy,
} from '../utils/passengerReport';
import { AppPopup } from './ui/AppPopup';

export interface DaySummary {
  dayKey: string;
  dateDisplay: string;
  dayTitle: string;
  receipts: ReceiptData[];
  totalReceived: number;
  totalDiscount: number;
  totalBeforeDiscount: number;
  totalDistanceKm: number;
}

interface RevenueChartProps {
  dailyGroups: DaySummary[];
  passengers?: PassengerEntry[];
  onSelectDay?: (dayKey: string) => void;
  activeDayKey?: string | null;
  period: BarChartPeriod;
  onChangePeriod: (period: BarChartPeriod) => void;
  customStart?: string;
  customEnd?: string;
  onChangeCustomStart?: (value: string) => void;
  onChangeCustomEnd?: (value: string) => void;
  periodLabel: string;
  totalSummary: {
    totalReceived: number;
    totalDiscount: number;
    totalBeforeDiscount: number;
    tripCount: number;
    totalDistanceKm: number;
  };
  passengerCount?: number;
  activePassengerFilter?: { id?: string; name: string } | null;
  onOpenPassengerDirectory?: () => void;
  onClearPassengerFilter?: () => void;
}

const PERIOD_OPTIONS: {
  id: BarChartPeriod;
  label: string;
  Icon: AppIconComponent;
}[] = [
  { id: 'day', label: 'Ngày', Icon: IconCalendarDay },
  { id: 'week', label: 'Tuần', Icon: IconCalendarWeek },
  { id: 'month', label: 'Tháng', Icon: IconCalendar },
  { id: 'year', label: 'Năm', Icon: IconCalendarYear },
  { id: 'all', label: 'Tất cả', Icon: IconAllTime },
  { id: 'custom', label: 'Tùy chỉnh', Icon: IconCalendarRange },
];

function formatVndShort(amount: number): string {
  if (amount >= 1e9) return `${(amount / 1e9).toFixed(1)}B`;
  if (amount >= 1e6) return `${(amount / 1e6).toFixed(1)}tr`;
  if (amount >= 1e3) return `${Math.round(amount / 1e3)}k`;
  return `${Math.round(amount)}đ`;
}

function formatKmAxis(km: number): string {
  if (km >= 100) return `${Math.round(km)}km`;
  return `${km.toFixed(1)}km`;
}

export const RevenueChart: React.FC<RevenueChartProps> = ({
  dailyGroups,
  passengers = [],
  onSelectDay,
  activeDayKey,
  period,
  onChangePeriod,
  customStart = '',
  customEnd = '',
  onChangeCustomStart,
  onChangeCustomEnd,
  periodLabel,
  totalSummary,
  passengerCount = 0,
  activePassengerFilter = null,
  onOpenPassengerDirectory,
  onClearPassengerFilter,
}) => {
  const [chartMode, setChartMode] = useState<BarChartMode>('revenue');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [passengerSortBy, setPassengerSortBy] =
    useState<PassengerReportSortBy>('trips');
  const [expandedPassengerKeys, setExpandedPassengerKeys] = useState<
    Set<string>
  >(() => new Set());
  const [exportingFormat, setExportingFormat] = useState<
    'png' | 'pdf' | 'csv' | null
  >(null);
  const [exportFeedback, setExportFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [periodTip, setPeriodTip] = useState<{
    id: BarChartPeriod;
    label: string;
  } | null>(null);
  const periodTipTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (periodTipTimerRef.current !== null) {
        window.clearTimeout(periodTipTimerRef.current);
      }
    };
  }, []);

  const handleSelectPeriod = (opt: (typeof PERIOD_OPTIONS)[number]) => {
    onChangePeriod(opt.id);
    setPeriodTip({ id: opt.id, label: opt.label });
    if (periodTipTimerRef.current !== null) {
      window.clearTimeout(periodTipTimerRef.current);
    }
    periodTipTimerRef.current = window.setTimeout(() => {
      setPeriodTip(null);
      periodTipTimerRef.current = null;
    }, 1500);
  };

  // Sort chronological for chart (oldest to newest left-to-right)
  const sortedData = useMemo(
    () => [...dailyGroups].sort((a, b) => a.dayKey.localeCompare(b.dayKey)),
    [dailyGroups]
  );

  // Synchronized receipts inside active chart scope
  const scopedReceipts = useMemo(
    () => sortedData.flatMap((d) => d.receipts),
    [sortedData]
  );

  const passengerReport = useMemo(
    () =>
      buildPassengerReportSummary(
        scopedReceipts,
        passengers,
        passengerSortBy
      ),
    [scopedReceipts, passengers, passengerSortBy]
  );

  const toggleReportPassengerExpanded = (key: string) => {
    setExpandedPassengerKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const handleExport = async (format: 'png' | 'pdf' | 'csv') => {
    if (sortedData.length === 0 || exportingFormat) return;
    setExportingFormat(format);
    setExportFeedback(null);

    try {
      const dayItems: BarChartDayItem[] = sortedData.map((d) => ({
        dayKey: d.dayKey,
        dateDisplay: d.dateDisplay,
        dayTitle: d.dayTitle,
        receiptCount: d.receipts.length,
        distanceKm: d.totalDistanceKm,
        totalReceived: d.totalReceived,
        totalDiscount: d.totalDiscount,
        totalBeforeDiscount: d.totalBeforeDiscount,
      }));

      const message = await exportBarChartReport({
        format,
        chartMode,
        periodLabel,
        dayItems,
        summary: totalSummary,
        passengerReport,
        sortBy: passengerSortBy,
        activePassengerFilterName: activePassengerFilter?.name || null,
      });
      setExportMenuOpen(false);
      setExportFeedback({ type: 'success', text: message });
    } catch (err) {
      setExportMenuOpen(false);
      setExportFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Không thể xuất báo cáo. Vui lòng thử lại.',
      });
    } finally {
      setExportingFormat(null);
    }
  };

  const maxVal =
    sortedData.length === 0
      ? 100
      : chartMode === 'revenue'
        ? Math.max(
            ...sortedData.map((d) => d.totalBeforeDiscount || d.totalReceived),
            100000
          )
        : chartMode === 'trips'
          ? Math.max(...sortedData.map((d) => d.receipts.length), 5)
          : Math.max(...sortedData.map((d) => d.totalDistanceKm), 10);

  const chartHeight = 190;
  const chartWidth =
    sortedData.length > 14 ? Math.max(560, sortedData.length * 36 + 96) : 560;
  const paddingLeft = 48;
  const paddingRight = 24;
  const paddingY = 24;
  const availableWidth = chartWidth - paddingLeft - paddingRight;
  const availableHeight = chartHeight - paddingY * 2;

  const barWidth =
    sortedData.length > 0
      ? Math.max(12, Math.min(36, availableWidth / sortedData.length - 8))
      : 24;
  const spacing =
    sortedData.length > 1
      ? (availableWidth - barWidth * sortedData.length) / (sortedData.length - 1)
      : 0;

  const activeGroup =
    sortedData.length === 0
      ? null
      : hoveredIndex !== null && sortedData[hoveredIndex]
        ? sortedData[hoveredIndex]
        : activeDayKey
          ? sortedData.find((d) => d.dayKey === activeDayKey) ||
            sortedData[sortedData.length - 1]
          : sortedData[sortedData.length - 1];

  const subtitleText =
    chartMode === 'revenue'
      ? 'Doanh thu theo ngày'
      : chartMode === 'trips'
        ? 'Số chuyến theo ngày'
        : 'Km vận doanh theo ngày';

  const reportComparisonGroups = passengerReport.unassignedGroup
    ? [...passengerReport.passengers, passengerReport.unassignedGroup]
    : passengerReport.passengers;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5 shadow-sm">
      {/* Header: Title + Icon-Only Export Button */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <IconTile tone="brand" size="md">
            <IconBarChart className="w-4 h-4" />
          </IconTile>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 leading-tight truncate">
              Biểu đồ cột
            </h3>
            <p className="text-[11.5px] text-slate-500 leading-tight truncate mt-0.5">
              {subtitleText}
            </p>
          </div>
        </div>

        {/* Header Actions: Passenger Directory + Export Menu */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenPassengerDirectory && (
            <button
              type="button"
              onClick={onOpenPassengerDirectory}
              aria-label="Danh bạ người đi"
              title={
                passengerCount > 0
                  ? `Danh bạ người đi (${passengerCount})`
                  : 'Danh bạ người đi'
              }
              className={`relative min-h-[40px] min-w-[40px] px-2 flex items-center justify-center gap-1 rounded-xl border active:scale-[0.98] transition-all ${
                activePassengerFilter
                  ? 'border-[#008080]/40 bg-teal-50 text-[#007070]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-[#007070]'
              }`}
            >
              <IconUsers className="w-4 h-4" />
              {passengerCount > 0 && (
                <span className="text-[11px] font-semibold tabular-nums leading-none">
                  {passengerCount}
                </span>
              )}
            </button>
          )}

          <div className="relative shrink-0">
            <button
              type="button"
              disabled={sortedData.length === 0 || exportingFormat !== null}
              onClick={() => setExportMenuOpen(true)}
              aria-label="Xuất báo cáo"
              title="Xuất báo cáo PNG / PDF / CSV"
              aria-expanded={exportMenuOpen}
              aria-haspopup="dialog"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-[#007070] active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none transition-all"
            >
              {exportingFormat ? (
                <IconLoading className="w-4 h-4 animate-spin text-[#008080]" />
              ) : (
                <IconDownload className="w-4 h-4" />
              )}
            </button>

            <AppPopup
              isOpen={exportMenuOpen}
              onClose={() => {
                if (!exportingFormat) setExportMenuOpen(false);
              }}
              variant="center"
              surface="glass"
              size="lg"
              icon={<IconBarChart className="w-5 h-5" />}
              iconTone="brand"
              title="Xuất báo cáo biểu đồ"
              subtitle={
                activePassengerFilter
                  ? `${periodLabel} · Lọc: ${activePassengerFilter.name}`
                  : periodLabel
              }
              bodyClassName="p-3.5 sm:p-5 space-y-4"
              footer={
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={exportingFormat !== null || sortedData.length === 0}
                      onClick={() => void handleExport('png')}
                      className="min-h-[46px] px-2.5 rounded-[14px] border border-black/[0.08] dark:border-white/[0.12] bg-teal-50/90 dark:bg-teal-500/15 hover:bg-teal-100/80 dark:hover:bg-teal-500/25 active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-1.5 transition-all"
                    >
                      {exportingFormat === 'png' ? (
                        <IconLoading className="w-4 h-4 animate-spin text-[#008080]" />
                      ) : (
                        <IconFileImage className="w-4 h-4 text-[#008080] dark:text-teal-300" />
                      )}
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        PNG
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={exportingFormat !== null || sortedData.length === 0}
                      onClick={() => void handleExport('pdf')}
                      className="min-h-[46px] px-2.5 rounded-[14px] bg-[#008080] hover:bg-[#006a6a] active:scale-[0.98] disabled:opacity-50 text-white shadow-[0_4px_14px_rgba(0,128,128,0.24)] flex items-center justify-center gap-1.5 transition-all"
                    >
                      {exportingFormat === 'pdf' ? (
                        <IconLoading className="w-4 h-4 animate-spin" />
                      ) : (
                        <IconFileText className="w-4 h-4" />
                      )}
                      <span className="text-xs font-semibold">PDF</span>
                    </button>

                    <button
                      type="button"
                      disabled={exportingFormat !== null || sortedData.length === 0}
                      onClick={() => void handleExport('csv')}
                      className="min-h-[46px] px-2.5 rounded-[14px] border border-black/[0.08] dark:border-white/[0.12] bg-sky-50/90 dark:bg-sky-500/15 hover:bg-sky-100/80 dark:hover:bg-sky-500/25 active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-1.5 transition-all"
                    >
                      {exportingFormat === 'csv' ? (
                        <IconLoading className="w-4 h-4 animate-spin text-sky-600" />
                      ) : (
                        <IconDownload className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      )}
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        Excel / CSV
                      </span>
                    </button>
                  </div>
                </div>
              }
            >
              {/* Section 1: Chart Overview Metrics */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-800 dark:text-white inline-flex items-center gap-1.5">
                    <IconBarChart className="w-3.5 h-3.5 text-[#008080]" />
                    <span>Tổng quan biểu đồ</span>
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {sortedData.length} ngày · {totalSummary.tripCount} chuyến
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="rounded-2xl bg-teal-50/75 dark:bg-teal-500/10 border border-teal-200/70 dark:border-teal-500/25 p-2.5 min-w-0">
                    <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      Thực nhận
                    </div>
                    <div className="text-xs sm:text-[13px] font-bold text-[#007070] dark:text-teal-300 tabular-nums mt-0.5 truncate">
                      {formatVnd(totalSummary.totalReceived)}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-slate-50/90 dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/10 p-2.5 min-w-0">
                    <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      Tổng doanh thu
                    </div>
                    <div className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 truncate">
                      {formatVnd(totalSummary.totalBeforeDiscount)}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-slate-50/90 dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/10 p-2.5 min-w-0">
                    <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      Giảm giá
                    </div>
                    <div className="text-xs sm:text-[13px] font-bold text-amber-700 dark:text-amber-300 tabular-nums mt-0.5 truncate">
                      {totalSummary.totalDiscount > 0
                        ? `-${formatVnd(totalSummary.totalDiscount)}`
                        : '0đ'}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-slate-50/90 dark:bg-white/[0.05] border border-black/[0.06] dark:border-white/10 p-2.5 min-w-0">
                    <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      Km vận doanh
                    </div>
                    <div className="text-xs sm:text-[13px] font-bold text-sky-700 dark:text-sky-300 tabular-nums mt-0.5 truncate">
                      {totalSummary.totalDistanceKm.toFixed(1)} km
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 2: Passenger Breakdown & Comparison */}
              <div className="space-y-2.5 pt-1 border-t border-black/[0.06] dark:border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                      <IconUsers className="w-3.5 h-3.5 text-[#008080]" />
                      <span>
                        Thống kê người đi ({passengerReport.identifiedPassengerCount})
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {passengerReport.assignedTrips}/{passengerReport.totalTrips} chuyến đã gắn người đi
                    </p>
                  </div>

                  {/* Sort Control: Số chuyến vs Tổng doanh thu */}
                  <div
                    role="group"
                    aria-label="Sắp xếp người đi trong báo cáo"
                    className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-white/[0.08] border border-black/[0.06] dark:border-white/10"
                  >
                    <button
                      type="button"
                      onClick={() => setPassengerSortBy('trips')}
                      aria-pressed={passengerSortBy === 'trips'}
                      className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold transition-all ${
                        passengerSortBy === 'trips'
                          ? 'bg-white dark:bg-[#2C2C2E] text-[#007070] dark:text-teal-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                      }`}
                    >
                      Số chuyến
                    </button>
                    <button
                      type="button"
                      onClick={() => setPassengerSortBy('revenue')}
                      aria-pressed={passengerSortBy === 'revenue'}
                      className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold transition-all ${
                        passengerSortBy === 'revenue'
                          ? 'bg-white dark:bg-[#2C2C2E] text-[#007070] dark:text-teal-300 shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                      }`}
                    >
                      Tổng doanh thu
                    </button>
                  </div>
                </div>

                {reportComparisonGroups.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 dark:border-white/15 bg-slate-50/70 dark:bg-white/[0.03] px-3 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                    Chưa có dữ liệu người đi trong khoảng thời gian đã chọn.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {reportComparisonGroups.map((group, idx) => {
                      const isExpanded = expandedPassengerKeys.has(group.key);
                      const isUnassigned = group.isUnassigned;

                      return (
                        <div
                          key={group.key}
                          className={`rounded-2xl border p-3 transition-colors ${
                            isUnassigned
                              ? 'border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03]'
                              : 'border-black/[0.07] dark:border-white/10 bg-white/85 dark:bg-white/[0.05]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center flex-wrap gap-1.5">
                                <span
                                  className={`text-[11px] font-bold tabular-nums ${
                                    isUnassigned
                                      ? 'text-slate-400'
                                      : 'text-[#008080] dark:text-teal-300'
                                  }`}
                                >
                                  {isUnassigned ? '—' : `#${idx + 1}`}
                                </span>
                                <span className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                                  {group.name}
                                </span>
                                {!isUnassigned && !group.isSavedInDirectory && (
                                  <span className="text-[10px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 px-1.5 py-0.5 rounded-md">
                                    Từ hóa đơn
                                  </span>
                                )}
                              </div>

                              <div className="mt-1 flex items-center flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                {!isUnassigned && (
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <IconPhone className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                                    <span>{group.phone || 'Chưa có SĐT'}</span>
                                  </span>
                                )}
                                <span className="inline-flex items-center gap-1 tabular-nums font-medium text-slate-700 dark:text-slate-200">
                                  <IconCar className="w-3 h-3 text-slate-400" />
                                  <span>
                                    {group.tripCount} chuyến (
                                    {group.tripSharePercent.toFixed(0)}%)
                                  </span>
                                </span>
                                <span className="inline-flex items-center gap-1 tabular-nums text-sky-700 dark:text-sky-300 font-medium">
                                  <IconMap className="w-3 h-3" />
                                  <span>{group.totalDistanceKm.toFixed(1)} km</span>
                                </span>
                              </div>
                            </div>

                            <div className="text-right shrink-0 tabular-nums">
                              <div className="text-[13px] font-bold text-[#007070] dark:text-teal-300">
                                {formatVnd(group.netReceived)}
                              </div>
                              <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                Doanh thu: {formatVnd(group.grossRevenue)}
                              </div>
                              {group.discountAmount > 0 && (
                                <div className="text-[10.5px] text-amber-700 dark:text-amber-300 font-medium">
                                  Giảm: -{formatVnd(group.discountAmount)}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="mt-2 pt-2 border-t border-black/[0.05] dark:border-white/10 flex items-center justify-between gap-2">
                            {group.note ? (
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {group.note}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400 truncate">
                                {group.trips.length} hóa đơn trong kỳ
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleReportPassengerExpanded(group.key)}
                              aria-expanded={isExpanded}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#007070] dark:text-teal-300 hover:underline shrink-0 py-0.5"
                            >
                              <span>
                                {isExpanded ? 'Thu gọn chuyến' : 'Xem chi tiết chuyến'}
                              </span>
                              <IconChevronDown
                                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                  isExpanded ? 'rotate-180' : ''
                                }`}
                              />
                            </button>
                          </div>

                          {/* Expandable Trip List */}
                          <div
                            className="apk-accordion"
                            data-open={isExpanded ? 'true' : 'false'}
                            aria-hidden={!isExpanded}
                          >
                            <div className="apk-accordion-inner">
                              <div className="mt-2.5 pt-2 border-t border-dashed border-slate-200 dark:border-white/15 space-y-2">
                                {group.trips.map((trip) => (
                                  <div
                                    key={trip.receiptId}
                                    className="rounded-xl bg-slate-50/90 dark:bg-white/[0.04] px-2.5 py-2 text-[11px] space-y-1"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-semibold text-slate-800 dark:text-white truncate">
                                        {trip.orderId}
                                      </span>
                                      <span className="font-bold text-[#007070] dark:text-teal-300 tabular-nums shrink-0">
                                        {formatVnd(trip.netReceived)}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400 tabular-nums">
                                      <span className="inline-flex items-center gap-1">
                                        <IconClock className="w-3 h-3" />
                                        <span>
                                          {trip.dateLabel} · {trip.timeLabel}
                                        </span>
                                      </span>
                                      <span>
                                        {trip.distanceKm.toFixed(1)} km
                                        {trip.discountAmount > 0
                                          ? ` · Giảm -${formatVnd(trip.discountAmount)}`
                                          : ''}
                                      </span>
                                    </div>
                                    <div className="text-slate-600 dark:text-slate-300 space-y-0.5 leading-snug">
                                      <div className="flex items-start gap-1">
                                        <IconLocation className="w-3 h-3 text-[#008080] mt-0.5 shrink-0" />
                                        <span className="break-words">
                                          {trip.pickup}
                                        </span>
                                      </div>
                                      <div className="flex items-start gap-1">
                                        <IconFlag className="w-3 h-3 text-amber-600 mt-0.5 shrink-0" />
                                        <span className="break-words">
                                          {trip.dropoff}
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </AppPopup>
          </div>
        </div>
      </div>

      {/* Active Passenger Filter Strip */}
      {activePassengerFilter && (
        <div className="rounded-xl bg-teal-50/80 border border-teal-200/80 px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0 text-[#007070]">
            <IconUser className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate font-semibold">
              Người đi: {activePassengerFilter.name}
            </span>
          </div>
          {onClearPassengerFilter && (
            <button
              type="button"
              onClick={onClearPassengerFilter}
              aria-label="Bỏ lọc người đi"
              title="Bỏ lọc người đi"
              className="w-7 h-7 rounded-lg hover:bg-teal-100/80 text-[#007070] flex items-center justify-center shrink-0 transition-colors"
            >
              <IconClose className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Export Confirmation / Error Feedback */}
      {exportFeedback && (
        <div
          role="status"
          className={`rounded-xl px-3 py-2 text-xs font-medium flex items-center justify-between gap-2 ${
            exportFeedback.type === 'success'
              ? 'bg-emerald-50 border border-emerald-200/80 text-emerald-800'
              : 'bg-red-50 border border-red-200/80 text-red-700'
          }`}
        >
          <span className="truncate">{exportFeedback.text}</span>
          <button
            type="button"
            onClick={() => setExportFeedback(null)}
            className="text-[11px] font-semibold opacity-75 hover:opacity-100 shrink-0 px-1.5 py-0.5"
          >
            Ẩn
          </button>
        </div>
      )}

      {/* Time Period Filter Bar (Ngày / Tuần / Tháng / Năm / Tất cả / Tùy chỉnh) */}
      <div className="relative">
        <div
          role="group"
          aria-label="Khoảng thời gian biểu đồ cột"
          className="grid grid-cols-6 gap-1 p-1 bg-slate-100/90 dark:bg-white/[0.08] rounded-2xl border border-slate-200/70 dark:border-white/10"
        >
          {PERIOD_OPTIONS.map((opt) => {
            const isActive = period === opt.id;
            const PeriodIcon = opt.Icon;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectPeriod(opt)}
                aria-label={opt.label}
                aria-pressed={isActive}
                title={opt.label}
                data-period={opt.id}
                className={`group relative min-h-[42px] rounded-xl flex items-center justify-center transition-all duration-200 active:scale-[0.95] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]/50 ${
                  isActive
                    ? 'bg-teal-50 dark:bg-teal-500/20 text-[#007070] dark:text-teal-300 border border-teal-200/80 dark:border-teal-400/30 shadow-[0_1px_3px_rgba(0,128,128,0.12)]'
                    : 'text-slate-500 dark:text-slate-400 border border-transparent hover:text-slate-800 dark:hover:text-slate-200 hover:bg-white/75 dark:hover:bg-white/[0.06]'
                }`}
              >
                <PeriodIcon
                  active={isActive}
                  className={`w-[18px] h-[18px] transition-transform duration-200 ${
                    isActive ? 'scale-105' : ''
                  }`}
                />
              </button>
            );
          })}
        </div>

        {periodTip && (
          <div
            role="tooltip"
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 -top-8 z-20 px-2.5 py-1 rounded-lg bg-slate-900/90 dark:bg-slate-800 text-white text-[11px] font-medium whitespace-nowrap shadow-md"
          >
            {periodTip.label}
          </div>
        )}
      </div>

      {period === 'custom' && onChangeCustomStart && onChangeCustomEnd && (
        <div className="grid grid-cols-2 gap-2 bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/80">
          <label className="block space-y-1 min-w-0">
            <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
              <IconCalendar className="w-3 h-3 text-[#008080]" />
              <span>Từ ngày</span>
            </span>
            <input
              type="date"
              value={customStart}
              onChange={(e) => onChangeCustomStart(e.target.value)}
              aria-label="Từ ngày"
              className="w-full min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
            />
          </label>
          <label className="block space-y-1 min-w-0">
            <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
              <IconCalendar className="w-3 h-3 text-[#008080]" />
              <span>Đến ngày</span>
            </span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => onChangeCustomEnd(e.target.value)}
              aria-label="Đến ngày"
              className="w-full min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
            />
          </label>
        </div>
      )}

      {/* Metric Mode Switcher (Doanh thu | Số chuyến | Kilomet) */}
      <div
        role="group"
        aria-label="Chỉ số biểu đồ cột"
        className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/60"
      >
        <button
          type="button"
          onClick={() => setChartMode('revenue')}
          aria-pressed={chartMode === 'revenue'}
          className={`min-h-[36px] px-1.5 sm:px-2 rounded-lg text-[11px] sm:text-xs font-medium transition-colors flex items-center justify-center gap-1.5 leading-none whitespace-nowrap min-w-0 ${
            chartMode === 'revenue'
              ? 'bg-white text-[#007070] shadow-sm font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <IconRevenue active={chartMode === 'revenue'} className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Doanh thu</span>
        </button>

        <button
          type="button"
          onClick={() => setChartMode('trips')}
          aria-pressed={chartMode === 'trips'}
          className={`min-h-[36px] px-1.5 sm:px-2 rounded-lg text-[11px] sm:text-xs font-medium transition-colors flex items-center justify-center gap-1.5 leading-none whitespace-nowrap min-w-0 ${
            chartMode === 'trips'
              ? 'bg-white text-[#007070] shadow-sm font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <IconTrend active={chartMode === 'trips'} className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Số chuyến</span>
        </button>

        <button
          type="button"
          onClick={() => setChartMode('distance')}
          aria-pressed={chartMode === 'distance'}
          className={`min-h-[36px] px-1.5 sm:px-2 rounded-lg text-[11px] sm:text-xs font-medium transition-colors flex items-center justify-center gap-1.5 leading-none whitespace-nowrap min-w-0 ${
            chartMode === 'distance'
              ? 'bg-white text-sky-700 shadow-sm font-semibold'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <IconTrips active={chartMode === 'distance'} className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Km vận doanh</span>
        </button>
      </div>

      {/* Period (Toàn thời gian) & Km vận doanh Highlight Bar */}
      <div className="rounded-xl bg-slate-50/90 border border-slate-200/80 px-3 py-2 flex items-center justify-between gap-2 text-xs">
        <div className="inline-flex items-center gap-1.5 text-slate-700 min-w-0 leading-none">
          <IconCalendar className="w-3.5 h-3.5 text-[#008080] shrink-0" />
          <span className="truncate font-semibold leading-tight">{periodLabel}</span>
        </div>

        <div className="inline-flex items-center gap-1.5 tabular-nums shrink-0 leading-none">
          <IconMap className="w-3.5 h-3.5 text-sky-600 shrink-0" />
          <span className="text-slate-500 hidden sm:inline">Km vận doanh:</span>
          <span
            data-testid="bar-report-total-km"
            className="font-bold text-sky-700"
          >
            {totalSummary.totalDistanceKm.toFixed(1)} km
          </span>
        </div>
      </div>

      {sortedData.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 py-10 px-4 text-center">
          <IconBarChart className="w-7 h-7 text-slate-300 mx-auto mb-2" />
          <p className="text-xs font-medium text-slate-600">
            Chưa có dữ liệu chuyến trong khoảng thời gian này
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Chọn khoảng thời gian khác ở phía trên để xem thống kê.
          </p>
        </div>
      ) : (
        <>
          {/* Active Selection Tooltip Banner */}
          {activeGroup && (
            <div className="rounded-xl bg-teal-50/80 border border-teal-200/80 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <IconCalendar className="w-3.5 h-3.5 text-[#007070] shrink-0" />
                <span className="font-semibold text-slate-900 truncate">
                  {activeGroup.dayTitle}
                </span>
                <span className="text-slate-500 shrink-0 tabular-nums">
                  ({activeGroup.receipts.length} chuyến ·{' '}
                  {activeGroup.totalDistanceKm.toFixed(1)} km)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#007070] leading-none">
                  <IconDollar className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Thực nhận:{' '}
                    {Math.round(activeGroup.totalReceived).toLocaleString('vi-VN')}đ
                  </span>
                </span>
                {activeGroup.totalDiscount > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium leading-none">
                    <IconSale className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Giảm giá: -
                      {Math.round(activeGroup.totalDiscount).toLocaleString('vi-VN')}đ
                    </span>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* SVG Interactive Chart Canvas */}
          <div className="relative w-full overflow-x-auto pb-1">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              style={{
                width: sortedData.length > 14 ? `${chartWidth}px` : '100%',
                minWidth: '100%',
              }}
              className="h-[190px] sm:h-[215px] select-none"
              onMouseLeave={() => setHoveredIndex(null)}
            >
              <defs>
                <linearGradient id="tealGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#008080" stopOpacity="0.92" />
                  <stop offset="100%" stopColor="#2DD4BF" stopOpacity="0.45" />
                </linearGradient>
                <linearGradient id="skyGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0284C7" stopOpacity="0.92" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.45" />
                </linearGradient>
                <linearGradient id="amberGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.85" />
                  <stop offset="100%" stopColor="#FDE68A" stopOpacity="0.35" />
                </linearGradient>
              </defs>

              {/* Grid lines */}
              {[0, 0.25, 0.5, 0.75, 1.0].map((ratio, idx) => {
                const y = paddingY + availableHeight * (1 - ratio);
                const val = maxVal * ratio;
                return (
                  <g key={idx}>
                    <line
                      x1={paddingLeft}
                      y1={y}
                      x2={chartWidth - paddingRight}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <text
                      x={paddingLeft - 6}
                      y={y + 3.5}
                      textAnchor="end"
                      className="text-[9px] fill-slate-400 font-mono"
                    >
                      {chartMode === 'revenue'
                        ? formatVndShort(val)
                        : chartMode === 'trips'
                          ? Math.round(val)
                          : formatKmAxis(val)}
                    </text>
                  </g>
                );
              })}

              {/* Bars & Interactive Areas */}
              {sortedData.map((group, idx) => {
                const val =
                  chartMode === 'revenue'
                    ? group.totalReceived
                    : chartMode === 'trips'
                      ? group.receipts.length
                      : group.totalDistanceKm;
                const discountVal =
                  chartMode === 'revenue' ? group.totalDiscount : 0;

                const barH = val > 0 ? Math.max(4, (val / maxVal) * availableHeight) : 0;
                const discountH =
                  chartMode === 'revenue' && discountVal > 0
                    ? Math.max(3, (discountVal / maxVal) * availableHeight)
                    : 0;

                const x =
                  paddingLeft +
                  idx * (barWidth + spacing) +
                  (sortedData.length === 1
                    ? availableWidth / 2 - barWidth / 2
                    : 0);
                const y = paddingY + availableHeight - barH;
                const yDiscount = y - discountH;

                const isSelected =
                  activeDayKey === group.dayKey || hoveredIndex === idx;

                return (
                  <g
                    key={group.dayKey}
                    className="cursor-pointer transition-opacity"
                    onMouseEnter={() => setHoveredIndex(idx)}
                    onClick={() => onSelectDay?.(group.dayKey)}
                  >
                    {isSelected && (
                      <rect
                        x={x - 6}
                        y={paddingY}
                        width={barWidth + 12}
                        height={availableHeight}
                        rx="6"
                        fill={chartMode === 'distance' ? '#F0F9FF' : '#F0FDFA'}
                        opacity="0.85"
                      />
                    )}

                    {discountH > 0 && (
                      <rect
                        x={x}
                        y={yDiscount}
                        width={barWidth}
                        height={discountH}
                        rx="3"
                        fill="url(#amberGradient)"
                        className="transition-all duration-200"
                      />
                    )}

                    {barH > 0 && (
                      <rect
                        x={x}
                        y={y}
                        width={barWidth}
                        height={barH}
                        rx="4"
                        fill={
                          chartMode === 'distance'
                            ? isSelected
                              ? '#0369A1'
                              : 'url(#skyGradient)'
                            : isSelected
                              ? '#007070'
                              : 'url(#tealGradient)'
                        }
                        className="transition-all duration-200 hover:brightness-110"
                      />
                    )}

                    <text
                      x={x + barWidth / 2}
                      y={chartHeight - 6}
                      textAnchor="middle"
                      className={`text-[9px] font-medium ${
                        isSelected
                          ? chartMode === 'distance'
                            ? 'fill-sky-700 font-bold'
                            : 'fill-[#007070] font-bold'
                          : 'fill-slate-500'
                      }`}
                    >
                      {group.dateDisplay.slice(0, 5)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-3 min-w-0">
              {chartMode === 'revenue' && (
                <>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap leading-none">
                    <IconDollar className="w-3.5 h-3.5 text-[#008080] shrink-0" />
                    <span>Thực nhận</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap leading-none">
                    <IconSale className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Giảm giá</span>
                  </span>
                </>
              )}
              {chartMode === 'trips' && (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap leading-none">
                  <IconTrend className="w-3.5 h-3.5 text-[#008080] shrink-0" />
                  <span>Số chuyến</span>
                </span>
              )}
              {chartMode === 'distance' && (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap leading-none">
                  <IconMap className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <span>Km vận doanh (km)</span>
                </span>
              )}
            </div>
            <span className="truncate text-slate-400">Chạm cột để lọc</span>
          </div>
        </>
      )}
    </div>
  );
};
