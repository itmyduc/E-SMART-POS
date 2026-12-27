import { PassengerEntry, ReceiptData, ReceiptSource } from '../types/receipt';
import { splitReceiptDateTime } from './historyReceiptDisplay';
import { cleanPassengerName, normalizePassengerKey } from './passengerDirectory';
import { parseVndAmount } from './vietqr';

export type PassengerReportSortBy = 'trips' | 'revenue';

export interface PassengerReportTripItem {
  receiptId: string;
  orderId: string;
  dateLabel: string;
  timeLabel: string;
  dateTimeDisplay: string;
  sortTimestamp: number;
  pickup: string;
  dropoff: string;
  distanceDisplay: string;
  distanceKm: number;
  baseFee: number;
  addonsFee: number;
  surchargeFee: number;
  grossRevenue: number;
  discountAmount: number;
  netReceived: number;
  driverName: string;
  vehicleLicensePlate: string;
  source: ReceiptSource;
}

export interface PassengerReportGroup {
  key: string;
  passengerId?: string;
  name: string;
  phone: string | null;
  note: string | null;
  isSavedInDirectory: boolean;
  isUnassigned: boolean;
  tripCount: number;
  totalDistanceKm: number;
  grossRevenue: number;
  discountAmount: number;
  netReceived: number;
  tripSharePercent: number;
  revenueSharePercent: number;
  trips: PassengerReportTripItem[];
}

export interface PassengerReportSummary {
  sortBy: PassengerReportSortBy;
  totalTrips: number;
  assignedTrips: number;
  unassignedTrips: number;
  identifiedPassengerCount: number;
  directoryPassengerCount: number;
  receiptOnlyPassengerCount: number;
  totalDistanceKm: number;
  totalGrossRevenue: number;
  totalDiscountAmount: number;
  totalNetReceived: number;
  passengers: PassengerReportGroup[];
  unassignedGroup: PassengerReportGroup | null;
}

const PHONE_EXTRACT_REGEX = /(?:\+84|0)(?:\d[\s.-]?){8,11}\d/;

function normalizePhoneDigits(phone: string): string {
  return phone.replace(/[^\d]/g, '').replace(/^84/, '0');
}

function parseReportDistanceKm(display?: string): number {
  if (!display) return 0;
  const normalized = display.replace(',', '.').replace(/[^\d.]/g, '');
  const n = parseFloat(normalized);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function parseTripTimestamp(item: ReceiptData): number {
  const printed = (item.printed_at || '').trim();
  const dmyMatch = printed.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\sT]+(\d{1,2}):(\d{1,2}))?/
  );
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const hour = dmyMatch[4] !== undefined ? Number(dmyMatch[4]) : 12;
    const min = dmyMatch[5] !== undefined ? Number(dmyMatch[5]) : 0;
    const parsed = new Date(year, month - 1, day, hour, min, 0, 0);
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    ) {
      return parsed.getTime();
    }
  }

  const ymdMatch = printed.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[\sT]+(\d{1,2}):(\d{1,2}))?/
  );
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    const hour = ymdMatch[4] !== undefined ? Number(ymdMatch[4]) : 12;
    const min = ymdMatch[5] !== undefined ? Number(ymdMatch[5]) : 0;
    const parsed = new Date(year, month - 1, day, hour, min, 0, 0);
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    ) {
      return parsed.getTime();
    }
  }

  if (item.created_at_iso) {
    const iso = new Date(item.created_at_iso);
    if (!Number.isNaN(iso.getTime())) {
      return iso.getTime();
    }
  }

  return 0;
}

function parseNoteParts(rawNote?: string): {
  phone: string | null;
  note: string | null;
} {
  const trimmed = (rawNote || '').trim();
  if (!trimmed) return { phone: null, note: null };
  const phoneMatch = trimmed.match(PHONE_EXTRACT_REGEX);
  const phone = phoneMatch ? phoneMatch[0].trim() : null;
  let note: string | null = trimmed;
  if (phoneMatch) {
    const remainder = trimmed
      .replace(phoneMatch[0], '')
      .replace(/^[\s·•\-–—,:;|/]+|[\s·•\-–—,:;|/]+$/g, '')
      .trim();
    note = remainder || null;
  }
  return { phone, note };
}

