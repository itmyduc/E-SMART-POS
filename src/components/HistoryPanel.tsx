import React, { useMemo, useState } from 'react';
import {
  IconCalendar,
  IconDelete,
  IconHistory,
  IconPrinter,
  IconSearch,
  IconTrips,
  IconUser,
  IconUserCheck,
  IconUserPlus,
} from './AppIcons';
import { PassengerEntry, ReceiptData } from '../types/receipt';
import { parseVndAmount } from '../utils/vietqr';
import {
  BarChartPeriod,
  filterByBarChartPeriod,
  parseDistanceKm,
} from '../utils/analyticsEngine';
import { receiptMatchesPassenger } from '../utils/passengerDirectory';
import { AssignPassengerModal } from './AssignPassengerModal';
import { PassengerDirectoryModal } from './PassengerDirectoryModal';
import { DaySummary, RevenueChart } from './RevenueChart';

interface HistoryPanelProps {
  history: ReceiptData[];
  passengers: PassengerEntry[];
  onSelectReceipt: (item: ReceiptData) => void;
  onDeleteReceipt: (id: string) => void;
  onClearHistory: () => void;
  onNavigateCreate?: () => void;
  onAddPassenger: (name: string, note?: string) => PassengerEntry;
  onUpdatePassenger: (id: string, name: string, note?: string) => void;
  onDeletePassenger: (id: string) => void;
  onAssignReceiptPassenger: (
    receiptId: string,
    passenger: { id?: string; name?: string } | null
  ) => void;
}

const WEEKDAYS_VI = [
  'Chủ nhật',
  'Thứ hai',
  'Thứ ba',
  'Thứ tư',
  'Thứ năm',
  'Thứ sáu',
  'Thứ bảy',
];

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')}đ`;
}

function toDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toDateDisplay(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
}

function parseReceiptDate(item: ReceiptData): Date | null {
  const printed = (item.printed_at || '').trim();
  const dmyMatch = printed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const parsed = new Date(year, month - 1, day);
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    ) {
      return parsed;
    }
  }

  const ymdMatch = printed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    const parsed = new Date(year, month - 1, day);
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
      return new Date(iso.getFullYear(), iso.getMonth(), iso.getDate());
    }
  }

  return null;
}

