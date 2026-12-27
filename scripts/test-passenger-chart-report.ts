import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PassengerEntry, ReceiptData } from '../src/types/receipt';
import { filterByBarChartPeriod } from '../src/utils/analyticsEngine';
import {
  buildBarChartPassengerCsv,
  buildPassengerReportSummary,
} from '../src/utils/passengerReport';

function makeReceipt(overrides: Partial<ReceiptData> = {}): ReceiptData {
  return {
    id: 'rcp-1',
    order_id: 'XSM-1001',
    driver_name: 'Nguyễn Văn Tài',
    vehicle_license_plate: '30K-123.45',
    pickup: '100 Cầu Giấy, Hà Nội',
    dropoff: 'Sân bay Nội Bài, Sóc Sơn, Hà Nội',
    distance_display: '24.5km',
    base_fee_display: '250.000đ',
    addons_fee_display: '0đ',
    surcharge_fee_display: '0đ',
    discount_display: '0đ',
    total_pay_display: '250.000đ',
    printed_at: '27/12/2026 09:15',
    created_at_iso: '2026-12-27T09:15:00.000Z',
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

const directory: PassengerEntry[] = [
  {
    id: 'psg-lan',
    name: 'Nguyễn Thị Lan',
    note: '0984658462 · Khách sân bay',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'psg-minh-1',
    name: 'Trần Văn Minh',
    note: '0901112233 · Công ty ABC',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'psg-minh-2',
    name: 'Trần Văn Minh',
    note: '0909998877 · Cá nhân',
    createdAt: '2026-12-02T00:00:00.000Z',
    updatedAt: '2026-12-02T00:00:00.000Z',
  },
];

test('Links directory passengers, preserves unlinked receipt-only passengers, and never merges distinct IDs', () => {
  const receipts: ReceiptData[] = [
    makeReceipt({
      id: 'r1',
      order_id: 'XSM-001',
      passengerId: 'psg-lan',
      passengerName: 'Nguyễn Thị Lan',
      distance_display: '20km',
      base_fee_display: '300.000đ',
      discount_display: '-50.000đ',
      total_pay_display: '250.000đ',
      printed_at: '27/12/2026 08:10',
    }),
    makeReceipt({
      id: 'r2',
      order_id: 'XSM-002',
      passengerName: 'nguyễn thị lan', // links by name to psg-lan (single match)
      distance_display: '10km',
      base_fee_display: '150.000đ',
      discount_display: '0đ',
      total_pay_display: '150.000đ',
      printed_at: '27/12/2026 11:45',
    }),
    makeReceipt({
      id: 'r3',
      order_id: 'XSM-003',
      passengerId: 'psg-minh-1',
      passengerName: 'Trần Văn Minh',
      distance_display: '35km',
      base_fee_display: '600.000đ',
      discount_display: '-100.000đ',
      total_pay_display: '500.000đ',
      printed_at: '26/12/2026 16:00',
    }),
    makeReceipt({
      id: 'r4',
      order_id: 'XSM-004',
      passengerId: 'psg-minh-2', // different ID, same name -> MUST NOT merge with psg-minh-1
      passengerName: 'Trần Văn Minh',
      distance_display: '5km',
      base_fee_display: '80.000đ',
      discount_display: '0đ',
      total_pay_display: '80.000đ',
      printed_at: '26/12/2026 18:20',
    }),
    makeReceipt({
      id: 'r5',
      order_id: 'XSM-005',
      passengerName: 'Lê Hoàng Nam', // NOT in directory -> must still appear!
      distance_display: '12km',
      base_fee_display: '180.000đ',
      discount_display: '-20.000đ',
      total_pay_display: '160.000đ',
      printed_at: '25/12/2026 14:00',
    }),
    makeReceipt({
      id: 'r6',
      order_id: 'XSM-006', // no passenger -> tracked cleanly in unassignedGroup for full reconciliation
      distance_display: '8km',
      base_fee_display: '100.000đ',
      discount_display: '0đ',
      total_pay_display: '100.000đ',
      printed_at: '25/12/2026 20:30',
    }),
  ];

  const snapshotBefore = JSON.stringify(receipts);
  const byTrips = buildPassengerReportSummary(receipts, directory, 'trips');
  assert.equal(
    JSON.stringify(receipts),
    snapshotBefore,
    'Original receipt records must never be mutated'
  );

  // 4 distinct identified passengers: psg-lan (2 trips), psg-minh-1 (1), psg-minh-2 (1), Lê Hoàng Nam (1)
  assert.equal(byTrips.identifiedPassengerCount, 4);
  assert.equal(byTrips.directoryPassengerCount, 3);
  assert.equal(byTrips.receiptOnlyPassengerCount, 1);
  assert.equal(byTrips.totalTrips, 6);
  assert.equal(byTrips.assignedTrips, 5);
  assert.equal(byTrips.unassignedTrips, 1);

  // Totals must reconcile 100%
  assert.equal(byTrips.totalNetReceived, 1240000);
  assert.equal(byTrips.totalDiscountAmount, 170000);
  assert.equal(byTrips.totalGrossRevenue, 1410000);
  assert.equal(byTrips.totalDistanceKm, 90);

  // Sorted by trips: Nguyễn Thị Lan first (2 trips)
  assert.equal(byTrips.passengers[0].name, 'Nguyễn Thị Lan');
  assert.equal(byTrips.passengers[0].phone, '0984658462');
  assert.equal(byTrips.passengers[0].note, 'Khách sân bay');
  assert.equal(byTrips.passengers[0].tripCount, 2);
  assert.equal(byTrips.passengers[0].grossRevenue, 450000);
  assert.equal(byTrips.passengers[0].discountAmount, 50000);
  assert.equal(byTrips.passengers[0].netReceived, 400000);
  // Trips inside passenger sorted newest-first
  assert.equal(byTrips.passengers[0].trips[0].orderId, 'XSM-002');
  assert.equal(byTrips.passengers[0].trips[1].orderId, 'XSM-001');

  // Unlinked receipt-only passenger preserved
  const unlinked = byTrips.passengers.find((p) => p.name === 'Lê Hoàng Nam');
  assert.ok(unlinked, 'Receipt-only passenger must appear in report');
  assert.equal(unlinked.isSavedInDirectory, false);
  assert.equal(unlinked.tripCount, 1);
  assert.equal(unlinked.netReceived, 160000);

  // Two Trần Văn Minh entries kept completely separate
  const minhs = byTrips.passengers.filter((p) => p.name === 'Trần Văn Minh');
  assert.equal(minhs.length, 2, 'Distinct passengerIds must NOT be merged');

  // Sort by revenue: Trần Văn Minh (psg-minh-1, gross 600k / net 500k) should rank #1 ahead of Lan (gross 450k / net 400k)
  const byRevenue = buildPassengerReportSummary(receipts, directory, 'revenue');
  assert.equal(byRevenue.passengers[0].passengerId, 'psg-minh-1');
  assert.equal(byRevenue.passengers[0].grossRevenue, 600000);
  assert.equal(byRevenue.passengers[1].passengerId, 'psg-lan');
});

test('Synchronizes passenger report across Ngày, Tuần, Tháng, Năm, Tất cả, and Tùy chỉnh filters', () => {
  const now = new Date();
  const fmt = (d: Date) =>
    `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(
      2,
      '0'
    )}/${d.getFullYear()} 10:00`;
  const ymd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;

  const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const threeDaysAgo = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 3
  );
  const fortyDaysAgo = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - 40
  );

  const receipts: ReceiptData[] = [
    makeReceipt({
      id: 'f-today',
      passengerId: 'psg-lan',
      passengerName: 'Nguyễn Thị Lan',
      printed_at: fmt(todayDate),
      total_pay_display: '100.000đ',
    }),
    makeReceipt({
      id: 'f-3d',
      passengerId: 'psg-minh-1',
      passengerName: 'Trần Văn Minh',
      printed_at: fmt(threeDaysAgo),
      total_pay_display: '200.000đ',
    }),
    makeReceipt({
      id: 'f-40d',
      passengerName: 'Khách Tháng Trước',
      printed_at: fmt(fortyDaysAgo),
      total_pay_display: '300.000đ',
    }),
  ];

  const dayScoped = filterByBarChartPeriod(receipts, 'day');
  const dayReport = buildPassengerReportSummary(
    dayScoped.filtered,
    directory,
    'trips'
  );
  assert.equal(dayReport.totalTrips, 1);
  assert.equal(dayReport.totalNetReceived, 100000);
  assert.equal(dayReport.passengers[0].name, 'Nguyễn Thị Lan');

  const weekScoped = filterByBarChartPeriod(receipts, 'week');
  const weekReport = buildPassengerReportSummary(
    weekScoped.filtered,
    directory,
    'trips'
  );
  assert.equal(weekReport.totalTrips, 2);
  assert.equal(weekReport.totalNetReceived, 300000);

  const allScoped = filterByBarChartPeriod(receipts, 'all');
  const allReport = buildPassengerReportSummary(
    allScoped.filtered,
    directory,
    'trips'
  );
  assert.equal(allReport.totalTrips, 3);
  assert.equal(allReport.totalNetReceived, 600000);

  const customScoped = filterByBarChartPeriod(
    receipts,
    'custom',
    ymd(fortyDaysAgo),
    ymd(threeDaysAgo)
  );
  const customReport = buildPassengerReportSummary(
    customScoped.filtered,
    directory,
    'revenue'
  );
  assert.equal(customReport.totalTrips, 2);
  assert.equal(customReport.totalNetReceived, 500000);
  assert.equal(customReport.passengers[0].name, 'Khách Tháng Trước');
});

