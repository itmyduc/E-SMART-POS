import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconCar,
  IconCheck,
  IconClose,
  IconDelete,
  IconDollar,
  IconEdit,
  IconFileText,
  IconPhone,
  IconPlus,
  IconSearch,
  IconUser,
  IconUserPlus,
  IconUserRemove,
  IconUsers,
} from './AppIcons';
import { useAppNotify } from './ui/AppNotificationProvider';
import { AppConfirmPopup, AppPopup } from './ui/AppPopup';
import { PassengerEntry, ReceiptData } from '../types/receipt';
import {
  buildPassengerStatsMap,
  normalizePassengerKey,
  validatePassengerName,
} from '../utils/passengerDirectory';

interface PassengerDirectoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  passengers: PassengerEntry[];
  history: ReceiptData[];
  /** When provided, tapping a passenger row assigns them directly to this receipt. */
  pickTargetReceipt?: ReceiptData | null;
  onPickPassenger?: (
    receiptId: string,
    passenger: { id?: string; name?: string } | null
  ) => void;
  activePassengerFilterId?: string | null;
  activePassengerFilterName?: string | null;
  onAddPassenger: (name: string, note?: string) => PassengerEntry;
  onUpdatePassenger: (id: string, name: string, note?: string) => void;
  onDeletePassenger: (id: string) => void;
  onSelectFilterPassenger?: (entry: PassengerEntry | null) => void;
}

const PHONE_PATTERN = /(?:\+84|0)(?:[\s.-]?\d){8,10}/;
const PHONE_PATTERN_GLOBAL = /(?:\+84|0)(?:[\s.-]?\d){8,10}/g;

export function extractPhoneFromNote(note?: string): string | null {
  if (!note) return null;
  const match = note.match(PHONE_PATTERN);
  return match ? match[0].trim() : null;
}

