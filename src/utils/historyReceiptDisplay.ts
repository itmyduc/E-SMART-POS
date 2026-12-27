import { PassengerEntry, ReceiptData } from '../types/receipt';
import { cleanPassengerName, normalizePassengerKey } from './passengerDirectory';
import { parseVndAmount } from './vietqr';

export type ReceiptPromoKind = 'free' | 'sale' | 'none';

export interface ReceiptPromotionClassification {
  kind: ReceiptPromoKind;
  label: 'Free' | 'Sale' | null;
  discountAmount: number;
  totalPayAmount: number;
  grossAmount: number;
}

const FREE_PROMO_KEYWORD_REGEX =
  /(?:^|\b)(free|miễn\s*phí|mien\s*phi|ưu\s*đãi\s*0\s*đ|uu\s*dai\s*0\s*d|0đ\s*promo)(?:\b|$)/i;

/**
 * Classifies promotion status for receipt history display ONLY.
 * Never mutates original receipt values or discount amounts.
 *
 * Rules:
 * - Free: total pay is 0đ AND there is a discount / positive gross fare / explicit free keyword.
 * - Sale: discount amount > 0 while remaining total pay > 0.
 * - None: no applicable promotion (neither Free nor Sale is displayed).
 */
export function classifyReceiptPromotion(
  item: Pick<
    ReceiptData,
    | 'total_pay_display'
    | 'discount_display'
    | 'base_fee_display'
    | 'addons_fee_display'
    | 'surcharge_fee_display'
  >
): ReceiptPromotionClassification {
  const totalPayAmount = parseVndAmount(item.total_pay_display);
  const discountAmount = parseVndAmount(item.discount_display);
  const baseFee = parseVndAmount(item.base_fee_display);
  const addons = parseVndAmount(item.addons_fee_display);
  const surcharge = parseVndAmount(item.surcharge_fee_display);
  const grossAmount = Math.max(
    baseFee + addons + surcharge,
    totalPayAmount + discountAmount
  );

  const combinedText = (item.discount_display || '').trim();
  const hasExplicitFreeKeyword = FREE_PROMO_KEYWORD_REGEX.test(combinedText);

  if (
    totalPayAmount === 0 &&
    (discountAmount > 0 || grossAmount > 0 || hasExplicitFreeKeyword)
  ) {
    return {
      kind: 'free',
      label: 'Free',
      discountAmount,
      totalPayAmount,
      grossAmount,
    };
  }

  if (discountAmount > 0 && totalPayAmount > 0) {
    return {
      kind: 'sale',
      label: 'Sale',
      discountAmount,
      totalPayAmount,
      grossAmount,
    };
  }

  return {
    kind: 'none',
    label: null,
    discountAmount,
    totalPayAmount,
    grossAmount,
  };
}

/**
 * Classifies aggregated discount promotion for a summary or day group.
 */
export function classifySummaryPromotion(
  totalReceived: number,
  totalDiscount: number
): 'free' | 'sale' | 'none' {
  if (totalDiscount <= 0) return 'none';
  if (totalReceived === 0) return 'free';
  return 'sale';
}

export interface ReceiptDateTimeParts {
  dateLabel: string;
  timeLabel: string;
  rawDisplay: string;
}

/**
 * Extracts clean date and time labels from `printed_at` or `created_at_iso`
 * without altering the stored receipt record.
 */