test('Generates UTF-8 BOM Vietnamese CSV with chart overview, passenger comparison, and detailed trip breakdown', () => {
  const receipts: ReceiptData[] = [
    makeReceipt({
      id: 'csv-1',
      order_id: 'GSM-2026-01',
      passengerId: 'psg-lan',
      passengerName: 'Nguyễn Thị Lan',
      pickup: '12 Tràng Tiền, Hoàn Kiếm',
      dropoff: 'Nhà ga T2 Nội Bài',
      distance_display: '27.5km',
      base_fee_display: '320.000đ',
      discount_display: '-20.000đ',
      total_pay_display: '300.000đ',
      printed_at: '27/12/2026 07:30',
    }),
  ];
  const passengerReport = buildPassengerReportSummary(
    receipts,
    directory,
    'trips'
  );
  const csv = buildBarChartPassengerCsv({
    periodLabel: 'Hôm nay (27/12)',
    chartModeLabel: 'Doanh thu theo ngày',
    sortBy: 'trips',
    exportedAtText: '27/12/2026 10:00',
    dayItems: [
      {
        dayTitle: 'Hôm nay · 27/12/2026',
        receiptCount: 1,
        distanceKm: 27.5,
        totalBeforeDiscount: 320000,
        totalDiscount: 20000,
        totalReceived: 300000,
      },
    ],
    summary: {
      totalReceived: 300000,
      totalDiscount: 20000,
      totalBeforeDiscount: 320000,
      tripCount: 1,
      totalDistanceKm: 27.5,
    },
    passengerReport,
  });

  assert.ok(csv.startsWith('\uFEFF'), 'CSV must start with UTF-8 BOM for Vietnamese Excel compatibility');
  assert.ok(csv.includes('PHẦN 1: TỔNG QUAN BIỂU ĐỒ'));
  assert.ok(csv.includes('PHẦN 2: THỐNG KÊ TỔNG HỢP & ĐỐI CHIẾU NGƯỜI ĐI'));
  assert.ok(csv.includes('PHẦN 3: CHI TIẾT DANH SÁCH HÓA ĐƠN THEO TỪNG NGƯỜI ĐI'));
  assert.ok(csv.includes('Nguyễn Thị Lan'));
  assert.ok(csv.includes('0984658462'));
  assert.ok(csv.includes('GSM-2026-01'));
  assert.ok(csv.includes('12 Tràng Tiền, Hoàn Kiếm'));
  assert.ok(csv.includes('Nhà ga T2 Nội Bài'));
});