export function extractNoteWithoutPhone(note?: string): string | null {
  if (!note) return null;
  const stripped = note
    .replace(PHONE_PATTERN_GLOBAL, ' ')
    .replace(/^[\s·\-–,|/;•]+|[\s·\-–,|/;•]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return stripped || null;
}

export const PassengerDirectoryModal: React.FC<PassengerDirectoryModalProps> = ({
  isOpen,
  onClose,
  passengers,
  history,
  pickTargetReceipt = null,
  onPickPassenger,
  activePassengerFilterId,
  activePassengerFilterName,
  onAddPassenger,
  onUpdatePassenger,
  onDeletePassenger,
  onSelectFilterPassenger,
}) => {
  const isPickMode = Boolean(pickTargetReceipt && onPickPassenger);
  const notify = useAppNotify();

  const [searchQuery, setSearchQuery] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [quickName, setQuickName] = useState('');
  const [quickNote, setQuickNote] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);

  const [editingEntry, setEditingEntry] = useState<PassengerEntry | null>(null);
  const [editName, setEditName] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const [deletingEntry, setDeletingEntry] = useState<PassengerEntry | null>(
    null
  );

  const quickNameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuickError(null);
    setEditError(null);
    setEditingEntry(null);
    setDeletingEntry(null);
    setSearchQuery('');
    setAddModalOpen(passengers.length === 0);
  }, [isOpen, passengers.length]);

  useEffect(() => {
    if (isOpen && addModalOpen) {
      const timer = window.setTimeout(() => {
        quickNameInputRef.current?.focus();
      }, 70);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen, addModalOpen]);

  const statsMap = useMemo(
    () => buildPassengerStatsMap(history, passengers),
    [history, passengers]
  );

  const totalGlobalTrips = useMemo(() => {
    let sum = 0;
    for (const st of statsMap.values()) {
      sum += st.receiptCount;
    }
    return sum;
  }, [statsMap]);

  const filteredPassengers = useMemo(() => {
    const key = normalizePassengerKey(searchQuery);
    const base = [...passengers].sort((a, b) =>
      a.name.localeCompare(b.name, 'vi')
    );
    if (!key) return base;
    return base.filter(
      (p) =>
        normalizePassengerKey(p.name).includes(key) ||
        (p.note ? normalizePassengerKey(p.note).includes(key) : false)
    );
  }, [passengers, searchQuery]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validatePassengerName(quickName);
    if (!check.ok) {
      setQuickError(check.error);
      return;
    }

    const dup = passengers.find(
      (p) =>
        normalizePassengerKey(p.name) === normalizePassengerKey(check.cleaned)
    );
    if (dup) {
      setQuickError(`"${dup.name}" đã có trong danh bạ.`);
      return;
    }

    const created = onAddPassenger(check.cleaned, quickNote.trim() || undefined);
    setQuickName('');
    setQuickNote('');
    setQuickError(null);
    setAddModalOpen(false);
    notify.success(`Đã thêm "${created.name}" vào danh bạ người đi.`, {
      title: 'Lưu thành công!',
      icon: <IconUserPlus className="w-5 h-5" />,
      iconTone: 'emerald',
      dedupeKey: `psg-add-${created.id}`,
    });

    if (isPickMode && pickTargetReceipt && onPickPassenger) {
      onPickPassenger(pickTargetReceipt.id, {
        id: created.id,
        name: created.name,
      });
      onClose();
    }
  };

  const openEditDialog = (entry: PassengerEntry) => {
    setEditingEntry(entry);
    setEditName(entry.name);
    setEditNote(entry.note || '');
    setEditError(null);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    const check = validatePassengerName(editName);
    if (!check.ok) {
      setEditError(check.error);
      return;
    }

    const dup = passengers.find(
      (p) =>
        p.id !== editingEntry.id &&
        normalizePassengerKey(p.name) === normalizePassengerKey(check.cleaned)
    );
    if (dup) {
      setEditError(`Tên "${dup.name}" đã tồn tại trong danh bạ.`);
      return;
    }

    onUpdatePassenger(
      editingEntry.id,
      check.cleaned,
      editNote.trim() || undefined
    );
    notify.success(`Đã cập nhật thông tin "${check.cleaned}".`, {
      title: 'Cập nhật thành công!',
      icon: <IconCheck className="w-5 h-5" />,
      iconTone: 'emerald',
      dedupeKey: `psg-edit-${editingEntry.id}`,
    });
    setEditingEntry(null);
    setEditError(null);
  };

  const handleConfirmDelete = () => {
    if (!deletingEntry) return;
    const deletedName = deletingEntry.name;
    onDeletePassenger(deletingEntry.id);
    if (activePassengerFilterId === deletingEntry.id) {
      onSelectFilterPassenger?.(null);
    }
    notify.success(`Đã xóa "${deletedName}" khỏi danh bạ người đi.`, {
      title: 'Đã xóa dữ liệu',
      icon: <IconDelete className="w-5 h-5" />,
      iconTone: 'red',
      dedupeKey: `psg-delete-${deletingEntry.id}`,
    });
    setDeletingEntry(null);
  };

  const handleQuickSelectEntry = (entry: PassengerEntry) => {
    if (isPickMode && pickTargetReceipt && onPickPassenger) {
      onPickPassenger(pickTargetReceipt.id, {
        id: entry.id,
        name: entry.name,
      });
      onClose();
      return;
    }

    if (onSelectFilterPassenger) {
      const isCurrentlyFiltered =
        activePassengerFilterId === entry.id ||
        (!activePassengerFilterId &&
          Boolean(activePassengerFilterName) &&
          normalizePassengerKey(activePassengerFilterName!) ===
            normalizePassengerKey(entry.name));
      onSelectFilterPassenger(isCurrentlyFiltered ? null : entry);
      onClose();
    }
  };

  const isEntryHighlighted = (entry: PassengerEntry): boolean => {
    if (isPickMode && pickTargetReceipt) {
      return (
        pickTargetReceipt.passengerId === entry.id ||
        Boolean(
          pickTargetReceipt.passengerName &&
            normalizePassengerKey(pickTargetReceipt.passengerName) ===
              normalizePassengerKey(entry.name)
        )
      );
    }
    return (
      activePassengerFilterId === entry.id ||
      (!activePassengerFilterId &&
        Boolean(activePassengerFilterName) &&
        normalizePassengerKey(activePassengerFilterName!) ===
          normalizePassengerKey(entry.name))
    );
  };

  const directorySubtitle =
    isPickMode && pickTargetReceipt
      ? `Chọn cho ${pickTargetReceipt.order_id || 'hóa đơn'} · ${passengers.length} người`
      : `${passengers.length} người đã lưu · ${totalGlobalTrips} chuyến`;

  const directoryFooter =
    (isPickMode && pickTargetReceipt?.passengerName) ||
    (!isPickMode && activePassengerFilterName) ? (
      isPickMode && pickTargetReceipt?.passengerName && onPickPassenger ? (
        <button
          type="button"
          onClick={() => {
            onPickPassenger(pickTargetReceipt.id, null);
            onClose();
          }}
          className="w-full min-h-[46px] rounded-2xl border border-red-200/80 dark:border-red-500/30 bg-red-50/80 dark:bg-red-500/10 hover:bg-red-100 text-red-600 dark:text-red-400 text-xs font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
        >
          <IconUserRemove className="w-4 h-4" />
          <span>Bỏ chọn người đi khỏi hóa đơn này</span>
        </button>
      ) : onSelectFilterPassenger ? (
        <button
          type="button"
          onClick={() => {
            onSelectFilterPassenger(null);
            onClose();
          }}
          className="w-full min-h-[46px] rounded-2xl border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.98]"
        >
          <IconClose className="w-4 h-4" />
          <span>Bỏ bộ lọc ({activePassengerFilterName})</span>
        </button>
      ) : undefined
    ) : undefined;

  return (
    <>
      <AppPopup
        isOpen={isOpen}
        onClose={onClose}
        variant="center"
        size="lg"
        zIndexClass="z-50"
        pauseDismiss={Boolean(addModalOpen || editingEntry || deletingEntry)}
        scrollableBody={false}
        containerClassName="bg-[#F4F6F8]/96 dark:bg-[#1C1C1E]/96"
        title="Danh bạ người đi"
        subtitle={directorySubtitle}
        icon={<IconUsers className="w-4 h-4 text-white" />}
        iconTone="brand"
        headerActions={
          <button
            type="button"
            onClick={() => {
              setQuickError(null);
              setQuickName('');
              setQuickNote('');
              setAddModalOpen(true);
            }}
            aria-label="Thêm người đi mới"
            title="Thêm người đi"
            className="min-h-[40px] min-w-[40px] px-3 rounded-full bg-[#008080] hover:bg-[#006a6a] active:scale-95 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-[0_4px_12px_rgba(0,128,128,0.25)] transition-all"
          >
            <IconUserPlus className="w-4 h-4" />
            <span className="hidden sm:inline">Thêm</span>
          </button>
        }
        footer={directoryFooter}
      >
        {/* Statistics & Search Header Area */}
        <div className="px-4 py-3 bg-white dark:bg-[#1C1C1E] border-b border-black/[0.06] dark:border-white/[0.08] space-y-2.5 shrink-0">
          {/* Compact Icon-Driven Summary Strip */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-teal-50/75 dark:bg-teal-500/10 border border-teal-100/90 dark:border-teal-500/20 px-3 py-2 flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#008080] text-white flex items-center justify-center shadow-xs shrink-0">
                <IconUsers className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex items-baseline gap-1.5">
                <span className="text-base font-bold text-[#007070] dark:text-teal-200 tabular-nums">
                  {passengers.length}
                </span>
                <span className="text-[11px] text-teal-800/80 dark:text-teal-300/90 font-medium truncate">
                  Liên hệ
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-sky-50/75 dark:bg-sky-500/10 border border-sky-100/90 dark:border-sky-500/20 px-3 py-2 flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#0284C7] text-white flex items-center justify-center shadow-xs shrink-0">
                <IconCar className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex items-baseline gap-1.5">
                <span className="text-base font-bold text-sky-700 dark:text-sky-200 tabular-nums">
                  {totalGlobalTrips}
                </span>
                <span className="text-[11px] text-sky-800/80 dark:text-sky-300/90 font-medium truncate">
                  Chuyến
                </span>
              </div>
            </div>
          </div>

          {/* Search Bar with Clear Button */}
          <div className="relative">
            <IconSearch className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm kiếm theo tên hoặc ghi chú..."
              aria-label="Tìm kiếm theo tên người đi"
              className="w-full min-h-[44px] rounded-2xl border border-slate-200/90 dark:border-white/15 bg-slate-100/90 dark:bg-white/[0.06] pl-10 pr-9 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080] focus:bg-white dark:focus:bg-[#2C2C2E] transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Xóa tìm kiếm"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors"
              >
                <IconClose className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Passenger Cards List */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4 space-y-2.5">
          {filteredPassengers.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 dark:border-white/20 bg-white/90 dark:bg-white/[0.03] py-12 px-6 text-center shadow-xs">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-400 dark:text-slate-500 mb-3">
                <IconUsers className="w-7 h-7" />
              </div>
              <div className="text-base font-bold text-slate-800 dark:text-white">
                {passengers.length === 0
                  ? 'Danh bạ người đi đang trống'
                  : 'Không tìm thấy người đi phù hợp'}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto leading-relaxed">
                {passengers.length === 0
                  ? 'Chạm nút "Thêm mới" phía trên để lưu thông tin khách hàng và hành khách quen.'
                  : 'Thử tìm kiếm với từ khóa khác hoặc xóa bộ lọc tìm kiếm.'}
              </p>
              {passengers.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickError(null);
                    setQuickName('');
                    setQuickNote('');
                    setAddModalOpen(true);
                  }}
                  className="mt-4 min-h-[44px] px-5 rounded-2xl bg-[#008080] hover:bg-[#006a6a] text-white text-xs font-semibold shadow-md transition-all active:scale-95 inline-flex items-center gap-2"
                >
                  <IconPlus className="w-4 h-4" />
                  <span>Thêm người đi đầu tiên</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredPassengers.map((entry) => {
                const stat = statsMap.get(entry.id) || {
                  receiptCount: 0,
                  totalReceived: 0,
                };
                const highlighted = isEntryHighlighted(entry);
                const phone = extractPhoneFromNote(entry.note);
                const telHref = phone ? phone.replace(/[^\d+]/g, '') : '';
                const secondaryNote = extractNoteWithoutPhone(entry.note);

                return (
                  <div
                    key={entry.id}
                    data-passenger-card={entry.id}
                    className={`rounded-2xl border p-3 sm:p-3.5 space-y-2 transition-all duration-150 ${
                      highlighted
                        ? 'bg-teal-50/90 dark:bg-teal-500/15 border-[#008080]/40 dark:border-teal-400/40 shadow-xs'
                        : 'bg-white dark:bg-[#222224] border-black/[0.06] dark:border-white/[0.08] hover:border-[#008080]/30 shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
                    }`}
                  >
                    {/* Dòng 1: Icon đại diện + Tên đầy đủ + Icon sửa + Icon xóa */}
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleQuickSelectEntry(entry)}
                        className="flex items-start gap-2.5 min-w-0 flex-1 text-left rounded-xl py-0.5 active:scale-[0.99] transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]/50"
                        title={
                          isPickMode
                            ? `Chọn ${entry.name} cho hóa đơn`
                            : highlighted
                              ? `Bỏ lọc theo ${entry.name}`
                              : `Lọc lịch sử theo ${entry.name}`
                        }
                      >
                        <span
                          className={`relative w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                            highlighted
                              ? 'bg-[#008080] text-white shadow-xs'
                              : 'bg-teal-50 dark:bg-teal-500/15 text-[#007070] dark:text-teal-300 border border-[#008080]/15 dark:border-teal-400/20'
                          }`}
                        >
                          <IconUser
                            active={highlighted}
                            className="w-[18px] h-[18px]"
                          />
                          {highlighted && (
                            <span
                              aria-hidden="true"
                              className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 text-white flex items-center justify-center ring-2 ring-white dark:ring-[#222224]"
                            >
                              <IconCheck className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </span>

                        <span className="text-[15px] font-semibold leading-snug text-slate-900 dark:text-white break-words min-w-0 flex-1 pt-1.5">
                          {entry.name}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditDialog(entry)}
                          aria-label={`Chỉnh sửa ${entry.name}`}
                          title="Chỉnh sửa thông tin"
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100/90 dark:bg-white/[0.07] hover:bg-slate-200/80 dark:hover:bg-white/15 active:scale-95 flex items-center justify-center text-slate-600 dark:text-slate-300 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#008080]/50"
                        >
                          <IconEdit className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setDeletingEntry(entry)}
                          aria-label={`Xóa ${entry.name}`}
                          title="Xóa khỏi danh bạ"
                          className="min-h-[40px] min-w-[40px] rounded-xl bg-red-50/90 dark:bg-red-500/15 hover:bg-red-100 dark:hover:bg-red-500/25 active:scale-95 text-red-600 dark:text-red-400 flex items-center justify-center transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400/50"
                        >
                          <IconDelete className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Dòng 2: Thông tin phụ dạng icon + Icon gọi điện (ẩn số điện thoại bằng chữ) */}
                    <div className="flex items-center justify-between gap-2.5 pt-2 border-t border-black/[0.05] dark:border-white/[0.06]">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1 text-xs text-slate-600 dark:text-slate-300">
                        <span
                          className="inline-flex items-center gap-1 shrink-0 tabular-nums"
                          title={`${stat.receiptCount} chuyến`}
                          aria-label={`${stat.receiptCount} chuyến`}
                        >
                          <IconCar className="w-3.5 h-3.5 text-[#008080] dark:text-teal-300" />
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {stat.receiptCount}
                          </span>
                        </span>

                        {stat.receiptCount > 0 && (
                          <span
                            className="inline-flex items-center gap-0.5 shrink-0 tabular-nums"
                            title={`Tổng ${Math.round(
                              stat.totalReceived
                            ).toLocaleString('vi-VN')}đ`}
                          >
                            <IconDollar className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                              {Math.round(stat.totalReceived).toLocaleString(
                                'vi-VN'
                              )}
                              đ
                            </span>
                          </span>
                        )}

                        {secondaryNote && (
                          <span
                            className="inline-flex items-center gap-1 min-w-0 text-slate-500 dark:text-slate-400"
                            title={secondaryNote}
                          >
                            <IconFileText className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                            <span className="truncate">{secondaryNote}</span>
                          </span>
                        )}
                      </div>

                      {phone ? (
                        <a
                          href={`tel:${telHref}`}
                          aria-label={`Gọi điện cho ${entry.name}`}
                          title="Gọi điện"
                          data-passenger-call-btn={entry.id}
                          className="min-h-[40px] min-w-[44px] px-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 active:scale-95 inline-flex items-center justify-center shrink-0 transition-all shadow-2xs focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                        >
                          <IconPhone className="w-4 h-4" />
                        </a>
                      ) : (
                        <span
                          aria-label="Chưa có số điện thoại"
                          title="Chưa có số điện thoại"
                          className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-black/[0.04] dark:border-white/[0.06] text-slate-300 dark:text-slate-600 inline-flex items-center justify-center shrink-0"
                        >
                          <IconPhone className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </AppPopup>

      {/* Add Passenger Popup (Unified iOS Centered Modal) */}
      <AppPopup
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        variant="center"
        size="sm"
        zIndexClass="z-[60]"
        title="Thêm người đi mới"
        subtitle="Lưu vào danh bạ chọn nhanh"
        icon={<IconUserPlus className="w-4 h-4 text-white" />}
        iconTone="brand"
        bodyClassName="p-4 sm:p-5"
      >
        <form onSubmit={handleQuickAdd} className="space-y-4">
          <div className="space-y-3">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Tên hành khách / người đi <span className="text-red-500">*</span>
              </span>
              <input
                ref={quickNameInputRef}
                type="text"
                value={quickName}
                onChange={(e) => {
                  setQuickName(e.target.value);
                  if (quickError) setQuickError(null);
                }}
                placeholder="VD: Nguyễn Văn A..."
                maxLength={80}
                className="w-full min-h-[46px] rounded-2xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 px-3.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Số điện thoại hoặc ghi chú (tùy chọn)
              </span>
              <input
                type="text"
                value={quickNote}
                onChange={(e) => setQuickNote(e.target.value)}
                placeholder="VD: 0984658462 hoặc Khách quen..."
                maxLength={120}
                className="w-full min-h-[46px] rounded-2xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 px-3.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </label>

            {quickError && (
              <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400 px-1">
                {quickError}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="min-h-[46px] rounded-2xl border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-white/5 text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition-colors hover:bg-slate-200 active:scale-[0.98]"
            >
              <IconClose className="w-4 h-4" />
              <span>Hủy</span>
            </button>
            <button
              type="submit"
              className="min-h-[46px] rounded-2xl bg-[#008080] hover:bg-[#006a6a] text-sm font-semibold text-white flex items-center justify-center gap-1.5 shadow-[0_4px_14px_rgba(0,128,128,0.28)] transition-all active:scale-[0.98]"
            >
              <IconCheck className="w-4 h-4" />
              <span>{isPickMode ? 'Thêm & chọn' : 'Lưu người đi'}</span>
            </button>
          </div>
        </form>
      </AppPopup>

      {/* Edit Passenger Popup (Unified iOS Centered Modal) */}
      <AppPopup
        isOpen={Boolean(editingEntry)}
        onClose={() => setEditingEntry(null)}
        variant="center"
        size="sm"
        zIndexClass="z-[60]"
        title="Chỉnh sửa người đi"
        subtitle={editingEntry?.name}
        icon={<IconEdit className="w-4 h-4 text-white" />}
        iconTone="brand"
        bodyClassName="p-4 sm:p-5"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="space-y-3">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Tên hành khách / người đi
              </span>
              <input
                type="text"
                value={editName}
                onChange={(e) => {
                  setEditName(e.target.value);
                  if (editError) setEditError(null);
                }}
                autoFocus
                maxLength={80}
                className="w-full min-h-[46px] rounded-2xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Số điện thoại hoặc ghi chú (tùy chọn)
              </span>
              <input
                type="text"
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                maxLength={120}
                placeholder="VD: 0984658462 hoặc Khách quen..."
                className="w-full min-h-[46px] rounded-2xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </label>

            {editError && (
              <p role="alert" className="text-xs font-semibold text-red-600 dark:text-red-400 px-1">
                {editError}
              </p>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed px-1">
              Các hóa đơn đang gắn với người này sẽ tự động cập nhật theo thông tin mới.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setEditingEntry(null)}
              className="min-h-[46px] rounded-2xl border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-white/5 text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition-colors hover:bg-slate-200 active:scale-[0.98]"
            >
              <IconClose className="w-4 h-4" />
              <span>Hủy</span>
            </button>
            <button
              type="submit"
              className="min-h-[46px] rounded-2xl bg-[#008080] hover:bg-[#006a6a] text-sm font-semibold text-white flex items-center justify-center gap-1.5 shadow-[0_4px_14px_rgba(0,128,128,0.28)] transition-all active:scale-[0.98]"
            >
              <IconCheck className="w-4 h-4" />
              <span>Lưu thay đổi</span>
            </button>
          </div>
        </form>
      </AppPopup>

      {/* Delete Confirmation Dialog */}
      <AppConfirmPopup
        isOpen={Boolean(deletingEntry)}
        onCancel={() => setDeletingEntry(null)}
        onConfirm={handleConfirmDelete}
        zIndexClass="z-[65]"
        tone="danger"
        icon={<IconDelete className="w-6 h-6" />}
        title="Xóa khỏi danh bạ?"
        description={
          <>
            Bạn có chắc chắn muốn xóa <span className="font-bold text-slate-900 dark:text-white">{deletingEntry?.name}</span> khỏi danh bạ chọn nhanh?
          </>
        }
        note="Toàn bộ lịch sử hóa đơn và thống kê doanh thu hiện có vẫn được giữ nguyên."
        confirmLabel="Xóa hành khách"
        cancelLabel="Hủy"
      />
    </>
  );
};