export function splitReceiptDateTime(
  item: Pick<ReceiptData, 'printed_at' | 'created_at_iso'>
): ReceiptDateTimeParts {
  const printed = (item.printed_at || '').trim();
  if (printed) {
    // Format: DD/MM/YYYY HH:mm or YYYY-MM-DD HH:mm
    const match = printed.match(
      /^(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2})(?:[\sT]+(\d{1,2}:\d{2}(?::\d{2})?))?/
    );
    if (match) {
      let datePart = match[1];
      if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(datePart)) {
        const [y, m, d] = datePart.split('-');
        datePart = `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
      }
      const timePart = match[2] ? match[2].slice(0, 5) : '--:--';
      return {
        dateLabel: datePart,
        timeLabel: timePart,
        rawDisplay: printed,
      };
    }

    // Time-only fallback like "14:25"
    const timeOnly = printed.match(/(\d{1,2}:\d{2})/);
    if (timeOnly) {
      return {
        dateLabel: '--/--',
        timeLabel: timeOnly[1],
        rawDisplay: printed,
      };
    }
  }

  if (item.created_at_iso) {
    const parsed = new Date(item.created_at_iso);
    if (!Number.isNaN(parsed.getTime())) {
      const dd = String(parsed.getDate()).padStart(2, '0');
      const mm = String(parsed.getMonth() + 1).padStart(2, '0');
      const yyyy = parsed.getFullYear();
      const hh = String(parsed.getHours()).padStart(2, '0');
      const min = String(parsed.getMinutes()).padStart(2, '0');
      return {
        dateLabel: `${dd}/${mm}/${yyyy}`,
        timeLabel: `${hh}:${min}`,
        rawDisplay: `${dd}/${mm}/${yyyy} ${hh}:${min}`,
      };
    }
  }

  return {
    dateLabel: '--/--',
    timeLabel: '--:--',
    rawDisplay: 'Chưa rõ thời gian',
  };
}

export type ReceiptValidityStatus = 'success' | 'warning';

/**
 * Determines whether a stored receipt has complete key display fields
 * (`success` / Thành công) or missing critical fields (`warning` / Thất bại).
 */
export function getReceiptValidityStatus(
  item: Pick<
    ReceiptData,
    'total_pay_display' | 'order_id' | 'pickup' | 'dropoff' | 'printed_at' | 'created_at_iso'
  >
): ReceiptValidityStatus {
  const hasAmount = Boolean((item.total_pay_display || '').trim());
  const hasIdentityOrRoute = Boolean(
    (item.order_id || '').trim() ||
      (item.pickup || '').trim() ||
      (item.dropoff || '').trim()
  );
  const hasTime = Boolean(
    (item.printed_at || '').trim() || (item.created_at_iso || '').trim()
  );

  if (hasAmount && hasIdentityOrRoute && hasTime) {
    return 'success';
  }
  return 'warning';
}

export function formatVndCompact(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')}đ`;
}

export interface ReceiptPassengerDisplayInfo {
  hasPassenger: boolean;
  name: string;
  phone: string | null;
  note: string | null;
  isSavedInDirectory: boolean;
  passengerId?: string;
}

const PHONE_EXTRACT_REGEX = /(?:\+84|0)(?:\d[\s.-]?){8,11}\d/;

/**
 * Resolves display-only passenger details (name, optional phone, optional note)
 * from a receipt record and its linked PassengerEntry without mutating stored data.
 */
export function resolveReceiptPassengerDisplay(
  item: ReceiptData,
  passengers: PassengerEntry[]
): ReceiptPassengerDisplayInfo {
  let linked: PassengerEntry | null = null;

  if (item.passengerId) {
    linked = passengers.find((p) => p.id === item.passengerId) || null;
  }
  if (!linked && item.passengerName) {
    const key = normalizePassengerKey(item.passengerName);
    if (key) {
      linked =
        passengers.find((p) => normalizePassengerKey(p.name) === key) || null;
    }
  }

  const name = cleanPassengerName(item.passengerName || linked?.name || '');
  const rawRecord = item as unknown as Record<string, unknown>;

  const directPhoneCandidate = [
    rawRecord.passengerPhone,
    rawRecord.passenger_phone,
    rawRecord.phone,
  ].find((val): val is string => typeof val === 'string' && val.trim().length > 0);

  const directNoteCandidate = [
    rawRecord.passengerNote,
    rawRecord.passenger_note,
  ].find((val): val is string => typeof val === 'string' && val.trim().length > 0);

  const linkedNoteRaw = (linked?.note || '').trim();
  const phoneMatch = linkedNoteRaw.match(PHONE_EXTRACT_REGEX);
  const phone = directPhoneCandidate?.trim() || (phoneMatch ? phoneMatch[0].trim() : null);

  let note: string | null = directNoteCandidate?.trim() || null;
  if (!note && linkedNoteRaw) {
    if (phoneMatch) {
      const remainder = linkedNoteRaw
        .replace(phoneMatch[0], '')
        .replace(/^[\s·•\-–—,:;|/]+|[\s·•\-–—,:;|/]+$/g, '')
        .trim();
      note = remainder || null;
    } else {
      note = linkedNoteRaw;
    }
  }

  const hasPassenger = Boolean(name || phone || note);

  return {
    hasPassenger,
    name,
    phone,
    note,
    isSavedInDirectory: Boolean(linked),
    passengerId: linked?.id || item.passengerId,
  };
}