test('RevenueChart & HistoryPanel wire custom date filter, passenger report sort, and multi-format export', () => {
  const chartSrc = fs.readFileSync(
    path.resolve('src/components/RevenueChart.tsx'),
    'utf8'
  );
  const historySrc = fs.readFileSync(
    path.resolve('src/components/HistoryPanel.tsx'),
    'utf8'
  );

  assert.ok(chartSrc.includes('buildPassengerReportSummary'));
  assert.ok(chartSrc.includes("id: 'custom', label: 'Tùy chỉnh'"));
  assert.ok(chartSrc.includes('grid-cols-6'));
  assert.ok(chartSrc.includes('IconCalendarDay'));
  assert.ok(chartSrc.includes('IconCalendarWeek'));
  assert.ok(chartSrc.includes('IconCalendarYear'));
  assert.ok(chartSrc.includes('IconAllTime'));
  assert.ok(chartSrc.includes('IconCalendarRange'));
  assert.ok(chartSrc.includes('bg-teal-50'));
  assert.ok(chartSrc.includes('text-[#007070]'));
  assert.ok(chartSrc.includes('aria-label={opt.label}'));
  assert.ok(chartSrc.includes('role="tooltip"'));
  assert.ok(chartSrc.includes("setPassengerSortBy('trips')"));
  assert.ok(chartSrc.includes("setPassengerSortBy('revenue')"));
  assert.ok(chartSrc.includes("handleExport('png')"));
  assert.ok(chartSrc.includes("handleExport('pdf')"));
  assert.ok(chartSrc.includes("handleExport('csv')"));

  assert.ok(historySrc.includes('passengers={passengers}'));
  assert.ok(historySrc.includes('customStart={barCustomStart}'));
  assert.ok(historySrc.includes('customEnd={barCustomEnd}'));
});

console.log(`\nALL ${passed} PASSENGER CHART REPORT TESTS PASSED.`);
