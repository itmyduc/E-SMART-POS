import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PassengerEntry, ReceiptData } from '../src/types/receipt';
import {
  classifyReceiptPromotion,
  classifySummaryPromotion,
  formatVndCompact,
  getReceiptValidityStatus,
  resolveReceiptPassengerDisplay,
  splitReceiptDateTime,
} from '../src/utils/historyReceiptDisplay';

function makeReceipt(overrides: Partial<ReceiptData> = {}): ReceiptData {
  return {
    id: 'r-test-1',
    order_id: 'XSM-888999',
    driver_name: 'Nguyễn Văn Tài',
    vehicle_license_plate: '30K-123.45',
    pickup: '123 Đường Láng, Đống Đa, Hà Nội',
    dropoff: 'Sân bay Quốc tế Nội Bài, Sóc Sơn, Hà Nội',
    distance_display: '28.5km',
    base_fee_display: '250.000đ',
    addons_fee_display: '0đ',
    surcharge_fee_display: '15.000đ',
    discount_display: '0đ',
    total_pay_display: '265.000đ',
    printed_at: '25/12/2026 14:35',
    created_at_iso: '2026-12-25T14:35:00.000Z',
    source: 'manual',
    ...overrides,
  };
}

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('No promotion receipt returns kind=none (no Free or Sale badge)', () => {
  const receipt = makeReceipt({
    discount_display: '0đ',
    total_pay_display: '265.000đ',
  });
  const snap = { ...receipt };
  const result = classifyReceiptPromotion(receipt);
  assert.equal(result.kind, 'none');
  assert.equal(result.label, null);
  assert.equal(result.discountAmount, 0);
  assert.equal(result.totalPayAmount, 265000);
  assert.deepEqual(receipt, snap, 'Original receipt data must not be mutated');
});

test('Discount > 0 with positive total_pay returns Sale', () => {
  const receipt = makeReceipt({
    base_fee_display: '150.000đ',
    discount_display: '-30.000đ',
    total_pay_display: '120.000đ',
  });
  const result = classifyReceiptPromotion(receipt);
  assert.equal(result.kind, 'sale');
  assert.equal(result.label, 'Sale');
  assert.equal(result.discountAmount, 30000);
  assert.equal(result.totalPayAmount, 120000);
  assert.equal(receipt.discount_display, '-30.000đ');
});

test('0đ promotional total with full discount returns Free', () => {
  const receipt = makeReceipt({
    base_fee_display: '85.000đ',
    discount_display: '-85.000đ',
    total_pay_display: '0đ',
  });
  const result = classifyReceiptPromotion(receipt);
  assert.equal(result.kind, 'free');
  assert.equal(result.label, 'Free');
  assert.equal(result.discountAmount, 85000);
  assert.equal(result.totalPayAmount, 0);
  assert.equal(receipt.total_pay_display, '0đ');
});

test('0đ ride with explicit free promo display returns Free', () => {
  const receipt = makeReceipt({
    base_fee_display: '0đ',
    surcharge_fee_display: '0đ',
    discount_display: 'Free 0đ',
    total_pay_display: '0đ',
  });
  const result = classifyReceiptPromotion(receipt);
  assert.equal(result.kind, 'free');
  assert.equal(result.label, 'Free');
});

test('Empty 0đ receipt with NO promotion or gross fare returns kind=none', () => {
  const receipt = makeReceipt({
    base_fee_display: '0đ',
    addons_fee_display: '0đ',
    surcharge_fee_display: '0đ',
    discount_display: '0đ',
    total_pay_display: '0đ',
  });
  const result = classifyReceiptPromotion(receipt);
  assert.equal(result.kind, 'none');
  assert.equal(result.label, null);
});

test('Summary promotion classification distinguishes none / free / sale', () => {
  assert.equal(classifySummaryPromotion(500000, 0), 'none');
  assert.equal(classifySummaryPromotion(0, 0), 'none');
  assert.equal(classifySummaryPromotion(0, 75000), 'free');
  assert.equal(classifySummaryPromotion(450000, 50000), 'sale');
});

