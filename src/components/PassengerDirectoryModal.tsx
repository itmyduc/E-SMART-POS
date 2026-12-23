import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IconCheck,
  IconClose,
  IconDelete,
  IconEdit,
  IconFilter,
  IconPlus,
  IconSearch,
  IconTile,
  IconUserPlus,
  IconUsers,
} from './AppIcons';
import { PassengerEntry, ReceiptData } from '../types/receipt';
import {
  buildPassengerStatsMap,
  getPassengerInitials,
  normalizePassengerKey,
  validatePassengerName,
} from '../utils/passengerDirectory';

interface PassengerDirectoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  passengers: PassengerEntry[];
  history: ReceiptData[];
  activePassengerFilterId?: string | null;
  activePassengerFilterName?: string | null;
  onAddPassenger: (name: string, note?: string) => PassengerEntry;
  onUpdatePassenger: (id: string, name: string, note?: string) => void;
  onDeletePassenger: (id: string) => void;
  onSelectFilterPassenger?: (entry: PassengerEntry | null) => void;
}

export const PassengerDirectoryModal: React.FC<PassengerDirectoryModalProps> = ({
  isOpen,
  onClose,
  passengers,
  history,
  activePassengerFilterId,
  activePassengerFilterName,
  onAddPassenger,
  onUpdatePassenger,
  onDeletePassenger,
  onSelectFilterPassenger,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickNote, setQuickNote] = useState('');
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);

  const [editingEntry, setEditingEntry] = useState<PassengerEntry | null>(null);
  const [editName, setEditName] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const [deletingEntry, setDeletingEntry] = useState<PassengerEntry | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuickError(null);
    setEditError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deletingEntry) {
        setDeletingEntry(null);
      } else if (editingEntry) {
        setEditingEntry(null);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, editingEntry, deletingEntry, onClose]);

  const statsMap = useMemo(
    () => buildPassengerStatsMap(history, passengers),
    [history, passengers]
  );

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

  if (!isOpen || typeof document === 'undefined') return null;

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validatePassengerName(quickName);
    if (!check.ok) {
      setQuickError(check.error);
      return;
    }

    const dup = passengers.find(
      (p) => normalizePassengerKey(p.name) === normalizePassengerKey(check.cleaned)
    );
    if (dup) {
      setQuickError(`"${dup.name}" đã có trong danh bạ.`);
      return;
    }

    onAddPassenger(check.cleaned, quickNote.trim() || undefined);
    setQuickName('');
    setQuickNote('');
    setShowNoteInput(false);
    setQuickError(null);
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

    onUpdatePassenger(editingEntry.id, check.cleaned, editNote.trim() || undefined);
    setEditingEntry(null);
    setEditError(null);
  };

  const handleConfirmDelete = () => {
    if (!deletingEntry) return;
    onDeletePassenger(deletingEntry.id);
    if (activePassengerFilterId === deletingEntry.id) {
      onSelectFilterPassenger?.(null);
    }
    setDeletingEntry(null);
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Danh bạ người đi"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 backdrop-blur-md animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !editingEntry && !deletingEntry) {
          onClose();
        }
      }}
    >
      <div className="relative w-full sm:max-w-lg rounded-t-[26px] sm:rounded-[26px] bg-[#F7F8FA] dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/[0.12] shadow-[0_24px_64px_rgba(0,0,0,0.28)] overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <IconTile tone="brand" size="md">
              <IconUsers className="w-4 h-4" />
            </IconTile>
            <div className="min-w-0">
              <h3 className="text-[16px] font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                Danh bạ người đi
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {passengers.length} người đã lưu · Đồng bộ lịch sử hóa đơn
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng danh bạ"
            title="Đóng"
            className="min-h-[40px] min-w-[40px] rounded-full bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/[0.09] flex items-center justify-center text-slate-600 dark:text-slate-300 transition-colors shrink-0"
          >
            <IconClose className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Create + Search Controls */}
        <div className="p-3.5 sm:p-4 bg-white dark:bg-[#1C1C1E] border-b border-black/[0.06] dark:border-white/[0.08] space-y-2.5 shrink-0">
          <form onSubmit={handleQuickAdd} className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <IconUserPlus className="w-4 h-4 text-[#008080] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={quickName}
                  onChange={(e) => {
                    setQuickName(e.target.value);
                    if (quickError) setQuickError(null);
                  }}
                  placeholder="Nhập nhanh tên người đi..."
                  aria-label="Tên người đi mới"
                  maxLength={80}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/70 dark:bg-white/5 pl-9 pr-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080] focus:bg-white"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowNoteInput((prev) => !prev)}
                aria-label={showNoteInput ? 'Ẩn ghi chú' : 'Thêm ghi chú'}
                title={showNoteInput ? 'Ẩn ghi chú' : 'Ghi chú (tuỳ chọn)'}
                aria-pressed={showNoteInput}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border transition-colors shrink-0 ${
                  showNoteInput
                    ? 'border-[#008080] bg-teal-50 text-[#007070]'
                    : 'border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-50'
                }`}
              >
                <IconEdit className="w-4 h-4" />
              </button>

              <button
                type="submit"
                aria-label="Thêm người đi"
                title="Thêm vào danh bạ"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#008080] hover:bg-[#006a6a] active:scale-[0.97] text-white shadow-sm transition-all shrink-0"
              >
                <IconPlus className="w-4 h-4" />
              </button>
            </div>

            {showNoteInput && (
              <input
                type="text"
                value={quickNote}
                onChange={(e) => setQuickNote(e.target.value)}
                placeholder="Ghi chú ngắn (VD: Khách quen, Công tác...)"
                aria-label="Ghi chú người đi"
                maxLength={120}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/70 dark:bg-white/5 px-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            )}

            {quickError && (
              <p role="alert" className="text-xs font-medium text-red-600 px-1">
                {quickError}
              </p>
            )}
          </form>

          {passengers.length > 0 && (
            <div className="relative">
              <IconSearch className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm nhanh trong danh bạ..."
                aria-label="Tìm kiếm người đi"
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-100/75 dark:bg-white/5 pl-9 pr-8 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080] focus:bg-white"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa tìm kiếm"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700"
                >
                  <IconClose className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Directory List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-2">
          {filteredPassengers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 dark:border-white/15 bg-white/80 dark:bg-white/5 py-10 px-4 text-center">
              <IconUsers className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <div className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {passengers.length === 0
                  ? 'Danh bạ người đi đang trống'
                  : 'Không tìm thấy kết quả phù hợp'}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {passengers.length === 0
                  ? 'Nhập tên ở ô phía trên rồi chạm nút + để lưu dùng nhiều lần.'
                  : 'Thử từ khóa khác hoặc xóa bộ lọc tìm kiếm.'}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#242426] divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden shadow-xs">
              {filteredPassengers.map((entry) => {
                const stat = statsMap.get(entry.id) || {
                  receiptCount: 0,
                  totalReceived: 0,
                };
                const isFiltered =
                  activePassengerFilterId === entry.id ||
                  (!activePassengerFilterId &&
                    activePassengerFilterName &&
                    normalizePassengerKey(activePassengerFilterName) ===
                      normalizePassengerKey(entry.name));

                return (
                  <div
                    key={entry.id}
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors ${
                      isFiltered
                        ? 'bg-teal-50/75 dark:bg-teal-500/15'
                        : 'hover:bg-slate-50/80 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                          isFiltered
                            ? 'bg-[#008080] text-white'
                            : 'bg-[#008080]/10 text-[#007070] dark:bg-teal-400/15 dark:text-teal-300'
                        }`}
                      >
                        {getPassengerInitials(entry.name)}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {entry.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate mt-0.5">
                          <span>{stat.receiptCount} chuyến</span>
                          {stat.receiptCount > 0 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-medium text-[#007070] dark:text-teal-300">
                                {Math.round(stat.totalReceived).toLocaleString('vi-VN')}đ
                              </span>
                            </>
                          )}
                          {entry.note && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{entry.note}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {onSelectFilterPassenger && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectFilterPassenger(isFiltered ? null : entry);
                            onClose();
                          }}
                          aria-label={
                            isFiltered
                              ? `Bỏ lọc theo ${entry.name}`
                              : `Lọc hóa đơn theo ${entry.name}`
                          }
                          title={
                            isFiltered
                              ? 'Bỏ lọc biểu đồ & lịch sử'
                              : 'Lọc biểu đồ & lịch sử'
                          }
                          className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-colors ${
                            isFiltered
                              ? 'bg-[#008080] text-white'
                              : 'text-slate-500 hover:text-[#007070] hover:bg-teal-50 dark:hover:bg-white/10'
                          }`}
                        >
                          <IconFilter className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openEditDialog(entry)}
                        aria-label={`Sửa ${entry.name}`}
                        title="Đổi tên / Sửa ghi chú"
                        className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:text-[#007070] hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                      >
                        <IconEdit className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeletingEntry(entry)}
                        aria-label={`Xóa ${entry.name}`}
                        title="Xóa khỏi danh bạ"
                        className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/15 transition-colors"
                      >
                        <IconDelete className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Nested Modern Edit Dialog */}
        {editingEntry && (
          <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-black/35 backdrop-blur-sm">
            <form
              onSubmit={handleSaveEdit}
              className="w-full max-w-sm rounded-[22px] bg-white dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.12] p-4 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                  Chỉnh sửa người đi
                </h4>
                <button
                  type="button"
                  onClick={() => setEditingEntry(null)}
                  aria-label="Hủy chỉnh sửa"
                  className="w-8 h-8 rounded-full bg-black/5 dark:bg-white/10 flex items-center justify-center text-slate-500"
                >
                  <IconClose className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Tên người đi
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
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 px-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#008080]"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Ghi chú (tùy chọn)
                  </span>
                  <input
                    type="text"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    maxLength={120}
                    placeholder="VD: Khách quen, đối tác..."
                    className="mt-1 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 px-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#008080]"
                  />
                </label>

                {editError && (
                  <p role="alert" className="text-xs font-medium text-red-600">
                    {editError}
                  </p>
                )}

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Các hóa đơn đang gắn với người này sẽ tự động cập nhật theo tên mới.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingEntry(null)}
                  className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
                >
                  <IconClose className="w-4 h-4" />
                  <span>Hủy</span>
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-[#008080] hover:bg-[#006a6a] text-sm font-semibold text-white flex items-center justify-center gap-1.5"
                >
                  <IconCheck className="w-4 h-4" />
                  <span>Lưu</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Nested Modern Delete Confirmation Dialog */}
        {deletingEntry && (
          <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-black/35 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-[22px] bg-white dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.12] p-4 shadow-2xl space-y-3">
              <div className="flex items-start gap-3">
                <IconTile tone="red" size="md">
                  <IconDelete className="w-4 h-4" />
                </IconTile>
                <div className="min-w-0">
                  <h4 className="text-[15px] font-semibold text-slate-900 dark:text-white">
                    Xóa khỏi danh bạ?
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    Xóa <span className="font-semibold">{deletingEntry.name}</span> khỏi danh bạ chọn nhanh. Toàn bộ lịch sử hóa đơn hiện có vẫn được giữ nguyên.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDeletingEntry(null)}
                  className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
                >
                  <IconClose className="w-4 h-4" />
                  <span>Hủy</span>
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-sm font-semibold text-white flex items-center justify-center gap-1.5"
                >
                  <IconDelete className="w-4 h-4" />
                  <span>Xóa</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