function extractDirectReceiptPassengerFields(receipt: ReceiptData): {
  directName: string;
  directPhone: string | null;
  directNote: string | null;
} {
  const raw = receipt as unknown as Record<string, unknown>;
  const directName = cleanPassengerName(receipt.passengerName || '');
  const phoneCandidate = [
    raw.passengerPhone,
    raw.passenger_phone,
    raw.phone,
  ].find((v): v is string => typeof v === 'string' && v.trim().length > 0);
  const noteCandidate = [raw.passengerNote, raw.passenger_note].find(
    (v): v is string => typeof v === 'string' && v.trim().length > 0
  );

  return {
    directName,
    directPhone: phoneCandidate ? phoneCandidate.trim() : null,
    directNote: noteCandidate ? noteCandidate.trim() : null,
  };
}

interface MutablePassengerBucket {
  key: string;
  passengerId?: string;
  name: string;
  phone: string | null;
  note: string | null;
  isSavedInDirectory: boolean;
  isUnassigned: boolean;
  totalDistanceKm: number;
  grossRevenue: number;
  discountAmount: number;
  netReceived: number;
  trips: PassengerReportTripItem[];
}

/**
 * Links receipts (already filtered by active chart time period / search)
 * with PassengerDirectory entries without mutating source records or
 * merging distinct passengers.
 */
