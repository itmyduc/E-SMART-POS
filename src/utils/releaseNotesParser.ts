import { BUNDLED_CHANGELOG, type ChangelogEntry } from '../data/changelog';

export interface CategorizedReleaseNotes {
  title: string | null;
  features: string[];
  improvements: string[];
  fixes: string[];
  other: string[];
  hasAnyNotes: boolean;
}

function normalizeVersionKey(raw: string | null | undefined): string {
  return (raw || '').trim().replace(/^v/i, '').toLowerCase();
}

function cleanBulletLine(raw: string): string {
  return raw
    .trim()
    .replace(/^[-*•+]\s+/, '')
    .replace(/^\d+[.)]\s+/, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .trim();
}

function classifyNoteLine(
  line: string,
  sectionHint: 'features' | 'improvements' | 'fixes' | 'other' | null
): 'features' | 'improvements' | 'fixes' | 'other' {
  if (sectionHint) return sectionHint;
  const lower = line.toLowerCase();
  if (
    /(fix|bug|sửa lỗi|khắc phục|đã sửa|vá lỗi|tránh lỗi|lỗi\s)/i.test(lower)
  ) {
    return 'fixes';
  }
  if (
    /(new feature|tính năng mới|bổ sung|thêm\s|hỗ trợ\s|cho phép|tích hợp)/i.test(
      lower
    )
  ) {
    return 'features';
  }
  if (
    /(improv|cải tiến|tối ưu|nâng cấp|thiết kế lại|tái thiết kế|tinh chỉnh|đồng bộ|chuẩn hóa|cập nhật giao diện)/i.test(
      lower
    )
  ) {
    return 'improvements';
  }
  return 'other';
}

function detectSectionHeading(
  line: string
): 'features' | 'improvements' | 'fixes' | 'other' | null {
  const cleaned = line
    .trim()
    .replace(/^#{1,6}\s*/, '')
    .replace(/[*_:]+$/g, '')
    .replace(/^[*_]+/g, '')
    .trim()
    .toLowerCase();
  if (!cleaned || cleaned.length > 48) return null;
  if (/^(new features?|features?|tính năng mới|bổ sung)$/i.test(cleaned)) {
    return 'features';
  }
  if (/^(improvements?|enhancements?|cải tiến|nâng cấp|tối ưu)$/i.test(cleaned)) {
    return 'improvements';
  }
  if (/^(bug ?fixes?|fixes?|sửa lỗi|lỗi đã sửa|khắc phục)$/i.test(cleaned)) {
    return 'fixes';
  }
  if (/^(other|notes?|additional|thông tin bổ sung|ghi chú)$/i.test(cleaned)) {
    return 'other';
  }
  return null;
}

export function findMatchingBundledChangelog(input: {
  tagName?: string | null;
  versionName?: string | null;
  versionCode?: number | null;
}): ChangelogEntry | null {
  const verKey = normalizeVersionKey(input.versionName || input.tagName);
  const tagKey = normalizeVersionKey(input.tagName);

  return (
    BUNDLED_CHANGELOG.find((entry) => {
      if (
        typeof input.versionCode === 'number' &&
        input.versionCode > 0 &&
        entry.buildNumber === input.versionCode
      ) {
        return true;
      }
      const entryKey = normalizeVersionKey(entry.versionName);
      return Boolean(
        entryKey && (entryKey === verKey || entryKey === tagKey)
      );
    }) || null
  );
}

/**
 * Categorizes real GitHub releaseNotes text (or an exact matching bundled changelog entry)
 * into NEW FEATURES / IMPROVEMENTS / BUG FIXES / OTHER without fabricating any content.
 */
export function parseRealReleaseNotes(input: {
  releaseName?: string | null;
  releaseNotes?: string | null;
  tagName?: string | null;
  versionName?: string | null;
  versionCode?: number | null;
}): CategorizedReleaseNotes {
  const result: CategorizedReleaseNotes = {
    title: null,
    features: [],
    improvements: [],
    fixes: [],
    other: [],
    hasAnyNotes: false,
  };

  const rawBody = (input.releaseNotes || '').trim();
  const bundled = !rawBody
    ? findMatchingBundledChangelog({
        tagName: input.tagName,
        versionName: input.versionName,
        versionCode: input.versionCode,
      })
    : null;

  result.title =
    bundled?.title ||
    (input.releaseName && input.releaseName !== input.tagName
      ? input.releaseName
      : null);

  if (rawBody) {
    let sectionHint: 'features' | 'improvements' | 'fixes' | 'other' | null =
      null;
    const lines = rawBody.split(/\r?\n/);
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      const heading = detectSectionHeading(trimmed);
      if (heading) {
        sectionHint = heading;
        continue;
      }

      // Skip markdown divider rules or pure SHA lines
      if (/^[-_=]{3,}$/.test(trimmed)) continue;

      const cleaned = cleanBulletLine(trimmed);
      if (!cleaned) continue;

      const bucket = classifyNoteLine(cleaned, sectionHint);
      result[bucket].push(cleaned);
    }
  } else if (bundled) {
    for (const line of bundled.highlights) {
      const cleaned = cleanBulletLine(line);
      if (!cleaned) continue;
      const bucket = classifyNoteLine(cleaned, null);
      result[bucket].push(cleaned);
    }
  }

  result.hasAnyNotes =
    result.features.length > 0 ||
    result.improvements.length > 0 ||
    result.fixes.length > 0 ||
    result.other.length > 0;

  return result;
}

