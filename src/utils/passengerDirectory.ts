import { PassengerEntry, ReceiptData } from '../types/receipt';
import { parseVndAmount } from './vietqr';

export const PASSENGER_DIRECTORY_STORAGE_KEY = 'esmartpos_passenger_directory_v1';

export function cleanPassengerName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export function normalizePassengerKey(raw: string): string {
  return cleanPassengerName(raw).toLocaleLowerCase('vi');
}

export function getPassengerInitials(name: string): string {
  const cleaned = cleanPassengerName(name);
  if (!cleaned) return '?';
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

export function validatePassengerName(
  raw: string
): { ok: true; cleaned: string } | { ok: false; error: string } {
  const cleaned = cleanPassengerName(raw);
  if (!cleaned) {
    return { ok: false, error: 'Vui lòng nhập tên người đi.' };
  }
  if (cleaned.length < 2) {
    return { ok: false, error: 'Tên người đi cần ít nhất 2 ký tự.' };
  }
  if (cleaned.length > 80) {
    return { ok: false, error: 'Tên người đi không được vượt quá 80 ký tự.' };
  }
  return { ok: true, cleaned };
}

export function sanitizePassengerDirectory(rawItems: unknown[]): PassengerEntry[] {
  if (!Array.isArray(rawItems)) return [];
  const seenKeys = new Set<string>();
  const seenIds = new Set<string>();
  const result: PassengerEntry[] = [];

  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.name !== 'string') continue;
    const cleaned = cleanPassengerName(obj.name);
    if (!cleaned) continue;

    const key = normalizePassengerKey(cleaned);
    if (seenKeys.has(key)) continue;

    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `psg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (seenIds.has(id)) continue;

    const nowIso = new Date().toISOString();
    const note =
      typeof obj.note === 'string' && obj.note.trim()
        ? obj.note.trim().slice(0, 120)
        : undefined;

    seenKeys.add(key);
    seenIds.add(id);
    result.push({
      id,
      name: cleaned,
      ...(note ? { note } : {}),
      createdAt:
        typeof obj.createdAt === 'string' && obj.createdAt
          ? obj.createdAt
          : nowIso,
      updatedAt:
        typeof obj.updatedAt === 'string' && obj.updatedAt
          ? obj.updatedAt
          : nowIso,
    });
  }

  return result;
}

export function loadPassengerDirectory(): PassengerEntry[] {
  try {
    const raw = localStorage.getItem(PASSENGER_DIRECTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sanitizePassengerDirectory(parsed) : [];
  } catch {
    return [];
  }
}

export function savePassengerDirectory(entries: PassengerEntry[]): void {
  try {
    localStorage.setItem(
      PASSENGER_DIRECTORY_STORAGE_KEY,
      JSON.stringify(entries)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function createPassengerEntry(
  name: string,
  note?: string
): PassengerEntry {
  const nowIso = new Date().toISOString();
  const cleanedNote = note?.trim() ? note.trim().slice(0, 120) : undefined;
  return {
    id: `psg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: cleanPassengerName(name),
    ...(cleanedNote ? { note: cleanedNote } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function mergePassengerDirectories(
  incoming: PassengerEntry[],
  existing: PassengerEntry[]
): PassengerEntry[] {
  const byKey = new Map<string, PassengerEntry>();
  const ordered: PassengerEntry[] = [];

  for (const item of [...existing, ...incoming]) {
    const cleaned = cleanPassengerName(item.name);
    if (!cleaned) continue;
    const key = normalizePassengerKey(cleaned);
    const prev = byKey.get(key);
    if (!prev) {
      const normalized: PassengerEntry = {
        ...item,
        name: cleaned,
      };
      byKey.set(key, normalized);
      ordered.push(normalized);
    } else if (
      item.updatedAt &&
      prev.updatedAt &&
      item.updatedAt > prev.updatedAt
    ) {
      const idx = ordered.findIndex((x) => x.id === prev.id);
      const updated: PassengerEntry = {
        ...prev,
        name: cleaned,
        note: item.note ?? prev.note,
        updatedAt: item.updatedAt,
      };
      byKey.set(key, updated);
      if (idx >= 0) ordered[idx] = updated;
    }
  }

  return ordered;
}

export interface PassengerReceiptStats {
  receiptCount: number;
  totalReceived: number;
}

export function receiptMatchesPassenger(
  receipt: ReceiptData,
  target: { id?: string; name: string }
): boolean {
  if (target.id && receipt.passengerId) {
    return receipt.passengerId === target.id;
  }
  const receiptName = receipt.passengerName
    ? normalizePassengerKey(receipt.passengerName)
    : '';
  if (!receiptName) return false;
  return receiptName === normalizePassengerKey(target.name);
}

export function buildPassengerStatsMap(
  history: ReceiptData[],
  entries: PassengerEntry[]
): Map<string, PassengerReceiptStats> {
  const stats = new Map<string, PassengerReceiptStats>();
  const nameToId = new Map<string, string>();
  const validIds = new Set<string>();

  for (const entry of entries) {
    stats.set(entry.id, { receiptCount: 0, totalReceived: 0 });
    nameToId.set(normalizePassengerKey(entry.name), entry.id);
    validIds.add(entry.id);
  }

  for (const receipt of history) {
    let matchedId: string | undefined;
    if (receipt.passengerId && validIds.has(receipt.passengerId)) {
      matchedId = receipt.passengerId;
    } else if (receipt.passengerName) {
      matchedId = nameToId.get(normalizePassengerKey(receipt.passengerName));
    }

    if (!matchedId) continue;
    const current = stats.get(matchedId);
    if (!current) continue;
    current.receiptCount += 1;
    current.totalReceived += parseVndAmount(receipt.total_pay_display);
  }

  return stats;
}
