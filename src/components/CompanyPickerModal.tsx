import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconBrand,
  IconCheck,
  IconClose,
  IconDelete,
  IconSearch,
  IconTile,
} from './AppIcons';
import { ReceiptData } from '../types/receipt';
import {
  cleanCompanyName,
  getCompanyInitials,
  normalizeCompanyKey,
} from '../utils/contactsBridge';

interface CompanyPickerModalProps {
  isOpen: boolean;
  receipt: ReceiptData | null;
  recentCompanyNames: Array<{ name: string; count: number }>;
  onClose: () => void;
  onConfirm: (companyName: string | undefined) => void;
}

export const CompanyPickerModal: React.FC<CompanyPickerModalProps> = ({
  isOpen,
  receipt,
  recentCompanyNames,
  onClose,
  onConfirm,
}) => {
  const [companyDraft, setCompanyDraft] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen || !receipt) return;
    setCompanyDraft(receipt.companyName || '');
    setSearchQuery('');
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
  }, [isOpen, receipt]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const filteredSuggestions = useMemo(() => {
    const q = (searchQuery.trim() || companyDraft.trim()).toLocaleLowerCase('vi');
    if (!q) return recentCompanyNames;
    // If the user has an exact match selected, still show all companies so switching is easy
    const exactMatch = recentCompanyNames.some(
      (c) => normalizeCompanyKey(c.name) === q
    );
    if (exactMatch && !searchQuery.trim()) return recentCompanyNames;
    return recentCompanyNames.filter((c) =>
      c.name.toLocaleLowerCase('vi').includes(q)
    );
  }, [recentCompanyNames, searchQuery, companyDraft]);

  if (!isOpen || !receipt) return null;

  const hasExistingCompany = Boolean(cleanCompanyName(receipt.companyName));
  const normalizedDraft = cleanCompanyName(companyDraft);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(normalizedDraft);
    onClose();
  };

  const handleRemove = () => {
    onConfirm(undefined);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-md p-0 sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="company-picker-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-lg max-h-[88dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-2xl border border-white/70 dark:border-white/[0.12] shadow-[0_24px_64px_rgba(0,0,0,0.22)] overflow-hidden"
      >
        {/* Mobile sheet drag handle */}
        <div className="pt-2.5 pb-0.5 flex justify-center sm:hidden shrink-0">
          <div className="w-9 h-1 rounded-full bg-black/15 dark:bg-white/25" />
        </div>

        {/* Header */}
        <div className="px-4 sm:px-5 pt-3 pb-3 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <IconTile tone="indigo" size="lg">
              <IconBrand className="w-5 h-5" />
            </IconTile>
            <div className="min-w-0">
              <h2
                id="company-picker-title"
                className="text-[16px] font-semibold tracking-tight text-slate-900 dark:text-white truncate"
              >
                Thông tin công ty
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                {receipt.order_id || 'Chưa có mã chuyến'} · {receipt.total_pay_display}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="min-w-[40px] min-h-[40px] rounded-full bg-black/[0.04] dark:bg-white/[0.08] hover:bg-black/[0.08] dark:hover:bg-white/[0.14] text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors shrink-0"
          >
            <IconClose className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {/* Manual Company Name Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="company-manual-name"
              className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
            >
              <IconBrand className="w-3.5 h-3.5 text-[#5856D6] dark:text-[#A8A6FF]" />
              <span>Tên công ty (có thể để trống)</span>
            </label>
            <div className="relative">
              <IconBrand className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                id="company-manual-name"
                type="text"
                value={companyDraft}
                onChange={(e) => setCompanyDraft(e.target.value)}
                placeholder="VD: Công ty TNHH ABC, Tập đoàn Vingroup..."
                maxLength={120}
                className="w-full min-h-[46px] rounded-[16px] border border-black/[0.08] dark:border-white/[0.12] bg-slate-50/80 dark:bg-white/[0.06] pl-10 pr-10 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#5856D6]"
              />
              {companyDraft && (
                <button
                  type="button"
                  onClick={() => setCompanyDraft('')}
                  aria-label="Xóa ô nhập"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] absolute right-1.5 top-1/2 -translate-y-1/2 transition-colors"
                >
                  <IconClose className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Search & Auto-suggest previously entered companies */}
          {recentCompanyNames.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <IconBrand className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Công ty đã nhập trước đây</span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {filteredSuggestions.length} gợi ý
                </span>
              </div>

              {recentCompanyNames.length >= 5 && (
                <div className="relative">
                  <IconSearch className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Lọc nhanh tên công ty..."
                    aria-label="Lọc tên công ty gợi ý"
                    className="w-full min-h-[42px] rounded-[14px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-white/[0.04] pl-10 pr-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#5856D6]"
                  />
                </div>
              )}

              <div className="rounded-[18px] border border-black/[0.06] dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.04] divide-y divide-black/[0.05] dark:divide-white/[0.07] max-h-60 overflow-y-auto">
                {filteredSuggestions.length === 0 ? (
                  <div className="px-4 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                    Chưa có công ty khớp từ khóa. Nhấn <strong>Lưu</strong> để thêm tên mới.
                  </div>
                ) : (
                  filteredSuggestions.map((entry) => {
                    const isSelected =
                      normalizeCompanyKey(companyDraft) ===
                      normalizeCompanyKey(entry.name);
                    return (
                      <button
                        key={normalizeCompanyKey(entry.name)}
                        type="button"
                        onClick={() => setCompanyDraft(entry.name)}
                        className={`w-full min-h-[50px] px-3.5 py-2.5 text-left flex items-center gap-3 transition-colors ${
                          isSelected
                            ? 'bg-[#5856D6]/10 dark:bg-[#5E5CE6]/20'
                            : 'hover:bg-slate-50/90 dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`w-9 h-9 rounded-[11px] text-xs font-semibold flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-[#5856D6] text-white'
                              : 'bg-[#5856D6]/10 dark:bg-[#5E5CE6]/20 text-[#5856D6] dark:text-[#A8A6FF]'
                          }`}
                        >
                          {getCompanyInitials(entry.name)}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                            {entry.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            {entry.count} hóa đơn
                          </div>
                        </div>
                        {isSelected && (
                          <IconCheck className="w-4 h-4 text-[#5856D6] dark:text-[#A8A6FF] shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {recentCompanyNames.length === 0 && (
            <div className="rounded-[16px] border border-black/[0.06] dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.04] px-3.5 py-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Các tên công ty bạn từng nhập sẽ tự động lưu gợi ý tại đây để chọn nhanh cho những hóa đơn tiếp theo.
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-4 sm:px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#1C1C1E]/80 backdrop-blur-xl flex flex-wrap items-center justify-between gap-2 shrink-0">
          {hasExistingCompany ? (
            <button
              type="button"
              onClick={handleRemove}
              className="min-h-[44px] px-3 rounded-[14px] border border-red-200/90 dark:border-red-500/30 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 inline-flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap"
            >
              <IconDelete className="w-4 h-4" />
              <span>Xóa công ty</span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-400 dark:text-slate-500 hidden sm:inline">
              Có thể để trống nếu là khách lẻ
            </span>
          )}

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-[14px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-white/[0.06] hover:bg-slate-50 dark:hover:bg-white/[0.1] text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-4 sm:px-5 rounded-[14px] bg-[#008080] hover:bg-[#006a6a] active:scale-[0.99] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap"
            >
              <IconCheck className="w-4 h-4" />
              <span>Lưu công ty</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
