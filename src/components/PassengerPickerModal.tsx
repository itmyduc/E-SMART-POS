import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconCheck,
  IconClose,
  IconContactBook,
  IconPhone,
  IconRefresh,
  IconSearch,
  IconSettings,
  IconTile,
  IconUser,
  IconUserMinus,
  IconUserPlus,
  IconWarning,
} from './AppIcons';
import { ReceiptData } from '../types/receipt';
import {
  ContactsPermissionState,
  DeviceContact,
  canOpenAndroidAppSettings,
  cleanPassengerName,
  clearContactsDeniedFlag,
  getContactsPermissionState,
  getPassengerInitials,
  loadAndroidContacts,
  normalizePassengerKey,
  openDeviceAppSettings,
  pickContactFromWebApi,
  requestContactsPermission,
} from '../utils/contactsBridge';

interface PassengerPickerModalProps {
  isOpen: boolean;
  receipt: ReceiptData | null;
  recentPassengerNames: string[];
  onClose: () => void;
  onConfirm: (passengerName: string | undefined, passengerContactId?: string) => void;
}

export const PassengerPickerModal: React.FC<PassengerPickerModalProps> = ({
  isOpen,
  receipt,
  recentPassengerNames,
  onClose,
  onConfirm,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [manualName, setManualName] = useState('');
  const [selectedContactId, setSelectedContactId] = useState<string | undefined>(undefined);
  const [showManualInput, setShowManualInput] = useState(true);
  const [permState, setPermState] = useState<ContactsPermissionState>('unsupported');
  const [contacts, setContacts] = useState<DeviceContact[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isLoadingWebContact, setIsLoadingWebContact] = useState(false);

  const manualInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen || !receipt) return;
    setManualName(receipt.passengerName || '');
    setSelectedContactId(receipt.passengerContactId);
    setSearchQuery('');
    setFeedback(null);
    setShowManualInput(true);

    const state = getContactsPermissionState();
    setPermState(state);
    if (state === 'granted') {
      setContacts(loadAndroidContacts());
    } else {
      setContacts([]);
    }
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

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('vi');
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLocaleLowerCase('vi').includes(q) ||
        (c.phone && c.phone.replace(/\s+/g, '').includes(q.replace(/\s+/g, '')))
    );
  }, [contacts, searchQuery]);

  const filteredRecentNames = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('vi');
    const contactNameKeys = new Set(contacts.map((c) => normalizePassengerKey(c.name)));
    return recentPassengerNames
      .filter((name) => !contactNameKeys.has(normalizePassengerKey(name)))
      .filter((name) => (!q ? true : name.toLocaleLowerCase('vi').includes(q)));
  }, [recentPassengerNames, contacts, searchQuery]);

  if (!isOpen || !receipt) return null;

  const hasExistingName = Boolean(cleanPassengerName(receipt.passengerName));
  const normalizedDraft = cleanPassengerName(manualName);

  const handleRequestContacts = () => {
    const result = requestContactsPermission();
    setPermState(result.state);
    setFeedback(result.message);
    if (result.granted) {
      setContacts(loadAndroidContacts());
    } else {
      window.setTimeout(() => {
        const rechecked = getContactsPermissionState();
        setPermState(rechecked);
        if (rechecked === 'granted') {
          setContacts(loadAndroidContacts());
          setFeedback('Đã cấp quyền đọc danh bạ (chỉ đọc) thành công.');
        }
      }, 900);
    }
  };

  const handleRecheckPermission = () => {
    clearContactsDeniedFlag();
    const state = getContactsPermissionState();
    setPermState(state);
    if (state === 'granted') {
      setContacts(loadAndroidContacts());
      setFeedback('Đã nhận quyền đọc danh bạ từ thiết bị.');
    } else {
      setFeedback('Vẫn chưa có quyền danh bạ. Bạn vẫn có thể nhập tên thủ công.');
    }
  };

  const handlePickWebContact = async () => {
    setIsLoadingWebContact(true);
    setFeedback(null);
    try {
      const picked = await pickContactFromWebApi();
      if (picked) {
        setManualName(picked.name);
        setSelectedContactId(picked.id);
        setFeedback(`Đã chọn "${picked.name}"${picked.phone ? ` (${picked.phone})` : ''} từ danh bạ.`);
      }
    } finally {
      setIsLoadingWebContact(false);
    }
  };

  const handleSelectContact = (contact: DeviceContact) => {
    setManualName(contact.name);
    setSelectedContactId(contact.id);
    setFeedback(null);
  };

  const handleSelectRecent = (name: string) => {
    setManualName(name);
    setSelectedContactId(undefined);
    setFeedback(null);
  };

  const handleFocusManual = () => {
    setShowManualInput(true);
    window.setTimeout(() => {
      manualInputRef.current?.focus();
    }, 30);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(normalizedDraft, normalizedDraft ? selectedContactId : undefined);
    onClose();
  };

  const handleRemoveName = () => {
    onConfirm(undefined, undefined);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-md p-0 sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="passenger-picker-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full sm:max-w-lg max-h-[90dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-2xl border border-white/70 dark:border-white/[0.12] shadow-[0_24px_64px_rgba(0,0,0,0.22)] overflow-hidden"
      >
        {/* Mobile sheet drag handle */}
        <div className="pt-2.5 pb-0.5 flex justify-center sm:hidden shrink-0">
          <div className="w-9 h-1 rounded-full bg-black/15 dark:bg-white/25" />
        </div>

        {/* Header */}
        <div className="px-4 sm:px-5 pt-3 pb-3 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <IconTile tone="brand" size="lg">
              <IconContactBook className="w-5 h-5" />
            </IconTile>
            <div className="min-w-0">
              <h2
                id="passenger-picker-title"
                className="text-[16px] font-semibold tracking-tight text-slate-900 dark:text-white truncate"
              >
                Chọn tên người đi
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
          {/* Manual Name Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="passenger-manual-name"
                className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
              >
                <IconUserPlus className="w-3.5 h-3.5 text-[#008080] dark:text-[#5EEAD4]" />
                <span>Tên người đi (nhập thủ công hoặc chọn bên dưới)</span>
              </label>
              {!showManualInput && (
                <button
                  type="button"
                  onClick={handleFocusManual}
                  className="text-xs font-medium text-[#007070] dark:text-[#5EEAD4] hover:underline shrink-0"
                >
                  Nhập tay
                </button>
              )}
            </div>
            <div className="relative">
              <IconUser className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={manualInputRef}
                id="passenger-manual-name"
                type="text"
                value={manualName}
                onChange={(e) => {
                  setManualName(e.target.value);
                  setSelectedContactId(undefined);
                }}
                placeholder="VD: Anh Minh, Chị Lan, Công ty ABC..."
                maxLength={80}
                className="w-full min-h-[46px] rounded-[16px] border border-black/[0.08] dark:border-white/[0.12] bg-slate-50/80 dark:bg-white/[0.06] pl-10 pr-10 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
              {manualName && (
                <button
                  type="button"
                  onClick={() => {
                    setManualName('');
                    setSelectedContactId(undefined);
                  }}
                  aria-label="Xóa ô nhập"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] absolute right-1.5 top-1/2 -translate-y-1/2 transition-colors"
                >
                  <IconClose className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Search bar for contacts & saved passenger names */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <IconSearch className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên hoặc số điện thoại..."
                aria-label="Tìm kiếm trong danh bạ và gợi ý"
                className="w-full min-h-[44px] rounded-[16px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-white/[0.04] pl-10 pr-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#008080]"
              />
            </div>
            <button
              type="button"
              onClick={handleFocusManual}
              className="min-h-[44px] px-3 rounded-[16px] border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-white/[0.06] hover:bg-slate-50 dark:hover:bg-white/[0.1] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <IconUserPlus className="w-4 h-4 text-[#008080] dark:text-[#5EEAD4]" />
              <span>Nhập tay</span>
            </button>
          </div>

          {feedback && (
            <div className="rounded-[16px] bg-teal-50/90 dark:bg-[#14B8A6]/15 border border-teal-200/80 dark:border-[#5EEAD4]/25 px-3.5 py-2.5 text-xs text-teal-950 dark:text-teal-100 leading-relaxed">
              {feedback}
            </div>
          )}

          {/* Device Contacts Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <IconContactBook className="w-3.5 h-3.5 text-[#008080] dark:text-[#5EEAD4]" />
                <span>Danh bạ điện thoại</span>
              </div>
              {permState === 'granted' && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {filteredContacts.length} liên hệ · Chỉ đọc
                </span>
              )}
            </div>

            {permState === 'prompt' && (
              <div className="rounded-[18px] border border-black/[0.06] dark:border-white/[0.1] bg-slate-50/80 dark:bg-white/[0.04] p-3.5 space-y-2.5">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Ứng dụng chỉ đọc danh bạ khi bạn chủ động cấp quyền (<code className="font-mono">READ_CONTACTS</code>). Không tự chỉnh sửa, thêm hoặc xóa danh bạ.
                </p>
                <button
                  type="button"
                  onClick={handleRequestContacts}
                  className="w-full min-h-[44px] rounded-[14px] bg-[#008080] hover:bg-[#006a6a] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors px-4"
                >
                  <IconContactBook className="w-4 h-4" />
                  <span>Chọn từ danh bạ (Cấp quyền)</span>
                </button>
              </div>
            )}

            {permState === 'denied' && (
              <div className="rounded-[18px] border border-amber-200/90 dark:border-amber-500/30 bg-amber-50/85 dark:bg-amber-500/10 p-3.5 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <IconWarning className="w-4 h-4 text-amber-700 dark:text-amber-400 mt-0.5 shrink-0" />
                  <div className="text-xs text-amber-950 dark:text-amber-100 leading-relaxed space-y-1">
                    <div className="font-semibold">
                      Quyền đọc danh bạ đang bị từ chối
                    </div>
                    <p>
                      Mở <strong>Cài đặt điện thoại → Ứng dụng → E-SMART POS → Quyền → Danh bạ</strong> và chọn <strong>Cho phép</strong> để chọn người đi từ danh bạ. Bạn vẫn có thể nhập tên thủ công bình thường.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canOpenAndroidAppSettings() && (
                    <button
                      type="button"
                      onClick={() => openDeviceAppSettings()}
                      className="min-h-[40px] px-3 rounded-[12px] bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <IconSettings className="w-3.5 h-3.5" />
                      <span>Mở Cài đặt</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRecheckPermission}
                    className="min-h-[40px] px-3 rounded-[12px] border border-amber-300 dark:border-amber-500/40 bg-white/80 dark:bg-white/[0.06] text-amber-900 dark:text-amber-100 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                  >
                    <IconRefresh className="w-3.5 h-3.5" />
                    <span>Kiểm tra lại</span>
                  </button>
                </div>
              </div>
            )}

            {permState === 'web_picker' && (
              <button
                type="button"
                onClick={handlePickWebContact}
                disabled={isLoadingWebContact}
                className="w-full min-h-[44px] rounded-[16px] border border-[#008080]/30 dark:border-[#5EEAD4]/30 bg-teal-50/70 dark:bg-[#14B8A6]/12 hover:bg-teal-50 dark:hover:bg-[#14B8A6]/20 text-[#007070] dark:text-[#5EEAD4] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors px-4 disabled:opacity-60"
              >
                <IconContactBook className="w-4 h-4" />
                <span>
                  {isLoadingWebContact
                    ? 'Đang mở danh bạ...'
                    : 'Mở danh bạ trên điện thoại'}
                </span>
              </button>
            )}

            {permState === 'unsupported' && (
              <div className="rounded-[16px] border border-black/[0.06] dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Trình duyệt này chưa hỗ trợ đọc danh bạ điện thoại trực tiếp. Bạn có thể nhập tên thủ công hoặc chọn nhanh từ danh sách người đi gần đây.
              </div>
            )}

            {permState === 'granted' && (
              <div className="rounded-[18px] border border-black/[0.06] dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.04] divide-y divide-black/[0.05] dark:divide-white/[0.07] max-h-56 overflow-y-auto">
                {filteredContacts.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    {contacts.length === 0
                      ? 'Không có liên hệ nào trong danh bạ.'
                      : 'Không tìm thấy liên hệ khớp từ khóa.'}
                  </div>
                ) : (
                  filteredContacts.map((contact) => {
                    const isSelected =
                      selectedContactId === contact.id ||
                      (!selectedContactId &&
                        normalizePassengerKey(manualName) ===
                          normalizePassengerKey(contact.name));
                    return (
                      <button
                        key={contact.id}
                        type="button"
                        onClick={() => handleSelectContact(contact)}
                        className={`w-full min-h-[52px] px-3.5 py-2.5 text-left flex items-center gap-3 transition-colors ${
                          isSelected
                            ? 'bg-teal-50/85 dark:bg-[#14B8A6]/18'
                            : 'hover:bg-slate-50/90 dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`w-9 h-9 rounded-[12px] text-xs font-semibold flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-[#008080] text-white'
                              : 'bg-[#008080]/10 dark:bg-[#14B8A6]/20 text-[#007070] dark:text-[#5EEAD4]'
                          }`}
                        >
                          {getPassengerInitials(contact.name)}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                            {contact.name}
                          </div>
                          {contact.phone && (
                            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 tabular-nums truncate mt-0.5">
                              <IconPhone className="w-3 h-3 shrink-0" />
                              <span className="truncate">{contact.phone}</span>
                            </div>
                          )}
                        </div>
                        {isSelected && (
                          <IconCheck className="w-4 h-4 text-[#008080] dark:text-[#5EEAD4] shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Saved / Recent Passenger Suggestions from History */}
          {filteredRecentNames.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <IconUser className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>Người đi đã lưu gần đây</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {filteredRecentNames.slice(0, 14).map((name) => {
                  const isSelected =
                    normalizePassengerKey(manualName) === normalizePassengerKey(name);
                  return (
                    <button
                      key={normalizePassengerKey(name)}
                      type="button"
                      onClick={() => handleSelectRecent(name)}
                      className={`min-h-[38px] max-w-full px-3 rounded-[14px] border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                        isSelected
                          ? 'border-[#008080] bg-teal-50 dark:bg-[#14B8A6]/20 text-[#007070] dark:text-[#5EEAD4]'
                          : 'border-black/[0.08] dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.05] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.1]'
                      }`}
                    >
                      <span className="truncate">{name}</span>
                      {isSelected && <IconCheck className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <div className="px-4 sm:px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-black/[0.06] dark:border-white/[0.08] bg-white/80 dark:bg-[#1C1C1E]/80 backdrop-blur-xl flex flex-wrap items-center justify-between gap-2 shrink-0">
          {hasExistingName ? (
            <button
              type="button"
              onClick={handleRemoveName}
              className="min-h-[44px] px-3 rounded-[14px] border border-red-200/90 dark:border-red-500/30 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 inline-flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap"
            >
              <IconUserMinus className="w-4 h-4" />
              <span>Xóa tên</span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-400 dark:text-slate-500 hidden sm:inline">
              Có thể để trống nếu không cần gán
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
              <span>Xác nhận</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
