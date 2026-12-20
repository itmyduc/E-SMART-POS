import React from 'react';
import { IconCheck } from './AppIcons';
import { BrandMark } from './BrandLogo';
import { formatVietnamDateTime } from '../types/receipt';

export const TOS_VERSION = '1.0';
export const TOS_EFFECTIVE_DATE = '19/12/2026';
export const TOS_RELEASE_EDITION = 'FREE – NON-PROFIT';
export const TOS_STORAGE_KEY = 'esmart_pos_tos_acceptance_v1';

export interface TosAcceptanceRecord {
  accepted: boolean;
  version: string;
  acceptedAt: string;
}

export function loadTosAcceptance(): TosAcceptanceRecord | null {
  try {
    const raw = localStorage.getItem(TOS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TosAcceptanceRecord>;
    if (
      parsed &&
      parsed.accepted === true &&
      typeof parsed.version === 'string' &&
      typeof parsed.acceptedAt === 'string'
    ) {
      return {
        accepted: true,
        version: parsed.version,
        acceptedAt: parsed.acceptedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveTosAcceptance(): TosAcceptanceRecord {
  const record: TosAcceptanceRecord = {
    accepted: true,
    version: TOS_VERSION,
    acceptedAt: formatVietnamDateTime(new Date()),
  };
  try {
    localStorage.setItem(TOS_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors in restricted webviews
  }
  return record;
}

interface TermsSectionItem {
  index: string;
  title: string;
  summary?: string;
  points: string[];
}

const TERMS_SECTIONS: TermsSectionItem[] = [
  {
    index: '01',
    title: 'Chính sách phát hành',
    summary: 'Phiên bản phát hành: MIỄN PHÍ – PHI LỢI NHUẬN.',
    points: [
      'Ứng dụng được cung cấp miễn phí cho người dùng.',
      'Không thu phí bản quyền hoặc phí sử dụng đối với phiên bản này.',
      'Mục đích phát hành nhằm phục vụ cộng đồng, hỗ trợ hoạt động kinh doanh và quản lý bán hàng.',
      'Không cam kết mục đích thương mại hoặc lợi nhuận từ việc phát hành phần mềm.',
    ],
  },
  {
    index: '02',
    title: 'Quyền sử dụng',
    points: [
      'Người dùng được quyền cài đặt và sử dụng ứng dụng miễn phí.',
      'Không được tự ý chỉnh sửa, phân phối lại hoặc thương mại hóa phần mềm khi chưa có sự đồng ý của đơn vị phát triển.',
      'Không sử dụng ứng dụng vào các hoạt động vi phạm pháp luật.',
      'Không giả mạo thương hiệu, nhà phát triển hoặc nguồn phát hành.',
    ],
  },
  {
    index: '03',
    title: 'Trách nhiệm người dùng',
    points: [
      'Người dùng chịu trách nhiệm về tính chính xác của dữ liệu nhập vào.',
      'Chủ động sao lưu dữ liệu quan trọng.',
      'Tuân thủ các quy định pháp luật về hóa đơn, chứng từ và kinh doanh.',
      'Bảo vệ tài khoản và thông tin truy cập của mình.',
    ],
  },
  {
    index: '04',
    title: 'Giới hạn trách nhiệm',
    points: [
      'Nhà phát triển không chịu trách nhiệm đối với thiệt hại phát sinh do người dùng sử dụng sai mục đích.',
      'Không bảo đảm phần mềm hoạt động liên tục, không gián đoạn hoặc không có lỗi.',
      'Người dùng cần kiểm tra thông tin hóa đơn trước khi phát hành hoặc chia sẻ.',
      'Không thay thế các hệ thống hóa đơn điện tử được cơ quan có thẩm quyền cấp phép hoặc công nhận.',
    ],
  },
  {
    index: '05',
    title: 'Quyền sở hữu trí tuệ',
    points: [
      'Giao diện, mã nguồn, biểu tượng và tài liệu thuộc quyền sở hữu của chủ sở hữu tương ứng.',
      'Không sao chép hoặc khai thác trái phép tài sản trí tuệ.',
    ],
  },
  {
    index: '06',
    title: 'Cập nhật điều khoản',
    points: [
      'Nhà phát triển có quyền cập nhật điều khoản khi cần thiết. Mọi thay đổi sẽ được thông báo trong ứng dụng.',
    ],
  },
];

interface TermsOfServiceViewProps {
  developerName: string;
  acceptance: TosAcceptanceRecord | null;
  justConfirmed?: boolean;
  onConfirmAccept: () => void;
}

export const TermsOfServiceView: React.FC<TermsOfServiceViewProps> = ({
  developerName,
  acceptance,
  justConfirmed = false,
  onConfirmAccept,
}) => {
  const isCurrentVersionAccepted =
    acceptance?.accepted === true && acceptance.version === TOS_VERSION;

  const releaseRows: Array<{ label: string; value: string; tabular?: boolean }> = [
    { label: 'Tên ứng dụng', value: 'E-SMART POS' },
    { label: 'Phiên bản', value: TOS_RELEASE_EDITION, tabular: true },
    { label: 'Hình thức phát hành', value: 'Miễn phí, phi lợi nhuận' },
    { label: 'Phiên bản điều khoản', value: TOS_VERSION, tabular: true },
    { label: 'Ngày hiệu lực', value: TOS_EFFECTIVE_DATE, tabular: true },
    {
      label: 'Đơn vị phát triển',
      value: `Thông tin theo mục Nhà phát triển trong ứng dụng (${developerName})`,
    },
  ];

  return (
    <div className="flex flex-col min-h-0 flex-1 bg-[#F2F2F7] dark:bg-[#000000]">
      {/* Scrollable Apple iOS Settings Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
        {/* Identity & Metadata Card */}
        <section
          aria-label="Thông tin điều khoản dịch vụ"
          className="rounded-[20px] bg-white dark:bg-[#1C1C1E] p-5 border border-black/[0.04] dark:border-white/[0.08]"
        >
          <div className="flex items-center gap-3.5">
            <BrandMark
              size={52}
              label="Logo E-SMART POS"
              className="w-[52px] h-[52px] rounded-[13px] shrink-0 shadow-[0_6px_18px_rgba(10,77,158,0.2)]"
            />
            <div className="min-w-0">
              <h4 className="text-[17px] font-bold tracking-tight text-[#1C1C1E] dark:text-white text-balance">
                Điều khoản dịch vụ E-SMART POS
              </h4>
              <p className="mt-0.5 text-[12px] text-[#6E6E73] dark:text-[#AEAEB2] tabular-nums">
                Phiên bản {TOS_VERSION} · Hiệu lực từ {TOS_EFFECTIVE_DATE} ·{' '}
                <span className="font-semibold text-[#0A4D9E] dark:text-[#38BDF8]">
                  {TOS_RELEASE_EDITION}
                </span>
              </p>
            </div>
          </div>

          <p className="mt-3.5 pt-3.5 border-t border-black/[0.06] dark:border-white/[0.08] text-[13px] leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
            Vui lòng đọc kỹ các quy định dưới đây trước khi sử dụng ứng dụng{' '}
            <strong className="font-semibold text-[#1C1C1E] dark:text-white">
              E-SMART POS
            </strong>
            . Đây là phiên bản phát hành{' '}
            <strong className="font-semibold text-[#0A4D9E] dark:text-[#38BDF8]">
              miễn phí và phi lợi nhuận
            </strong>{' '}
            phục vụ cộng đồng và hỗ trợ quản lý bán hàng.
          </p>
        </section>

        {/* Sections 01 - 06 in iOS Settings Grouped Style */}
        {TERMS_SECTIONS.map((section) => (
          <section key={section.index} className="space-y-1.5">
            <h5 className="px-2 text-[13px] font-semibold text-[#0A4D9E] dark:text-[#38BDF8] tabular-nums">
              {section.index}. {section.title}
            </h5>
            <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.04] dark:border-white/[0.08] px-4 py-3.5 space-y-2.5">
              {section.summary && (
                <div className="text-[13.5px] font-semibold text-[#1C1C1E] dark:text-white pb-2 border-b border-black/[0.06] dark:border-white/[0.08]">
                  {section.summary}
                </div>
              )}
              <ul className="space-y-2 text-[13.5px] leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
                {section.points.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className="mt-[7px] w-1.5 h-1.5 rounded-full bg-[#0284C7] dark:bg-[#38BDF8] shrink-0"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ))}

        {/* Section 07: Release Info (iOS Key-Value Settings Table) */}
        <section className="space-y-1.5 pb-1">
          <h5 className="px-2 text-[13px] font-semibold text-[#0A4D9E] dark:text-[#38BDF8] tabular-nums">
            07. Thông tin phát hành
          </h5>
          <div className="rounded-[18px] bg-white dark:bg-[#1C1C1E] border border-black/[0.04] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {releaseRows.map((row) => (
              <div
                key={row.label}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4"
              >
                <span className="text-[13px] text-[#6E6E73] dark:text-[#AEAEB2] shrink-0">
                  {row.label}
                </span>
                <span
                  className={`text-[13.5px] font-semibold text-[#1C1C1E] dark:text-white sm:text-right break-words ${
                    row.tabular ? 'tabular-nums' : ''
                  }`}
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Pinned Mobile-Ergonomic Bottom Confirmation Bar */}
      <div className="shrink-0 bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-xl border-t border-black/[0.06] dark:border-white/[0.08] px-4 sm:px-5 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom))] space-y-2.5">
        {isCurrentVersionAccepted && (
          <div className="flex items-center justify-center gap-1.5 text-[12px] font-medium text-[#0A4D9E] dark:text-[#38BDF8] tabular-nums text-center">
            <IconCheck className="w-3.5 h-3.5 shrink-0" />
            <span>
              {justConfirmed
                ? `Đã xác nhận đồng ý điều khoản phiên bản ${acceptance.version} (${acceptance.acceptedAt})`
                : `Đã đồng ý phiên bản ${acceptance.version} vào ${acceptance.acceptedAt}`}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={onConfirmAccept}
          className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-[#0A4D9E] hover:bg-[#083E80] active:scale-[0.99] text-white text-[15px] font-semibold flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(10,77,158,0.24)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] focus-visible:ring-offset-2"
        >
          <IconCheck className="w-4 h-4" />
          <span>Xác nhận và Đồng ý</span>
        </button>
      </div>
    </div>
  );
};