test('Large VND values (12.500.000đ) parse & format without truncation error', () => {
  const receipt = makeReceipt({
    base_fee_display: '13.000.000đ',
    discount_display: '-500.000đ',
    total_pay_display: '12.500.000đ',
  });
  const result = classifyReceiptPromotion(receipt);
  assert.equal(result.kind, 'sale');
  assert.equal(result.totalPayAmount, 12500000);
  assert.equal(result.discountAmount, 500000);
  assert.match(formatVndCompact(12500000), /12\.500\.000đ|12,500,000đ/);
});

test('Date/time splitting handles DD/MM/YYYY, YYYY-MM-DD, ISO fallback, and missing values', () => {
  assert.deepEqual(
    splitReceiptDateTime({
      printed_at: '25/12/2026 09:15',
      created_at_iso: '',
    }),
    {
      dateLabel: '25/12/2026',
      timeLabel: '09:15',
      rawDisplay: '25/12/2026 09:15',
    }
  );

  assert.deepEqual(
    splitReceiptDateTime({
      printed_at: '2026-12-25 18:05',
      created_at_iso: '',
    }),
    {
      dateLabel: '25/12/2026',
      timeLabel: '18:05',
      rawDisplay: '2026-12-25 18:05',
    }
  );

  const isoOnly = splitReceiptDateTime({
    printed_at: '',
    created_at_iso: '2026-12-25T10:20:00.000Z',
  });
  assert.match(isoOnly.dateLabel, /^\d{2}\/\d{2}\/\d{4}$/);
  assert.match(isoOnly.timeLabel, /^\d{2}:\d{2}$/);

  const missing = splitReceiptDateTime({
    printed_at: '',
    created_at_iso: '',
  });
  assert.equal(missing.dateLabel, '--/--');
  assert.equal(missing.timeLabel, '--:--');
});

test('Receipt validity status flags complete vs incomplete receipts accurately', () => {
  assert.equal(getReceiptValidityStatus(makeReceipt()), 'success');
  assert.equal(
    getReceiptValidityStatus(
      makeReceipt({
        total_pay_display: '',
      })
    ),
    'warning'
  );
  assert.equal(
    getReceiptValidityStatus(
      makeReceipt({
        order_id: '',
        pickup: '',
        dropoff: '',
      })
    ),
    'warning'
  );
  assert.equal(
    getReceiptValidityStatus(
      makeReceipt({
        printed_at: '',
        created_at_iso: '',
      })
    ),
    'warning'
  );
});

