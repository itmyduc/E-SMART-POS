import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { Readable } from 'stream';
import type { ReadableStream as NodeReadableStream } from 'stream/web';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = http.createServer(app);
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '16mb' }));

app.use('/api', (req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

interface PendingBackupDownload {
  fileName: string;
  content: string;
  expiresAt: number;
}

const pendingBackupDownloads = new Map<string, PendingBackupDownload>();

function pruneExpiredBackupDownloads() {
  const now = Date.now();
  for (const [token, item] of pendingBackupDownloads.entries()) {
    if (item.expiresAt <= now) {
      pendingBackupDownloads.delete(token);
    }
  }
}

app.post('/api/backup-download', (req, res) => {
  pruneExpiredBackupDownloads();
  const { fileName, content } = req.body as {
    fileName?: unknown;
    content?: unknown;
  };

  if (typeof content !== 'string' || content.length === 0) {
    return res.status(400).json({ error: 'Thiếu nội dung tệp sao lưu JSON.' });
  }

  const rawName =
    typeof fileName === 'string' ? path.basename(fileName.trim()) : '';
  const safeName = /^[a-zA-Z0-9._-]+\.json$/.test(rawName)
    ? rawName
    : `backup_${Date.now()}.json`;

  if (pendingBackupDownloads.size >= 25) {
    const oldestKey = pendingBackupDownloads.keys().next().value;
    if (oldestKey) pendingBackupDownloads.delete(oldestKey);
  }

  const token = crypto.randomBytes(18).toString('hex');
  pendingBackupDownloads.set(token, {
    fileName: safeName,
    content,
    expiresAt: Date.now() + 2 * 60 * 1000,
  });

  return res.json({
    downloadUrl: `/api/backup-download/${token}`,
    fileName: safeName,
  });
});

app.get('/api/backup-download/:token', (req, res) => {
  pruneExpiredBackupDownloads();
  const token = String(req.params.token || '');
  const entry = pendingBackupDownloads.get(token);
  if (!entry) {
    return res
      .status(404)
      .send('Liên kết tải tệp sao lưu đã hết hạn hoặc không tồn tại.');
  }
  pendingBackupDownloads.delete(token);

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${entry.fileName}"`
  );
  res.setHeader('Cache-Control', 'no-store');
  return res.send(entry.content);
});

const keystoreDownloadAttempts = new Map<string, { count: number; resetAt: number }>();

app.get('/api/secure-keystore-download/:token', (req, res) => {
  if (req.method !== 'GET') {
    return res.status(405).send('Method Not Allowed');
  }
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');

  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const attempt = keystoreDownloadAttempts.get(clientIp);
  if (attempt && now < attempt.resetAt && attempt.count >= 5) {
    return res.status(429).send('Quá nhiều lần thử không hợp lệ. Vui lòng thử lại sau.');
  }

  const tokenFilePath = path.resolve(__dirname, 'keystore-backup/.one-time-token.json');
  const zipFilePath = path.resolve(__dirname, 'keystore-backup/e-smart-pos-keystore-backup.zip');

  if (!fs.existsSync(tokenFilePath) || !fs.existsSync(zipFilePath)) {
    return res.status(404).send('Liên kết tải dùng một lần không tồn tại hoặc đã tự hủy.');
  }

  let meta: { tokenHash?: string; expiresAt?: number; fileName?: string };
  try {
    meta = JSON.parse(fs.readFileSync(tokenFilePath, 'utf-8'));
  } catch {
    return res.status(404).send('Liên kết tải dùng một lần không hợp lệ.');
  }

  if (
    typeof meta.tokenHash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(meta.tokenHash) ||
    typeof meta.expiresAt !== 'number' ||
    now > meta.expiresAt
  ) {
    try {
      fs.unlinkSync(tokenFilePath);
    } catch {
      // Ignore cleanup errors
    }
    return res.status(410).send('Liên kết tải dùng một lần đã hết hạn và đã tự hủy.');
  }

  const providedToken = String(req.params.token || '').trim();
  const providedHash = crypto.createHash('sha256').update(providedToken).digest('hex');
  const match =
    /^[a-f0-9]{64}$/.test(providedToken) &&
    crypto.timingSafeEqual(
      Buffer.from(providedHash, 'hex'),
      Buffer.from(meta.tokenHash, 'hex')
    );

  if (!match) {
    const nextCount = attempt && now < attempt.resetAt ? attempt.count + 1 : 1;
    keystoreDownloadAttempts.set(clientIp, {
      count: nextCount,
      resetAt: attempt && now < attempt.resetAt ? attempt.resetAt : now + 15 * 60 * 1000,
    });
    return res.status(403).send('Mã xác thực không hợp lệ.');
  }

  // Synchronously destroy the one-time token BEFORE streaming so concurrent requests cannot reuse it.
  try {
    fs.unlinkSync(tokenFilePath);
  } catch {
    return res.status(409).send('Liên kết này đã được sử dụng.');
  }
  keystoreDownloadAttempts.delete(clientIp);

  const safeDownloadName =
    typeof meta.fileName === 'string' && /^[a-zA-Z0-9._-]+\.zip$/.test(meta.fileName)
      ? meta.fileName
      : 'e-smart-pos-keystore-backup.zip';

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeDownloadName}"`
  );
  return res.sendFile(zipFilePath);
});

const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const ALLOWED_GITHUB_REDIRECT_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

export interface GithubRateLimitSnapshot {
  limit: number | null;
  remaining: number | null;
  used: number | null;
  resetEpochMs: number | null;
  resetAt: string | null;
  updatedAt: string | null;
}

export interface GithubMappedError {
  httpStatus: number;
  errorCode: string;
  error: string;
  guidance: string;
  rateLimit: GithubRateLimitSnapshot;
}

export interface RepoResolutionResult {
  repo: string | null;
  source: string | null;
  rawInvalidCandidate: string | null;
}

export const DEFAULT_GITHUB_OWNER = 'itmyduc';
export const DEFAULT_GITHUB_REPO_NAME = 'E-SMART-POS';
export const DEFAULT_GITHUB_REPO = `${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO_NAME}`;

export function normalizeGithubRepoSlug(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let trimmed = raw.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/github\.com[:/]([^/]+\/[^/\s#?]+?)(?:\.git)?\/?$/i);
  if (matchHasGroup(urlMatch)) {
    trimmed = urlMatch[1];
  }
  trimmed = trimmed.replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  return REPO_SLUG_REGEX.test(trimmed) ? trimmed : null;
}

function matchHasGroup(match: RegExpMatchArray | null): match is RegExpMatchArray {
  return Boolean(match && match[1]);
}

export function resolveConfiguredGithubRepo(
  envOverride: NodeJS.ProcessEnv = process.env
): RepoResolutionResult {
  const envOwner = (envOverride.GITHUB_OWNER || envOverride.VITE_GITHUB_OWNER || '').trim();
  const ownerToUse = envOwner || DEFAULT_GITHUB_OWNER;
  const envRepoRaw = (envOverride.GITHUB_REPO || '').trim();
  const viteRepoRaw = (envOverride.VITE_GITHUB_REPO || '').trim();

  const rawEnvPairs: Array<{ label: string; value: string }> = [
    {
      label: 'GITHUB_REPO',
      value:
        envRepoRaw && !envRepoRaw.includes('/') && (envOwner || envRepoRaw.toLowerCase() === 'e-smart-pos')
          ? `${ownerToUse}/${envRepoRaw}`
          : envRepoRaw,
    },
    { label: 'GITHUB_REPOSITORY', value: (envOverride.GITHUB_REPOSITORY || '').trim() },
    {
      label: 'VITE_GITHUB_REPO',
      value:
        viteRepoRaw && !viteRepoRaw.includes('/') && (envOwner || viteRepoRaw.toLowerCase() === 'e-smart-pos')
          ? `${ownerToUse}/${viteRepoRaw}`
          : viteRepoRaw,
    },
    { label: 'VITE_GITHUB_REPOSITORY', value: (envOverride.VITE_GITHUB_REPOSITORY || '').trim() },
  ];

  let rawInvalidCandidate: string | null = null;
  for (const item of rawEnvPairs) {
    if (!item.value) continue;
    const slug = normalizeGithubRepoSlug(item.value);
    if (slug) {
      return { repo: slug, source: `env:${item.label}`, rawInvalidCandidate: null };
    }
    if (!rawInvalidCandidate) {
      rawInvalidCandidate = `${item.label}=${item.value}`;
    }
  }

  if (rawInvalidCandidate) {
    return { repo: null, source: null, rawInvalidCandidate };
  }

  for (const relMetaPath of [
    path.resolve(__dirname, 'public/release-info.json'),
    path.resolve(__dirname, 'dist/release-info.json'),
    path.resolve(__dirname, 'public/version.json'),
    path.resolve(__dirname, 'dist/version.json'),
  ]) {
    if (fs.existsSync(relMetaPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(relMetaPath, 'utf-8')) as {
          githubRepo?: unknown;
          releaseUrl?: unknown;
        };
        const slug =
          normalizeGithubRepoSlug(parsed.githubRepo) ||
          normalizeGithubRepoSlug(parsed.releaseUrl);
        if (slug) {
          const baseName = path.basename(relMetaPath);
          return {
            repo: slug,
            source: baseName.includes('version') ? 'version.json' : 'release-info',
            rawInvalidCandidate: null,
          };
        }
      } catch {
        // Ignore malformed metadata JSON
      }
    }
  }

  const pkgPath = path.resolve(__dirname, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {
        repository?: unknown;
      };
      const rawRepo =
        typeof pkg.repository === 'string'
          ? pkg.repository
          : pkg.repository && typeof pkg.repository === 'object'
            ? (pkg.repository as { url?: unknown }).url
            : null;
      const slug = normalizeGithubRepoSlug(rawRepo);
      if (slug) {
        return { repo: slug, source: 'package.json', rawInvalidCandidate: null };
      }
    } catch {
      // Ignore malformed package.json
    }
  }

  const gitConfigPath = path.resolve(__dirname, '.git/config');
  if (fs.existsSync(gitConfigPath)) {
    try {
      const gitCfg = fs.readFileSync(gitConfigPath, 'utf-8');
      const originMatch = gitCfg.match(/\[remote\s+"origin"\][\s\S]*?url\s*=\s*([^\r\n]+)/i);
      const slug = normalizeGithubRepoSlug(originMatch?.[1] || '');
      if (slug) {
        return { repo: slug, source: 'git-remote', rawInvalidCandidate: null };
      }
    } catch {
      // Ignore unreadable .git/config
    }
  }

  return { repo: DEFAULT_GITHUB_REPO, source: 'default', rawInvalidCandidate: null };
}

