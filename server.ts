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

function normalizeGithubRepoSlug(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let trimmed = raw.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/github\.com[:/]([^/]+\/[^/\s#?]+?)(?:\.git)?\/?$/i);
  if (urlMatch?.[1]) {
    trimmed = urlMatch[1];
  }
  trimmed = trimmed.replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  return REPO_SLUG_REGEX.test(trimmed) ? trimmed : null;
}

function resolveConfiguredGithubRepo(): {
  repo: string | null;
  source: string | null;
} {
  const envOwner = (process.env.GITHUB_OWNER || '').trim();
  const envName = (process.env.GITHUB_REPO || '').trim();
  const envCandidates = [
    process.env.GITHUB_REPOSITORY,
    process.env.VITE_GITHUB_REPOSITORY,
    envOwner && envName ? `${envOwner}/${envName}` : '',
  ];
  for (const candidate of envCandidates) {
    const slug = normalizeGithubRepoSlug(candidate);
    if (slug) {
      return { repo: slug, source: 'env' };
    }
  }

  for (const relMetaPath of [
    path.resolve(__dirname, 'public/release-info.json'),
    path.resolve(__dirname, 'dist/release-info.json'),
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
          return { repo: slug, source: 'release-info' };
        }
      } catch {
        // Ignore malformed release-info.json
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
        return { repo: slug, source: 'package.json' };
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
        return { repo: slug, source: 'git-remote' };
      }
    } catch {
      // Ignore unreadable .git/config
    }
  }

  return { repo: null, source: null };
}