export const MAX_VISIBLE_RELEASES = 4;

export interface SortableReleaseEntry {
  publishedAt?: string | null;
  versionCode?: number | null;
  versionName?: string | null;
  tagName?: string | null;
}

function parseSemverTuple(raw: string | null | undefined): number[] {
  const cleaned = (raw || '')
    .trim()
    .replace(/^v/i, '')
    .split(/[-+]/)[0];
  if (!cleaned) return [];
  return cleaned.split('.').map((p) => {
    const n = Number.parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
}

function compareSemverDesc(
  a: string | null | undefined,
  b: string | null | undefined
): number {
  const pa = parseSemverTuple(a);
  const pb = parseSemverTuple(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return vb - va;
  }
  return 0;
}

/**
 * Sorts release entries newest-first without mutating the source array.
 */
export function sortReleasesNewestFirst<T extends SortableReleaseEntry>(
  entries: ReadonlyArray<T>
): T[] {
  return [...entries].sort((a, b) => {
    const ta = a.publishedAt ? Date.parse(a.publishedAt) : Number.NaN;
    const tb = b.publishedAt ? Date.parse(b.publishedAt) : Number.NaN;
    const hasA = Number.isFinite(ta);
    const hasB = Number.isFinite(tb);
    if (hasA && hasB && ta !== tb) return tb - ta;

    const ca =
      typeof a.versionCode === 'number' && a.versionCode > 0
        ? a.versionCode
        : null;
    const cb =
      typeof b.versionCode === 'number' && b.versionCode > 0
        ? b.versionCode
        : null;
    if (ca !== null && cb !== null && ca !== cb) return cb - ca;

    const sem = compareSemverDesc(
      a.versionName || a.tagName,
      b.versionName || b.tagName
    );
    if (sem !== 0) return sem;

    if (hasA !== hasB) return hasB ? 1 : -1;
    return 0;
  });
}

/**
 * Returns the slice of releases to display given expansion state, plus toggle metadata.
 */
export function getVisibleReleases<T>(
  sortedEntries: ReadonlyArray<T>,
  showAll: boolean,
  maxVisible = MAX_VISIBLE_RELEASES
): {
  visible: T[];
  hasMore: boolean;
  hiddenCount: number;
  totalCount: number;
} {
  const totalCount = sortedEntries.length;
  const hasMore = totalCount > maxVisible;
  if (showAll || !hasMore) {
    return {
      visible: [...sortedEntries],
      hasMore,
      hiddenCount: 0,
      totalCount,
    };
  }
  return {
    visible: sortedEntries.slice(0, maxVisible),
    hasMore: true,
    hiddenCount: totalCount - maxVisible,
    totalCount,
  };
}

/**
 * Picks the single most informative real change summary line for a collapsed version card.
 */
export function getPrimarySummaryLine(
  notes: CategorizedReleaseNotes
): string | null {
  return (
    notes.features[0] ||
    notes.improvements[0] ||
    notes.fixes[0] ||
    notes.other[0] ||
    null
  );
}