function getServerGithubToken(envOverride: NodeJS.ProcessEnv = process.env): string {
  return (
    envOverride.GH_RELEASE_TOKEN ||
    envOverride.GITHUB_TOKEN ||
    envOverride.GITHUB_PAT ||
    ''
  ).trim();
}

export interface GithubEnvVariablesStatus {
  GITHUB_REPO: { configured: boolean; valid: boolean; repository: string | null };
  VITE_GITHUB_REPO: { configured: boolean; valid: boolean; repository: string | null };
  GITHUB_REPOSITORY: { configured: boolean; valid: boolean; repository: string | null };
  GITHUB_TOKEN: { configured: boolean; valid: boolean | null };
}

function inspectGithubEnvVariables(
  envOverride: NodeJS.ProcessEnv = process.env,
  tokenValid: boolean | null = null
): GithubEnvVariablesStatus {
  const repoRaw = (envOverride.GITHUB_REPO || '').trim();
  const viteRepoRaw = (envOverride.VITE_GITHUB_REPO || '').trim();
  const ghRepoRaw = (envOverride.GITHUB_REPOSITORY || '').trim();
  const repoSlug = normalizeGithubRepoSlug(repoRaw);
  const viteRepoSlug = normalizeGithubRepoSlug(viteRepoRaw);
  const ghRepoSlug = normalizeGithubRepoSlug(ghRepoRaw);
  const hasToken = Boolean(getServerGithubToken(envOverride));

  return {
    GITHUB_REPO: {
      configured: Boolean(repoRaw),
      valid: Boolean(repoSlug),
      repository: repoSlug,
    },
    VITE_GITHUB_REPO: {
      configured: Boolean(viteRepoRaw),
      valid: Boolean(viteRepoSlug),
      repository: viteRepoSlug,
    },
    GITHUB_REPOSITORY: {
      configured: Boolean(ghRepoRaw),
      valid: Boolean(ghRepoSlug),
      repository: ghRepoSlug,
    },
    GITHUB_TOKEN: {
      configured: hasToken,
      valid: hasToken ? tokenValid : null,
    },
  };
}

function scrubSensitiveToken(input: string, token: string): string {
  if (!token || !input) return input;
  return input.split(token).join('[REDACTED]');
}