function getGithubRequestHeaders(acceptHeader = 'application/vnd.github+json'): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: acceptHeader,
    'User-Agent': 'e-smart-pos-release-sync',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const token = (process.env.GITHUB_TOKEN || '').trim();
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
  asset: GithubAssetRaw | undefined
): Promise<Record<string, unknown> | null> {
  if (!asset || !Number.isInteger(asset.id) || asset.size > 512 * 1024) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const assetApiUrl = `https://api.github.com/repos/${repo}/releases/assets/${asset.id}`;
    const firstResp = await fetch(assetApiUrl, {
      headers: getGithubRequestHeaders('application/octet-stream'),
      redirect: 'manual',
      signal: controller.signal,
    });
    let finalResp = firstResp;
    if (firstResp.status >= 300 && firstResp.status < 400) {
      const loc = firstResp.headers.get('location') || '';
      if (!isAllowedGithubAssetRedirect(loc)) return null;
      finalResp = await fetch(loc, {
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

app.get('/api/github/releases/latest', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const { repo, source } = resolveConfiguredGithubRepo();
  if (!repo) {
    return res.status(422).json({
      errorCode: 'REPO_NOT_CONFIGURED',
      error:
        'Chưa cấu hình repository GitHub trong dự án (GITHUB_REPOSITORY hoặc release-info.json).',
    });
  }

  const hasServerToken = Boolean((process.env.GITHUB_TOKEN || '').trim());
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    // Check repository visibility (optional, falls back gracefully)
    let isPrivateRepo = false;
    try {
      const repoResp = await fetch(`https://api.github.com/repos/${repo}`, {
        headers: getGithubRequestHeaders(),
        signal: controller.signal,
      });
      if (repoResp.ok) {
        const repoJson = (await repoResp.json()) as { private?: boolean };
        isPrivateRepo = Boolean(repoJson.private);
      } else if (repoResp.status === 404 && !hasServerToken) {
        return res.status(404).json({
          errorCode: 'REPO_NOT_FOUND_OR_PRIVATE',
          repository: repo,
          error:
            `Không tìm thấy repository "${repo}" hoặc repository đang ở chế độ Private (cần cấu hình GITHUB_TOKEN trên máy chủ).`,
        });
      } else if (repoResp.status === 401 || repoResp.status === 403) {
        const rateLimitRem = repoResp.headers.get('x-ratelimit-remaining');
        return res.status(repoResp.status).json({
          errorCode: rateLimitRem === '0' ? 'RATE_LIMITED' : 'AUTH_REQUIRED',
          repository: repo,
          error:
            rateLimitRem === '0'
              ? 'GitHub API tạm thời vượt giới hạn truy cập. Vui lòng thử lại sau hoặc cấu hình GITHUB_TOKEN trên máy chủ.'
              : 'Không có quyền truy cập GitHub API. Vui lòng kiểm tra GITHUB_TOKEN trên máy chủ.',
        });
      }
    } catch {
      // Proceed to releases endpoint even if repo metadata check fails
    }

    let release: GithubReleaseRaw | null = null;
    const latestResp = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: getGithubRequestHeaders(),
      signal: controller.signal,
    });

    if (latestResp.ok) {
      release = (await latestResp.json()) as GithubReleaseRaw;
    } else if (latestResp.status === 404) {
      const listResp = await fetch(
        `https://api.github.com/repos/${repo}/releases?per_page=10`,
        {
          headers: getGithubRequestHeaders(),
          signal: controller.signal,
        }
      );
      if (listResp.ok) {
        const list = (await listResp.json()) as GithubReleaseRaw[];
        if (Array.isArray(list)) {
          release = list.find((item) => item && !item.draft) || null;
        }
      } else if (listResp.status === 403 || listResp.status === 401) {
        return res.status(listResp.status).json({
          errorCode: 'AUTH_REQUIRED',
          repository: repo,
          error: 'Không có quyền đọc GitHub Releases (repository Private cần GITHUB_TOKEN trên máy chủ).',
        });
      }
    } else if (latestResp.status === 403 || latestResp.status === 401) {
      const rateLimitRem = latestResp.headers.get('x-ratelimit-remaining');
      return res.status(latestResp.status).json({
        errorCode: rateLimitRem === '0' ? 'RATE_LIMITED' : 'AUTH_REQUIRED',
        repository: repo,
        error:
          rateLimitRem === '0'
            ? 'GitHub API tạm giới hạn lượt gọi. Vui lòng thử lại sau.'
            : 'GitHub API từ chối truy cập. Kiểm tra GITHUB_TOKEN trên máy chủ.',
      });
    } else {
      return res.status(502).json({
        errorCode: 'UPSTREAM_ERROR',
        repository: repo,
        error: `GitHub API trả về mã lỗi HTTP ${latestResp.status}.`,
      });
    }

    if (!release) {
      return res.status(404).json({
        errorCode: 'NO_RELEASE_FOUND',
        repository: repo,
        error: `Repository "${repo}" chưa có bản phát hành GitHub Release nào.`,
      });
    }

    const assets = Array.isArray(release.assets) ? release.assets : [];
    const apkAsset = pickPreferredApkAsset(assets);
    const metaAsset = assets.find((a) => a.name === 'release-info.json');
    const releaseMeta = await fetchGithubAssetJson(repo, metaAsset);
    const { versionName, versionCode } = parseVersionFromRelease(release, releaseMeta);

    const safeFileName = apkAsset?.name || 'e-smart-pos-release.apk';
    const proxyDownloadUrl = apkAsset
      ? `/api/github/releases/download?assetId=${encodeURIComponent(String(apkAsset.id))}&fileName=${encodeURIComponent(safeFileName)}`
      : null;

    return res.json({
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
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return res.status(isAbort ? 504 : 502).json({
      errorCode: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
      repository: repo,
      error: isAbort
        ? 'Quá thời gian kết nối tới GitHub API.'
        : 'Không thể kết nối tới GitHub API để kiểm tra bản phát hành.',
    });
  } finally {
    clearTimeout(timer);
  }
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
      headers: getGithubRequestHeaders(),
      signal: controller.signal,
    });
    if (!metaResp.ok) {
      return res.status(metaResp.status).json({
        error: `Không tìm thấy tệp APK trong GitHub Releases Assets (HTTP ${metaResp.status}).`,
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
      headers: getGithubRequestHeaders('application/octet-stream'),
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
          : 'Không thể tải tệp APK từ GitHub Releases.',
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

app.get('/version.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const distVersionFile = path.resolve(__dirname, 'dist/version.json');
  if (fs.existsSync(distVersionFile)) {
    return res.sendFile(distVersionFile);
  }

  let versionName = '2.5.5';
  let buildNumber = 16;
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8')
    ) as { version?: string };
    if (typeof pkg.version === 'string' && pkg.version.trim()) {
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
    if (vnMatch?.[1]) versionName = vnMatch[1].trim();
    if (vcMatch?.[1]) buildNumber = Number.parseInt(vcMatch[1], 10) || buildNumber;
  } catch {
    // Ignore changelog read failure
  }

  const { repo } = resolveConfiguredGithubRepo();
  return res.json({
    appName: 'E-SMART POS',
    versionName,
    buildNumber,
    buildId: `v${versionName}-b${buildNumber}-dev`,
    builtAt: new Date().toISOString(),
    githubRepo: repo,
  });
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

startServer();
