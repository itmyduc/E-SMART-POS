import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IconCheck,
  IconClose,
  IconSearch,
  IconTile,
  IconUser,
  IconUserPlus,
  IconUserRemove,
  IconUsers,
} from './AppIcons';
import { PassengerEntry, ReceiptData } from '../types/receipt';
import {
  getPassengerInitials,
  normalizePassengerKey,
  validatePassengerName,
} from '../utils/passengerDirectory';

interface AssignPassengerModalProps {
  receipt: ReceiptData | null;
  passengers: PassengerEntry[];
  onClose: () => void;
  onAddPassenger: (name: string, note?: string) => PassengerEntry;
  onAssign: (
    receiptId: string,
    passenger: { id?: string; name?: string } | null
  ) => void;
  onOpenDirectory: () => void;
}

export const AssignPassengerModal: React.FC<AssignPassengerModalProps> = ({
  receipt,
  passengers,
  onClose,
  onAddPassenger,
  onAssign,
  onOpenDirectory,
}) => {
  const [nameInput, setNameInput] = useState('');
  const [saveToDirectory, setSaveToDirectory] = useState(true);
  const [inputError, setInputError] = useState<string | null>(null);

  useEffect(() => {
    if (!receipt) return;
    setNameInput(receipt.passengerName || '');
    setInputError(null);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [receipt, onClose]);

  const filteredPassengers = useMemo(() => {
    const key = normalizePassengerKey(nameInput);
    const sorted = [...passengers].sort((a, b) =>
      a.name.localeCompare(b.name, 'vi')
    );
    if (!key) return sorted;
    return sorted.filter(
      (p) =>
        normalizePassengerKey(p.name).includes(key) ||
        (p.note ? normalizePassengerKey(p.note).includes(key) : false)
    );
  }, [passengers, nameInput]);

  if (!receipt || typeof document === 'undefined') return null;

  const handleManualAssign = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validatePassengerName(nameInput);
    if (!check.ok) {
      setInputError(check.error);
      return;
    }

    const existing = passengers.find(
      (p) => normalizePassengerKey(p.name) === normalizePassengerKey(check.cleaned)
    );

    if (existing) {
      onAssign(receipt.id, { id: existing.id, name: existing.name });
      onClose();
      return;
    }

    if (saveToDirectory) {
      const created = onAddPassenger(check.cleaned);
      onAssign(receipt.id, { id: created.id, name: created.name });
    } else {
      onAssign(receipt.id, { name: check.cleaned });
    }
    onClose();
  };

  const handlePickExisting = (entry: PassengerEntry) => {
    onAssign(receipt.id, { id: entry.id, name: entry.name });
    onClose();
  };

  const handleClearAssignment = () => {
    onAssign(receipt.id, null);
    onClose();
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chọn người đi cho hóa đơn"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/45 backdrop-blur-md animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full sm:max-w-md rounded-t-[26px] sm:rounded-[26px] bg-[#F7F8FA] dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/[0.12] shadow-[0_24px_64px_rgba(0,0,0,0.28)] overflow-hidden flex flex-col max-h-[88dvh]">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <IconTile tone="brand" size="md">
              <IconUserPlus className="w-4 h-4" />
            </IconTile>
            <div className="min-w-0">
              <h3 className="text-[16px] font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                Gán người đi
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {receipt.order_id || 'Biên lai'} · {receipt.total_pay_display}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDirectory();
              }}
              aria-label="Mở danh bạ người đi"
              title="Quản lý danh bạ người đi"
              className="min-h-[40px] min-w-[40px] rounded-full bg-teal-50 dark:bg-teal-500/15 hover:bg-teal-100 flex items-center justify-center text-[#007070] dark:text-teal-300 transition-colors"
            >
              <IconUsers className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              title="Đóng"
              className="min-h-[40px] min-w-[40px] rounded-full bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/[0.09] flex items-center justify-center text-slate-600 dark:text-slate-300 transition-colors"
            >
              <IconClose className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Manual Entry / Filter Input */}
        <form
          onSubmit={handleManualAssign}
          className="p-3.5 sm:p-4 bg-white dark:bg-[#1C1C1E] border-b border-black/[0.06] dark:border-white/[0.08] space-y-2.5 shrink-0"
        >
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <IconSearch className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  if (inputError) setInputError(null);
                }}
                placeholder="Tìm hoặc nhập tên người đi mới..."
                aria-label="Tên người đi"
                maxLength={80}
                autoFocus
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/80 dark:bg-white/5 pl-9 pr-8 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080] focus:bg-white"
              />
              {nameInput && (
                <button
                  type="button"
                  onClick={() => setNameInput('')}
                  aria-label="Xóa nội dung"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700"
                >
                  <IconClose className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="submit"
              aria-label="Xác nhận gán tên người đi"
              title="Lưu & Gán vào hóa đơn"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#008080] hover:bg-[#006a6a] active:scale-[0.97] text-white shadow-sm transition-all shrink-0"
            >
              <IconCheck className="w-4 h-4" />
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none px-0.5">
            <input
              type="checkbox"
              checked={saveToDirectory}
              onChange={(e) => setSaveToDirectory(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-[#008080] focus:ring-[#008080]"
            />
            <span>Tự động lưu tên mới vào Danh bạ để chọn nhanh lần sau</span>
          </label>

          {inputError && (
            <p role="alert" className="text-xs font-medium text-red-600 px-0.5">
              {inputError}
            </p>
          )}
        </form>

        {/* Directory Suggestions */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Danh bạ đã lưu ({filteredPassengers.length})
            </span>
          </div>

          {filteredPassengers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 dark:border-white/15 bg-white/80 dark:bg-white/5 py-7 px-4 text-center">
              <IconUser className="w-7 h-7 text-slate-300 mx-auto mb-1.5" />
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {passengers.length === 0
                  ? 'Chưa có tên nào trong danh bạ'
                  : 'Không trùng tên đã lưu — bấm nút ✓ để dùng tên vừa nhập'}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#242426] divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
              {filteredPassengers.map((entry) => {
                const isSelected =
                  receipt.passengerId === entry.id ||
                  Boolean(
                    receipt.passengerName &&
                      normalizePassengerKey(receipt.passengerName) ===
                        normalizePassengerKey(entry.name)
                  );
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => handlePickExisting(entry)}
                    className={`w-full min-h-[52px] px-3.5 py-2 text-left flex items-center justify-between gap-3 transition-colors ${
                      isSelected
                        ? 'bg-teal-50/80 dark:bg-teal-500/15'
                        : 'hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                          isSelected
                            ? 'bg-[#008080] text-white'
                            : 'bg-[#008080]/10 text-[#007070] dark:bg-teal-400/15 dark:text-teal-300'
                        }`}
                      >
                        {getPassengerInitials(entry.name)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {entry.name}
                        </div>
                        {entry.note && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {entry.note}
                          </div>
                        )}
                      </div>
                    </div>

                    {isSelected && (
                      <IconCheck className="w-4 h-4 text-[#008080] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer: Unassign if currently linked */}
        {receipt.passengerName && (
          <div className="px-4 py-3 bg-white/95 dark:bg-[#1C1C1E]/95 border-t border-black/[0.06] dark:border-white/[0.08] shrink-0">
            <button
              type="button"
              onClick={handleClearAssignment}
              className="w-full min-h-[44px] rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50/60 dark:bg-red-500/10 hover:bg-red-50 text-red-600 dark:text-red-400 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <IconUserRemove className="w-4 h-4" />
              <span>Bỏ gán người đi khỏi hóa đơn này</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