function formatDayTitle(date: Date | null, dateDisplay: string): string {
  if (!date) return 'Không rõ ngày';
  const now = new Date();
  const todayKey = toDayKey(now);
  const yesterday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 1
  );
  const yesterdayKey = toDayKey(yesterday);
  const targetKey = toDayKey(date);

  if (targetKey === todayKey) return `Hôm nay · ${dateDisplay}`;
  if (targetKey === yesterdayKey) return `Hôm qua · ${dateDisplay}`;
  return `${WEEKDAYS_VI[date.getDay()]} · ${dateDisplay}`;
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  history,
  passengers,
  onSelectReceipt,
  onDeleteReceipt,
  onClearHistory,
  onAddPassenger,
  onUpdatePassenger,
  onDeletePassenger,
  onAssignReceiptPassenger,
}) => {
  const [query, setQuery] = useState('');
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [barPeriod, setBarPeriod] = useState<BarChartPeriod>('all');
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [assignReceiptId, setAssignReceiptId] = useState<string | null>(null);
  const [activePassengerFilter, setActivePassengerFilter] = useState<{
    id?: string;
    name: string;
  } | null>(null);

  const syncedPassengerFilter = useMemo(() => {
    if (!activePassengerFilter) return null;
    if (activePassengerFilter.id) {
      const latest = passengers.find((p) => p.id === activePassengerFilter.id);
      if (latest) return { id: latest.id, name: latest.name };
    }
    return activePassengerFilter;
  }, [activePassengerFilter, passengers]);

  const assignTargetReceipt = useMemo(
    () =>
      assignReceiptId
        ? history.find((item) => item.id === assignReceiptId) || null
        : null,
    [assignReceiptId, history]
  );

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((item) => {
      if (
        syncedPassengerFilter &&
        !receiptMatchesPassenger(item, syncedPassengerFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.order_id.toLowerCase().includes(q) ||
        item.driver_name.toLowerCase().includes(q) ||
        (item.passengerName || '').toLowerCase().includes(q) ||
        item.pickup.toLowerCase().includes(q) ||
        item.dropoff.toLowerCase().includes(q) ||
        item.total_pay_display.toLowerCase().includes(q) ||
        item.printed_at.toLowerCase().includes(q)
      );
    });
  }, [history, query, syncedPassengerFilter]);

  const periodScoped = useMemo(
    () => filterByBarChartPeriod(searched, barPeriod),
    [searched, barPeriod]
  );

  const dailyGroups = useMemo<DaySummary[]>(() => {
    const map = new Map<
      string,
      {
        dayKey: string;
        dateDisplay: string;
        dayTitle: string;
        receipts: ReceiptData[];
        totalReceived: number;
        totalDiscount: number;
        totalDistanceKm: number;
      }
    >();
    const seenIds = new Set<string>();

    for (const item of periodScoped.filtered) {
      if (item.id) {
        if (seenIds.has(item.id)) continue;
        seenIds.add(item.id);
      }

      const parsedDate = parseReceiptDate(item);
      const dayKey = parsedDate ? toDayKey(parsedDate) : '0000-00-00';
      const dateDisplay = parsedDate
        ? toDateDisplay(parsedDate)
        : 'Không rõ ngày';
      const dayTitle = formatDayTitle(parsedDate, dateDisplay);

      const existing = map.get(dayKey);
      const received = parseVndAmount(item.total_pay_display);
      const discount = parseVndAmount(item.discount_display);
      const distanceKm = parseDistanceKm(item.distance_display);

      if (existing) {
        existing.receipts.push(item);
        existing.totalReceived += received;
        existing.totalDiscount += discount;
        existing.totalDistanceKm += distanceKm;
      } else {
        map.set(dayKey, {
          dayKey,
          dateDisplay,
          dayTitle,
          receipts: [item],
          totalReceived: received,
          totalDiscount: discount,
          totalDistanceKm: distanceKm,
        });
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.dayKey.localeCompare(a.dayKey))
      .map((group) => ({
        ...group,
        totalBeforeDiscount: group.totalReceived + group.totalDiscount,
      }));
  }, [periodScoped.filtered]);

  const activeDayKey =
    selectedDayKey && dailyGroups.some((g) => g.dayKey === selectedDayKey)
      ? selectedDayKey
      : null;

  const visibleGroups = useMemo(() => {
    if (!activeDayKey) return dailyGroups;
    return dailyGroups.filter((g) => g.dayKey === activeDayKey);
  }, [dailyGroups, activeDayKey]);

  const periodSummary = useMemo(() => {
    const totals = dailyGroups.reduce(
      (acc, g) => ({
        totalReceived: acc.totalReceived + g.totalReceived,
        totalDiscount: acc.totalDiscount + g.totalDiscount,
        tripCount: acc.tripCount + g.receipts.length,
        totalDistanceKm: acc.totalDistanceKm + g.totalDistanceKm,
      }),
      { totalReceived: 0, totalDiscount: 0, tripCount: 0, totalDistanceKm: 0 }
    );
    return {
      ...totals,
      totalBeforeDiscount: totals.totalReceived + totals.totalDiscount,
    };
  }, [dailyGroups]);

  const summaryScope = useMemo(() => {
    const source = visibleGroups;
    const totals = source.reduce(
      (acc, g) => ({
        totalReceived: acc.totalReceived + g.totalReceived,
        totalDiscount: acc.totalDiscount + g.totalDiscount,
        receiptCount: acc.receiptCount + g.receipts.length,
        totalDistanceKm: acc.totalDistanceKm + g.totalDistanceKm,
      }),
      { totalReceived: 0, totalDiscount: 0, receiptCount: 0, totalDistanceKm: 0 }
    );
    return {
      ...totals,
      totalBeforeDiscount: totals.totalReceived + totals.totalDiscount,
    };
  }, [visibleGroups]);

  const activeDayGroup = activeDayKey
    ? dailyGroups.find((g) => g.dayKey === activeDayKey) || null
    : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900 truncate">
            Lịch sử hóa đơn
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
            {history.length} biên lai · Lưu trên máy
          </p>
        </div>
        {history.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            title="Xóa tất cả"
            aria-label="Xóa tất cả"
            className="min-h-[40px] px-2.5 sm:px-3 rounded-xl border border-slate-200 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors shrink-0 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <IconDelete className="w-4 h-4" />
            <span className="hidden sm:inline">Xóa hết</span>
          </button>
        )}
      </div>

      {history.length > 0 && (
        <div className="relative">
          <IconSearch className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm mã, người đi, tài xế, địa chỉ..."
            aria-label="Tìm kiếm biên lai"
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#008080]"
          />
        </div>
      )}

      {history.length > 0 && (searched.length > 0 || syncedPassengerFilter !== null) && (
        <>
          <RevenueChart
            dailyGroups={dailyGroups}
            onSelectDay={(dayKey) =>
              setSelectedDayKey((prev) => (prev === dayKey ? null : dayKey))
            }
            activeDayKey={activeDayKey}
            period={barPeriod}
            onChangePeriod={(nextPeriod) => {
              setBarPeriod(nextPeriod);
              setSelectedDayKey(null);
            }}
            periodLabel={periodScoped.periodLabel}
            totalSummary={periodSummary}
            passengerCount={passengers.length}
            activePassengerFilter={syncedPassengerFilter}
            onOpenPassengerDirectory={() => setDirectoryOpen(true)}
            onClearPassengerFilter={() => setActivePassengerFilter(null)}
          />

          {/* Tổng quan theo phạm vi đang chọn */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-800 min-w-0 truncate">
                {activeDayGroup ? activeDayGroup.dayTitle : periodScoped.periodLabel}
              </span>
              <span className="tabular-nums shrink-0 whitespace-nowrap">
                {summaryScope.receiptCount} chuyến
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
              <div className="p-3 sm:p-4 min-w-0 border-r sm:border-r-0 border-slate-100">
                <div className="text-[11px] sm:text-xs text-slate-500 truncate">Thực nhận</div>
                <div className="text-sm sm:text-lg font-bold text-[#007070] tabular-nums mt-0.5 truncate">
                  {formatVnd(summaryScope.totalReceived)}
                </div>
              </div>
              <div className="p-3 sm:p-4 min-w-0">
                <div className="text-[11px] sm:text-xs text-slate-500 truncate">Khuyến mại</div>
                <div className="text-sm sm:text-lg font-bold text-slate-900 tabular-nums mt-0.5 truncate">
                  {summaryScope.totalDiscount > 0
                    ? `-${formatVnd(summaryScope.totalDiscount)}`
                    : '0đ'}
                </div>
              </div>
              <div className="p-3 sm:p-4 min-w-0 border-r sm:border-r-0 border-slate-100">
                <div className="text-[11px] sm:text-xs text-slate-500 truncate">Trước KM</div>
                <div className="text-sm sm:text-lg font-semibold text-slate-700 tabular-nums mt-0.5 truncate">
                  {formatVnd(summaryScope.totalBeforeDiscount)}
                </div>
              </div>
              <div className="p-3 sm:p-4 min-w-0">
                <div className="text-[11px] sm:text-xs text-slate-500 truncate flex items-center gap-1">
                  <IconTrips className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <span className="truncate">Km vận doanh</span>
                </div>
                <div
                  data-testid="summary-scope-km"
                  className="text-sm sm:text-lg font-bold text-sky-700 tabular-nums mt-0.5 truncate"
                >
                  {summaryScope.totalDistanceKm.toFixed(1)} km
                </div>
              </div>
            </div>
          </div>

          {/* Thống kê thu nhập phân chia theo từng ngày */}
          {dailyGroups.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 min-w-0">
                  <IconCalendar className="w-3.5 h-3.5 text-[#008080]" />
                  <span className="truncate">Theo ngày</span>
                  <span className="font-normal text-slate-500 tabular-nums shrink-0">
                    ({dailyGroups.length})
                  </span>
                </div>
                {activeDayKey && (
                  <button
                    type="button"
                    onClick={() => setSelectedDayKey(null)}
                    className="min-h-[32px] px-2.5 rounded-lg text-xs font-medium text-[#007070] hover:bg-teal-50 transition-colors shrink-0"
                  >
                    Tất cả
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100">
                {dailyGroups.map((group) => {
                  const isSelected = activeDayKey === group.dayKey;
                  return (
                    <button
                      key={group.dayKey}
                      type="button"
                      onClick={() =>
                        setSelectedDayKey((prev) =>
                          prev === group.dayKey ? null : group.dayKey
                        )
                      }
                      className={`w-full min-h-[56px] px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                        isSelected
                          ? 'bg-teal-50/70'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-semibold truncate ${
                            isSelected ? 'text-[#007070]' : 'text-slate-900'
                          }`}
                        >
                          {group.dayTitle}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums mt-0.5 truncate">
                          {group.receipts.length} biên lai
                          <span aria-hidden="true"> · </span>
                          <span className="text-sky-700 font-medium">
                            {group.totalDistanceKm.toFixed(1)} km
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            Trước KM: {formatVnd(group.totalBeforeDiscount)}
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-sm font-bold text-[#007070]">
                          {formatVnd(group.totalReceived)}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {group.totalDiscount > 0 ? (
                            <span className="text-amber-700 font-medium">
                              KM -{formatVnd(group.totalDiscount)}
                            </span>
                          ) : (
                            <span>Không KM</span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {visibleGroups.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <IconHistory className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <div className="text-sm font-medium text-slate-700">
            {history.length === 0
              ? 'Chưa có biên lai'
              : searched.length > 0
                ? 'Không có biên lai trong khoảng thời gian này'
                : syncedPassengerFilter
                  ? `Chưa có biên lai gắn với "${syncedPassengerFilter.name}"`
                  : 'Không tìm thấy'}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {history.length === 0
              ? 'Biên lai đã quét hoặc in sẽ tự lưu tại đây.'
              : searched.length > 0
                ? 'Thử chọn Tuần, Tháng hoặc Tất cả trên biểu đồ cột.'
                : syncedPassengerFilter
                  ? 'Chạm biểu tượng người đi ở từng hóa đơn để gán hoặc bỏ lọc.'
                  : 'Thử từ khóa khác để tìm kiếm biên lai.'}
          </p>
          {syncedPassengerFilter && searched.length === 0 && (
            <button
              type="button"
              onClick={() => setActivePassengerFilter(null)}
              className="mt-3 min-h-[38px] px-3.5 rounded-xl border border-teal-200 bg-teal-50 text-xs font-semibold text-[#007070] hover:bg-teal-100 transition-colors"
            >
              Bỏ lọc người đi
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleGroups.map((group) => (
            <div
              key={group.dayKey}
              className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
            >
              <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800">
                  {group.dayTitle}
                </span>
                <div className="flex items-center gap-2 text-slate-600 tabular-nums">
                  <span>{group.receipts.length} chuyến</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-sky-700">
                    {group.totalDistanceKm.toFixed(1)} km
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#007070]">
                    Thực nhận {formatVnd(group.totalReceived)}
                  </span>
                  {group.totalDiscount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 font-medium">
                        KM -{formatVnd(group.totalDiscount)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {group.receipts.map((item) => {
                  const discountAmount = parseVndAmount(item.discount_display);
                  const timePart =
                    (item.printed_at || '').split(' ')[1] || item.printed_at;
                  return (
                    <div
                      key={item.id}
                      className="p-3.5 sm:p-4 flex items-start justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectReceipt(item)}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                          <span className="font-semibold text-slate-900">
                            {item.total_pay_display}
                          </span>
                          {discountAmount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700 font-medium">
                                KM -{formatVnd(discountAmount)}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{item.distance_display}</span>
                          <span aria-hidden="true">·</span>
                          <span>{timePart}</span>
                        </div>
                        <div className="text-sm font-medium text-slate-900 truncate mt-1">
                          {item.order_id || 'Chưa có mã chuyến'}
                        </div>
                        {item.passengerName && (
                          <div className="flex items-center gap-1.5 text-xs font-medium text-[#007070] truncate mt-0.5">
                            <IconUser className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{item.passengerName}</span>
                          </div>
                        )}
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {item.pickup} → {item.dropoff}
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setAssignReceiptId(item.id)}
                          aria-label={
                            item.passengerName
                              ? `Đổi người đi (${item.passengerName})`
                              : 'Gán người đi'
                          }
                          title={
                            item.passengerName
                              ? `Người đi: ${item.passengerName}`
                              : 'Gán người đi'
                          }
                          className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors ${
                            item.passengerName
                              ? 'text-[#007070] bg-teal-50/70 hover:bg-teal-100/80'
                              : 'text-slate-400 hover:text-[#008080] hover:bg-teal-50'
                          }`}
                        >
                          {item.passengerName ? (
                            <IconUserCheck className="w-4 h-4" />
                          ) : (
                            <IconUserPlus className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectReceipt(item)}
                          aria-label="In hóa đơn"
                          title="In hóa đơn"
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#008080] hover:bg-teal-50 transition-colors"
                        >
                          <IconPrinter className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteReceipt(item.id)}
                          aria-label="Xóa"
                          title="Xóa"
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                        >
                          <IconDelete className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <PassengerDirectoryModal
        isOpen={directoryOpen}
        onClose={() => setDirectoryOpen(false)}
        passengers={passengers}
        history={history}
        activePassengerFilterId={syncedPassengerFilter?.id}
        activePassengerFilterName={syncedPassengerFilter?.name}
        onAddPassenger={onAddPassenger}
        onUpdatePassenger={onUpdatePassenger}
        onDeletePassenger={onDeletePassenger}
        onSelectFilterPassenger={(entry) =>
          setActivePassengerFilter(
            entry ? { id: entry.id, name: entry.name } : null
          )
        }
      />

      <AssignPassengerModal
        receipt={assignTargetReceipt}
        passengers={passengers}
        onClose={() => setAssignReceiptId(null)}
        onAddPassenger={onAddPassenger}
        onAssign={onAssignReceiptPassenger}
        onOpenDirectory={() => setDirectoryOpen(true)}
      />
    </div>
  );
};