test('HistoryPanel & RevenueChart enforce icon+text for Toàn thời gian / Biểu đồ cột and icon-only Sale/Free display', () => {
  const historyPanelPath = path.resolve('src/components/HistoryPanel.tsx');
  const revenueChartPath = path.resolve('src/components/RevenueChart.tsx');
  const source = fs.readFileSync(historyPanelPath, 'utf8');
  const chartSource = fs.readFileSync(revenueChartPath, 'utf8');

  const requiredIcons = [
    'IconGift',
    'IconSale',
    'IconReceipt',
    'IconDollar',
    'IconCalendar',
    'IconClock',
    'IconMap',
    'IconCar',
    'IconLocation',
    'IconFlag',
    'IconInfo',
    'IconShare',
    'IconPrinter',
    'IconDelete',
    'IconSuccess',
    'IconWarning',
  ];

  for (const iconName of requiredIcons) {
    assert.ok(
      source.includes(iconName),
      `HistoryPanel.tsx must use ${iconName}`
    );
  }

  // Distinct Free (IconGift) vs Sale (IconSale) inside PromoInlineIcon as icon-only (NO SALE/Free text, NO border, NO card background, NO button role)
  const promoSection = source.slice(
    source.indexOf('const PromoInlineIcon:'),
    source.indexOf('export const HistoryPanel:')
  );
  assert.ok(
    promoSection.includes('<IconGift'),
    'PromoInlineIcon Free must use IconGift'
  );
  assert.ok(
    promoSection.includes('<IconSale'),
    'PromoInlineIcon Sale must use distinct IconSale'
  );
  assert.ok(
    !promoSection.includes('>Sale<') && !promoSection.includes('>SALE<'),
    'PromoInlineIcon must NOT render SALE text alongside Sale icon'
  );
  assert.ok(
    !promoSection.includes('>Free<') && !promoSection.includes('>FREE<'),
    'PromoInlineIcon must NOT render Free text alongside Free icon'
  );
  assert.ok(
    promoSection.includes('text-emerald-600') && promoSection.includes('text-orange-600'),
    'PromoInlineIcon must preserve semantic colors (emerald for Free, orange for Sale)'
  );
  assert.ok(
    promoSection.includes('inline-flex items-center gap-1') && promoSection.includes('leading-none'),
    'PromoInlineIcon must align icon cleanly inline'
  );
  assert.ok(
    !promoSection.includes('border') &&
      !promoSection.includes('bg-emerald') &&
      !promoSection.includes('bg-amber') &&
      !promoSection.includes('rounded-') &&
      !promoSection.includes('role='),
    'PromoInlineIcon must NOT render badge borders, backgrounds, rounded boxes, or button roles'
  );

  // Overview strip MUST pair IconDollar + Thực nhận and IconSale/IconGift + Giảm giá
  const overviewStart = source.indexOf('Overview Strip:');
  const dailyStart = source.indexOf('Clean Daily Breakdown List');
  const overviewSection = source.slice(overviewStart, dailyStart);
  assert.ok(
    overviewSection.includes('<IconDollar') && overviewSection.includes('>Thực nhận<'),
    'Overview strip must pair IconDollar with Thực nhận'
  );
  assert.ok(
    overviewSection.includes('<IconSale') && overviewSection.includes('>Giảm giá<'),
    'Overview strip must pair IconSale with Giảm giá'
  );

  // RevenueChart must pair IconDollar + Thực nhận and IconSale + Giảm giá
  assert.ok(chartSource.includes('<IconDollar'));
  assert.ok(chartSource.includes('<IconSale'));
  assert.ok(chartSource.includes('Thực nhận'));
  assert.ok(chartSource.includes('Giảm giá'));

  // Daily breakdown rows must NOT repeat IconCalendar since header already renders IconCalendar
  const visibleGroupsStart = source.indexOf('Empty / Receipt List Section');
  const dailySection = source.slice(dailyStart, visibleGroupsStart);
  const calendarMatchesInDaily = dailySection.match(/<IconCalendar/g) || [];
  assert.equal(
    calendarMatchesInDaily.length,
    1,
    'Daily breakdown should render IconCalendar ONLY in the section header, not inside every row'
  );

  // Interactive tooltip support for icon-only elements (touch & desktop)
  assert.ok(source.includes('showIconTip'));
  assert.ok(source.includes('role="tooltip"'));

  // Responsive & layout protections (including non-truncated order_id wrapping & 4-button toolbar)
  assert.ok(source.includes('min-w-0'));
  assert.ok(source.includes('break-words'));
  assert.ok(source.includes('tabular-nums'));
  assert.ok(source.includes('grid-cols-4'));
  assert.ok(source.includes('Chi tiết hóa đơn'));
  assert.ok(source.includes('Chia sẻ hóa đơn'));

  // Receipt Detail modal MUST align with project-wide centered glass AppPopup
  const detailStart = source.indexOf('Receipt Detail Popup');
  const shareStart = source.indexOf('Share Receipt Popup');
  const detailSection = source.slice(detailStart, shareStart);
  assert.ok(
    detailSection.includes('variant="center"') && detailSection.includes('surface="glass"'),
    'Receipt Detail popup must use variant="center" and surface="glass" matching project-wide popups'
  );
  for (const field of [
    'Giá cước',
    'Dịch vụ cộng thêm',
    'Phụ phí',
    'Giảm giá',
    'Thành tiền',
    'Người đi',
    'Tài xế',
    'Biển số',
    'Chia sẻ',
    'In hóa đơn',
  ]) {
    assert.ok(
      detailSection.includes(field),
      `Receipt Detail popup must preserve field/action: ${field}`
    );
  }

  // Receipt Detail Financial Breakdown Giảm giá row must NOT render an icon next to Giảm giá
  const financialStart = detailSection.indexOf('Financial Breakdown');
  const metadataStart = detailSection.indexOf('Metadata Footer Info');
  const financialSection = detailSection.slice(financialStart, metadataStart);
  assert.ok(
    financialSection.includes('>Giảm giá<') &&
      !financialSection.includes('<IconGift') &&
      !financialSection.includes('<IconSale'),
    'Receipt Detail Financial Breakdown must render Giảm giá without any icon next to it'
  );

  // Compact icon-only passenger toggle & smooth accordion expansion (NO permanent Thêm người đi bar)
  assert.ok(
    !source.includes('Thêm người đi...'),
    'Receipt cards without passenger must NOT render permanent Thêm người đi bar'
  );
  assert.ok(
    source.includes('togglePassengerExpanded') &&
      source.includes('aria-expanded={isPassengerExpanded}') &&
      source.includes('apk-accordion') &&
      source.includes('{hasPassenger && ('),
    'HistoryPanel must render compact icon toggle only when hasPassenger is true and expand smoothly via apk-accordion'
  );
  assert.ok(
    source.includes('openQuickAssignPassenger') &&
      source.includes('<IconUserPlus') &&
      source.includes('<AssignPassengerModal'),
    'HistoryPanel must render compact IconUserPlus quick-add button wired to AssignPassengerModal'
  );
});

