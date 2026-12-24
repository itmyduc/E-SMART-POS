import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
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

function findBundledApkPath(): string | null {
  const candidates = [
    path.resolve(__dirname, 'public/downloads/xanh-sm-pos-k57.apk'),
    path.resolve(__dirname, 'dist/downloads/xanh-sm-pos-k57.apk'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

app.get('/downloads/xanh-sm-pos-k57.apk', (_req, res, next) => {
  const apkPath = findBundledApkPath();
  if (!apkPath) {
    return next();
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="xanh-sm-pos-k57.apk"'
  );
  return res.sendFile(apkPath);
});

function findReleaseApkPath(): string | null {
  const candidates = [
    path.resolve(__dirname, 'public/downloads/e-smart-pos-release.apk'),
    path.resolve(__dirname, 'dist/downloads/e-smart-pos-release.apk'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || findBundledApkPath();
}

app.get('/downloads/e-smart-pos-release.apk', (_req, res, next) => {
  const apkPath = findReleaseApkPath();
  if (!apkPath) {
    return next();
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="e-smart-pos-release.apk"'
  );
  return res.sendFile(apkPath);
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

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

const GITHUB_REPO_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const releaseCache = new Map<string, { expiresAt: number; payload: unknown }>();
const releasesListCache = new Map<string, { expiresAt: number; payload: unknown }>();

function readLocalReleaseInfoFile(): Record<string, unknown> | null {
  const candidates = [
    path.resolve(__dirname, 'public/release-info.json'),
    path.resolve(__dirname, 'dist/release-info.json'),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function resolveServerGithubRepo(queryRepo?: unknown): string {
  if (typeof queryRepo === 'string' && GITHUB_REPO_REGEX.test(queryRepo.trim())) {
    return queryRepo.trim();
  }
  const envRepo = process.env.GITHUB_REPO || process.env.VITE_GITHUB_REPO || '';
  if (GITHUB_REPO_REGEX.test(envRepo.trim())) {
    return envRepo.trim();
  }
  const localMeta = readLocalReleaseInfoFile();
  if (
    localMeta &&
    typeof localMeta.githubRepo === 'string' &&
    GITHUB_REPO_REGEX.test(localMeta.githubRepo.trim())
  ) {
    return localMeta.githubRepo.trim();
  }
  return '';
}

function isSafeDirectApkUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'objects.githubusercontent.com') {
      return false;
    }
    if (parsed.pathname.includes('/actions/artifacts')) return false;
    return parsed.pathname.toLowerCase().endsWith('.apk');
  } catch {
    return false;
  }
}

function buildGithubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'e-smart-pos-server',
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function normalizeReleaseForClient(repo: string, rel: Record<string, unknown>) {
  const tagName = String(rel.tag_name || '').trim();
  const releaseName = String(rel.name || tagName).trim();
  const body = String(rel.body || '').trim();
  const tagMatch = tagName.match(/^v?(\d+\.\d+(?:\.\d+)?)(?:-b(\d+))?$/i);
  const nameBuildMatch = releaseName.match(/Build\s+(\d+)/i);
  const nameVerMatch = releaseName.match(/v?(\d+\.\d+(?:\.\d+)?)/i);
  const versionName =
    tagMatch?.[1] || nameVerMatch?.[1] || tagName.replace(/^v/i, '') || '';
  const buildStr = tagMatch?.[2] || nameBuildMatch?.[1] || '';
  const buildNumber = buildStr ? Number.parseInt(buildStr, 10) : null;

  const assets = Array.isArray(rel.assets)
    ? (rel.assets as Array<Record<string, unknown>>)
    : [];
  const apkAssets = assets.filter(
    (a) =>
      typeof a.name === 'string' &&
      a.name.toLowerCase().endsWith('.apk') &&
      isSafeDirectApkUrl(a.browser_download_url)
  );
  const preferredApk =
    apkAssets.find(
      (a) => String(a.name).toLowerCase() === 'e-smart-pos-release.apk'
    ) ||
    apkAssets[0] ||
    null;

  const apkSha = body.match(/APK SHA-256:\*?\*?\s*`?([a-f0-9]{64})`?/i)?.[1]?.toLowerCase() || '';
  const certSha = body.match(/Signing Cert SHA-256:\*?\*?\s*`?([a-f0-9]{64})`?/i)?.[1]?.toLowerCase() || '';
  const keyAlg = body.match(/(\d{4}-bit\s+RSA[^,`\n)]*(?:\([^)\n]+\))?)/i)?.[1]?.trim() || '';
  const releaseUrl = String(
    rel.html_url || `https://github.com/${repo}/releases/tag/${encodeURIComponent(tagName)}`
  ).trim();

  if (!preferredApk || !isSafeDirectApkUrl(preferredApk.browser_download_url)) {
    return {
      status: 'no_apk_asset',
      repo,
      tagName,
      releaseName,
      versionName,
      buildNumber: buildNumber && Number.isFinite(buildNumber) ? buildNumber : null,
      releaseUrl,
      downloadUrl: '',
      apkFileName: 'e-smart-pos-release.apk',
      apkSizeBytes: null,
      apkSha256: apkSha,
      certSha256: certSha,
      keyAlgorithm: keyAlg,
      releaseNotes: body,
      publishedAt: String(rel.published_at || ''),
      message: `Bản phát hành ${tagName || releaseName} chưa có tệp APK đính kèm trong mục Assets.`,
      fetchedAt: new Date().toISOString(),
    };
  }

  return {
    status: 'ready',
    repo,
    tagName,
    releaseName,
    versionName,
    buildNumber: buildNumber && Number.isFinite(buildNumber) ? buildNumber : null,
    releaseUrl,
    downloadUrl: preferredApk.browser_download_url.trim(),
    apkFileName: String(preferredApk.name || 'e-smart-pos-release.apk'),
    apkSizeBytes:
      typeof preferredApk.size === 'number' && preferredApk.size > 0
        ? preferredApk.size
        : null,
    apkSha256: apkSha,
    certSha256: certSha,
    keyAlgorithm: keyAlg,
    releaseNotes: body,
    publishedAt: String(rel.published_at || ''),
    message: null,
    fetchedAt: new Date().toISOString(),
  };
}

app.get('/api/latest-release', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const force = req.query.force === '1';
  const repo = resolveServerGithubRepo(req.query.repo);
  if (!repo) {
    const localMeta = readLocalReleaseInfoFile();
    return res.json({
      status: 'unconfigured',
      repo: '',
      tagName: String(localMeta?.releaseTag || ''),
      releaseName: '',
      versionName: String(localMeta?.versionName || ''),
      buildNumber:
        typeof localMeta?.versionCode === 'number' ? localMeta.versionCode : null,
      releaseUrl: String(localMeta?.releaseUrl || ''),
      downloadUrl: isSafeDirectApkUrl(localMeta?.downloadUrl)
        ? localMeta!.downloadUrl
        : '',
      apkFileName: 'e-smart-pos-release.apk',
      apkSizeBytes:
        typeof localMeta?.apkSizeBytes === 'number' ? localMeta.apkSizeBytes : null,
      apkSha256: String(localMeta?.apkSha256 || ''),
      certSha256: String(localMeta?.certSha256 || ''),
      keyAlgorithm: String(localMeta?.keyAlgorithm || ''),
      releaseNotes: '',
      publishedAt: '',
      message: 'Chưa cấu hình repository GitHub Releases (GITHUB_REPO / VITE_GITHUB_REPO).',
      fetchedAt: new Date().toISOString(),
    });
  }

  const cached = releaseCache.get(repo);
  if (!force && cached && cached.expiresAt > Date.now()) {
    return res.json(cached.payload);
  }

  try {
    const headers = buildGithubHeaders();
    const latestResp = await fetch(
      `https://api.github.com/repos/${repo}/releases/latest`,
      { headers, signal: AbortSignal.timeout(8000) }
    );

    let payload: unknown;
    if (latestResp.status === 404) {
      const listResp = await fetch(
        `https://api.github.com/repos/${repo}/releases?per_page=10`,
        { headers, signal: AbortSignal.timeout(8000) }
      );
      if (listResp.status === 404) {
        payload = {
          status: 'no_release',
          repo,
          tagName: '',
          releaseName: '',
          versionName: '',
          buildNumber: null,
          releaseUrl: `https://github.com/${repo}/releases`,
          downloadUrl: '',
          apkFileName: 'e-smart-pos-release.apk',
          apkSizeBytes: null,
          apkSha256: '',
          certSha256: '',
          keyAlgorithm: '',
          releaseNotes: '',
          publishedAt: '',
          message: 'Chưa có bản phát hành nào trên GitHub Releases.',
          fetchedAt: new Date().toISOString(),
        };
      } else if (!listResp.ok) {
        throw new Error(`GitHub API HTTP ${listResp.status}`);
      } else {
        const list = (await listResp.json()) as Array<Record<string, unknown>>;
        const stable = (Array.isArray(list) ? list : []).find(
          (r) => !r.draft && !r.prerelease
        );
        payload = stable
          ? normalizeReleaseForClient(repo, stable)
          : {
              status: 'no_release',
              repo,
              tagName: '',
              releaseName: '',
              versionName: '',
              buildNumber: null,
              releaseUrl: `https://github.com/${repo}/releases`,
              downloadUrl: '',
              apkFileName: 'e-smart-pos-release.apk',
              apkSizeBytes: null,
              apkSha256: '',
              certSha256: '',
              keyAlgorithm: '',
              releaseNotes: '',
              publishedAt: '',
              message: 'Chưa có bản phát hành chính thức nào trên GitHub Releases.',
              fetchedAt: new Date().toISOString(),
            };
      }
    } else if (!latestResp.ok) {
      throw new Error(`GitHub API HTTP ${latestResp.status}`);
    } else {
      const latestData = (await latestResp.json()) as Record<string, unknown>;
      payload = normalizeReleaseForClient(repo, latestData);
    }

    releaseCache.set(repo, { expiresAt: Date.now() + 60_000, payload });
    return res.json(payload);
  } catch (err) {
    return res.json({
      status: 'error',
      repo,
      tagName: '',
      releaseName: '',
      versionName: '',
      buildNumber: null,
      releaseUrl: `https://github.com/${repo}/releases`,
      downloadUrl: '',
      apkFileName: 'e-smart-pos-release.apk',
      apkSizeBytes: null,
      apkSha256: '',
      certSha256: '',
      keyAlgorithm: '',
      releaseNotes: '',
      publishedAt: '',
      message:
        err instanceof Error
          ? `Không thể kết nối GitHub Releases (${err.message}).`
          : 'Không thể kết nối GitHub Releases.',
      fetchedAt: new Date().toISOString(),
    });
  }
});

app.get('/api/github-releases', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const repo = resolveServerGithubRepo(req.query.repo);
  if (!repo) {
    return res.json({ repo: '', releases: [] });
  }
  const cached = releasesListCache.get(repo);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json(cached.payload);
  }
  try {
    const resp = await fetch(
      `https://api.github.com/repos/${repo}/releases?per_page=15`,
      { headers: buildGithubHeaders(), signal: AbortSignal.timeout(8000) }
    );
    if (!resp.ok) {
      return res.json({ repo, releases: [] });
    }
    const list = await resp.json();
    const payload = { repo, releases: Array.isArray(list) ? list : [] };
    releasesListCache.set(repo, { expiresAt: Date.now() + 60_000, payload });
    return res.json(payload);
  } catch {
    return res.json({ repo, releases: [] });
  }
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
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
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