function getGithubRequestHeaders(
  acceptHeader = 'application/vnd.github+json',
  extraHeaders?: Record<string, string>,
  token = getServerGithubToken()
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: acceptHeader,
    'User-Agent': 'e-smart-pos-release-sync',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(extraHeaders || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

interface GithubAssetRaw {
  id: number;
  name: string;
  size: number;
  content_type?: string;
  updated_at?: string;
  url?: string;
  browser_download_url?: string;
}

interface GithubReleaseRaw {
  id: number;
  tag_name: string;
  name?: string;
  body?: string;
  draft?: boolean;
  prerelease?: boolean;
  published_at?: string;
  created_at?: string;
  assets?: GithubAssetRaw[];
}

export interface GithubSyncPayload {
  repository: string;
  repositorySource: string | null;
  isPrivateRepo: boolean;
  tagName: string;
  releaseName: string;
  versionName: string;
  versionCode: number | null;
  publishedAt: string | null;
  releaseNotes: string;
  prerelease: boolean;
  hasAssets: boolean;
  apkAsset: {
    id: number;
    name: string;
    size: number;
    updatedAt: string | null;
    contentType: string;
    directAssetUrl: string | null;
    githubBrowserDownloadUrl: string | null;
    proxyDownloadUrl: string | null;
  } | null;
  apkSha256: string | null;
  certSha256: string | null;
  keyAlgorithm: string | null;
  signerDn: string | null;
  recentReleases: Array<{
    id: number;
    tagName: string;
    releaseName: string;
    versionName: string;
    versionCode: number | null;
    publishedAt: string | null;
    prerelease: boolean;
    apkName: string | null;
    apkSize: number | null;
    directAssetUrl: string | null;
  }>;
  rateLimit: GithubRateLimitSnapshot;
  tokenConfigured?: boolean;
  fromCache: boolean;
  syncedAt: string;
}

interface GithubHttpCacheEntry {
  etag: string | null;
  data: unknown;
  fetchedAtMs: number;
  expiresAtMs: number;
}

const GITHUB_HTTP_CACHE_TTL_MS = 5 * 60 * 1000;
const GITHUB_PAYLOAD_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_GITHUB_RETRY_ATTEMPTS = 2;
const MAX_AUTO_RETRY_DELAY_MS = 4000;

const githubHttpCache = new Map<string, GithubHttpCacheEntry>();
const githubPayloadCache = new Map<
  string,
  { payload: GithubSyncPayload; expiresAtMs: number }
>();
let trackedRateLimit: GithubRateLimitSnapshot = {
  limit: null,
  remaining: null,
  used: null,
  resetEpochMs: null,
  resetAt: null,
  updatedAt: null,
};
let cachedTokenValidation: {
  checkedAtMs: number;
  tokenFingerprint: string;
  valid: boolean;
  httpStatus: number;
  message: string;
  rateLimit: GithubRateLimitSnapshot;
} | null = null;

export function resetServerGithubCachesForTest(): void {
  githubHttpCache.clear();
  githubPayloadCache.clear();
  trackedRateLimit = {
    limit: null,
    remaining: null,
    used: null,
    resetEpochMs: null,
    resetAt: null,
    updatedAt: null,
  };
  cachedTokenValidation = null;
}

function getHeaderCaseInsensitive(
  headers: Headers | Record<string, string> | undefined,
  name: string
): string | null {
  if (!headers) return null;
  if (typeof (headers as Headers).get === 'function') {
    return (headers as Headers).get(name);
  }
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return v;
  }
  return null;
}

function updateRateLimitFromHeaders(
  headers: Headers | Record<string, string> | undefined
): GithubRateLimitSnapshot {
  if (!headers) return { ...trackedRateLimit };
  const limitRaw = getHeaderCaseInsensitive(headers, 'x-ratelimit-limit');
  const remRaw = getHeaderCaseInsensitive(headers, 'x-ratelimit-remaining');
  const usedRaw = getHeaderCaseInsensitive(headers, 'x-ratelimit-used');
  const resetRaw = getHeaderCaseInsensitive(headers, 'x-ratelimit-reset');

  if (limitRaw !== null || remRaw !== null || resetRaw !== null) {
    const limitNum = limitRaw !== null ? Number.parseInt(limitRaw, 10) : NaN;
    const remNum = remRaw !== null ? Number.parseInt(remRaw, 10) : NaN;
    const usedNum = usedRaw !== null ? Number.parseInt(usedRaw, 10) : NaN;
    const resetSec = resetRaw !== null ? Number.parseInt(resetRaw, 10) : NaN;
    const resetEpochMs =
      Number.isFinite(resetSec) && resetSec > 0
        ? resetSec * 1000
        : trackedRateLimit.resetEpochMs;

    trackedRateLimit = {
      limit: Number.isFinite(limitNum) ? limitNum : trackedRateLimit.limit,
      remaining: Number.isFinite(remNum) ? remNum : trackedRateLimit.remaining,
      used: Number.isFinite(usedNum) ? usedNum : trackedRateLimit.used,
      resetEpochMs,
      resetAt: resetEpochMs ? new Date(resetEpochMs).toISOString() : trackedRateLimit.resetAt,
      updatedAt: new Date().toISOString(),
    };
  }
  return { ...trackedRateLimit };
}

function formatResetTimeVi(resetEpochMs: number | null): string | null {
  if (!resetEpochMs || !Number.isFinite(resetEpochMs)) return null;
  const diffSec = Math.max(0, Math.ceil((resetEpochMs - Date.now()) / 1000));
  const timeStr = new Date(resetEpochMs).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  if (diffSec < 60) {
    return `${timeStr} (còn ${diffSec} giây)`;
  }
  const diffMin = Math.ceil(diffSec / 60);
  return `${timeStr} (còn khoảng ${diffMin} phút)`;
}

export function mapGithubHttpError(params: {
  status: number;
  bodyText?: string;
  headers?: Headers | Record<string, string>;
  repo: string;
  hasToken: boolean;
  context?: 'repo' | 'releases' | 'asset' | 'token';
  tokenToScrub?: string;
}): GithubMappedError {
  const {
    status,
    bodyText = '',
    headers,
    repo,
    hasToken,
    context = 'releases',
    tokenToScrub = '',
  } = params;

  const rateLimit = updateRateLimitFromHeaders(headers);
  const safeBody = scrubSensitiveToken(bodyText, tokenToScrub).toLowerCase();
  const remHeader = getHeaderCaseInsensitive(headers, 'x-ratelimit-remaining');
  const retryAfterHeader = getHeaderCaseInsensitive(headers, 'retry-after');

  const isRateLimitExhausted =
    status === 429 ||
    remHeader === '0' ||
    rateLimit.remaining === 0 ||
    safeBody.includes('rate limit') ||
    safeBody.includes('secondary rate limit') ||
    safeBody.includes('abuse detection');

  const resetLabel = formatResetTimeVi(rateLimit.resetEpochMs);
  const retryAfterSec = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : NaN;
  const waitHint = Number.isFinite(retryAfterSec) && retryAfterSec > 0
    ? `Thử lại sau ${retryAfterSec} giây.`
    : resetLabel
      ? `Hạn mức sẽ đặt lại lúc ${resetLabel}.`
      : 'Vui lòng chờ một lát rồi nhấn Thử lại.';

  if (status === 401) {
    return {
      httpStatus: 401,
      errorCode: 'GITHUB_TOKEN_INVALID',
      error: 'GitHub Token không hợp lệ hoặc đã hết hạn.',
      guidance: hasToken
        ? 'Kiểm tra lại GITHUB_TOKEN trên máy chủ (hoặc tạo Fine-grained Personal Access Token mới còn hạn) với quyền Metadata: Read-only và Contents: Read-only.'
        : 'Cần cấu hình GITHUB_TOKEN hợp lệ trên biến môi trường máy chủ.',
      rateLimit,
    };
  }

  if (status === 429) {
    return {
      httpStatus: 429,
      errorCode: 'GITHUB_RATE_LIMITED',
      error: 'GitHub đang giới hạn số lượng yêu cầu.',
      guidance: hasToken
        ? `${waitHint} Hệ thống đang dùng cache và ETag để giảm lượt gọi GitHub API.`
        : `${waitHint} Cấu hình GITHUB_TOKEN trên máy chủ để nâng hạn mức từ 60 lên 5.000 lượt/giờ.`,
      rateLimit,
    };
  }

  if (status === 403) {
    if (isRateLimitExhausted) {
      return {
        httpStatus: 403,
        errorCode: 'GITHUB_RATE_LIMITED',
        error: 'GitHub API vượt giới hạn truy cập (Rate Limit).',
        guidance: hasToken
          ? `${waitHint} Đã đạt hạn mức của token hiện tại.`
          : `${waitHint} Hãy cấu hình GITHUB_TOKEN (Metadata: Read-only, Contents: Read-only) trên máy chủ để nâng hạn mức lên 5.000 lượt/giờ.`,
        rateLimit,
      };
    }
    return {
      httpStatus: 403,
      errorCode: 'GITHUB_FORBIDDEN',
      error: 'Không đủ quyền truy cập Repository.',
      guidance: hasToken
        ? `GITHUB_TOKEN trên máy chủ không có quyền đọc repository "${repo}". Hãy đảm bảo token được cấp quyền tối thiểu: Metadata: Read-only và Contents: Read-only.`
        : `Repository "${repo}" yêu cầu quyền truy cập. Hãy cấu hình GITHUB_TOKEN trên máy chủ (Metadata: Read-only, Contents: Read-only).`,
      rateLimit,
    };
  }

  if (status === 404) {
    if (context === 'repo') {
      if (!hasToken) {
        return {
          httpStatus: 404,
          errorCode: 'REPO_NOT_FOUND_OR_PRIVATE',
          error: 'Không tìm thấy Repository hoặc Release.',
          guidance: `Repository "${repo}" đang ở chế độ Private hoặc không tồn tại. Hãy cấu hình GITHUB_TOKEN trên máy chủ (Metadata: Read-only, Contents: Read-only).`,
          rateLimit,
        };
      }
      return {
        httpStatus: 404,
        errorCode: 'REPO_NOT_FOUND',
        error: 'Không tìm thấy Repository hoặc Release.',
        guidance: `Kiểm tra lại định dạng OWNER/REPOSITORY ("${repo}"). Đảm bảo tài khoản cấp GITHUB_TOKEN có quyền đọc repository này nếu là Private.`,
        rateLimit,
      };
    }
    if (context === 'releases') {
      return {
        httpStatus: 404,
        errorCode: 'NO_RELEASE_FOUND',
        error: 'Chưa có bản phát hành Release nào trong Repository.',
        guidance: `Repository "${repo}" đã kết nối thành công nhưng chưa có bản phát hành GitHub Release nào. Hãy tạo và xuất bản Release đầu tiên trên GitHub.`,
        rateLimit,
      };
    }
    if (context === 'asset') {
      return {
        httpStatus: 404,
        errorCode: 'NO_APK_ASSET',
        error: 'Không tìm thấy tệp APK trong Release Assets.',
        guidance: `Bản phát hành trên GitHub chưa có tệp APK hoặc tệp asset đã bị xóa khỏi Release.`,
        rateLimit,
      };
    }
    return {
      httpStatus: 404,
      errorCode: 'REPO_OR_RELEASE_NOT_FOUND',
      error: 'Không tìm thấy Repository hoặc Release trên GitHub.',
      guidance: `Đường dẫn GitHub API không tồn tại (HTTP 404) đối với repository "${repo}".`,
      rateLimit,
    };
  }

  if (status >= 500) {
    return {
      httpStatus: 502,
      errorCode: 'GITHUB_UPSTREAM_ERROR',
      error: `Máy chủ GitHub tạm thời gián đoạn (HTTP ${status}).`,
      guidance: 'Thử lại sau vài giây hoặc sử dụng dữ liệu Release đã lưu trong bộ nhớ đệm.',
      rateLimit,
    };
  }

  return {
    httpStatus: status >= 400 ? status : 502,
    errorCode: `GITHUB_HTTP_${status}`,
    error: `GitHub API trả về mã lỗi HTTP ${status}.`,
    guidance: 'Kiểm tra lại cấu hình kết nối GitHub Repository và thử đồng bộ lại.',
    rateLimit,
  };
}

function computeRetryDelayMs(
  status: number,
  attempt: number,
  headers: Headers | undefined,
  bodyText: string
): number | null {
  if (attempt >= MAX_GITHUB_RETRY_ATTEMPTS) return null;
  if (status >= 500 && status <= 504) {
    return 500 * Math.pow(2, attempt);
  }
  const rem = getHeaderCaseInsensitive(headers, 'x-ratelimit-remaining');
  const lower = bodyText.toLowerCase();
  const isRateOrAbuse =
    status === 429 ||
    (status === 403 &&
      (rem === '0' || lower.includes('secondary rate') || lower.includes('retry')));
  if (!isRateOrAbuse) return null;

  const retryAfter = getHeaderCaseInsensitive(headers, 'retry-after');
  if (retryAfter && /^\d+$/.test(retryAfter.trim())) {
    const ms = Number.parseInt(retryAfter.trim(), 10) * 1000;
    if (ms > MAX_AUTO_RETRY_DELAY_MS) return null;
    return Math.max(ms, 500 * Math.pow(2, attempt));
  }

  const resetSec = getHeaderCaseInsensitive(headers, 'x-ratelimit-reset');
  if (resetSec && /^\d+$/.test(resetSec.trim())) {
    const ms = Number.parseInt(resetSec.trim(), 10) * 1000 - Date.now();
    if (ms > MAX_AUTO_RETRY_DELAY_MS) return null;
    if (ms > 0) return Math.max(ms, 500 * Math.pow(2, attempt));
  }

  return status === 429 ? 500 * Math.pow(2, attempt) : null;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

interface GithubFetchResult<T> {
  ok: true;
  data: T;
  status: number;
  fromCache: boolean;
  rateLimit: GithubRateLimitSnapshot;
}

interface GithubFetchFailure {
  ok: false;
  mapped: GithubMappedError;
}

async function fetchGithubJsonCached<T>(params: {
  url: string;
  repo: string;
  context: 'repo' | 'releases' | 'asset' | 'token';
  token: string;
  force?: boolean;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  maxRetryWaitMs?: number;
}): Promise<GithubFetchResult<T> | GithubFetchFailure> {
  const {
    url,
    repo,
    context,
    token,
    force = false,
    signal,
    fetchImpl = fetch,
    sleepImpl = defaultSleep,
    maxRetryWaitMs = MAX_AUTO_RETRY_DELAY_MS,
  } = params;

  const cacheKey = `${token ? 'auth' : 'anon'}:${url}`;
  const cached = githubHttpCache.get(cacheKey);
  const now = Date.now();

  if (!force && cached && now < cached.expiresAtMs) {
    return {
      ok: true,
      data: cached.data as T,
      status: 200,
      fromCache: true,
      rateLimit: { ...trackedRateLimit },
    };
  }

  // Pre-check tracked rate limit before wasting calls when quota is exhausted
  if (
    trackedRateLimit.remaining === 0 &&
    trackedRateLimit.resetEpochMs &&
    now < trackedRateLimit.resetEpochMs &&
    !cached?.etag
  ) {
    return {
      ok: false,
      mapped: mapGithubHttpError({
        status: 429,
        repo,
        hasToken: Boolean(token),
        context,
        tokenToScrub: token,
      }),
    };
  }

  let attempt = 0;
  while (true) {
    const reqHeaders = getGithubRequestHeaders(
      'application/vnd.github+json',
      cached?.etag ? { 'If-None-Match': cached.etag } : undefined,
      token
    );

    const resp = await fetchImpl(url, { headers: reqHeaders, signal });
    const rl = updateRateLimitFromHeaders(resp.headers);

    if (resp.status === 304 && cached) {
      cached.expiresAtMs = Date.now() + GITHUB_HTTP_CACHE_TTL_MS;
      return {
        ok: true,
        data: cached.data as T,
        status: 304,
        fromCache: true,
        rateLimit: rl,
      };
    }

    if (resp.ok) {
      const json = (await resp.json()) as T;
      const etag = getHeaderCaseInsensitive(resp.headers, 'etag');
      githubHttpCache.set(cacheKey, {
        etag,
        data: json,
        fetchedAtMs: Date.now(),
        expiresAtMs: Date.now() + GITHUB_HTTP_CACHE_TTL_MS,
      });
      return {
        ok: true,
        data: json,
        status: resp.status,
        fromCache: false,
        rateLimit: rl,
      };
    }

    const bodyText = await resp.text().catch(() => '');
    const delayMs = computeRetryDelayMs(resp.status, attempt, resp.headers, bodyText);
    if (delayMs !== null && delayMs <= maxRetryWaitMs && attempt < MAX_GITHUB_RETRY_ATTEMPTS) {
      attempt += 1;
      await sleepImpl(delayMs);
      continue;
    }

    return {
      ok: false,
      mapped: mapGithubHttpError({
        status: resp.status,
        bodyText,
        headers: resp.headers,
        repo,
        hasToken: Boolean(token),
        context,
        tokenToScrub: token,
      }),
    };
  }
}

function parseVersionFromRelease(release: GithubReleaseRaw, releaseMeta?: Record<string, unknown> | null): {
  versionName: string;
  versionCode: number | null;
} {
  const metaVn =
    releaseMeta && typeof releaseMeta.versionName === 'string'
      ? releaseMeta.versionName.trim()
      : '';
  const metaVc =
    releaseMeta && typeof releaseMeta.versionCode === 'number' && Number.isFinite(releaseMeta.versionCode)
      ? Math.trunc(releaseMeta.versionCode)
      : null;

  const tag = (release.tag_name || '').trim();
  const title = (release.name || '').trim();
  const body = (release.body || '').trim();

  const tagMatch = tag.match(/^v?(\d+\.\d+(?:\.\d+)?)(?:-b(\d+))?/i);
  const titleMatch = title.match(/v?(\d+\.\d+(?:\.\d+)?)/i);
  const versionName = metaVn || tagMatch?.[1] || titleMatch?.[1] || tag.replace(/^v/i, '');

  let versionCode = metaVc;
  if (versionCode === null && tagMatch?.[2]) {
    versionCode = Number.parseInt(tagMatch[2], 10);
  }
  if (versionCode === null) {
    const buildInTitle = title.match(/Build\s+(\d+)/i);
    if (buildInTitle?.[1]) {
      versionCode = Number.parseInt(buildInTitle[1], 10);
    }
  }
  if (versionCode === null) {
    const buildInBody = body.match(/Build\s+(\d+)/i);
    if (buildInBody?.[1]) {
      versionCode = Number.parseInt(buildInBody[1], 10);
    }
  }

  return {
    versionName,
    versionCode: Number.isFinite(versionCode as number) ? versionCode : null,
  };
}

function pickPreferredApkAsset(assets: GithubAssetRaw[]): GithubAssetRaw | null {
  const apkAssets = assets.filter(
    (a) =>
      typeof a?.name === 'string' &&
      a.name.toLowerCase().endsWith('.apk') &&
      (typeof a.size !== 'number' || a.size > 0) &&
      (Boolean(a.browser_download_url) || Boolean(a.url))
  );
  if (apkAssets.length === 0) return null;

  const preferredExact = apkAssets.find(
    (a) => a.name.toLowerCase() === 'e-smart-pos-release.apk'
  );
  if (preferredExact) return preferredExact;

  const signedRelease = apkAssets.find(
    (a) =>
      a.name.toLowerCase().includes('release') &&
      !a.name.toLowerCase().includes('unsigned') &&
      !a.name.toLowerCase().includes('debug')
  );
  return signedRelease || apkAssets[0];
}

function isAllowedGithubAssetRedirect(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      ALLOWED_GITHUB_REDIRECT_HOSTS.has(host) ||
      /^[a-z0-9-]+\.githubusercontent\.com$/.test(host)
    );
  } catch {
    return false;
  }
}

