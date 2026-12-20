export interface StandardizedApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data: T | null;
  error?: string;
}

export class ApiJsonError extends Error {
  readonly status: number;
  readonly isHtmlResponse: boolean;

  constructor(message: string, status = 0, isHtmlResponse = false) {
    super(message);
    this.name = 'ApiJsonError';
    this.status = status;
    this.isHtmlResponse = isHtmlResponse;
  }
}

export const DEFAULT_REMOTE_API_ORIGIN =
  'https://ais-pre-jq4rscus4vrhex4cviqrec-201556448274.asia-southeast1.run.app';

export function isCapacitorNativeOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const { protocol, hostname, port } = window.location;
  if (protocol === 'capacitor:' || protocol === 'file:') return true;
  if (hostname === 'localhost' && !port) return true;
  return false;
}

export function resolveApiUrl(apiPath: string): string {
  if (/^https?:\/\//i.test(apiPath)) {
    return apiPath;
  }
  const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;

  if (isCapacitorNativeOrigin()) {
    const configuredBase = import.meta.env.VITE_API_BASE_URL;
    const base =
      typeof configuredBase === 'string' && /^https?:\/\//i.test(configuredBase.trim())
        ? configuredBase.trim().replace(/\/+$/, '')
        : DEFAULT_REMOTE_API_ORIGIN;
    return `${base}${normalizedPath}`;
  }

  return normalizedPath;
}

export function isHtmlText(rawText: string, contentType?: string | null): boolean {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml')) {
    return true;
  }
  const trimmed = rawText.trimStart().toLowerCase();
  return (
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<head') ||
    trimmed.startsWith('<body') ||
    trimmed.startsWith('<?xml')
  );
}

export interface SafeFetchJsonOptions extends RequestInit {
  timeoutMs?: number;
}

export interface SafeFetchJsonResult<T> {
  status: number;
  message: string;
  data: T;
  rawEnvelope: StandardizedApiResponse<T> | Record<string, unknown>;
}

/**
 * Safely calls an HTTP JSON API:
 * - Enforces Accept: application/json and request timeout
 * - Checks HTTP status and Content-Type before parsing
 * - Detects HTML pages (e.g. SPA fallback / 404 / proxy / auth pages) and throws readable Vietnamese errors instead of `Unexpected token '<'`
 * - Supports standardized `{ success, message, data }` envelopes as well as plain JSON payloads
 */
export async function safeFetchJson<T = unknown>(
  url: string,
  options: SafeFetchJsonOptions = {}
): Promise<SafeFetchJsonResult<T>> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiJsonError(
      'Thiết bị đang ngoại tuyến. Vui lòng kiểm tra kết nối Internet và thử lại.',
      0,
      false
    );
  }

  const { timeoutMs = 15_000, headers: customHeaders, signal: externalSignal, ...restInit } =
    options;

  const controller = new AbortController();
  const abortFromExternal = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', abortFromExternal, { once: true });
    }
  }

  const timerId = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    const mergedHeaders = new Headers(customHeaders);
    if (!mergedHeaders.has('Accept')) {
      mergedHeaders.set('Accept', 'application/json');
    }

    response = await fetch(url, {
      ...restInit,
      headers: mergedHeaders,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiJsonError(
        'Máy chủ phản hồi quá chậm hoặc yêu cầu đã bị hủy. Vui lòng thử lại.',
        408,
        false
      );
    }
    throw new ApiJsonError(
      'Không thể kết nối tới máy chủ API. Vui lòng kiểm tra đường truyền mạng.',
      0,
      false
    );
  } finally {
    globalThis.clearTimeout(timerId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', abortFromExternal);
    }
  }

  let rawText = '';
  try {
    rawText = await response.text();
  } catch {
    throw new ApiJsonError(
      `Không đọc được phản hồi từ máy chủ (HTTP ${response.status}).`,
      response.status,
      false
    );
  }

  const contentType = response.headers.get('content-type');
  const htmlDetected = isHtmlText(rawText, contentType);

  if (htmlDetected) {
    if (response.status === 401 || response.status === 403) {
      throw new ApiJsonError(
        `Không có quyền truy cập dịch vụ máy chủ (HTTP ${response.status}). Vui lòng kiểm tra xác thực hoặc đường dẫn API.`,
        response.status,
        true
      );
    }
    if (response.status === 404) {
      throw new ApiJsonError(
        'Không tìm thấy đường dẫn API yêu cầu (HTTP 404). Máy chủ đã trả về trang HTML thay vì dữ liệu JSON.',
        404,
        true
      );
    }
    throw new ApiJsonError(
      `Máy chủ trả về nội dung HTML thay vì JSON hợp lệ (HTTP ${response.status}). Vui lòng kiểm tra lại cấu hình API hoặc kết nối mạng.`,
      response.status,
      true
    );
  }

  if (!rawText.trim()) {
    if (!response.ok) {
      throw new ApiJsonError(
        `Máy chủ phản hồi lỗi HTTP ${response.status} với nội dung trống.`,
        response.status,
        false
      );
    }
    throw new ApiJsonError(
      'Máy chủ trả về phản hồi trống thay vì dữ liệu JSON.',
      response.status,
      false
    );
  }

  const normalizedCt = (contentType || '').toLowerCase();
  const looksLikeJson =
    normalizedCt.includes('application/json') ||
    normalizedCt.includes('+json') ||
    rawText.trimStart().startsWith('{') ||
    rawText.trimStart().startsWith('[');

  if (!looksLikeJson) {
    throw new ApiJsonError(
      `Định dạng phản hồi không phải JSON (${contentType || 'không xác định'}, HTTP ${response.status}).`,
      response.status,
      false
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new ApiJsonError(
      `Dữ liệu JSON từ máy chủ bị lỗi cú pháp (HTTP ${response.status}).`,
      response.status,
      false
    );
  }

  if (!parsed || typeof parsed !== 'object') {
    if (!response.ok) {
      throw new ApiJsonError(
        `Máy chủ phản hồi lỗi HTTP ${response.status}.`,
        response.status,
        false
      );
    }
    throw new ApiJsonError(
      'Cấu trúc dữ liệu JSON từ máy chủ không hợp lệ.',
      response.status,
      false
    );
  }

  const obj = parsed as Record<string, unknown>;
  const serverMessage =
    (typeof obj.message === 'string' && obj.message.trim()) ||
    (typeof obj.error === 'string' && obj.error.trim()) ||
    '';

  if (obj.success === false || !response.ok) {
    throw new ApiJsonError(
      serverMessage || `Máy chủ báo lỗi (HTTP ${response.status}).`,
      response.status,
      false
    );
  }

  const unwrappedData = ('data' in obj && obj.data !== undefined ? obj.data : obj) as T;

  return {
    status: response.status,
    message: serverMessage || 'Thao tác thành công',
    data: unwrappedData,
    rawEnvelope: obj,
  };
}