export function buildPassengerReportSummary(
  receipts: ReceiptData[],
  directoryPassengers: PassengerEntry[],
  sortBy: PassengerReportSortBy = 'trips'
): PassengerReportSummary {
  const byDirectoryId = new Map<string, PassengerEntry>();
  const byDirectoryNameKey = new Map<string, PassengerEntry[]>();

  for (const entry of directoryPassengers) {
    byDirectoryId.set(entry.id, entry);
    const nameKey = normalizePassengerKey(entry.name);
    if (nameKey) {
      const list = byDirectoryNameKey.get(nameKey);
      if (list) {
        list.push(entry);
      } else {
        byDirectoryNameKey.set(nameKey, [entry]);
      }
    }
  }

  const seenReceiptIds = new Set<string>();
  const buckets = new Map<string, MutablePassengerBucket>();
  let unassignedBucket: MutablePassengerBucket | null = null;

  let totalTrips = 0;
  let assignedTrips = 0;
  let unassignedTrips = 0;
  let totalDistanceKm = 0;
  let totalGrossRevenue = 0;
  let totalDiscountAmount = 0;
  let totalNetReceived = 0;

  for (const receipt of receipts) {
    if (receipt.id) {
      if (seenReceiptIds.has(receipt.id)) continue;
      seenReceiptIds.add(receipt.id);
    }

    const netReceived = parseVndAmount(receipt.total_pay_display);
    const discountAmount = parseVndAmount(receipt.discount_display);
    const grossRevenue = netReceived + discountAmount;
    const baseFee = parseVndAmount(receipt.base_fee_display);
    const addonsFee = parseVndAmount(receipt.addons_fee_display);
    const surchargeFee = parseVndAmount(receipt.surcharge_fee_display);
    const distanceKm = parseReportDistanceKm(receipt.distance_display);
    const dtParts = splitReceiptDateTime(receipt);

    const tripItem: PassengerReportTripItem = {
      receiptId: receipt.id,
      orderId: (receipt.order_id || '').trim() || '---',
      dateLabel: dtParts.dateLabel,
      timeLabel: dtParts.timeLabel,
      dateTimeDisplay: dtParts.rawDisplay,
      sortTimestamp: parseTripTimestamp(receipt),
      pickup: (receipt.pickup || '').trim() || '---',
      dropoff: (receipt.dropoff || '').trim() || '---',
      distanceDisplay: (receipt.distance_display || '').trim() || '0km',
      distanceKm,
      baseFee,
      addonsFee,
      surchargeFee,
      grossRevenue,
      discountAmount,
      netReceived,
      driverName: (receipt.driver_name || '').trim() || '---',
      vehicleLicensePlate: (receipt.vehicle_license_plate || '').trim() || '---',
      source: receipt.source || 'manual',
    };

    totalTrips += 1;
    totalDistanceKm += distanceKm;
    totalGrossRevenue += grossRevenue;
    totalDiscountAmount += discountAmount;
    totalNetReceived += netReceived;

    const { directName, directPhone, directNote } =
      extractDirectReceiptPassengerFields(receipt);
    const rawPassengerId = (receipt.passengerId || '').trim();

    let linked: PassengerEntry | null = null;
    if (rawPassengerId) {
      linked = byDirectoryId.get(rawPassengerId) || null;
    } else if (directName) {
      const candidates =
        byDirectoryNameKey.get(normalizePassengerKey(directName)) || [];
      if (candidates.length === 1) {
        const candidate = candidates[0];
        const candidateParts = parseNoteParts(candidate.note);
        if (
          !directPhone ||
          !candidateParts.phone ||
          normalizePhoneDigits(directPhone) ===
            normalizePhoneDigits(candidateParts.phone)
        ) {
          linked = candidate;
        }
      } else if (candidates.length > 1 && directPhone) {
        const phoneDigits = normalizePhoneDigits(directPhone);
        linked =
          candidates.find((c) => {
            const p = parseNoteParts(c.note).phone;
            return p ? normalizePhoneDigits(p) === phoneDigits : false;
          }) || null;
      }
    }

    const hasAnyIdentity = Boolean(
      rawPassengerId || directName || directPhone || directNote || linked
    );

    if (!hasAnyIdentity) {
      unassignedTrips += 1;
      if (!unassignedBucket) {
        unassignedBucket = {
          key: '__unassigned__',
          name: 'Chưa gắn người đi',
          phone: null,
          note: null,
          isSavedInDirectory: false,
          isUnassigned: true,
          totalDistanceKm: 0,
          grossRevenue: 0,
          discountAmount: 0,
          netReceived: 0,
          trips: [],
        };
      }
      unassignedBucket.totalDistanceKm += distanceKm;
      unassignedBucket.grossRevenue += grossRevenue;
      unassignedBucket.discountAmount += discountAmount;
      unassignedBucket.netReceived += netReceived;
      unassignedBucket.trips.push(tripItem);
      continue;
    }

    assignedTrips += 1;
    const linkedParts = parseNoteParts(linked?.note);
    const resolvedPhone = directPhone || linkedParts.phone;
    const resolvedNote = directNote || linkedParts.note;
    const resolvedName =
      linked?.name ||
      directName ||
      (resolvedPhone ? `Khách (${resolvedPhone})` : 'Người đi chưa rõ tên');

    // Keep distinct passenger IDs and distinct phone numbers separated
    let groupKey: string;
    if (linked) {
      groupKey = `dir:${linked.id}`;
    } else if (rawPassengerId) {
      groupKey = `rcp-id:${rawPassengerId}`;
    } else if (directName) {
      const nameKey = normalizePassengerKey(directName);
      groupKey = directPhone
        ? `unlinked:${nameKey}:${normalizePhoneDigits(directPhone)}`
        : `unlinked:${nameKey}`;
    } else {
      groupKey = `unlinked-contact:${
        resolvedPhone ? normalizePhoneDigits(resolvedPhone) : resolvedNote || 'unknown'
      }`;
    }

    let bucket = buckets.get(groupKey);
    if (!bucket) {
      bucket = {
        key: groupKey,
        passengerId: linked?.id || (rawPassengerId || undefined),
        name: resolvedName,
        phone: resolvedPhone,
        note: resolvedNote,
        isSavedInDirectory: Boolean(linked),
        isUnassigned: false,
        totalDistanceKm: 0,
        grossRevenue: 0,
        discountAmount: 0,
        netReceived: 0,
        trips: [],
      };
      buckets.set(groupKey, bucket);
    } else {
      if (!bucket.phone && resolvedPhone) bucket.phone = resolvedPhone;
      if (!bucket.note && resolvedNote) bucket.note = resolvedNote;
    }

    bucket.totalDistanceKm += distanceKm;
    bucket.grossRevenue += grossRevenue;
    bucket.discountAmount += discountAmount;
    bucket.netReceived += netReceived;
    bucket.trips.push(tripItem);
  }

  const finalizeBucket = (b: MutablePassengerBucket): PassengerReportGroup => {
    const sortedTrips = [...b.trips].sort(
      (a, bTrip) => bTrip.sortTimestamp - a.sortTimestamp
    );
    const tripCount = sortedTrips.length;
    return {
      key: b.key,
      passengerId: b.passengerId,
      name: b.name,
      phone: b.phone,
      note: b.note,
      isSavedInDirectory: b.isSavedInDirectory,
      isUnassigned: b.isUnassigned,
      tripCount,
      totalDistanceKm: b.totalDistanceKm,
      grossRevenue: b.grossRevenue,
      discountAmount: b.discountAmount,
      netReceived: b.netReceived,
      tripSharePercent: totalTrips > 0 ? (tripCount / totalTrips) * 100 : 0,
      revenueSharePercent:
        totalNetReceived > 0 ? (b.netReceived / totalNetReceived) * 100 : 0,
      trips: sortedTrips,
    };
  };

  const passengers = Array.from(buckets.values())
    .map(finalizeBucket)
    .sort((a, b) => {
      if (sortBy === 'revenue') {
        if (b.grossRevenue !== a.grossRevenue) {
          return b.grossRevenue - a.grossRevenue;
        }
        if (b.netReceived !== a.netReceived) {
          return b.netReceived - a.netReceived;
        }
        if (b.tripCount !== a.tripCount) {
          return b.tripCount - a.tripCount;
        }
      } else {
        if (b.tripCount !== a.tripCount) {
          return b.tripCount - a.tripCount;
        }
        if (b.grossRevenue !== a.grossRevenue) {
          return b.grossRevenue - a.grossRevenue;
        }
        if (b.netReceived !== a.netReceived) {
          return b.netReceived - a.netReceived;
        }
      }
      return a.name.localeCompare(b.name, 'vi');
    });

  const directoryPassengerCount = passengers.filter(
    (p) => p.isSavedInDirectory
  ).length;
  const receiptOnlyPassengerCount =
    passengers.length - directoryPassengerCount;

  return {
    sortBy,
    totalTrips,
    assignedTrips,
    unassignedTrips,
    identifiedPassengerCount: passengers.length,
    directoryPassengerCount,
    receiptOnlyPassengerCount,
    totalDistanceKm,
    totalGrossRevenue,
    totalDiscountAmount,
    totalNetReceived,
    passengers,
    unassignedGroup: unassignedBucket ? finalizeBucket(unassignedBucket) : null,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) && !/^-\d/.test(str)
    ? `'${str}`
    : str;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export interface PassengerCsvDayItem {
  dayTitle: string;
  receiptCount: number;
  distanceKm: number;
  totalBeforeDiscount: number;
  totalDiscount: number;
  totalReceived: number;
}

/**
 * Builds a UTF-8 BOM CSV spreadsheet containing:
 * 1. Chart overview totals
 * 2. Daily breakdown
 * 3. Per-passenger summary & comparison
 * 4. Detailed trip list per passenger
 */
export function buildBarChartPassengerCsv(params: {
  periodLabel: string;
  chartModeLabel: string;
  sortBy: PassengerReportSortBy;
  exportedAtText: string;
  dayItems: PassengerCsvDayItem[];
  summary: {
    totalReceived: number;
    totalDiscount: number;
    totalBeforeDiscount: number;
    tripCount: number;
    totalDistanceKm: number;
  };
  passengerReport: PassengerReportSummary;
  activePassengerFilterName?: string | null;
}): string {
  const {
    periodLabel,
    chartModeLabel,
    sortBy,
    exportedAtText,
    dayItems,
    summary,
    passengerReport,
    activePassengerFilterName,
  } = params;

  const lines: string[] = [];
  const pushRow = (cells: Array<string | number>) => {
    lines.push(cells.map(escapeCsvCell).join(','));
  };

  pushRow(['E-SMART POS - BÁO CÁO BIỂU ĐỒ & CHI TIẾT NGƯỜI ĐI']);
  pushRow(['Thời gian lọc', periodLabel]);
  pushRow(['Chỉ số biểu đồ', chartModeLabel]);
  pushRow([
    'Sắp xếp người đi',
    sortBy === 'revenue' ? 'Theo tổng doanh thu' : 'Theo số chuyến',
  ]);
  if (activePassengerFilterName) {
    pushRow(['Đang lọc theo người đi', activePassengerFilterName]);
  }
  pushRow(['Thời điểm xuất báo cáo', exportedAtText]);
  pushRow([]);

  pushRow(['PHẦN 1: TỔNG QUAN BIỂU ĐỒ']);
  pushRow([
    'Tổng số chuyến',
    'Km vận doanh (km)',
    'Tổng doanh thu trước giảm giá (VNĐ)',
    'Tổng tiền giảm giá (VNĐ)',
    'Tổng tiền thực nhận (VNĐ)',
    'Số người đi phát sinh',
  ]);
  pushRow([
    summary.tripCount,
    summary.totalDistanceKm.toFixed(1),
    Math.round(summary.totalBeforeDiscount),
    Math.round(summary.totalDiscount),
    Math.round(summary.totalReceived),
    passengerReport.identifiedPassengerCount,
  ]);
  pushRow([]);

  pushRow(['BẢNG SỐ LIỆU THEO NGÀY']);
  pushRow([
    'Ngày',
    'Số chuyến',
    'Quãng đường (km)',
    'Tổng doanh thu (VNĐ)',
    'Giảm giá (VNĐ)',
    'Thực nhận (VNĐ)',
  ]);
  const sortedDays = [...dayItems].sort((a, b) =>
    a.dayTitle.localeCompare(b.dayTitle, 'vi')
  );
  for (const d of sortedDays) {
    pushRow([
      d.dayTitle,
      d.receiptCount,
      d.distanceKm.toFixed(1),
      Math.round(d.totalBeforeDiscount),
      Math.round(d.totalDiscount),
      Math.round(d.totalReceived),
    ]);
  }
  pushRow([]);

  pushRow(['PHẦN 2: THỐNG KÊ TỔNG HỢP & ĐỐI CHIẾU NGƯỜI ĐI']);
  pushRow([
    'STT',
    'Tên người đi',
    'Số điện thoại',
    'Ghi chú',
    'Nguồn dữ liệu',
    'Số chuyến',
    'Tỷ trọng chuyến (%)',
    'Quãng đường (km)',
    'Tổng doanh thu (VNĐ)',
    'Tổng tiền giảm giá (VNĐ)',
    'Tổng tiền thực nhận (VNĐ)',
  ]);

  passengerReport.passengers.forEach((p, idx) => {
    pushRow([
      idx + 1,
      p.name,
      p.phone || 'Chưa có SĐT',
      p.note || '',
      p.isSavedInDirectory ? 'Danh bạ & Hóa đơn' : 'Từ hóa đơn',
      p.tripCount,
      p.tripSharePercent.toFixed(1),
      p.totalDistanceKm.toFixed(1),
      Math.round(p.grossRevenue),
      Math.round(p.discountAmount),
      Math.round(p.netReceived),
    ]);
  });

  if (passengerReport.unassignedGroup) {
    const u = passengerReport.unassignedGroup;
    pushRow([
      '-',
      u.name,
      '---',
      'Hóa đơn chưa gắn tên người đi',
      'Hóa đơn',
      u.tripCount,
      u.tripSharePercent.toFixed(1),
      u.totalDistanceKm.toFixed(1),
      Math.round(u.grossRevenue),
      Math.round(u.discountAmount),
      Math.round(u.netReceived),
    ]);
  }

  pushRow([
    '',
    'TỔNG CỘNG ĐỐI CHIẾU',
    '',
    '',
    '',
    passengerReport.totalTrips,
    passengerReport.totalTrips > 0 ? '100.0' : '0.0',
    passengerReport.totalDistanceKm.toFixed(1),
    Math.round(passengerReport.totalGrossRevenue),
    Math.round(passengerReport.totalDiscountAmount),
    Math.round(passengerReport.totalNetReceived),
  ]);
  pushRow([]);

  pushRow(['PHẦN 3: CHI TIẾT DANH SÁCH HÓA ĐƠN THEO TỪNG NGƯỜI ĐI']);
  pushRow([
    'Tên người đi',
    'Số điện thoại',
    'Ngày chuyến',
    'Giờ chuyến',
    'Mã hóa đơn',
    'Điểm đón',
    'Điểm đến',
    'Quãng đường (km)',
    'Cước chính (VNĐ)',
    'Dịch vụ thêm (VNĐ)',
    'Phụ phí (VNĐ)',
    'Tổng doanh thu (VNĐ)',
    'Giảm giá (VNĐ)',
    'Thực nhận (VNĐ)',
    'Tài xế',
    'Biển số xe',
  ]);

  const detailGroups = passengerReport.unassignedGroup
    ? [...passengerReport.passengers, passengerReport.unassignedGroup]
    : passengerReport.passengers;

  for (const p of detailGroups) {
    for (const trip of p.trips) {
      pushRow([
        p.name,
        p.phone || 'Chưa có SĐT',
        trip.dateLabel,
        trip.timeLabel,
        trip.orderId,
        trip.pickup,
        trip.dropoff,
        trip.distanceKm.toFixed(1),
        Math.round(trip.baseFee),
        Math.round(trip.addonsFee),
        Math.round(trip.surchargeFee),
        Math.round(trip.grossRevenue),
        Math.round(trip.discountAmount),
        Math.round(trip.netReceived),
        trip.driverName,
        trip.vehicleLicensePlate,
      ]);
    }
  }

  return `\uFEFF${lines.join('\r\n')}`;
}