async function fetchGithubAssetJson(
  repo: string,
  asset: GithubAssetRaw | undefined,
  token: string,
  fetchImpl: typeof fetch = fetch
): Promise<Record<string, unknown> | null> {
  if (!asset || !Number.isInteger(asset.id) || asset.size > 512 * 1024) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const assetApiUrl = `https://api.github.com/repos/${repo}/releases/assets/${asset.id}`;
    const firstResp = await fetchImpl(assetApiUrl, {
      headers: getGithubRequestHeaders('application/octet-stream', undefined, token),
      redirect: 'manual',
      signal: controller.signal,
    });
    let finalResp = firstResp;
    if (firstResp.status >= 300 && firstResp.status < 400) {
      const loc = firstResp.headers.get('location') || '';
      if (!isAllowedGithubAssetRedirect(loc)) return null;
      finalResp = await fetchImpl(loc, {
        headers: { 'User-Agent': 'e-smart-pos-release-sync' },
        signal: controller.signal,
      });
    }
    if (!finalResp.ok) return null;
    return (await finalResp.json()) as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function validateServerGithubToken(params: {
  token: string;
  force?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{
  tokenConfigured: boolean;
  tokenValid: boolean | null;
  httpStatus: number | null;
  message: string;
  rateLimit: GithubRateLimitSnapshot;
}> {
  const { token, force = false, fetchImpl = fetch } = params;
  if (!token) {
    return {
      tokenConfigured: false,
      tokenValid: null,
      httpStatus: null,
      message: 'Chưa cấu hình GITHUB_TOKEN (chế độ đọc công khai tối đa 60 lượt/giờ).',
      rateLimit: { ...trackedRateLimit },
    };
  }

  const fingerprint = crypto.createHash('sha256').update(token).digest('hex').slice(0, 12);
  if (
    !force &&
    cachedTokenValidation &&
    cachedTokenValidation.tokenFingerprint === fingerprint &&
    Date.now() - cachedTokenValidation.checkedAtMs < 60 * 1000
  ) {
    return {
      tokenConfigured: true,
      tokenValid: cachedTokenValidation.valid,
      httpStatus: cachedTokenValidation.httpStatus,
      message: cachedTokenValidation.message,
      rateLimit: cachedTokenValidation.rateLimit,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetchImpl('https://api.github.com/rate_limit', {
      headers: getGithubRequestHeaders('application/vnd.github+json', undefined, token),
      signal: controller.signal,
    });
    const rl = updateRateLimitFromHeaders(resp.headers);
    if (resp.ok) {
      const body = (await resp.json().catch(() => null)) as {
        resources?: { core?: { limit?: number; remaining?: number; used?: number; reset?: number } };
      } | null;
      const core = body?.resources?.core;
      if (core) {
        const resetEpochMs =
          typeof core.reset === 'number' && core.reset > 0 ? core.reset * 1000 : rl.resetEpochMs;
        trackedRateLimit = {
          limit: typeof core.limit === 'number' ? core.limit : rl.limit,
          remaining: typeof core.remaining === 'number' ? core.remaining : rl.remaining,
          used: typeof core.used === 'number' ? core.used : rl.used,
          resetEpochMs,
          resetAt: resetEpochMs ? new Date(resetEpochMs).toISOString() : rl.resetAt,
          updatedAt: new Date().toISOString(),
        };
      }
      cachedTokenValidation = {
        checkedAtMs: Date.now(),
        tokenFingerprint: fingerprint,
        valid: true,
        httpStatus: resp.status,
        message: 'GITHUB_TOKEN hợp lệ và đang hoạt động.',
        rateLimit: { ...trackedRateLimit },
      };
      return {
        tokenConfigured: true,
        tokenValid: true,
        httpStatus: resp.status,
        message: cachedTokenValidation.message,
        rateLimit: { ...trackedRateLimit },
      };
    }

    const msg =
      resp.status === 401
        ? 'GitHub Token không hợp lệ hoặc đã hết hạn.'
        : `GitHub Token bị từ chối (HTTP ${resp.status}). Kiểm tra quyền Metadata/Contents Read-only.`;
    cachedTokenValidation = {
      checkedAtMs: Date.now(),
      tokenFingerprint: fingerprint,
      valid: false,
      httpStatus: resp.status,
      message: msg,
      rateLimit: { ...trackedRateLimit },
    };
    return {
      tokenConfigured: true,
      tokenValid: false,
      httpStatus: resp.status,
      message: msg,
      rateLimit: { ...trackedRateLimit },
    };
  } catch {
    return {
      tokenConfigured: true,
      tokenValid: null,
      httpStatus: null,
      message: 'Không thể kết nối GitHub API để xác minh token.',
      rateLimit: { ...trackedRateLimit },
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchGithubReleasesPayload(options?: {
  force?: boolean;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  maxRetryWaitMs?: number;
}): Promise<
  | { ok: true; payload: GithubSyncPayload }
  | {
      ok: false;
      httpStatus: number;
      errorCode: string;
      error: string;
      guidance: string;
      repository: string | null;
      tokenConfigured?: boolean;
      rateLimit: GithubRateLimitSnapshot;
      cachedFallback: GithubSyncPayload | null;
    }
> {
  const {
    force = false,
    env = process.env,
    fetchImpl = fetch,
    sleepImpl = defaultSleep,
    maxRetryWaitMs = MAX_AUTO_RETRY_DELAY_MS,
  } = options || {};

  const { repo, source, rawInvalidCandidate } = resolveConfiguredGithubRepo(env);
  if (!repo) {
    if (rawInvalidCandidate) {
      return {
        ok: false,
        httpStatus: 422,
        errorCode: 'INVALID_REPO_FORMAT',
        error: 'Cấu hình tên repository GitHub không đúng định dạng "OWNER/REPOSITORY".',
        guidance: `Giá trị hiện tại "${rawInvalidCandidate}" không hợp lệ. Hãy đặt GITHUB_REPOSITORY hoặc GITHUB_REPO theo đúng mẫu "ten-tai-khoan/ten-repo".`,
        repository: null,
        rateLimit: { ...trackedRateLimit },
        cachedFallback: null,
      };
    }
    return {
      ok: false,
      httpStatus: 422,
      errorCode: 'REPO_NOT_CONFIGURED',
      error: 'Chưa cấu hình repository GitHub trong dự án (GITHUB_REPOSITORY hoặc GITHUB_REPO).',
      guidance: 'Thiết lập GITHUB_REPOSITORY (hoặc GITHUB_REPO) theo định dạng "OWNER/REPOSITORY" trong biến môi trường máy chủ.',
      repository: null,
      rateLimit: { ...trackedRateLimit },
      cachedFallback: null,
    };
  }

  const cachedPayloadEntry = githubPayloadCache.get(repo);
  if (!force && cachedPayloadEntry && Date.now() < cachedPayloadEntry.expiresAtMs) {
    return {
      ok: true,
      payload: {
        ...cachedPayloadEntry.payload,
        fromCache: true,
        rateLimit: { ...trackedRateLimit },
      },
    };
  }

  const token = getServerGithubToken(env);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9500);

  try {
    // 1. Metadata & visibility check (also distinguishes Private repo & 401/403 cleanly)
    let isPrivateRepo = false;
    const repoResult = await fetchGithubJsonCached<{ private?: boolean }>({
      url: `https://api.github.com/repos/${repo}`,
      repo,
      context: 'repo',
      token,
      force,
      signal: controller.signal,
      fetchImpl,
      sleepImpl,
      maxRetryWaitMs,
    });

    if (repoResult.ok) {
      isPrivateRepo = Boolean(repoResult.data?.private);
    } else {
      const m = repoResult.mapped;
      if (m.httpStatus === 401 || m.httpStatus === 403 || m.httpStatus === 404 || m.httpStatus === 429) {
        return {
          ok: false,
          httpStatus: m.httpStatus,
          errorCode: m.errorCode,
          error: m.error,
          guidance: m.guidance,
          repository: repo,
          tokenConfigured: Boolean(token),
          rateLimit: m.rateLimit,
          cachedFallback: cachedPayloadEntry?.payload ?? null,
        };
      }
    }

    // 2. Single Releases list call (per_page=10) replaces 2 calls (latest + list) to save 50% quota
    const listResult = await fetchGithubJsonCached<GithubReleaseRaw[]>({
      url: `https://api.github.com/repos/${repo}/releases?per_page=10`,
      repo,
      context: 'releases',
      token,
      force,
      signal: controller.signal,
      fetchImpl,
      sleepImpl,
      maxRetryWaitMs,
    });

    let allReleases: GithubReleaseRaw[] = [];
    let releasesList: GithubReleaseRaw[] = [];
    let usedCache = repoResult.ok ? repoResult.fromCache : false;
    let latestRateLimit = repoResult.ok ? repoResult.rateLimit : trackedRateLimit;

    if (listResult.ok) {
      allReleases = Array.isArray(listResult.data) ? listResult.data.filter(Boolean) : [];
      releasesList = allReleases.filter((r) => !r.draft);
      usedCache = usedCache || listResult.fromCache;
      latestRateLimit = listResult.rateLimit;
    } else {
      return {
        ok: false,
        httpStatus: listResult.mapped.httpStatus,
        errorCode: listResult.mapped.errorCode,
        error: listResult.mapped.error,
        guidance: listResult.mapped.guidance,
        repository: repo,
        tokenConfigured: Boolean(token),
        rateLimit: listResult.mapped.rateLimit,
        cachedFallback: cachedPayloadEntry?.payload ?? null,
      };
    }

    if (allReleases.length === 0) {
      return {
        ok: false,
        httpStatus: 404,
        errorCode: 'NO_RELEASE_FOUND',
        error: 'Chưa có Release nào trong Repository.',
        guidance: `Repository "${repo}" đã kết nối thành công nhưng chưa có bản phát hành GitHub Release nào.`,
        repository: repo,
        tokenConfigured: Boolean(token),
        rateLimit: latestRateLimit,
        cachedFallback: cachedPayloadEntry?.payload ?? null,
      };
    }

    if (releasesList.length === 0) {
      return {
        ok: false,
        httpStatus: 404,
        errorCode: 'RELEASE_UNPUBLISHED',
        error: 'Release chưa được xuất bản (chỉ có bản nháp Draft).',
        guidance: `Repository "${repo}" hiện chỉ có Release ở trạng thái Draft. Hãy xuất bản (Publish release) kèm tệp .apk trên GitHub.`,
        repository: repo,
        tokenConfigured: Boolean(token),
        rateLimit: latestRateLimit,
        cachedFallback: cachedPayloadEntry?.payload ?? null,
      };
    }

    const release = releasesList.find((r) => !r.prerelease) || releasesList[0];
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const apkAsset = pickPreferredApkAsset(assets);
    const metaAsset = assets.find((a) => a.name === 'release-info.json');
    const releaseMeta = await fetchGithubAssetJson(repo, metaAsset, token, fetchImpl);
    const { versionName, versionCode } = parseVersionFromRelease(release, releaseMeta);

    const safeFileName = apkAsset?.name || 'e-smart-pos-release.apk';
    const proxyDownloadUrl = apkAsset
      ? `/api/github/releases/download?assetId=${encodeURIComponent(String(apkAsset.id))}&fileName=${encodeURIComponent(safeFileName)}`
      : null;

    const recentReleases = releasesList.map((item) => {
      const itemAssets = Array.isArray(item.assets) ? item.assets : [];
      const itemApk = pickPreferredApkAsset(itemAssets);
      const parsed = parseVersionFromRelease(item, null);
      const itemProxy = itemApk
        ? `/api/github/releases/download?assetId=${encodeURIComponent(String(itemApk.id))}&fileName=${encodeURIComponent(itemApk.name)}`
        : null;
      return {
        id: item.id,
        tagName: item.tag_name,
        releaseName: item.name || item.tag_name,
        versionName: parsed.versionName,
        versionCode: parsed.versionCode,
        publishedAt: item.published_at || item.created_at || null,
        prerelease: Boolean(item.prerelease),
        apkName: itemApk?.name || null,
        apkSize: itemApk?.size ?? null,
        directAssetUrl: itemApk
          ? isPrivateRepo
            ? itemProxy
            : itemApk.browser_download_url || itemProxy
          : null,
      };
    });

    const payload: GithubSyncPayload = {
      repository: repo,
      repositorySource: source,
      isPrivateRepo,
      tagName: release.tag_name,
      releaseName: release.name || release.tag_name,
      versionName,
      versionCode,
      publishedAt: release.published_at || release.created_at || null,
      releaseNotes: release.body || '',
      prerelease: Boolean(release.prerelease),
      hasAssets: assets.length > 0,
      apkAsset: apkAsset
        ? {
            id: apkAsset.id,
            name: apkAsset.name,
            size: apkAsset.size,
            updatedAt: apkAsset.updated_at || null,
            contentType:
              apkAsset.content_type || 'application/vnd.android.package-archive',
            directAssetUrl: isPrivateRepo
              ? proxyDownloadUrl
              : apkAsset.browser_download_url || proxyDownloadUrl,
            githubBrowserDownloadUrl: apkAsset.browser_download_url || null,
            proxyDownloadUrl,
          }
        : null,
      apkSha256:
        releaseMeta && typeof releaseMeta.apkSha256 === 'string'
          ? releaseMeta.apkSha256
          : null,
      certSha256:
        releaseMeta && typeof releaseMeta.certSha256 === 'string'
          ? releaseMeta.certSha256
          : null,
      keyAlgorithm:
        releaseMeta && typeof releaseMeta.keyAlgorithm === 'string'
          ? releaseMeta.keyAlgorithm
          : null,
      signerDn:
        releaseMeta && typeof releaseMeta.signerDn === 'string'
          ? releaseMeta.signerDn
          : null,
      recentReleases,
      rateLimit: latestRateLimit,
      tokenConfigured: Boolean(token),
      fromCache: usedCache,
      syncedAt: new Date().toISOString(),
    };

    githubPayloadCache.set(repo, {
      payload,
      expiresAtMs: Date.now() + GITHUB_PAYLOAD_CACHE_TTL_MS,
    });

    return { ok: true, payload };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      httpStatus: isAbort ? 504 : 502,
      errorCode: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
      error: isAbort
        ? 'Không thể kết nối GitHub (quá thời gian phản hồi).'
        : 'Không thể kết nối GitHub.',
      guidance: 'Kiểm tra kết nối Internet của máy chủ rồi nhấn Thử lại đồng bộ.',
      repository: repo,
      rateLimit: { ...trackedRateLimit },
      cachedFallback: cachedPayloadEntry?.payload ?? null,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkGithubConnectionStatus(options?: {
  force?: boolean;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  maxRetryWaitMs?: number;
}) {
  const { env = process.env, force = true, fetchImpl = fetch, sleepImpl, maxRetryWaitMs } = options || {};
  const repoInfo = resolveConfiguredGithubRepo(env);
  const token = getServerGithubToken(env);

  const tokenCheck = await validateServerGithubToken({
    token,
    force,
    fetchImpl,
  });

  const syncResult = await fetchGithubReleasesPayload({
    force,
    env,
    fetchImpl,
    sleepImpl,
    maxRetryWaitMs,
  });

  const envVars = inspectGithubEnvVariables(env, tokenCheck.tokenValid);

  if (syncResult.ok) {
    const p = syncResult.payload;
    if (!p.apkAsset || !p.apkAsset.directAssetUrl) {
      return {
        ok: false,
        checkedAt: new Date().toISOString(),
        repository: p.repository,
        repositorySource: p.repositorySource,
        isPrivateRepo: p.isPrivateRepo,
        tokenConfigured: tokenCheck.tokenConfigured,
        tokenValid: tokenCheck.tokenValid,
        tokenMessage: tokenCheck.message,
        envVars,
        rateLimit: p.rateLimit,
        releaseCount: p.recentReleases.length,
        latestTag: p.tagName,
        latestVersionName: p.versionName,
        latestVersionCode: p.versionCode,
        latestApkName: null,
        errorCode: 'NO_APK_ASSET',
        error: 'Không tìm thấy tệp APK trong Release Assets.',
        guidance: `Release ${p.tagName} chưa đính kèm tệp .apk hợp lệ (> 0 byte) trong mục Assets.`,
      };
    }
    return {
      ok: true,
      checkedAt: new Date().toISOString(),
      repository: p.repository,
      repositorySource: p.repositorySource,
      isPrivateRepo: p.isPrivateRepo,
      tokenConfigured: tokenCheck.tokenConfigured,
      tokenValid: tokenCheck.tokenValid,
      tokenMessage: tokenCheck.message,
      envVars,
      rateLimit: p.rateLimit,
      releaseCount: p.recentReleases.length,
      latestTag: p.tagName,
      latestVersionName: p.versionName,
      latestVersionCode: p.versionCode,
      latestApkName: p.apkAsset.name,
      errorCode: null,
      error: null,
      guidance: null,
    };
  }

  return {
    ok: false,
    checkedAt: new Date().toISOString(),
    repository: syncResult.repository || repoInfo.repo,
    repositorySource: repoInfo.source,
    isPrivateRepo: null,
    tokenConfigured: tokenCheck.tokenConfigured,
    tokenValid: tokenCheck.tokenValid,
    tokenMessage: tokenCheck.message,
    envVars,
    rateLimit: syncResult.rateLimit,
    releaseCount: 0,
    latestTag: null,
    latestVersionName: null,
    latestVersionCode: null,
    latestApkName: null,
    errorCode: syncResult.errorCode,
    error: syncResult.error,
    guidance: syncResult.guidance,
  };
}

app.get('/api/github/status', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const force = req.query.force === '1' || req.query.refresh === '1' || req.query.force !== '0';
  const statusReport = await checkGithubConnectionStatus({ force });
  return res.status(200).json(statusReport);
});

app.get('/api/github/releases/latest', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const force = req.query.force === '1' || req.query.refresh === '1';
  const result = await fetchGithubReleasesPayload({ force });
  if (result.ok) {
    return res.json(result.payload);
  }
  return res.status(result.httpStatus).json({
    errorCode: result.errorCode,
    error: result.error,
    guidance: result.guidance,
    repository: result.repository,
    tokenConfigured: result.tokenConfigured ?? Boolean(getServerGithubToken()),
    rateLimit: result.rateLimit,
    cachedFallback: result.cachedFallback,
    checkedAt: new Date().toISOString(),
  });
});

app.get('/api/github/releases', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const force = req.query.force === '1' || req.query.refresh === '1';
  const result = await fetchGithubReleasesPayload({ force });
  if (result.ok) {
    return res.json({
      repository: result.payload.repository,
      isPrivateRepo: result.payload.isPrivateRepo,
      latest: result.payload,
      releases: result.payload.recentReleases,
      rateLimit: result.payload.rateLimit,
      fromCache: result.payload.fromCache,
      syncedAt: result.payload.syncedAt,
    });
  }
  return res.status(result.httpStatus).json({
    errorCode: result.errorCode,
    error: result.error,
    guidance: result.guidance,
    repository: result.repository,
    rateLimit: result.rateLimit,
    cachedFallback: result.cachedFallback,
    checkedAt: new Date().toISOString(),
  });
});

app.get('/api/github/releases/download', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const { repo } = resolveConfiguredGithubRepo();
  if (!repo) {
    return res.status(422).json({
      errorCode: 'REPO_NOT_CONFIGURED',
      error: 'Chưa cấu hình repository GitHub để tải APK.',
    });
  }

  const rawAssetId = String(req.query.assetId || '').trim();
  if (!/^\d+$/.test(rawAssetId)) {
    return res.status(400).json({ error: 'Thiếu hoặc sai mã assetId của APK.' });
  }

  const token = getServerGithubToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);
  req.on('close', () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

  try {
    const assetMetaUrl = `https://api.github.com/repos/${repo}/releases/assets/${rawAssetId}`;
    const metaResp = await fetch(assetMetaUrl, {
      headers: getGithubRequestHeaders('application/vnd.github+json', undefined, token),
      signal: controller.signal,
    });
    updateRateLimitFromHeaders(metaResp.headers);
    if (!metaResp.ok) {
      const bodyText = await metaResp.text().catch(() => '');
      const mapped = mapGithubHttpError({
        status: metaResp.status,
        bodyText,
        headers: metaResp.headers,
        repo,
        hasToken: Boolean(token),
        context: 'asset',
        tokenToScrub: token,
      });
      return res.status(mapped.httpStatus).json({
        errorCode: mapped.errorCode,
        error: mapped.error,
        guidance: mapped.guidance,
      });
    }
    const assetMeta = (await metaResp.json()) as GithubAssetRaw;
    if (!assetMeta?.name || !assetMeta.name.toLowerCase().endsWith('.apk')) {
      return res.status(400).json({ error: 'Asset được yêu cầu không phải tệp APK hợp lệ.' });
    }

    const rawFileName = path.basename(assetMeta.name);
    const safeFileName = /^[a-zA-Z0-9._-]+\.apk$/i.test(rawFileName)
      ? rawFileName
      : 'e-smart-pos-release.apk';

    let upstream = await fetch(assetMetaUrl, {
      headers: getGithubRequestHeaders('application/octet-stream', undefined, token),
      redirect: 'manual',
      signal: controller.signal,
    });

    let redirectCount = 0;
    while (upstream.status >= 300 && upstream.status < 400 && redirectCount < 5) {
      const location = upstream.headers.get('location') || '';
      if (!isAllowedGithubAssetRedirect(location)) {
        return res.status(502).json({ error: 'Đường dẫn chuyển hướng tải APK từ GitHub không hợp lệ.' });
      }
      redirectCount += 1;
      upstream = await fetch(location, {
        headers: { 'User-Agent': 'e-smart-pos-release-sync' },
        redirect: 'manual',
        signal: controller.signal,
      });
    }

    if (!upstream.ok || !upstream.body) {
      return res.status(502).json({
        error: `Không thể tải xuống APK từ GitHub Release Assets (HTTP ${upstream.status}).`,
      });
    }

    const contentLength = upstream.headers.get('content-length') || (assetMeta.size ? String(assetMeta.size) : '');
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }

    const nodeStream = Readable.fromWeb(upstream.body as unknown as NodeReadableStream);
    nodeStream.on('error', () => {
      if (!res.headersSent) {
        res.status(502).end();
      } else {
        res.destroy();
      }
    });
    return nodeStream.pipe(res);
  } catch (err) {
    if (!res.headersSent) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return res.status(isAbort ? 504 : 502).json({
        error: isAbort
          ? 'Quá thời gian tải xuống APK từ GitHub Releases.'
          : 'Không thể kết nối GitHub để tải tệp APK.',
      });
    }
  } finally {
    clearTimeout(timer);
  }
});

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

app.get('/changelog.json', (_req, res, next) => {
  const candidates = [
    path.resolve(__dirname, 'public/changelog.json'),
    path.resolve(__dirname, 'dist/changelog.json'),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) return next();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  return res.sendFile(filePath);
});

app.get('/release-info.json', (_req, res, next) => {
  const candidates = [
    path.resolve(__dirname, 'public/release-info.json'),
    path.resolve(__dirname, 'dist/release-info.json'),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) return next();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  return res.sendFile(filePath);
});

export type ServerWebUpdateChannel = 'webapk' | 'pwa';

export interface ServerWebChannelVersionPayload {
  ok: true;
  channel: ServerWebUpdateChannel;
  appName: string;
  packageId: string;
  versionName: string;
  buildNumber: number;
  buildId: string;
  releaseDate: string;
  releaseTitle: string;
  releaseNotes: string[];
  swVersion: string | null;
  manifestUrl: string;
  checkedAt: string;
  source: 'server';
}

const VALID_SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function readBaseBuildMetadata(env: NodeJS.ProcessEnv = process.env) {
  let versionName = '2.5.20';
  let buildNumber = 31;
  let builtAt = '';
  let buildId = '';

  const distVersionFile = path.resolve(__dirname, 'dist/version.json');
  if (fs.existsSync(distVersionFile)) {
    try {
      const distMeta = JSON.parse(fs.readFileSync(distVersionFile, 'utf-8')) as {
        versionName?: unknown;
        buildNumber?: unknown;
        buildId?: unknown;
        builtAt?: unknown;
      };
      if (typeof distMeta.versionName === 'string' && distMeta.versionName.trim()) {
        versionName = distMeta.versionName.trim();
      }
      if (Number.isFinite(Number(distMeta.buildNumber)) && Number(distMeta.buildNumber) > 0) {
        buildNumber = Math.trunc(Number(distMeta.buildNumber));
      }
      if (typeof distMeta.buildId === 'string' && distMeta.buildId.trim()) {
        buildId = distMeta.buildId.trim();
      }
      if (typeof distMeta.builtAt === 'string' && distMeta.builtAt.trim()) {
        builtAt = distMeta.builtAt.trim();
      }
    } catch {
      // Fallback to source files
    }
  }

  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8')
    ) as { version?: string };
    if (!buildId && typeof pkg.version === 'string' && pkg.version.trim()) {
      versionName = pkg.version.trim();
    }
  } catch {
    // Ignore package.json read failure
  }

  try {
    const changelogTs = fs.readFileSync(
      path.resolve(__dirname, 'src/data/changelog.ts'),
      'utf-8'
    );
    const vnMatch = changelogTs.match(/CURRENT_APP_VERSION_NAME\s*=\s*['"]([^'"]+)['"]/);
    const vcMatch = changelogTs.match(/CURRENT_APP_BUILD_NUMBER\s*=\s*(\d+)/);
    if (!buildId && vnMatch?.[1]) versionName = vnMatch[1].trim();
    if (!buildId && vcMatch?.[1]) buildNumber = Number.parseInt(vcMatch[1], 10) || buildNumber;
  } catch {
    // Ignore changelog.ts read failure
  }

  const { repo } = resolveConfiguredGithubRepo(env);
  const resolvedBuiltAt = builtAt || new Date().toISOString();
  const resolvedBuildId = buildId || `v${versionName}-b${buildNumber}-dev`;

  return {
    appName: 'E-SMART POS',
    packageId: 'com.esmartpos.app',
    versionName,
    buildNumber,
    buildId: resolvedBuildId,
    builtAt: resolvedBuiltAt,
    githubRepo: repo,
  };
}