test('resolveReceiptPassengerDisplay handles empty, name-only, and linked phone+note passengers safely', () => {
  const passengers: PassengerEntry[] = [
    {
      id: 'psg-1',
      name: 'Nguyễn Minh Anh',
      note: '0984658462 · Khách quen sân bay',
      createdAt: '2026-12-26T00:00:00.000Z',
      updatedAt: '2026-12-26T00:00:00.000Z',
    },
    {
      id: 'psg-2',
      name: 'Trần Văn Bình',
      note: '0912345678',
      createdAt: '2026-12-26T00:00:00.000Z',
      updatedAt: '2026-12-26T00:00:00.000Z',
    },
  ];

  const noPassenger = resolveReceiptPassengerDisplay(makeReceipt(), passengers);
  assert.equal(noPassenger.hasPassenger, false);
  assert.equal(noPassenger.name, '');
  assert.equal(noPassenger.phone, null);
  assert.equal(noPassenger.note, null);

  const nameAndPhoneNote = resolveReceiptPassengerDisplay(
    makeReceipt({ passengerId: 'psg-1', passengerName: 'Nguyễn Minh Anh' }),
    passengers
  );
  assert.equal(nameAndPhoneNote.hasPassenger, true);
  assert.equal(nameAndPhoneNote.name, 'Nguyễn Minh Anh');
  assert.equal(nameAndPhoneNote.phone, '0984658462');
  assert.equal(nameAndPhoneNote.note, 'Khách quen sân bay');

  const phoneOnlyNote = resolveReceiptPassengerDisplay(
    makeReceipt({ passengerName: 'trần văn bình' }),
    passengers
  );
  assert.equal(phoneOnlyNote.hasPassenger, true);
  assert.equal(phoneOnlyNote.name, 'trần văn bình');
  assert.equal(phoneOnlyNote.phone, '0912345678');
  assert.equal(phoneOnlyNote.note, null);
});

console.log(`\nALL ${passed} HISTORY PANEL UI TESTS PASSED.`);
