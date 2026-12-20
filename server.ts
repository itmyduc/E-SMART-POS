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
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, Authorization, X-Requested-With'
  );
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

function sendApiSuccess<T>(
  res: express.Response,
  data: T,
  message = 'Thao tác thành công',
  status = 200
) {
  return res.status(status).json({
    success: true,
    message,
    data,
  });
}

function sendApiError(
  res: express.Response,
  status: number,
  message: string,
  errorDetail?: string
) {
  return res.status(status).json({
    success: false,
    message,
    error: errorDetail || message,
    data: null,
  });
}

async function fetchExternalJsonSafe<T>(
  url: string,
  init: RequestInit = {}
): Promise<T | null> {
  const resp = await fetch(url, init);
  if (!resp.ok) return null;
  const ct = (resp.headers.get('content-type') || '').toLowerCase();
  const text = await resp.text();
  const trimmed = text.trimStart().toLowerCase();
  if (
    ct.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html')
  ) {
    return null;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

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
    return sendApiError(res, 400, 'Thiếu nội dung tệp sao lưu JSON.');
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

  return sendApiSuccess(
    res,
    {
      downloadUrl: `/api/backup-download/${token}`,
      fileName: safeName,
    },
    'Tạo liên kết tải bản sao lưu thành công.'
  );
});