interface RawChangelogEntry {
  versionName?: unknown;
  buildNumber?: unknown;
  releaseDate?: unknown;
  title?: unknown;
  highlights?: unknown;
}

function readServerChangelogEntries(): RawChangelogEntry[] {
  const candidates = [
    path.resolve(__dirname, 'public/changelog.json'),
    path.resolve(__dirname, 'dist/changelog.json'),
  ];
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf-8')) as {
        entries?: unknown;
      };
      if (Array.isArray(parsed.entries)) {
        return parsed.entries as RawChangelogEntry[];
      }
    } catch {
      // Try next file
    }
  }
  return [];
}

function computeFileFingerprintShort(filePath: string): string | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath);
    return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 8);
  } catch {
    return null;
  }
}

function parseNotesOverride(raw: unknown): string[] | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const cleaned = parsed
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean);
        return cleaned.length > 0 ? cleaned : null;
      }
    } catch {
      // Fall back to newline splitting
    }
  }
  const lines = trimmed
    .split(/\r?\n|\s*\|\s*/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 0 ? lines : null;
}

export function resolveServerWebChannelVersion(
  channel: ServerWebUpdateChannel,
  options?: {
    env?: NodeJS.ProcessEnv;
    now?: Date;
  }
): ServerWebChannelVersionPayload {
  const env = options?.env || process.env;
  const now = options?.now || new Date();
  const base = readBaseBuildMetadata(env);
  const entries = readServerChangelogEntries();

  const prefix = channel === 'webapk' ? 'ESMART_WEBAPK' : 'ESMART_PWA';
  const envVersion = env[`${prefix}_VERSION`]?.trim();
  const envBuild = env[`${prefix}_BUILD`]?.trim();
  const envBuildId = env[`${prefix}_BUILD_ID`]?.trim();
  const envDate = env[`${prefix}_RELEASE_DATE`]?.trim();
  const envTitle = env[`${prefix}_RELEASE_TITLE`]?.trim();
  const envNotes = parseNotesOverride(env[`${prefix}_NOTES`]);
  const envSwVersion = env[`${prefix}_SW_VERSION`]?.trim();

  const versionName = envVersion || base.versionName;
  if (!VALID_SEMVER_RE.test(versionName)) {
    throw new Error(`Invalid server ${channel} versionName`);
  }

  const buildNumber = envBuild ? Number.parseInt(envBuild, 10) : base.buildNumber;
  if (!Number.isFinite(buildNumber) || buildNumber <= 0) {
    throw new Error(`Invalid server ${channel} buildNumber`);
  }

  const matchedEntry =
    entries.find(
      (item) =>
        typeof item.versionName === 'string' &&
        item.versionName.trim() === versionName &&
        (!envBuild || Number(item.buildNumber) === buildNumber)
    ) || entries[0];

  const releaseDate =
    envDate ||
    (typeof matchedEntry?.releaseDate === 'string' && matchedEntry.releaseDate.trim()
      ? matchedEntry.releaseDate.trim()
      : base.builtAt.slice(0, 10));

  const releaseTitle =
    envTitle ||
    (typeof matchedEntry?.title === 'string' && matchedEntry.title.trim()
      ? matchedEntry.title.trim()
      : `${base.appName} ${channel === 'webapk' ? 'WebAPK' : 'PWA'} v${versionName}`);

  const releaseNotes =
    envNotes ||
    (Array.isArray(matchedEntry?.highlights)
      ? matchedEntry.highlights
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean)
      : []);

  const buildId =
    envBuildId ||
    (envVersion || envBuild ? `v${versionName}-b${buildNumber}` : base.buildId);

  let swVersion: string | null = null;
  if (channel === 'pwa') {
    if (envSwVersion) {
      swVersion = envSwVersion;
    } else {
      const swHash = computeFileFingerprintShort(path.resolve(__dirname, 'dist/sw.js'));
      swVersion = swHash
        ? `sw-${versionName}-b${buildNumber}-${swHash}`
        : `sw-${versionName}-b${buildNumber}`;
    }
  }

  return {
    ok: true,
    channel,
    appName: base.appName,
    packageId: base.packageId,
    versionName,
    buildNumber,
    buildId,
    releaseDate,
    releaseTitle,
    releaseNotes,
    swVersion,
    manifestUrl: '/manifest.webmanifest',
    checkedAt: now.toISOString(),
    source: 'server',
  };
}