app.get('/api/backup-download/:token', (req, res) => {
  pruneExpiredBackupDownloads();
  const token = String(req.params.token || '');
  const entry = pendingBackupDownloads.get(token);
  if (!entry) {
    return sendApiError(
      res,
      404,
      'Liên kết tải tệp sao lưu đã hết hạn hoặc không tồn tại.'
    );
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

function findBundledApkPath(): string | null {
  const candidates = [
    path.resolve(__dirname, 'public/downloads/xanh-sm-pos-k57.apk'),
    path.resolve(__dirname, 'dist/downloads/xanh-sm-pos-k57.apk'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

app.get('/downloads/xanh-sm-pos-k57.apk', (_req, res) => {
  const apkPath = findBundledApkPath();
  if (!apkPath) {
    return sendApiError(res, 404, 'Không tìm thấy tệp APK cài đặt.');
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

app.get('/downloads/e-smart-pos-release.apk', (_req, res) => {
  const apkPath = findReleaseApkPath();
  if (!apkPath) {
    return sendApiError(res, 404, 'Không tìm thấy tệp APK phát hành chính thức.');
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

app.get('/api/health', (_req, res) => {
  return sendApiSuccess(res, { ok: true }, 'Máy chủ hoạt động bình thường.');
});

interface CachedGithubRelease {
  repo: string;
  fetchedAt: number;
  payload: Record<string, unknown>;
}

let cachedGithubRelease: CachedGithubRelease | null = null;

function findReleaseManifestPath(): string | null {
  const candidates = [
    path.resolve(__dirname, 'public/downloads/release-manifest.json'),
    path.resolve(__dirname, 'dist/downloads/release-manifest.json'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function readLocalOfficialManifest(): Record<string, unknown> | null {
  const manifestPath = findReleaseManifestPath();
  if (!manifestPath) return null;
  try {
    const raw = fs.readFileSync(manifestPath, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const apkPath = findReleaseApkPath();
    if (apkPath && fs.existsSync(apkPath)) {
      const stat = fs.statSync(apkPath);
      parsed.apkSizeBytes = stat.size;
      if (!parsed.apkSha256 || typeof parsed.apkSha256 !== 'string') {
        const hash = crypto.createHash('sha256');
        hash.update(fs.readFileSync(apkPath));
        parsed.apkSha256 = hash.digest('hex');
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseGithubReleaseNotes(body: string): string[] {
  if (!body) return [];
  return body
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•]\s*/, '').trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
    .slice(0, 12);
}

app.get('/api/app-update/latest', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const localManifest = readLocalOfficialManifest();
  const githubRepo = (process.env.GITHUB_RELEASE_REPO || '').trim();

  if (githubRepo && /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(githubRepo)) {
    const now = Date.now();
    if (
      cachedGithubRelease &&
      cachedGithubRelease.repo === githubRepo &&
      now - cachedGithubRelease.fetchedAt < 5 * 60 * 1000
    ) {
      return sendApiSuccess(
        res,
        cachedGithubRelease.payload,
        'Lấy thông tin phiên bản mới nhất thành công.'
      );
    }

    try {
      const ghJson = await fetchExternalJsonSafe<{
        tag_name?: string;
        published_at?: string;
        body?: string;
        assets?: Array<{
          name?: string;
          size?: number;
          browser_download_url?: string;
        }>;
      }>(`https://api.github.com/repos/${githubRepo}/releases/latest`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'E-SMART-POS-Updater',
        },
        signal: AbortSignal.timeout(8000),
      });

      if (ghJson) {
        const assets = Array.isArray(ghJson.assets) ? ghJson.assets : [];
        const manifestAsset = assets.find(
          (a) => a.name === 'release-manifest.json' && a.browser_download_url
        );

        let payload: Record<string, unknown> | null = null;
        if (manifestAsset?.browser_download_url) {
          payload = await fetchExternalJsonSafe<Record<string, unknown>>(
            manifestAsset.browser_download_url,
            {
              signal: AbortSignal.timeout(8000),
            }
          );
        }

        if (!payload) {
          const apkAsset = assets.find(
            (a) =>
              typeof a.name === 'string' &&
              a.name.toLowerCase().endsWith('.apk') &&
              a.browser_download_url
          );
          const shaAsset = assets.find(
            (a) =>
              typeof a.name === 'string' &&
              a.name.toLowerCase().endsWith('.sha256') &&
              a.browser_download_url
          );

          if (apkAsset?.browser_download_url && shaAsset?.browser_download_url) {
            const shaRes = await fetch(shaAsset.browser_download_url, {
              signal: AbortSignal.timeout(8000),
            });
            const shaText = shaRes.ok ? await shaRes.text() : '';
            const shaMatch = shaText.match(/\b([a-fA-F0-9]{64})\b/);
            const tag = (ghJson.tag_name || '').replace(/^v/i, '').trim();
            const buildMatch = (apkAsset.name || '').match(/-b(\d+)/i);

            if (shaMatch && tag) {
              payload = {
                ...(localManifest || {}),
                versionName: tag,
                versionCode: buildMatch ? Number.parseInt(buildMatch[1], 10) : 8,
                releaseDate: (ghJson.published_at || '').slice(0, 10),
                apkFileName: apkAsset.name,
                apkUrl: apkAsset.browser_download_url,
                apkSizeBytes: apkAsset.size || 0,
                apkSha256: shaMatch[1].toLowerCase(),
                sourceLabel: `GitHub Releases (${githubRepo})`,
                whatsNew: parseGithubReleaseNotes(ghJson.body || ''),
              };
            }
          }
        }

        if (payload) {
          cachedGithubRelease = {
            repo: githubRepo,
            fetchedAt: now,
            payload,
          };
          return sendApiSuccess(
            res,
            payload,
            'Lấy thông tin phiên bản mới nhất thành công.'
          );
        }
      }
    } catch {
      // Fall back cleanly to verified official local manifest if GitHub API is unreachable
    }
  }

  if (!localManifest) {
    return sendApiError(
      res,
      404,
      'Không tìm thấy thông tin bản phát hành chính thức trên máy chủ.'
    );
  }

  return sendApiSuccess(
    res,
    localManifest,
    'Lấy thông tin phiên bản mới nhất thành công.'
  );
});

app.post('/api/extract-receipt', async (req, res) => {
  try {
    if (!ai) {
      return sendApiError(
        res,
        503,
        'Chưa cấu hình GEMINI_API_KEY trên máy chủ để nhận diện ảnh bằng AI.'
      );
    }

    const { imageBase64, mimeType } = req.body as {
      imageBase64?: string;
      mimeType?: string;
    };

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return sendApiError(res, 400, 'Thiếu dữ liệu hình ảnh.');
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
      return sendApiError(res, 502, 'AI không trả về dữ liệu biên lai.');
    }

    const cleanedJsonText = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/```$/i, '')
      .trim();

    let parsed: unknown;
    try {
      parsed = JSON.parse(cleanedJsonText);
    } catch {
      return sendApiError(
        res,
        502,
        'Dữ liệu AI trả về không đúng định dạng JSON hợp lệ.'
      );
    }

    return sendApiSuccess(
      res,
      { receipt: parsed },
      'Trích xuất thông tin biên lai thành công.'
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Lỗi trích xuất ảnh';
    return sendApiError(res, 500, `Không thể phân tích ảnh: ${message}`);
  }
});

// Ensure unknown /api and /api/* routes NEVER fall through to Vite / index.html HTML responses
app.all(['/api', '/api/*'], (req, res) => {
  return sendApiError(
    res,
    404,
    `Đường dẫn API không tồn tại: ${req.path}`,
    'API endpoint not found'
  );
});

// Ensure JSON body-parse errors or unexpected /api errors return JSON instead of Express HTML
app.use(
  '/api',
  (
    err: Error & { status?: number; statusCode?: number; type?: string },
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    const status = err.status || err.statusCode || 500;
    if (err.type === 'entity.parse.failed') {
      return sendApiError(
        res,
        400,
        'Dữ liệu gửi lên không phải JSON hợp lệ.',
        err.message
      );
    }
    if (err.type === 'entity.too.large') {
      return sendApiError(
        res,
        413,
        'Dữ liệu tải lên vượt quá giới hạn cho phép (16MB).',
        err.message
      );
    }
    return sendApiError(
      res,
      status,
      err.message || 'Lỗi máy chủ nội bộ.',
      err.message
    );
  }
);

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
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
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/') || req.path === '/api') {
          return sendApiError(res, 404, 'Đường dẫn API không tồn tại.');
        }
        if (req.path.startsWith('/downloads/')) {
          return sendApiError(res, 404, 'Tệp tải xuống không tồn tại.');
        }
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