function sendNoCacheJsonHeaders(res: express.Response) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

app.get('/version.json', (_req, res) => {
  sendNoCacheJsonHeaders(res);

  const distVersionFile = path.resolve(__dirname, 'dist/version.json');
  if (fs.existsSync(distVersionFile)) {
    return res.sendFile(distVersionFile);
  }

  return res.json(readBaseBuildMetadata());
});

app.get('/api/web-update/webapk', (_req, res) => {
  sendNoCacheJsonHeaders(res);
  try {
    return res.json(resolveServerWebChannelVersion('webapk'));
  } catch {
    return res.status(500).json({
      ok: false,
      channel: 'webapk',
      error: 'Không thể đọc thông tin phiên bản WebAPK trên máy chủ.',
    });
  }
});

app.get('/api/web-update/pwa', (_req, res) => {
  sendNoCacheJsonHeaders(res);
  try {
    return res.json(resolveServerWebChannelVersion('pwa'));
  } catch {
    return res.status(500).json({
      ok: false,
      channel: 'pwa',
      error: 'Không thể đọc thông tin phiên bản PWA trên máy chủ.',
    });
  }
});

app.get('/api/web-update/status', (_req, res) => {
  sendNoCacheJsonHeaders(res);
  try {
    const webapk = resolveServerWebChannelVersion('webapk');
    const pwa = resolveServerWebChannelVersion('pwa');
    return res.json({
      ok: true,
      checkedAt: new Date().toISOString(),
      webapk,
      pwa,
    });
  } catch {
    return res.status(500).json({
      ok: false,
      error: 'Không thể đọc thông tin phiên bản ứng dụng Web trên máy chủ.',
    });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/extract-receipt', async (req, res) => {
  try {
    if (!ai) {
      return res.status(503).json({
        error: 'Chưa cấu hình GEMINI_API_KEY trên máy chủ để nhận diện ảnh bằng AI.',
      });
    }

    const { imageBase64, mimeType } = req.body as {
      imageBase64?: string;
      mimeType?: string;
    };

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'Thiếu dữ liệu hình ảnh.' });
    }

    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
    const safeMime =
      typeof mimeType === 'string' && mimeType.startsWith('image/')
        ? mimeType
        : 'image/jpeg';

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      system_instruction:
        'Bạn là bộ trích xuất thông tin biên lai cuốc xe công nghệ Việt Nam (đặc biệt là Xanh SM / GSM). ' +
        'Hãy đọc chính xác thông tin từ ảnh chụp màn hình chuyến đi hoặc ảnh biên lai, giữ nguyên định dạng tiền VNĐ (ví dụ "45.000đ") và quãng đường (ví dụ "3.2km"). ' +
        'Nếu trường nào không nhìn thấy rõ trong ảnh, trả về chuỗi rỗng "" (riêng các khoản tiền không có thì trả về "0đ"). ' +
        'Bỏ chữ ", Việt Nam" ở cuối địa chỉ nếu có.',
      input: [
        {
          type: 'image',
          mime_type: safeMime,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: 'Hãy trích xuất toàn bộ thông tin cuốc xe từ hình ảnh này thành JSON chuẩn để in biên lai K57.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            driver_name: { type: 'string', description: 'Tên tài xế' },
            vehicle_license_plate: { type: 'string', description: 'Biển số xe' },
            order_id: { type: 'string', description: 'Mã chuyến đi / mã đơn hàng' },
            pickup: { type: 'string', description: 'Địa chỉ điểm đón' },
            dropoff: { type: 'string', description: 'Địa chỉ điểm trả' },
            distance_display: { type: 'string', description: 'Quãng đường, ví dụ 4.5km' },
            base_fee_display: { type: 'string', description: 'Cước phí cơ bản, ví dụ 50.000đ' },
            addons_fee_display: { type: 'string', description: 'Phí dịch vụ thêm, ví dụ 0đ' },
            surcharge_fee_display: { type: 'string', description: 'Phụ phí, ví dụ 0đ' },
            discount_display: { type: 'string', description: 'Giảm giá, ví dụ 0đ' },
            total_pay_display: { type: 'string', description: 'Tổng tiền thanh toán, ví dụ 50.000đ' },
          },
          required: [
            'driver_name',
            'vehicle_license_plate',
            'order_id',
            'pickup',
            'dropoff',
            'distance_display',
            'base_fee_display',
            'addons_fee_display',
            'surcharge_fee_display',
            'discount_display',
            'total_pay_display',
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return res.status(502).json({ error: 'AI không trả về dữ liệu biên lai.' });
    }

    const parsed = JSON.parse(rawText);
    return res.json({ receipt: parsed });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Lỗi trích xuất ảnh';
    return res.status(500).json({ error: `Không thể phân tích ảnh: ${message}` });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  let vite: { middlewares: express.RequestHandler; close: () => Promise<void> } | null = null;

  if (!isProd) {
    if (typeof (globalThis as any).__dirname !== 'undefined') {
      delete (globalThis as any).__dirname;
    }
    const { createServer: createViteServer } = await import('vite');
    vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          setHeaders(res, filePath) {
            const rel = path.relative(distPath, filePath).replace(/\\/g, '/');
            if (
              rel === 'index.html' ||
              rel === 'sw.js' ||
              rel === 'registerSW.js' ||
              rel === 'manifest.webmanifest' ||
              rel === 'version.json' ||
              rel === 'changelog.json' ||
              rel === 'release-info.json'
            ) {
              res.setHeader(
                'Cache-Control',
                'no-store, no-cache, must-revalidate, proxy-revalidate'
              );
              res.setHeader('Pragma', 'no-cache');
              res.setHeader('Expires', '0');
            } else if (rel.startsWith('assets/')) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
          },
        })
      );
      app.get('*', (_req, res) => {
        res.setHeader(
          'Cache-Control',
          'no-store, no-cache, must-revalidate, proxy-revalidate'
        );
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down server...`);
    const forceTimer = setTimeout(() => process.exit(0), 2000);
    forceTimer.unref();
    httpServer.closeAllConnections?.();
    httpServer.close(async () => {
      try {
        await vite?.close();
      } catch {
        // Ignore close errors during shutdown
      }
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  const maxAttempts = 5;
  let attempt = 0;

  const listen = () => {
    attempt += 1;
    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`Server listening on http://0.0.0.0:${PORT}`);
    });
  };

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && attempt < maxAttempts && !shuttingDown) {
      console.warn(
        `Port ${PORT} busy (attempt ${attempt}/${maxAttempts}), retrying...`
      );
      setTimeout(listen, 500);
      return;
    }
    console.error(`Server failed to start on port ${PORT}:`, err.message);
    process.exit(1);
  });

  listen();
}

export { app };

const isDirectServerEntry =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (process.env.ESMART_SKIP_SERVER_LISTEN !== '1' && isDirectServerEntry) {
  startServer();
}
